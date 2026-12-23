// だるまさんがころんだ（声かけ・ふたり用で共通）の決まり（画面なしで動く。時間は止まらない）。AI は「どっちへ・どこまで・どこで止まるか」だけを決める。場所と速さは、体（mover）とここが決める
//   AI に渡すのは view()（近くの番号だけ）、人には全部見える
export const SONG = [..."だるまさんがころんだ"], HALF = 6, DEEP = 14, SENSE = 1.8, NEED = 7, LIFE = 3, TIME = 150, POSTS = 32, SPEED = 1.35;
/** 方角: 奥 = だるまの方（-z）、右 = +x。見ている人の言い方に合わせる */
export const DIRS = { 奥: [0, -1], 右奥: [0.7, -0.7], 右: [1, 0], 右手前: [0.7, 0.7], 手前: [0, 1], 左手前: [-0.7, 0.7], 左: [-1, 0], 左奥: [-0.7, -0.7] };
export const STOPS = { 早め: 6, ふつう: 8, ぎりぎり: 10 };
export const rng = (s) => { s = (s * 7919 + 13) % 2147483647 || 1; for (let i = 0; i < 5; i++) s = (s * 48271) % 2147483647; return () => ((s = (s * 48271) % 2147483647) / 2147483647); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const dirOf = (dx, dz) => ["奥", "右奥", "右", "右手前", "手前", "左手前", "左", "左奥"][(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
/** 場所の決まり: 番号の柱 22 本と、呼ばれる順。seed が同じなら、いつも同じ */
export function makeField(seed) {
  const R = rng(seed), P = []; let gap = 1.75; for (let n = 0; P.length < POSTS; n++) { if (n % 400 === 399) gap *= 0.94; const p = { x: (R() * 2 - 1) * (HALF - 0.5), z: -1.6 - R() * (DEEP - 2.4) }; if (P.every((q) => dist(p, q) > gap)) P.push(p); }
  const no = Array.from({ length: POSTS }, (_, i) => i + 1); for (let i = no.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [no[i], no[j]] = [no[j], no[i]]; } P.forEach((p, i) => (p.no = no[i])); const by = new Map(P.map((p) => [p.no, p])), order = []; let at = { x: 0, z: 0 };
  while (order.length < NEED) { const c = P[Math.floor(R() * P.length)]; if (order.includes(c.no) || dist(c, at) < 3 || dist(c, at) > 8.5) continue; order.push(c.no); at = c; } return { seed, posts: P, by, order };
}
/** 画面なしの体（確かめ用）。画面では、3D の体が同じ形（x・z・v・go・stop）を持つ */
export const simBody = () => ({ x: 0, z: 0, v: 0, way: [], speed: SPEED, go(way) { this.way = way.map((p) => [...p]); this.turn = 0.45; }, stop() { this.way = []; }, get faced() { return !(this.turned > 0); }, get idle() { return !this.way.length && this.v < 0.05; }, put(x, z) { this.x = x; this.z = z; this.v = 0; this.way = []; },
  tick(dt) { const w = this.way[0]; if (w && this.turn > 0) this.turn -= dt; else if (w) { const d = Math.hypot(w[0] - this.x, w[1] - this.z); if (d < 0.08) { this.way.shift(); if (!this.way.length) { this.v = 0; this.turned = 0.5; } } else { this.v = Math.min(this.speed, this.v + 2.4 * dt); const k = Math.min(1, (this.v * dt) / d); this.x += (w[0] - this.x) * k; this.z += (w[1] - this.z) * k; this.u = [(w[0] - this.x) / d, (w[1] - this.z) / d]; } } else if (this.turned > 0) this.turned -= dt; else if (this.v > 0) { this.v = Math.max(0, this.v - 3.4 * dt); if (this.u) { this.x += this.u[0] * this.v * dt; this.z += this.u[1] * this.v * dt; } } } });
/** 柱の前に立つ所。yaw: 体の向き（度。180 = 奥を向く） */
export const spot = (p, yaw = 180) => { const a = yaw * Math.PI / 180, x = Math.sin(a), z = Math.cos(a); return [p.x - x * 0.5 + z * 0.22, p.z - z * 0.5 - x * 0.22]; };
export class Daruma {
  constructor(field, body, rand = Math.random) { this.f = field; /** 広さ・本数・時間など。ふたり用（duo）は、ちがう数を渡す */ this.R = { HALF, DEEP, SENSE, NEED, LIFE, TIME, ...field.rule }; this.b = body; this.rand = rand; this.tries = 0; this.best = 0; this.known = new Map(); this.reset(); }
  reset() { this.tries++; Object.assign(this, { t: 0, left: this.R.TIME, life: this.R.LIFE, n: 0, over: null, phase: "call", pt: -1.2, len: 3.4, pow: 1, syl: 0, look: 1.4, caught: false, cmd: null, stopAt: 8, held: false, press: 0, log: [], goal: this.f.order[0], ev: [] }); this.b.put(0, 0); return this; }
  /** AI が押しに行く番号 */
  get aim() { return this.goal; }
  say(type, o = {}) { this.ev.push({ type, ...o }); }
  /** いま足もとで分かる番号・前に近くを通って覚えた番号 */
  near() { return this.f.posts.filter((p) => dist(p, this.b) < this.R.SENSE); }
  rel(p) { const dx = p.x - this.b.x, dz = p.z - this.b.z; return { no: p.no, dir: dirOf(dx, dz), m: Math.round(Math.hypot(dx, dz) * 2) / 2 }; }
  view() { const near = this.near().map((p) => this.rel(p)).sort((a, b) => a.m - b.m), nn = new Set(near.map((p) => p.no)); return { call: this.aim, near, known: [...this.known.values()].filter((p) => !nn.has(p.no)).map((p) => this.rel(p)).sort((a, b) => a.m - b.m), at: { deep: Math.round(-this.b.z), side: Math.round(this.b.x) }, song: this.phase === "call" ? this.syl : null, watched: this.phase !== "call" && this.phase !== "back", pressed: this.n, need: this.R.NEED, life: this.life, left: Math.ceil(this.left), over: this.over, moving: !!this.cmd, last: this.log.at(-1) ?? null }; }
  /** その方角へ、あとどれだけ歩けるか（m） */
  room(dir) { const [dx, dz] = DIRS[dir], b = this.b; return Math.min(dx > 0 ? (this.R.HALF - b.x) / dx : dx < 0 ? (b.x + this.R.HALF) / -dx : 99, dz < 0 ? (b.z + this.R.DEEP - 0.6) / -dz : dz > 0 ? (0.4 - b.z) / dz : 99); }
  /** AI の指示。{ to: 番号 }（近く・覚えている番号だけ）か { dir, m }、それに stop（どこまで歌を聞いて止まるか）。座標は受けない */
  order(o) {
    if (this.over || this.press || !o || typeof o !== "object") return false; this.stopAt = STOPS[o.stop] ?? this.stopAt; const to = Number(o.to), P = Number.isInteger(to) && to > 0 ? (this.known.get(to) ?? this.near().find((p) => p.no === to)) : null;
    if (P) this.cmd = { to: P, ...this.side(P), text: `${P.no} 番へ` }; else if (Object.hasOwn(DIRS, o.dir)) { const m = Math.min(clamp(Number(o.m) || 2, 1, 8), Math.max(0, this.room(o.dir))), [dx, dz] = DIRS[o.dir]; if (m < 0.4) return false; this.cmd = { at: this.clear([clamp(this.b.x + dx * m, -this.R.HALF, this.R.HALF), clamp(this.b.z + dz * m, -this.R.DEEP + 0.6, 0.4)]), text: `${o.dir}へ ${Math.round(m)} 歩` }; } else return false;
    this.held = true; this.resume(); return true;
  }
  /** 柱の、どちら側に立って押すか */
  side(P) { return { at: spot(P), yaw: 180 }; }
  /** 歩いてよい時か */
  get may() { return this.phase === "call" && this.pt >= 0 && this.syl < this.stopAt; }
  resume() { if (this.cmd && !this.press && this.may) { if (this.held) { this.held = false; this.b.go(this.path(this.cmd.at, this.cmd.to), this.cmd.yaw); } } else if (this.cmd) { if (!this.held) { this.held = true; this.b.stop(); } } }
  /** 行き先が柱に近すぎるときは、柱から離す */
  get blocks() { return this.f.posts; }
  clear([x, z]) { for (const p of this.blocks) { const d = Math.hypot(x - p.x, z - p.z); if (d < 0.62) { const k = d > 0.01 ? 0.62 / d : 0; x = p.x + (k ? (x - p.x) * k : 0); z = p.z + (k ? (z - p.z) * k : 0.62); } } return [x, z]; }
  /** 柱をよける道 */
  path(at, skip) { let L = [[this.b.x, this.b.z], at]; for (let n = 0; n < 6; n++) { let hit = false; for (let i = 0; i < L.length - 1 && !hit; i++) { const [a, b] = [L[i], L[i + 1]], dx = b[0] - a[0], dz = b[1] - a[1], q = dx * dx + dz * dz; if (q < 0.04) continue; for (const p of this.blocks) { const k = clamp(((p.x - a[0]) * dx + (p.z - a[1]) * dz) / q, 0, 1), cx = a[0] + dx * k, cz = a[1] + dz * k, d = Math.hypot(cx - p.x, cz - p.z); if (d > 0.54 || k < 0.02 || (k > 0.98 && p === skip)) continue; const l = Math.sqrt(q), s = Math.sign((p.x - a[0]) * dz - (p.z - a[1]) * dx) || 1; L.splice(i + 1, 0, [p.x - (dz / l) * s * 0.78, p.z + (dx / l) * s * 0.78]); hit = true; break; } } if (!hit) break; } return L.slice(1); }
  step(dt) {
    if (this.over) return; this.t += dt; this.left = Math.max(0, this.left - dt); this.pt += dt; const b = this.b;
    if (this.phase === "call") { const s = this.sung(); if (s > this.syl) { this.syl = s; this.say("syl", { s }); } if (this.pt >= this.len) { this.phase = "turn"; this.pt = 0; this.say("turn"); } }
    else if (this.phase === "turn") { if (this.pt >= 0.28) { this.phase = "look"; this.pt = 0; this.caught = false; } }
    else if (this.phase === "look") { if (!this.caught && this.pt > 0.12 && b.v > 0.16) { this.caught = true; this.life--; this.log.push("動いているのを見つかった"); this.say("caught"); if (this.life <= 0) { this.end("out"); return; } } if (this.pt >= this.look) { this.phase = "back"; this.pt = 0; this.say("back"); } }
    else if (this.pt >= 0.35) { Object.assign(this, { phase: "call", pt: 0, syl: 0 }, this.tempo(this.rand)); this.resume(); }
    for (const p of this.near()) if (!this.known.has(p.no)) { this.known.set(p.no, p); this.say("found", { no: p.no, hit: p.no === this.aim }); }
    if (this.press) { this.press -= dt; if (this.press <= 0) { this.press = 0; this.pressed(this.pushing); } }
    else if (this.cmd) { this.resume(); const P0 = this.cmd.to, push = P0 && P0.no === this.aim; if (this.phase !== "look" && (!push || (this.phase === "call" && this.syl < 9)) && Math.hypot(b.x - this.cmd.at[0], b.z - this.cmd.at[1]) < 0.14 && (!push || (b.v < 0.12 && (b.faced ?? true)))) { const P = this.cmd.to; b.stop(); this.cmdText = this.cmd.text; this.cmd = null; if (P && P.no === this.aim) { this.pushing = P; this.press = 0.75; this.say("press", { p: P }); } else { this.log.push(P ? `${P.no} 番の前に着いた` : this.cmdText + "歩いた"); this.say("arrive"); } } }
    if (this.left <= 0) this.end("time");
  }
  /** 歌を、何音まで言い終わったか */
  sung() { return this.pt < 0 ? 0 : Math.min(10, Math.floor(10 * Math.pow(Math.min(1, this.pt / this.len), this.pow) + 1e-6)); }
  /** 次の歌: 長さ・速さの変わり方・見ている長さ */
  tempo(R) { const r = R(); return { len: r < 0.18 ? 1.5 + R() * 0.4 : 2.2 + R() * 2, pow: [1, 1, 1.7, 0.65][Math.floor(R() * 4)], look: 1 + R() * 1.1 }; }
  /** 押し終わった */
  pressed() { this.next(); }
  next() { this.n++; this.best = Math.max(this.best, this.n); this.log.push(`${this.goal} 番を押した`); if (this.n >= this.R.NEED) { this.end("goal"); return; } this.goal = this.f.order[this.n]; this.say("call", { no: this.goal }); }
  end(k) { this.over = k; this.b.stop(); this.cmd = null; this.log.push({ goal: "ぜんぶ押した", out: `${this.R.LIFE} 回見つかった`, time: "時間ぎれ" }[k]); this.say("over", { k }); }
}
