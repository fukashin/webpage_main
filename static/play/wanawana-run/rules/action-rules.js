// ドットちゃんアクション: 決まり（ルール）のモジュール
//
// ・外のライブラリも DOM も使わない。ブラウザ・Node・Cloudflare Workers のどれからでも import できる。
// ・1 tick = 1/60 秒。step(state, input) を1回呼ぶと 1 tick 進む。
// ・どの JS エンジンでも結果がビットまで同じになるように、位置と速さはすべて整数（1ドット = 16 単位）。
//   使うのは整数の + - * と、割り切れない所を切り捨てる割り算だけ。
//   Math.sin / cos / pow / sqrt、Date、Math.random は使わない。乱数は state.rng（xorshift32）だけ。
// ・state はふつうの JSON にできる物だけでできている（途中から見る人に、そのまま渡せる）。
// ・input は tick ごとに整数1つ。ボタンをビットで表す（BTN）。
//   1回の挑戦は「seed ＋ 入力が変わった tick の並び」だけで再現できる（replay）。
// ・step は、その tick に起きた出来事の並びを返す（跳んだ・着地した・わなが動いた・やられた・ゴール）。
//
// 使い方:
//   const s = createState(stage, seed);
//   const events = step(s, BTN.R | BTN.J);   // s を書きかえる。出来事が無ければ空の並び
//   s.status … 0 = 走っている / 1 = やられた / 2 = ゴール
//
// わなの種類（stage.traps の k）:
//   crumble くずれる床（乗って少しすると落ちる）      fake  にせ床（見た目は床・足場だが、乗れない）
//   pop     かくれトゲ（近づくと床から出る）          drop  落ちるブロック（下に入ると落ちてくる）
//   ghost   見えないブロック（見えないが、ぶつかる。ぶつかると見えるようになる）
//   dud     にせトゲ（見た目はトゲだが、当たっても平気）
//   flee    逃げる旗（近づくと、ゴールの旗が本当のゴールの場所まで逃げる）
//   late    あとから出るトゲ（最初はどこにも無い。だれかが一度そこを通ると、次の挑戦からかくれトゲになる。
//           「もう通ったことがあるか」は createState の opt.armed で渡す。部屋ごとに覚えておく物）

export const RULES_V = 2;
export const TICK_HZ = 60;
export const U = 16; // 1ドット = 16 単位
export const BTN = { L: 1, R: 2, J: 4, D: 8, Q: 16 }; // 左・右・ジャンプ・ダッシュ・あきらめる（その挑戦をやめて、やり直す）
export const PW = 14; // 自分の幅（ドット）
export const PH = 22; // 自分の高さ（ドット）

// 動きの数字（単位は「単位/tick」。16 で割るとドット/tick）
export const C = {
  WALK: 48, // 歩く速さ（3ドット/tick）
  ACC_G: 12, // 地面での加速
  ACC_A: 8, // 空中での加速
  DEC_G: 16, // 地面で、ボタンを離したときの減速
  DEC_A: 3, // 空中で、ボタンを離したときの減速
  GRAV: 7, // 重力
  FALL: 160, // 落ちる速さの上限
  JUMP: 136, // ジャンプの初速
  CUT: 48, // ジャンプボタンを離したとき、上向きの速さをここまで落とす（長押しで高く跳ぶ）
  COYOTE: 5, // 床から出てもジャンプできる猶予（tick）
  BUF: 5, // 着地の少し前に押したジャンプを覚えておく長さ（tick）
  DASH_T: 10, // ダッシュの長さ（tick）
  DASH_V: 104, // ダッシュの速さ（6.5ドット/tick）
  DASH_CD: 24, // ダッシュのあと、次に出せるまで（tick）
  CRUMBLE: 18, // くずれる床: 乗ってから落ちるまで（tick）
  POP: 4, // かくれトゲ: 近づいてから出るまで（tick）
  DROP_G: 10, // 落ちるブロックの重力
  DROP_MAX: 200,
  LIMIT: 1800, // 時間切れ（tick）。ステージの limit で上書きできる
};

const W = PW * U;
const H = PH * U;
const NONE = Object.freeze([]);

// ---- 整数の道具 ----

/** 切り捨ての割り算。a・b は整数、b > 0、a >= 0 で使う。 */
function idiv(a, b) {
  return Math.floor(a / b);
}

function rnd(s) {
  let x = s.rng | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rng = x | 0;
  return x >>> 0;
}

/** 乱数を1つ進めて 0 以上の整数を返す（state.rng を使う）。 */
export function nextRand(state) {
  return rnd(state);
}

// ---- ステージを計算しやすい形にする（結果は覚えておくだけで、state には入れない） ----

const compiled = new WeakMap();

function compile(stage) {
  let c = compiled.get(stage);
  if (c) return c;
  const solids = [];
  const deep = (stage.h + 64) * U;
  for (const g of stage.ground || []) solids.push({ x: g.x * U, y: g.top * U, w: g.w * U, h: deep - g.top * U });
  for (const b of stage.blocks || []) solids.push({ x: b.x * U, y: b.y * U, w: b.w * U, h: b.h * U });
  const spikes = (stage.spikes || []).map((k) => ({ x: (k.x + 2) * U, y: k.y * U, w: (k.w - 4) * U, h: k.h * U }));
  const movers = (stage.movers || []).map((m) => ({
    x: m.x * U,
    y: m.y * U,
    w: m.w * U,
    h: (m.h || 8) * U,
    dx: (m.dx || 0) * U,
    dy: (m.dy || 0) * U,
    period: m.period,
    half: m.period >> 1,
    phase: m.phase,
  }));
  const traps = (stage.traps || []).map((t) => ({
    k: t.k,
    x: t.x * U,
    y: t.y * U,
    w: t.w * U,
    h: t.h * U,
    lead: (t.lead == null ? (t.k === "flee" ? 30 : 24) : t.lead) * U,
  }));
  const flee = traps.find((t) => t.k === "flee");
  c = {
    solids,
    spikes,
    movers,
    traps,
    bottom: (stage.h + 32) * U,
    goal: stage.goal * U,
    goal0: flee ? flee.x : stage.goal * U, // はじめに旗が立っている所（逃げる旗があるときは、にせの場所）
    limit: stage.limit || C.LIMIT,
  };
  compiled.set(stage, c);
  return c;
}

function moverX(m, phase, tick) {
  if (!m.dx) return m.x;
  const t = (tick + phase) % m.period;
  const f = t < m.half ? t : m.period - t;
  return m.x + idiv(m.dx * f, m.half);
}

function moverY(m, phase, tick) {
  if (!m.dy) return m.y;
  const t = (tick + phase) % m.period;
  const f = t < m.half ? t : m.period - t;
  return m.y + idiv(m.dy * f, m.half);
}

/** 動く床 i の、いまの四角（単位）。描く側・AI 用の技の側が使う。 */
export function moverRect(state, i, tick = state.tick) {
  const m = compile(state.stage).movers[i];
  const ph = state.mph[i];
  return { x: moverX(m, ph, tick), y: moverY(m, ph, tick), w: m.w, h: m.h };
}

/** わな i の、いまの四角（単位）と様子。描く側が使う。 */
export function trapRect(state, i) {
  const t = compile(state.stage).traps[i];
  return { k: t.k, x: t.x, y: t.y + state.ty[i], w: t.w, h: t.h, s: state.tr[i] };
}

// ---- はじめの状態 ----

/**
 * 挑戦1回ぶんの、はじめの状態を作る。
 * stage はステージの JSON（rules/stages.json の1つ）。seed は整数。
 */
export function createState(stage, seed, opt) {
  const c = compile(stage);
  const armed = opt && opt.armed ? opt.armed : [];
  const s = {
    v: RULES_V,
    stage, // ステージの JSON そのもの（step は書きかえない）
    seed: seed | 0,
    rng: 0,
    tick: 0,
    status: 0, // 0 = 走っている / 1 = やられた / 2 = ゴール
    cause: "", // やられた理由（pit, spike, pop, drop, crumble, fake, late, time, quit）
    gx: c.goal0, // いまのゴールの x（単位）。逃げる旗があると、途中で変わる
    arm: armed.slice().sort((a, b) => a - b), // 「あとから出るトゲ」のうち、もう出るようになっている物の番号
    p: {
      x: stage.start.x * U - (W >> 1),
      y: (stage.start.y == null ? stage.base : stage.start.y) * U - H,
      vx: 0,
      vy: 0,
      face: 1,
      ground: 1,
      coy: 0,
      buf: 0,
      prev: 0, // 1つ前の tick の input
      dashT: 0,
      dashCd: 0,
      dashOk: 1,
      on: -1, // 乗っている動く床の番号（無ければ -1）
      cr: -1, // 最後に乗ったくずれる床の番号
    },
    mph: [], // 動く床ごとの、時間のずれ（tick）
    tr: [], // わなごとの様子
    ty: [], // 落ちるブロックの、下への動き（単位）
    tv: [], // 落ちるブロックの速さ
  };
  s.rng = (s.seed ^ 0x9e3779b9) | 0 || 1;
  rnd(s);
  rnd(s);
  rnd(s);
  for (const m of c.movers) s.mph.push(m.phase == null || m.phase < 0 ? rnd(s) % m.period : m.phase % m.period);
  for (let i = 0; i < c.traps.length; i++) {
    s.tr.push(c.traps[i].k === "late" && !armed.includes(i) ? -2 : 0); // あとから出るトゲは、まだなら -2（ねむっている）
    s.ty.push(0);
    s.tv.push(0);
  }
  return s;
}

// ---- 1 tick 進める ----

function hit(px, py, r) {
  return px < r.x + r.w && px + W > r.x && py < r.y + r.h && py + H > r.y;
}

/**
 * 1 tick 進める。state を書きかえ、その tick の出来事の並びを返す（無ければ空の並び）。
 * input は BTN のビットを足した整数。
 *
 * 出来事（x・y はドット。x は体の中心、y は足もと）:
 *   {e:'jump', x}                     跳んだ
 *   {e:'dash', x}                     ダッシュした
 *   {e:'land', x, on, i}              着地した。on は 'g' 床 / 'm' 動く床 / 'c' くずれる床。i はその番号
 *   {e:'trap', k, i, x}               わな i が動き出した。k は crumble / fake / pop / drop / ghost / dud / flee / late
 *                                     （late で tr が -2 のときは「ここを通った」の印。次の挑戦から armed に入れる）
 *   {e:'die', cause, x, y, i}         やられた。cause は pit / spike / pop / late / drop / crumble / fake / time / quit（自分であきらめた）
 *   {e:'goal', tick}                  ゴールした
 */
export function step(state, input) {
  if (state.status !== 0) return NONE;
  const s = state;
  const c = compile(s.stage);
  const p = s.p;
  let ev = null;
  input &= 31;
  const t0 = s.tick;
  const t1 = t0 + 1;
  const nS = c.solids.length;
  const cxp = () => (p.x + (W >> 1)) >> 4;

  // 1. わなの時間を進める
  for (let i = 0; i < c.traps.length; i++) {
    const t = c.traps[i];
    const v = s.tr[i];
    if (t.k === "crumble") {
      if (v > 1) s.tr[i] = v - 1;
      else if (v === 1) s.tr[i] = -1;
    } else if (t.k === "pop" || t.k === "late") {
      if (v > 0 && v < 99) s.tr[i] = v >= C.POP ? 99 : v + 1;
    } else if (t.k === "drop") {
      if (v === 1) {
        s.tv[i] = s.tv[i] + C.DROP_G > C.DROP_MAX ? C.DROP_MAX : s.tv[i] + C.DROP_G;
        s.ty[i] += s.tv[i];
        if (t.y + s.ty[i] > c.bottom) s.tr[i] = -1;
      }
    }
  }

  // 2. 動く床に乗っていれば、いっしょに運ばれる
  const feetStart = p.y + H;
  const prevOn = p.on;
  let carry = 0;
  if (prevOn >= 0) {
    const m = c.movers[prevOn];
    const ph = s.mph[prevOn];
    carry = moverX(m, ph, t1) - moverX(m, ph, t0);
    p.x += carry;
    p.y += moverY(m, ph, t1) - moverY(m, ph, t0);
  }

  // 3. 入力から速さを決める
  const dir = input & BTN.R ? (input & BTN.L ? 0 : 1) : input & BTN.L ? -1 : 0;
  const jumpEdge = input & BTN.J && !(p.prev & BTN.J);
  const dashEdge = input & BTN.D && !(p.prev & BTN.D);
  if (p.ground) {
    p.coy = C.COYOTE;
    p.dashOk = 1;
  } else if (p.coy > 0) p.coy--;
  if (p.dashCd > 0) p.dashCd--;
  if (dir) p.face = dir;

  if (dashEdge && p.dashCd === 0 && p.dashOk && p.dashT === 0) {
    p.dashT = C.DASH_T;
    p.dashCd = C.DASH_CD;
    if (!p.ground) p.dashOk = 0;
    (ev || (ev = [])).push({ e: "dash", x: cxp() });
  }

  if (jumpEdge) p.buf = C.BUF;
  let jumped = false;
  if (p.buf > 0) {
    if (p.ground || p.coy > 0) {
      p.vy = -C.JUMP;
      p.ground = 0;
      p.coy = 0;
      p.buf = 0;
      p.on = -1;
      p.dashT = 0;
      jumped = true;
      (ev || (ev = [])).push({ e: "jump", x: cxp() });
    } else p.buf--;
  }

  if (p.dashT > 0) {
    p.dashT--;
    p.vx = p.face * C.DASH_V;
    p.vy = 0;
  } else {
    const max = C.WALK;
    if (dir) {
      const a = p.ground ? C.ACC_G : C.ACC_A;
      const target = dir * max;
      if (p.vx < target) p.vx = p.vx + a > target ? target : p.vx + a;
      else if (p.vx > target) p.vx = p.vx - a < target ? target : p.vx - a;
    } else {
      const d = p.ground ? C.DEC_G : C.DEC_A;
      if (p.vx > 0) p.vx = p.vx - d < 0 ? 0 : p.vx - d;
      else if (p.vx < 0) p.vx = p.vx + d > 0 ? 0 : p.vx + d;
    }
    if (p.vx > max) p.vx = max;
    else if (p.vx < -max) p.vx = -max;
    if (p.vy < -C.CUT && !(input & BTN.J)) p.vy = -C.CUT;
    p.vy += C.GRAV;
    if (p.vy > C.FALL) p.vy = C.FALL;
  }

  // 4. 横に動く → 壁で止まる
  p.x += p.vx;
  const moved = p.vx + carry;
  if (moved !== 0) {
    for (let j = 0; j < nS + c.traps.length; j++) {
      let r;
      if (j < nS) r = c.solids[j];
      else {
        r = c.traps[j - nS];
        if (!(r.k === "crumble" && s.tr[j - nS] >= 0) && r.k !== "ghost") continue;
      }
      if (hit(p.x, p.y, r)) {
        p.x = moved > 0 ? r.x - W : r.x + r.w;
        p.vx = 0;
        if (j >= nS && r.k === "ghost" && s.tr[j - nS] === 0) {
          s.tr[j - nS] = 1;
          (ev || (ev = [])).push({ e: "trap", k: "ghost", i: j - nS, x: cxp() });
        }
      }
    }
  }
  if (p.x < 0) {
    p.x = 0;
    p.vx = 0;
  }

  // 5. 縦に動く → 床・天井で止まる
  const wasGround = p.ground && !jumped;
  const vy = p.vy;
  p.y += vy;
  let ground = 0;
  let on = -1;
  let landOn = "g";
  let landI = -1;
  for (let j = 0; j < nS + c.traps.length; j++) {
    let r;
    if (j < nS) r = c.solids[j];
    else {
      r = c.traps[j - nS];
      if (!(r.k === "crumble" && s.tr[j - nS] >= 0) && r.k !== "ghost") continue;
    }
    if (hit(p.x, p.y, r)) {
      if (j >= nS && r.k === "ghost") {
        // 見えないブロック: ぶつかったら（頭でも足でも）見えるようになる
        if (s.tr[j - nS] === 0) {
          s.tr[j - nS] = 1;
          (ev || (ev = [])).push({ e: "trap", k: "ghost", i: j - nS, x: cxp() });
        }
        if (vy > 0) {
          p.y = r.y - H;
          ground = 1;
          landI = -1;
        } else if (vy < 0) p.y = r.y + r.h;
        p.vy = 0;
        continue;
      }
      if (vy > 0) {
        p.y = r.y - H;
        ground = 1;
        landI = j;
        if (j >= nS) {
          const k = j - nS;
          landOn = "c";
          landI = k;
          p.cr = k;
          if (s.tr[k] === 0) {
            s.tr[k] = C.CRUMBLE;
            (ev || (ev = [])).push({ e: "trap", k: "crumble", i: k, x: cxp() });
          }
        }
      } else if (vy < 0) p.y = r.y + r.h;
      p.vy = 0;
    }
  }
  // 動く床は、上からだけ乗れる
  if (!ground && vy >= 0) {
    for (let i = 0; i < c.movers.length; i++) {
      const m = c.movers[i];
      const ph = s.mph[i];
      const left = moverX(m, ph, t1);
      if (p.x < left + m.w && p.x + W > left) {
        const top = moverY(m, ph, t1);
        const above = prevOn === i ? true : feetStart <= moverY(m, ph, t0);
        if (above && p.y + H >= top) {
          p.y = top - H;
          p.vy = 0;
          ground = 1;
          on = i;
          landOn = "m";
          landI = i;
          break;
        }
      }
    }
  }
  p.ground = ground;
  p.on = on;
  if (ground && !wasGround) (ev || (ev = [])).push({ e: "land", x: cxp(), on: landOn, i: landI });

  // 6. わなが動き出すか
  const cx = p.x + (W >> 1);
  for (let i = 0; i < c.traps.length; i++) {
    const t = c.traps[i];
    if (t.k === "late" && s.tr[i] === -2) {
      // ねむっている「あとから出るトゲ」: 上を通りすぎたら、印を付ける（この挑戦では何も起きない）
      if (cx > t.x + t.w) {
        s.tr[i] = -3;
        (ev || (ev = [])).push({ e: "trap", k: "late", i, x: cxp(), arm: 1 }); // arm: 1 = 「ここを通った」の印（まだ何も起きていない）
      }
      continue;
    }
    if (s.tr[i] !== 0) continue;
    if (t.k === "dud") {
      if (hit(p.x, p.y, t)) {
        s.tr[i] = 1;
        (ev || (ev = [])).push({ e: "trap", k: "dud", i, x: cxp() });
      }
    } else if (t.k === "flee") {
      if (cx >= t.x - t.lead) {
        s.tr[i] = 1;
        s.gx = c.goal;
        (ev || (ev = [])).push({ e: "trap", k: "flee", i, x: cxp(), to: c.goal >> 4 });
      }
    } else if (t.k === "fake") {
      if (hit(p.x, p.y, t)) {
        s.tr[i] = 1;
        (ev || (ev = [])).push({ e: "trap", k: "fake", i, x: cxp() });
      }
    } else if (t.k === "pop" || t.k === "late") {
      if (p.x + W >= t.x - t.lead && p.x <= t.x + t.w && p.y + H >= t.y - 40 * U && p.y <= t.y + t.h) {
        s.tr[i] = 1;
        (ev || (ev = [])).push({ e: "trap", k: t.k, i, x: cxp() });
      }
    } else if (t.k === "drop") {
      if (cx >= t.x - t.lead && cx <= t.x + t.w && p.y >= t.y + t.h) {
        s.tr[i] = 1;
        (ev || (ev = [])).push({ e: "trap", k: "drop", i, x: cxp() });
      }
    }
  }

  // 7. やられたか・ゴールしたか
  let cause = input & BTN.Q ? "quit" : "";
  let ci = -1;
  for (let i = 0; i < c.spikes.length && !cause; i++) {
    if (hit(p.x, p.y, c.spikes[i])) {
      cause = "spike";
      ci = i;
    }
  }
  for (let i = 0; i < c.traps.length && !cause; i++) {
    const t = c.traps[i];
    if ((t.k === "pop" || t.k === "late") && s.tr[i] === 99) {
      if (p.x < t.x + t.w - 2 * U && p.x + W > t.x + 2 * U && p.y < t.y + t.h && p.y + H > t.y) {
        cause = t.k;
        ci = i;
      }
    } else if (t.k === "drop" && s.tr[i] === 1) {
      const y = t.y + s.ty[i];
      if (p.x < t.x + t.w && p.x + W > t.x && p.y < y + t.h && p.y + H > y) {
        cause = "drop";
        ci = i;
      }
    }
  }
  if (!cause && p.y > c.bottom) {
    cause = "pit";
    for (let i = 0; i < c.traps.length; i++) {
      const t = c.traps[i];
      if (t.k === "fake" && s.tr[i] === 1 && cx >= t.x && cx <= t.x + t.w) {
        cause = "fake";
        ci = i;
        break;
      }
    }
    if (cause === "pit" && p.cr >= 0 && s.tr[p.cr] === -1) {
      const t = c.traps[p.cr];
      if (cx >= t.x - 24 * U && cx <= t.x + t.w + 24 * U) {
        cause = "crumble";
        ci = p.cr;
      }
    }
  }
  p.prev = input;
  s.tick = t1;
  if (!cause && cx >= s.gx) {
    s.status = 2;
    (ev || (ev = [])).push({ e: "goal", tick: t1 });
  } else if (!cause && t1 >= c.limit) cause = "time";
  if (cause) {
    s.status = 1;
    s.cause = cause;
    (ev || (ev = [])).push({ e: "die", cause, x: cxp(), y: (p.y + H) >> 4, i: ci });
  }
  return ev || NONE;
}

// ---- 記録と再生 ----

/**
 * 記録した挑戦を、はじめから走らせ直す。
 * inputs は [tick, input, tick, input, …]（入力が変わった tick だけ。tick は小さい順）。
 * ticks は走らせる長さ。やられるかゴールしたら、そこで止まる。
 * onTick(state, events) を渡すと、tick ごとに呼ぶ。opt.armed は createState と同じ（走ったときと同じ物を渡すこと）。
 */
export function replay(stage, seed, inputs, ticks, onTick, opt) {
  const s = createState(stage, seed, opt);
  let k = 0;
  let cur = 0;
  const events = [];
  while (s.tick < ticks && s.status === 0) {
    while (k < inputs.length && inputs[k] <= s.tick) {
      cur = inputs[k + 1] | 0;
      k += 2;
    }
    const ev = step(s, cur);
    if (ev.length) for (const e of ev) events.push({ t: s.tick, ...e });
    if (onTick) onTick(s, ev);
  }
  return { state: s, events };
}

/**
 * 画面なしで、挑戦を1回まるごと速く走らせる（学習や、たくさんの試し用）。
 * decide(state) は、その tick に押すボタン（input のビット）を返す関数。state は読むだけにすること。
 * 返り値: { state, events, inputs, ticks, best }
 *   inputs … [tick, input, …]（変わった所だけ）。seed といっしょに replay に渡せば、同じ走りになる
 *   best   … いちばん右まで進んだ x（ドット、体の中心）
 * opt.maxTicks で途中で打ち切れる。opt.events = false にすると、出来事をためない（もっと速い）。
 * opt.armed は createState と同じ（「あとから出るトゲ」のうち、もう出るようになっている物）。
 * opt.onTick(state, events) を渡すと、tick ごとに呼ぶ。
 */
export function simulate(stage, seed, decide, opt) {
  return simulateFrom(createState(stage, seed, opt), decide, opt);
}

/**
 * 途中の状態から続きを走らせる（立ち止まって考えたあとの続き、など）。state を書きかえる。
 * opt.inputs と opt.last に、そこまでの入力の並びと最後の入力を渡すと、続きを足していく。
 * opt.stop(state) が true を返したら、その tick を進めずに止まる（返り値の stopped が true）。
 * 返り値は simulate と同じ物に、last（最後の入力）と stopped を足した物。
 */
export function simulateFrom(s, decide, opt) {
  const max = (opt && opt.maxTicks) || 1e9;
  const keep = !opt || opt.events !== false;
  const onTick = opt && opt.onTick;
  const stop = opt && opt.stop;
  const inputs = (opt && opt.inputs) || [];
  const events = [];
  let last = (opt && opt.last) || 0;
  let best = s.p.x;
  let stopped = false;
  while (s.status === 0 && s.tick < max) {
    if (stop && stop(s)) {
      stopped = true;
      break;
    }
    const inp = decide(s) & 31;
    if (inp !== last) {
      inputs.push(s.tick, inp);
      last = inp;
    }
    const ev = step(s, inp);
    if (s.p.x > best) best = s.p.x;
    if (ev.length) {
      if (keep) for (const e of ev) events.push({ t: s.tick, ...e });
    }
    if (onTick) onTick(s, ev);
  }
  return { state: s, events, inputs, last, ticks: s.tick, best: (best + (W >> 1)) >> 4, stopped };
}

/** 状態の指紋（32ビットの整数）。別の場所で走らせた結果が同じかどうかを比べる。 */
export function hashState(s) {
  let h = 0x811c9dc5 | 0;
  const add = (n) => {
    n |= 0;
    for (let k = 0; k < 4; k++) {
      h ^= (n >>> (k * 8)) & 0xff;
      h = Math.imul(h, 16777619);
    }
  };
  add(s.v);
  add(s.seed);
  add(s.rng);
  add(s.tick);
  add(s.gx);
  add(s.status);
  for (let i = 0; i < s.cause.length; i++) add(s.cause.charCodeAt(i));
  const p = s.p;
  add(p.x);
  add(p.y);
  add(p.vx);
  add(p.vy);
  add(p.face);
  add(p.ground);
  add(p.coy);
  add(p.buf);
  add(p.prev);
  add(p.dashT);
  add(p.dashCd);
  add(p.dashOk);
  add(p.on);
  add(p.cr);
  for (const a of [s.mph, s.tr, s.ty, s.tv, s.arm]) for (let i = 0; i < a.length; i++) add(a[i]);
  return h >>> 0;
}

/** 途中から見る人に渡す形（ステージの中身を抜いて、名前だけにする）。 */
export function snapshot(s) {
  const o = JSON.parse(JSON.stringify({ ...s, stage: null }));
  o.stageId = s.stage.id;
  delete o.stage;
  return o;
}

/** snapshot で作った物を、ステージの JSON と合わせて state に戻す。 */
export function restore(snap, stage) {
  const o = JSON.parse(JSON.stringify(snap));
  delete o.stageId;
  o.stage = stage;
  return o;
}
