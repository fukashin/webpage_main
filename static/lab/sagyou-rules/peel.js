// 皮むきの「決まり」（第2版: こすってむく）。外のライブラリなし・DOM なし。サーバー（Node）とブラウザの両方が、同じこの1枚を使う。
//
//   const item = makeItem({ kind: "apple", seed: 12345 });        // 実を1つ作る（形・大きさ）
//   const tool = peelerOf({ width: 1, sharp: 1, finish: 1 }, item); // ピーラーの強さ（レベルから）
//   const st = createState(item, tool);
//   step(st, item, enc({ down: 1, u: 0.25, v: 0.5 }));              // 1 tick（1/30 秒）: ピーラーを (u, v) に当てる
//
// 実の表面を、細かいます目（横 96 × 縦 48）に分けて、ます目ごとに「皮の残り」（255 = 全部ある 〜 0 = むけた）を持つ。
// ピーラーを当てて動かすと、通った所の皮が、動いた長さのぶんだけ減る。皮の残りが少しになったら、むき終わり。
//
// 守っている約束:
//   - 1 tick = 1/30 秒の固定。
//   - 入力は tick ごとに整数1つ（enc で作る: 当てているか・表面のどこか）。人も AI も、同じ入力で動く。
//   - 「実の種（seed）＋ 入力が変わった所の並び」で、同じむき方を何度でも再現できる。
//   - 使う計算は、足す・引く・かける・割る・平方根だけ。Math.sin / pow / random / Date は使わない。

export const RULES_V = 2;
export const TPS = 30;
const TAU = 6.283185307179586;
/** 表面のます目の数（横 = 実のまわり、縦 = 上から下） */
export const GW = 96;
export const GH = 48;

// ---- 実の種類 ----
// pts は横顔の線: [半径, 高さ]（センチ）を、上のてっぺんから下のてっぺんまで。これを軸のまわりに回すと実の形になる。
// hard = 皮のかたさ（1 がふつう。大きいほど、何度もこする）/ coin = 1個むいたときのコイン
export const KINDS = {
  apple: { name: "りんご", hard: 1.0, coin: 10, pts: [[0, 3.05], [0.7, 3.32], [1.7, 3.6], [3.0, 3.2], [3.85, 1.6], [4.0, 0], [3.65, -1.7], [2.7, -3.0], [1.5, -3.5], [0.6, -3.38], [0, -3.25]] },
  nashi: { name: "なし", hard: 0.9, coin: 11, pts: [[0, 3.3], [0.8, 3.52], [2.2, 3.62], [3.6, 2.9], [4.4, 1.2], [4.5, -0.3], [4.1, -2.0], [3.0, -3.2], [1.6, -3.7], [0.6, -3.6], [0, -3.5]] },
  kaki: { name: "かき", hard: 1.1, coin: 12, pts: [[0, 2.35], [1.2, 2.62], [2.8, 2.6], [3.7, 1.8], [4.0, 0.3], [3.7, -1.2], [2.8, -2.2], [1.4, -2.7], [0, -2.8]] },
  potato: { name: "じゃがいも", hard: 1.25, coin: 9, pts: [[0, 4.2], [1.2, 4.0], [2.5, 3.2], [3.2, 1.6], [3.4, 0], [3.3, -1.6], [2.7, -3.1], [1.5, -4.0], [0, -4.3]] },
  daikon: { name: "大根", hard: 1.15, coin: 14, pts: [[0, 5.7], [1.6, 5.6], [2.8, 5.1], [3.3, 4.1], [3.4, 1.5], [3.35, -1.5], [3.2, -4.1], [2.7, -5.1], [1.5, -5.6], [0, -5.7]] },
  imo: { name: "さつまいも", hard: 1.2, coin: 13, pts: [[0, 6.0], [0.8, 5.6], [1.9, 4.4], [2.7, 2.4], [3.0, 0.4], [2.8, -2.0], [2.1, -4.0], [1.1, -5.5], [0, -6.1]] },
};
export const KIND_IDS = Object.keys(KINDS);
/** 金の実は、コインが何倍か */
export const GOLD_X = 5;

/** xorshift32。返り値は 0 以上 1 未満。 */
export function rnd(o) {
  let x = o.rng;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  x >>>= 0;
  o.rng = x || 1;
  return o.rng / 4294967296;
}

/** 点を通るなめらかな線（Catmull-Rom）。足し算とかけ算だけ。 */
function smooth(pts, per) {
  const out = [];
  const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

const N = 160; // 横顔の線を、長さで等分した数（見た目と、位置の計算に使う）

/**
 * 実を1つ作る。desc = {kind, seed, gold} だけを人に渡せば、受け取った側で同じ実を作れる。
 */
export function makeItem({ kind, seed, gold = false }) {
  const K = KINDS[kind];
  if (!K) throw new Error("知らない種類: " + kind);
  const o = { rng: (seed >>> 0) || 1 };
  rnd(o);
  const scale = 0.9 + 0.25 * rnd(o); // 大きさ（0.9〜1.15 倍）
  const line = smooth(K.pts, 10).map(([r, y]) => [r * scale, y * scale]);
  const acc = [0];
  for (let i = 1; i < line.length; i++) {
    const dr = line[i][0] - line[i - 1][0], dy = line[i][1] - line[i - 1][1];
    acc.push(acc[i - 1] + Math.sqrt(dr * dr + dy * dy));
  }
  const S = acc[acc.length - 1];
  const rT = new Array(N + 1), yT = new Array(N + 1);
  let j = 0;
  for (let i = 0; i <= N; i++) {
    const s = (S * i) / N;
    while (j < acc.length - 2 && acc[j + 1] < s) j++;
    const k = acc[j + 1] > acc[j] ? (s - acc[j]) / (acc[j + 1] - acc[j]) : 0;
    rT[i] = line[j][0] + (line[j + 1][0] - line[j][0]) * k;
    yT[i] = line[j][1] + (line[j + 1][1] - line[j][1]) * k;
  }
  rT[0] = rT[N] = 0;
  let rMax = 0;
  for (let i = 0; i <= N; i++) if (rT[i] > rMax) rMax = rT[i];
  const item = { kind, seed: seed >>> 0, gold: !!gold, name: K.name, scale, S, N, rT, yT, rMax, top: yT[0], bottom: yT[N], hard: K.hard };
  // ます目の行ごとの、1ますの横幅（センチ）と広さ（平方センチ）
  item.cellH = S / GH;
  item.rowW = new Array(GH);
  item.rowA = new Array(GH);
  let total = 0;
  for (let r = 0; r < GH; r++) {
    const rr = rAt(item, ((r + 0.5) / GH) * S);
    item.rowW[r] = (TAU * rr) / GW;
    item.rowA[r] = item.rowW[r] * item.cellH;
    total += item.rowA[r] * GW;
  }
  item.total = total; // 皮の広さ（平方センチ）
  return item;
}

/** 横顔の線の上の位置 sp（上のてっぺんからの長さ）での、半径と高さ。 */
export function rAt(item, sp) {
  const f = (sp / item.S) * item.N;
  let i = Math.floor(f);
  if (i < 0) i = 0;
  if (i >= item.N) i = item.N - 1;
  const k = Math.max(0, Math.min(1, f - i));
  return item.rT[i] + (item.rT[i + 1] - item.rT[i]) * k;
}
export function yAt(item, sp) {
  const f = (sp / item.S) * item.N;
  let i = Math.floor(f);
  if (i < 0) i = 0;
  if (i >= item.N) i = item.N - 1;
  const k = Math.max(0, Math.min(1, f - i));
  return item.yT[i] + (item.yT[i + 1] - item.yT[i]) * k;
}

// ---- ピーラー（道具）の強さ ----
export const LV_MAX = 10;
/** 刃の幅（センチ）: レベル 1 = 1.4 〜 レベル 10 = 4.1 */
export const bladeWidth = (lv) => Math.round((1.4 + 0.3 * (lv - 1)) * 10) / 10;
/** 切れ味: ひとこすりで皮がどれだけ減るか（1 = ひとこすりで全部）。レベル 1 = 0.5（2 回こする）〜 レベル 6 = 1 */
export const sharpness = (lv) => Math.min(1, 0.5 + 0.1 * (lv - 1));
/** しあげ: 皮の残りがこの割合を切ったら、むき終わりにする（残りは、まとめて落とす）。レベル 1 = 10% 〜 レベル 10 = 23.5% */
export const finishAt = (lv) => 0.1 + 0.015 * (lv - 1);
/** レベル {width, sharp, finish} と実から、その実をむくときのピーラーの強さを出す。 */
export function peelerOf(lv, item) {
  return { R: bladeWidth(lv.width) / 2, power: sharpness(lv.sharp) / (item ? item.hard : 1), finish: finishAt(lv.finish) };
}

/** 入力を整数1つにする。down = ピーラーを当てている / u = 実のまわりの位置（0〜1 で1回り）/ v = 上 0 〜 下 1 */
export function enc({ down = 1, u = 0, v = 0 } = {}) {
  if (!down) return 0;
  let uu = u - Math.floor(u);
  const ui = Math.round(uu * 1024) & 1023;
  const vi = Math.max(0, Math.min(511, Math.round(v * 511)));
  return 1 | (ui << 1) | (vi << 11);
}
export const dec = (x) => ({ down: x & 1, u: ((x >> 1) & 1023) / 1024, v: ((x >> 11) & 511) / 511 });

/** むき始めの状態。 */
export function createState(item, tool) {
  const skin = new Uint8Array(GW * GH);
  skin.fill(255);
  return {
    tick: 0, skin,
    left: item.total, // 皮の残り（平方センチ）
    R: tool.R, power: tool.power, finish: tool.finish,
    down: 0, pu: 0, pv: 0, // ピーラーを当てているか・どこか
    frac: 0,
    moved: 0, // こすった長さ（センチ）
    waste: 0, // そのうち、もう皮の無い所をこすった長さ
    strokes: 0, // 当て直した回数
    gone: 0, // この tick にむけた皮の広さ（見た目の、飛ぶ皮に使う）
    done: false,
  };
}

/** ピーラーを (u, v) に置いて、ds センチぶんこする。 */
function dab(st, item, u, v, ds) {
  u -= Math.floor(u);
  if (v < 0) v = 0;
  else if (v > 1) v = 1;
  const R = st.R;
  // 減らす量（0〜255）: ひとこすり（刃の幅ぶん動く）で power だけ減る。小数は持ちこす
  st.frac += (st.power * 255 * ds) / (2 * R);
  const d = Math.floor(st.frac);
  st.frac -= d;
  const cj = Math.min(GH - 1, Math.floor(v * GH)), ci = Math.min(GW - 1, Math.floor(u * GW));
  st.moved += ds;
  if (st.skin[cj * GW + ci] === 0) st.waste += ds;
  if (d < 1) return;
  const y0 = v * item.S;
  let j0 = Math.floor((y0 - R) / item.cellH), j1 = Math.floor((y0 + R) / item.cellH);
  if (j0 < 0) j0 = 0;
  if (j1 > GH - 1) j1 = GH - 1;
  for (let j = j0; j <= j1; j++) {
    const cy = (j + 0.5) * item.cellH - y0;
    const h2 = R * R - cy * cy;
    if (h2 <= 0) continue;
    let half = Math.sqrt(h2) / item.rowW[j];
    let a, b;
    if (half >= GW / 2) {
      a = 0;
      b = GW - 1;
    } else {
      const c = u * GW - 0.5;
      a = Math.ceil(c - half);
      b = Math.floor(c + half);
    }
    const w = item.rowA[j] / 255, row = j * GW;
    for (let i = a; i <= b; i++) {
      const k = row + (((i % GW) + GW) % GW);
      const s = st.skin[k];
      if (s === 0) continue;
      const take = s < d ? s : d;
      st.skin[k] = s - take;
      st.left -= take * w;
      st.gone += take * w;
    }
  }
}

/** 状態 st を書きかえて 1 tick 進める。その tick の出来事の並びを返す。 */
export function step(st, item, input) {
  const ev = [];
  if (st.done) return ev;
  st.tick++;
  st.gone = 0;
  if (!(input & 1)) {
    st.down = 0;
    return ev;
  }
  const u = ((input >> 1) & 1023) / 1024, v = ((input >> 11) & 511) / 511;
  if (!st.down) {
    // 当てた所を、少しだけこする
    st.strokes++;
    dab(st, item, u, v, 0.25);
  } else {
    // 前の位置から今の位置まで、まっすぐこする
    let du = u - st.pu;
    if (du > 0.5) du -= 1;
    else if (du < -0.5) du += 1;
    const dv = v - st.pv;
    const rm = rAt(item, (st.pv + dv / 2) * item.S);
    const dx = du * TAU * rm, dy = dv * item.S;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 0.0005) {
      const n = Math.min(24, Math.ceil(dist / 0.3));
      const ds = dist / n;
      for (let k = 1; k <= n; k++) dab(st, item, st.pu + (du * k) / n, st.pv + (dv * k) / n, ds);
    }
  }
  st.down = 1;
  st.pu = u;
  st.pv = v;
  if (st.left <= st.finish * item.total) {
    // 残りは、しあげでまとめて落とす
    st.gone += st.left;
    st.left = 0;
    st.skin.fill(0);
    st.done = true;
    ev.push({ e: "done" });
  }
  return ev;
}

/** 状態の指紋（32 ビットの整数）。人の記録を、サーバーが走らせ直して確かめるのに使う。 */
export function hashState(st) {
  let h = 2166136261 >>> 0;
  const put = (n) => {
    h ^= n >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
  };
  put(st.tick);
  put(st.strokes);
  put(Math.round(st.moved * 100));
  put(Math.round(st.waste * 100));
  put(st.done ? 1 : 0);
  return h >>> 0;
}

/**
 * 入力の並び [tick, 入力, tick, 入力, …]（tick の小さい順。その tick から、その入力に変わる）を、最初から走らせ直す。
 */
export function replay(item, tool, inputs, until, onTick) {
  const st = createState(item, tool);
  let k = 0, cur = 0;
  while (!st.done && st.tick < until) {
    while (k < inputs.length && inputs[k] <= st.tick) {
      cur = inputs[k + 1];
      k += 2;
    }
    const ev = step(st, item, cur);
    if (onTick) onTick(st, ev);
  }
  return st;
}

/** むき終わったあとの成績。star = きれいさ（むだなくこすれたか。1〜3）。coin = もらえるコイン。 */
export function summarize(st, item) {
  // むだなくこすったときの長さ: 皮の広さ ÷ 刃の幅 × こする回数
  const passes = Math.ceil(1 / st.power - 1e-9);
  const ideal = (item.total / (2 * st.R)) * passes;
  const ratio = st.moved / ideal;
  const star = ratio <= STAR3 ? 3 : ratio <= STAR2 ? 2 : 1;
  const base = KINDS[item.kind].coin * item.scale * (item.gold ? GOLD_X : 1);
  return {
    star,
    coin: Math.round(base * [1, 1.2, 1.5][star - 1]),
    sec: Math.round((st.tick / TPS) * 10) / 10,
    moved: Math.round(st.moved),
    ratio: Math.round(ratio * 100) / 100, // こすった長さ ÷ むだのない長さ
    waste: st.moved > 0 ? Math.round((100 * st.waste) / st.moved) : 0, // 皮の無い所をこすった割合（%）
    strokes: st.strokes,
  };
}
/** きれいさの星の境目（こすった長さ ÷ むだのない長さ）。tools/tune.mjs で確かめる */
export const STAR3 = 1.45;
export const STAR2 = 2.1;

// ---- 自動の手（AI のむき方。サーバーが先に計算して、画面は同じ入力で再生する） ----
/** 手の速さ（センチ／秒）: たてにこするのは速い。実を回しながらのうずまきは、ゆっくり。 */
export const HAND = { tate: 46, uzu: 27 };
/** こする間隔（刃の幅の何倍ずつ、ずらすか） */
export const PITCH = { close: 0.62, normal: 0.86, wide: 1.12 };
const AUTO_MAX = TPS * 240;

/**
 * 作戦 plan = {pattern: 'tate' たてにこする / 'uzu' うずまき, pitch: 'close' / 'normal' / 'wide'} のとおりに、むき終わるまで手を動かす。
 * 返り値: {st: むき終わった状態, inputs: 入力の並び}
 */
export function autoPeel(item, tool, plan) {
  const st = createState(item, tool);
  const inputs = [];
  let last = -1;
  const put = (down, u, v) => {
    const x = enc({ down, u, v });
    if (x !== last) {
      inputs.push(st.tick, x);
      last = x;
    }
    step(st, item, x);
    return st.done || st.tick >= AUTO_MAX;
  };
  const d = HAND[plan.pattern] / TPS; // 1 tick に動く長さ
  const pitch = 2 * tool.R * PITCH[plan.pitch];
  const S = item.S;
  let u = 0, v = 0;
  // 1. 決めた形で、何回りかする
  outer: for (let round = 0; round < 5; round++) {
    if (plan.pattern === "uzu") {
      // うずまき: 上から下へ（次の回りは下から上へ）、1 回りで pitch ずつずらす
      const dir = round % 2 ? -1 : 1;
      v = dir > 0 ? 0 : 1;
      u += 0.5 * (pitch / (TAU * item.rMax));
      for (;;) {
        const r = Math.max(0.3, rAt(item, v * S));
        let du = d / (TAU * r);
        if (du > 0.07) du = 0.07;
        u += du;
        v += dir * Math.max((pitch / S) * du, 0.0012);
        if (v < 0 || v > 1) break;
        if (put(1, u, v)) break outer;
      }
    } else {
      // たて: 上から下へこすって、横にずらして、下から上へ…
      const n = Math.max(3, Math.ceil((TAU * item.rMax) / pitch));
      for (let c = 0; c < n; c++) {
        u = (c + (round % 2) * 0.5) / n;
        const dir = c % 2 ? -1 : 1;
        v = dir > 0 ? 0.02 : 0.98;
        for (; v >= 0.02 && v <= 0.98; v += (dir * d) / S) if (put(1, u, v)) break outer;
        if (put(0, 0, 0) || put(0, 0, 0)) break outer; // 当て直す
      }
    }
  }
  // 2. 残った所を、1つずつ仕上げる
  while (!st.done && st.tick < AUTO_MAX) {
    let best = -1, bw = 0;
    for (let k = 0; k < GW * GH; k++) {
      const w = st.skin[k] * item.rowA[(k / GW) | 0];
      if (w > bw) {
        bw = w;
        best = k;
      }
    }
    if (best < 0) break;
    const tu = ((best % GW) + 0.5) / GW, tv = (((best / GW) | 0) + 0.5) / GH;
    // そこまで動いて、小さくこする
    for (let k = 0; k < 400; k++) {
      let du = tu - (u - Math.floor(u));
      if (du > 0.5) du -= 1;
      else if (du < -0.5) du += 1;
      const dv = tv - v;
      const r = Math.max(0.3, rAt(item, v * S));
      const dist = Math.sqrt(du * TAU * r * (du * TAU * r) + dv * S * (dv * S));
      if (dist <= d) {
        u = tu;
        v = tv;
        if (put(1, u, v) || put(1, u + 0.6 / (TAU * r), v) || put(1, u, v)) break;
        break;
      }
      u += (du * d) / dist;
      v += (dv * d) / dist;
      if (put(1, u, v)) break;
    }
  }
  if (!st.done) {
    // ここには来ないはず（念のため）: 入力のとおりに走らせ直しても、同じ所で止まる
    st.done = true;
  }
  return { st, inputs };
}
