// 試合の決まり。画面にも音にも触らない（1 秒 60 コマ。同じ入力なら必ず同じ結果 → あとでオンライン対戦につなげる）
// 入力 = { ev: ["R","L","punch","back"], guard: true/false } を 2 人分、毎コマ渡す

export const FPS = 60;
export const STAGE = 1000, GAP = 90;
export const KICK_HOLD = 6, RUN_WAIT = 54;           // キックに要る「あー」の長さ（ガードになってから 0.1 秒）と、歩きが続いているとみなす間（0.9 秒）
export const KICK_WAIT = 130;                       // 次のキックを出せるまで（約 2.2 秒）。その場から遠くへ届くので、くり返すだけでは勝てないように
export const PUNCH_WAIT = 54;                       // 次のパンチを出せるまで（0.9 秒）。キックも同じ間隔を使う
export const MOVES = {
  // パンチは前に出ない。当てると相手が離れるので、続けるには歩く
  punch: { start: 4, active: 4, end: 17, reach: 135, dmg: 7, stun: 15, push: 50, guardDmg: 14 },
  // キックは、少し伸ばしてから（ガードから）の強い声。その場で出て、パンチの届かない遠さから当たる。外すとすきが大きい
  kick: { start: 10, active: 5, end: 28, reach: 250, dmg: 12, stun: 20, push: 80, guardDmg: 36 },
  back: { start: 0, active: 0, end: 20 },
  // 投げは、ガードしている相手をつかむ（ガードでは防げない）。打っている最中の相手はつかめず、出だしでパンチに負ける。外すとすきが大きい
  throw: { start: 8, active: 7, end: 28, reach: 122, dmg: 15, stun: 52, push: 185, guardDmg: 0 },
  // 必殺技（キャラごとに 1 つ）
  charge: { start: 8, active: 5, end: 26, reach: 150, dmg: 14, stun: 28, push: 135, guardDmg: 45 },
  peck: { start: 5, active: 14, end: 24, reach: 125, dmg: 14, stun: 24, push: 135, guardDmg: 30 },
  train: { start: 10, active: 18, end: 26, reach: 110, dmg: 11, stun: 26, push: 135, guardDmg: 40 },
  yodel: { start: 14, active: 6, end: 30, reach: 330, dmg: 14, stun: 26, push: 110, guardDmg: 45 },
  quake: { start: 18, active: 5, end: 30, reach: 420, dmg: 11, stun: 26, push: 60, guardDmg: 40 },
};
// キャラ。rep = 続けて歌ってもよろけない声（3 回で必殺技）。タンは伸ばしてから、プオはうしろ跳びのすぐあと、ヤホは 5 歩歌ってからの強い声
export const CHARS = {
  tan: { name: "タン", hp: 100, step: 42, wait: PUNCH_WAIT, power: 1.08, sp: "charge", spName: "ためパンチ" },
  piko: { name: "ピコ", hp: 100, step: 50, wait: 40, power: 1.1, sp: "peck", spName: "ピコ突進", rep: "R" },
  zun: { name: "ズン", hp: 125, step: 36, wait: 64, power: 1.08, sp: "quake", spName: "地ひびき", rep: "L" },
  puo: { name: "プオ", hp: 100, step: 40, wait: 52, power: 0.95, sp: "train", spName: "発車オーライ" },
  yaho: { name: "ヤホ", hp: 130, step: 36, wait: 62, power: 1.15, sp: "yodel", spName: "山びこヨーデル" },
};
export const THROW_FAR = 190, THROW_BARE = 8;       // これより遠くで出した投げは、ただの右足になる（声をつなげて歩いただけで空振りしないように）。ガードしていない相手には 8 だけ
export const SP_WAIT = 240, SP_REP = 3, SP_HOLD = 40, SP_BACK = 80, SP_RUN = 5;   // 必殺技の間隔（4 秒）、続ける回数、伸ばす長さ（ガードになってから約 0.7 秒）

function fighter(x, dir, ch) {
  return { x, dir, ch, hp: CHARS[ch].hp, max: CHARS[ch].hp, sw: 0, rep: 0, held: 0, heldT: -999, backT: -999, breath: 100, act: null, stun: 0, slide: 0, slideT: 0, guard: false, foot: null, footT: -999, tripped: false, kw: 0, groove: 0, run: 0, wait: 0, steps: 0, why: "" };
}
export function newGame({ seed = 1, seconds = 60, chars = ["tan", "tan"] } = {}) {
  return { t: 0, limit: seconds * FPS, seed: seed >>> 0 || 1, p: [fighter(320, 1, chars[0]), fighter(680, -1, chars[1])], over: false, winner: null };
}
export function rnd(g) { g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0; return g.seed / 4294967296; }

function slide(f, dist, ticks) { f.slide = dist / ticks; f.slideT = ticks; }

// 返り値: 起きたこと（画面と音のため） [{ who, k, ... }]
export function tick(g, inputs) {
  const out = [];
  if (g.over) return out;
  g.t++; const apart = g.p[1].x - g.p[0].x;
  const special = (f, i) => {
    const k = CHARS[f.ch].sp;
    f.act = { k, t: 0, hit: false, foot: f.foot }; f.sw = SP_WAIT; f.rep = 0; f.held = 0; f.foot = null; f.run = 0; f.slideT = 0;
    if (k === "peck") slide(f, 170 * f.dir, 17); else if (k === "charge") slide(f, 60 * f.dir, 10); else if (k === "train") slide(f, 330 * f.dir, 26);
    out.push({ who: i, k: "sp", by: k });
  };
  g.p.forEach((f, i) => {
    const inp = inputs[i] ?? { ev: [], guard: false }, C = CHARS[f.ch];
    if (f.stun > 0) f.stun--; else f.tripped = false;
    if (f.wait > 0) f.wait--;
    if (f.sw > 0) f.sw--;
    if (f.kw > 0) f.kw--;
    if (g.t - f.heldT > 20) f.held = 0;
    if (f.act) { f.act.t++; const m = MOVES[f.act.k]; if (f.act.t >= m.start + m.active + m.end) f.act = null; }
    if (g.t - f.footT > RUN_WAIT) { f.groove = 0; f.run = 0; }                       // 歌がとぎれると、のりが消える
    for (let e of inp.ev) {
      if (e === "throw" && apart > THROW_FAR) { e = "R"; if (!f.act && (f.stun <= 0 || f.tripped)) out.push({ who: i, k: "far" }); }
      const depart = e === "punch" && C.sp === "train" && !f.sw && g.t - f.backT >= 8 && g.t - f.backT < SP_BACK;   // うしろ跳びの途中からでも発車できる
      if (f.tripped && f.stun > 0 && (e === "back" || e === "throw")) f.stun = 0;   // 「低〜〜高」の出だしの低で同じ足になっても、よろけずに技が出る
      if (f.stun > 0 || (f.act && !(depart && f.act.k === "back"))) continue;
      if (e === "R" || e === "L") {
        if (e === f.foot && e === C.rep && g.t - f.footT < 72) { // 得意な声なら、続けてもよろけない。3 回で必殺技
          f.rep++; f.run = 1; f.groove = 0; f.footT = g.t; slide(f, 12 * f.dir, 6);
          out.push({ who: i, k: "step", foot: e, groove: 0, run: 1 });
          if (f.rep >= SP_REP && !f.sw) special(f, i);
        } else if (e === f.foot && g.t - f.footT < 72) {        // 同じ足が続くと、よろける
          f.groove = 0; f.run = 0; f.stun = 18; f.tripped = true; f.foot = null; f.footT = g.t; slide(f, 12 * f.dir, 8);
          out.push({ who: i, k: "trip" });
        } else {
          f.groove = g.t - f.footT < 50 ? Math.min(5, f.groove + 1) : 0;
          f.foot = e; f.footT = g.t; f.steps++; f.run++; f.rep = e === C.rep ? 1 : 0;
          slide(f, C.step * f.dir, 9);
          out.push({ who: i, k: "step", foot: e, groove: f.groove, run: f.run });
        }
      } else if (e === "punch" && C.sp === "charge" && !f.sw && f.held >= SP_HOLD) special(f, i);   // 伸ばしてからの強い声
      else if (depart || (e === "punch" && C.sp === "yodel" && !f.sw && f.run >= SP_RUN)) special(f, i);
      else if (MOVES[e]) {
        const k = e === "punch" && f.held >= KICK_HOLD && !f.kw ? "kick" : e;
        if (k === "punch" || k === "kick") { if (f.wait > 0) { out.push({ who: i, k: "wait" }); continue; } f.wait = C.wait; if (k === "kick") f.kw = KICK_WAIT; }
        f.act = { k, t: 0, hit: false, foot: f.foot }; f.foot = null; f.run = 0; f.held = 0;
        if (k === "back") { slide(f, -130 * f.dir, 14); f.backT = g.t; } else if (k === "throw") slide(f, 72 * f.dir, 8); else f.slideT = 0;
        out.push({ who: i, k });
      }
    }
    // ガード: 声を伸ばしている間。息が切れると、くずれる
    f.guard = !!inp.guard && !f.act && f.stun <= 0 && f.breath > 0;
    if (f.guard) { f.held++; f.heldT = g.t; }
    f.breath = f.guard ? f.breath - 0.45 : Math.min(100, f.breath + 0.3);
    if (f.breath <= 0) { f.breath = 0; f.guard = false; f.stun = 55; out.push({ who: i, k: "break" }); f.breath = 30; }
    if (f.slideT > 0) { f.x += f.slide; f.slideT--; }
  });
  // 近づきすぎ・画面の端
  const [a, b] = g.p;
  const clamp = () => { a.x = Math.max(50, Math.min(STAGE - 50 - GAP, a.x)); b.x = Math.min(STAGE - 50, Math.max(50 + GAP, b.x)); };
  clamp();
  if (b.x - a.x < GAP) { const m = (a.x + b.x) / 2; a.x = m - GAP / 2; b.x = m + GAP / 2; clamp(); if (b.x - a.x < GAP) { if (a.x <= 50) b.x = a.x + GAP; else a.x = b.x - GAP; } }

  // 当たり（同時に当たれば相打ち）
  const dist = b.x - a.x, hits = [];
  g.p.forEach((f, i) => {
    if (!f.act || f.act.hit || f.act.k === "back") return;
    const m = MOVES[f.act.k];
    if (f.act.t < m.start || f.act.t >= m.start + m.active || dist > m.reach) return;
    const o = g.p[1 - i];
    if (o.act?.k === "back" && o.act.t < 12) return;            // 跳びはじめは当たらない
    if (f.act.k === "throw" && (o.stun > 0 || (o.act && o.act.k !== "throw" && o.act.k !== "back" && o.act.t < MOVES[o.act.k].start + MOVES[o.act.k].active))) return;   // よろけている人・打っている人は、つかめない
    hits.push({ i, m, k: f.act.k, guarded: o.guard, groove: f.groove }); f.act.hit = true;
  });
  if (hits.length === 2 && hits.every((h) => h.k === "throw")) {   // 2 人ともつかんだら、ふりほどいて離れる
    for (const f of g.p) { f.act = null; f.stun = 14; slide(f, -60 * f.dir, 10); } hits.length = 0; out.push({ who: 0, k: "clash" });
  }
  for (const h of hits) {
    const f = g.p[h.i], o = g.p[1 - h.i];
    if (h.guarded && h.k !== "throw") {
      o.breath = Math.max(0, o.breath - h.m.guardDmg); slide(o, -h.m.push * 0.5 * o.dir, 8); slide(f, -26 * f.dir, 8);
      out.push({ who: h.i, k: "blocked", by: h.k });
      if (o.breath <= 0) { o.stun = 55; o.guard = false; o.breath = 30; out.push({ who: 1 - h.i, k: "break" }); }
    } else {
      const held = h.guarded || g.t - o.heldT < 20, dmg = Math.round((h.k === "throw" && !held ? THROW_BARE : h.m.dmg) * CHARS[f.ch].power) + h.groove;
      o.hp = Math.max(0, o.hp - dmg); o.act = null; o.stun = h.m.stun; o.tripped = false; o.groove = 0; o.run = 0; o.rep = 0; o.held = 0; o.foot = null;
      const room = o.dir > 0 ? o.x - 50 : STAGE - 50 - o.x, moved = Math.min(room, h.m.push);
      slide(o, -moved * o.dir, h.k === "throw" ? 28 : 10); o.guard = false;
      if (h.m.push - moved > 1) slide(f, -(h.m.push - moved) * f.dir, 10);   // 相手が端なら、残りは自分が下がる
      out.push({ who: h.i, k: "hit", by: h.k, dmg, held });
    }
  }
  if (a.hp <= 0 || b.hp <= 0 || g.t >= g.limit) {
    g.over = true; const ra = a.hp / a.max, rb = b.hp / b.max;
    g.winner = ra === rb ? -1 : ra > rb ? 0 : 1;
    out.push({ who: g.winner, k: "over" });
  }
  return out;
}

// ---- 相手のプログラム（人と同じ操作だけを使う） ----
export const LEVELS = {
  easy: { name: "よわい", stepGap: 34, think: 34, react: 0.2, delay: 18, punch: 0.4, kick: 0.2, thr: 0.15 },
  normal: { name: "ふつう", stepGap: 26, think: 24, react: 0.42, delay: 14, punch: 0.52, kick: 0.4, thr: 0.4 },
  hard: { name: "つよい", stepGap: 19, think: 15, react: 0.68, delay: 10, punch: 0.62, kick: 0.6, thr: 0.65 },
};
// 勝ち抜き: 1 人倒すごとに相手が強くなり、体力は少しだけもどる。n = もう倒した数
export const HEAL = 0.35;
const FIRST = { stepGap: 48, think: 62, react: 0.05, delay: 24, punch: 0.22, kick: 0.05, thr: 0 };   // 1 人目。はじめての人でも、まず 1 人は倒せるように
export function levelAt(n) {
  const { easy: a, normal: b, hard: c } = LEVELS, [p, q, k] = n < 3 ? [FIRST, a, n / 3] : n < 6 ? [a, b, (n - 3) / 3] : [b, c, Math.min(1.25, (n - 6) / 4)], o = { name: `${n + 1} 人目` };   // 4 人目 = よわい、7 人目 = ふつう、11 人目 = つよい。そのあとも少しだけ上がる
  for (const key of Object.keys(a)) if (key !== "name") o[key] = p[key] + (q[key] - p[key]) * k; for (const key of ["stepGap", "think", "delay"]) o[key] = Math.round(o[key]);
  return o;
}
export class Cpu {
  constructor(who, level = "easy") { this.who = who; this.lv = typeof level === "string" ? LEVELS[level] : level; this.next = 40; this.foot = "L"; this.guardTill = 0; this.seen = null; this.plan = null; this.q = []; this.gt = 0; }
  input(g) {
    const me = g.p[this.who], you = g.p[1 - this.who], L = this.lv, ev = [];
    const dist = Math.abs(you.x - me.x);
    // 相手の技を見てから、少し遅れて反応する
    if (you.act && you.act !== this.seen) {
      this.seen = you.act;
      if (you.act.k !== "back" && dist < MOVES[you.act.k].reach + 30 && rnd(g) < L.react) this.plan = { at: g.t + L.delay, k: rnd(g) < 0.8 ? "guard" : "back" };
    }
    this.gt = you.guard ? this.gt + 1 : 0;                         // 相手がガードを続けているコマ数
    if (me.stun > 0) this.q = [];                                 // 当てられたら、歌いかけの必殺技は消える
    if (this.q.length) {
      if (g.t >= this.q[0].at) ev.push(this.q.shift().ev);
    } else if (this.plan && g.t >= this.plan.at) {
      if (this.plan.k === "guard") this.guardTill = g.t + 30; else ev.push("back");
      this.plan = null; this.next = g.t + L.think;
    } else if (g.t >= this.next && g.t >= this.guardTill) {
      const C = CHARS[me.ch], range = { charge: 180, peck: 270, quake: 400, train: 260, yodel: 330 }[C.sp];
      if (this.gt > L.delay && !me.act && dist <= 200 && rnd(g) < L.thr) {   // ガードを固めている相手には、近づいて投げる
        if (dist <= MOVES.throw.reach + 45) { ev.push("throw"); this.next = g.t + 44 + L.think; } else { this.foot = this.foot === "L" ? "R" : "L"; ev.push(this.foot); this.next = g.t + L.stepGap; }
      } else if (!me.sw && !me.act && dist <= range && rnd(g) < L.kick * 0.3) {
        if (C.rep) { this.q = [0, 1, 2].map((n) => ({ at: g.t + n * 17, ev: C.rep })); this.foot = C.rep; if (me.foot === C.rep) this.q.pop(); }
        else if (C.sp === "train") this.q = [{ at: g.t, ev: "back" }, { at: g.t + 26, ev: "punch" }];
        else if (C.sp === "yodel") { const go = g.t - me.footT < RUN_WAIT ? me.run : 0; this.q = []; for (let n = go; n < SP_RUN; n++) { this.foot = this.foot === "L" ? "R" : "L"; this.q.push({ at: g.t + (n - go) * 15, ev: this.foot }); } this.q.push({ at: g.t + (SP_RUN - Math.min(go, SP_RUN)) * 15 + 4, ev: "punch" }); }
        else { this.guardTill = g.t + SP_HOLD + 6; this.q = [{ at: this.guardTill, ev: "punch" }]; }
        this.next = g.t + 80;
      } else if (!me.wait && !me.kw && !me.act && dist > MOVES.punch.reach - 6 && dist <= MOVES.kick.reach - 8 && rnd(g) < L.kick * 0.5) {
        this.guardTill = g.t + 16; this.q = [{ at: this.guardTill, ev: "punch" }]; this.next = g.t + 56 + L.think;   // 少し伸ばしてからの強い声 = キック
      } else if (dist > MOVES.punch.reach - 6) {
        this.foot = this.foot === "L" ? "R" : "L"; ev.push(this.foot);
        this.next = g.t + L.stepGap + Math.floor(rnd(g) * 8);
        if (rnd(g) < 0.12) this.next += 25;
      } else {
        const r = rnd(g);
        if (r < L.punch) { if (!me.wait) ev.push("punch"); }
        else if (r < L.punch + 0.14) ev.push("back");
        else if (r < L.punch + 0.34) this.guardTill = g.t + 24 + Math.floor(rnd(g) * 40);   // 長めに固めることもある（投げどき）
        else if (r > 1 - L.thr * 0.12) ev.push("throw");
        this.next = g.t + L.think + Math.floor(rnd(g) * L.think);
      }
    }
    return { ev, guard: g.t < this.guardTill };
  }
}
