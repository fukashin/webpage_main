// 2 面「ささえる橋」の決まり（画面なしで動く）。床の丸い板に乗っている間だけ、橋が出る。ひとりが乗ってささえ、もうひとりが渡り、向こうの板に乗って、のこった人を渡す。最後の島で、ふたり同時に乗るとクリア
//   番号の計算・AI に分かる範囲・歩き方・言葉の聞きとりは、1 面（core.mjs）と同じ物を使う
import { Duo, quiz, LEVELS } from "./core.js"; import { Daruma, rng, DIRS } from "../daruma/core.js";
export const HALF = 4.2, LAND = 2.7, GAP = 1.8, LANDS = 4, WIDE = 0.62, PLATE = 0.42, GRACE = 1.1, FOLD = 0.6, TOP = 1.6, DEEP = -(TOP - LANDS * LAND - (LANDS - 1) * GAP), MISS = 8;
/** 島 i の、手前のふち・奥のふち */
export const near = (i) => TOP - i * (LAND + GAP), far = (i) => near(i) - LAND;
/** 橋 g をささえるのは、手前の島の人 a → 向こうへ渡った b。順番に入れかわる。3 は、最後の島 */
export const roleOf = (g) => (g >= LANDS - 1 ? { a: null, b: null } : g % 2 ? { a: "ai", b: "me" } : { a: "me", b: "ai" });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), other = (w) => (w === "me" ? "ai" : "me");
export function makeBridge(seed, level = "easy") {
  const R = rng(seed + 900), P = [], bx = []; while (bx.length < LANDS - 1) { const x = (R() * 2 - 1) * 2.9; if (!bx.length || Math.abs(x - bx.at(-1)) > 1.6) bx.push(x); }
  for (let i = 0; i < LANDS; i++) { const L = []; let gap = 1.4; for (let n = 0; L.length < 6; n++) { if (n % 200 === 199) gap *= 0.95; const p = { x: (R() * 2 - 1) * (HALF - 0.5), z: far(i) + 0.55 + R() * (LAND - 1.1), land: i }, ends = [[bx[i], far(i)], [bx[i - 1], near(i)]].filter((e) => e[0] !== undefined); if ((i || Math.hypot(p.x + 0.8, p.z) > 1) && L.every((q) => dist(p, q) > gap) && ends.every(([x]) => Math.abs(p.x - x) > 0.95)) L.push(p); } L.forEach((p, k) => (p.who = k % 2 ? "ai" : "me")); P.push(...L); }
  const no = new Set(); while (no.size < P.length) no.add(10 + Math.floor(R() * 89)); [...no].forEach((n, i) => (P[i].no = n)); const used = new Set(), one = (w, i) => { const L = P.filter((p) => p.who === w && p.land === i && !used.has(p.no)), p = L[Math.floor(R() * L.length)]; used.add(p.no); return p.no; }, order = [];
  for (let g = 0; g < LANDS; g++) { const { a } = roleOf(g); order.push({ me: one("me", a === "ai" ? g + 1 : g), ai: one("ai", a === "me" ? g + 1 : g) }); }
  const v = LEVELS[level]; return { seed, posts: P, by: new Map(P.map((p) => [p.no, p])), bx, order, ask: order.map((o) => ({ me: quiz(o.me, R), ai: quiz(o.ai, R) })), rule: { HALF, DEEP, SENSE: 1.4, NEED: LANDS, TIME: v.TIME, LIFE: v.LIFE } };
}
const ABOUT = `部屋のこと: 深いみぞで 4 つの島に分かれている。床に、番号のついた丸い板がある。赤い板は相棒だけ、青い板はあなただけが乗る。いま言われている番号の板に乗っている間だけ、次の島への橋が出る。降りると、橋は消える。
ひとりが板に乗って橋を出し、もうひとりが渡る。渡った人は、向こうの島の板に乗って橋を出し、のこった人を渡す。橋を 3 つ渡り、最後の島で、ふたり同時に乗るととびらが開く。橋の上にいるときに橋が消えると、落ちてしまう。`;
export class Bridge extends Duo {
  /** 床の板なので、手で押すボタンは無い */ get flat() { return true; }
  get about() { return ABOUT; } get quest() { return "「ささえる橋」に挑戦しています。あなたは青い板をさがして乗る。"; }
  /** この面では言わない、ひとりごと */ get skip() { return /だるま|振り向|止まる|止まら|見つかったら|見つからない|柱|ボタン/; }
  reset() { this.warp = null; this.later = null; this.out = Array(LANDS - 1).fill(0); this.idle = 9; this.on = { me: null, ai: null }; this.at = { me: 0, ai: 0 }; this.top = { me: 0, ai: 0 }; this.dwell = { no: null, t: 0, said: false }; this.both = 0; this.go = 0; super.reset(); this.phase = "free"; this.syl = 0; this.free = true; return this; }
  get role() { return roleOf(this.n); }
  /** その人の板がある島 */ home(w) { return w === this.role.b ? this.n + 1 : this.n; }
  /** いる島。みぞの上は、.5 */
  where(p, slack = 0) { for (let i = 0; i < LANDS; i++) { if (p.z >= far(i) - slack) return i > 0 && p.z > near(i) + slack ? i - 0.5 : i; } return LANDS - 1; }
  get up() { return this.n < LANDS - 1 && (this.done.me || this.done.ai); }
  /** 渡れるか: 手前の島にいて、橋が出きっていて、相手がささえている */
  can(w) { return this.n < LANDS - 1 && this.at[w] === this.n && this.out[this.n] >= 1 && this.done[other(w)]; }
  /** AI が降りると、相棒が渡れなくなる（落ちる）か */ get holding() { return this.done.ai && this.n < LANDS - 1 && !this.done.me; }
  get aim() { return !this.done.ai && this.at.ai === this.home("ai") ? this.ans.ai : null; }
  get may() { return true; } get blocks() { return this.me ? [this.me] : []; }
  resume() { if (this.t >= (this.pause ?? 0)) Daruma.prototype.resume.call(this); }
  touch() { return null; } side(P) { return { at: [P.x, P.z], yaw: 180 }; }
  edge(i = Math.round(this.at.ai)) { return [far(i) + 0.32, near(i) - 0.32]; }
  room(dir) { const [dx, dz] = DIRS[dir], b = this.b, [z0, z1] = this.edge(); return Math.min(dx > 0 ? (HALF - b.x) / dx : dx < 0 ? (b.x + HALF) / -dx : 99, dz < 0 ? (b.z - z0) / -dz : dz > 0 ? (z1 - b.z) / dz : 99); }
  clear(at) { const [x, z] = super.clear(at), [z0, z1] = this.edge(); return [clamp(x, -HALF, HALF), clamp(z, z0, z1)]; }
  rough(x, z, at) { const i = this.where({ z }), me = this.me; if (i % 1 ? Math.abs(x - this.f.bx[Math.floor(i)]) > WIDE - 0.25 : (z < far(i) + 0.15 && i < LANDS - 1 && Math.abs(x - this.f.bx[i]) > WIDE - 0.25) || (z > near(i) - 0.15 && i > 0 && Math.abs(x - this.f.bx[i - 1]) > WIDE - 0.25)) return 1000; const d = me ? Math.hypot(me.x - x, me.z - z) : 9; return me && d < Math.min(0.72, Math.hypot(me.x - at[0], me.z - at[1]) - 0.02) ? 9 + (0.72 - d) * 60 : 0; }
  /** 人が立てる所か */
  walkable(x, z) { const i = this.where({ z }); return Math.abs(x) < HALF + 0.4 && z < TOP - 0.1 && z > -DEEP + 0.3 && (i % 1 ? this.out[Math.floor(i)] > 0.5 && Math.abs(x - this.f.bx[Math.floor(i)]) < WIDE - 0.1 : true); }
  order_(o) {
    if (this.over || !o) return false; if (o.cross) { if (!this.can("ai")) return false; const g = this.n; this.cmd = { at: [this.f.bx[g], near(g + 1) - 0.6], cross: true, text: "橋を渡る" }; this.held = true; this.resume(); return true; }
    if (this.holding || this.cmd?.cross || this.at.ai % 1) return false; if (o.voice && this.at.me !== this.at.ai) return false; if (Number.isInteger(o.to) && this.f.by.get(o.to)?.land !== this.at.ai) return false; return super.order_(o); }
  halt() { if (this.at.ai % 1) return false; this.go = -8; return super.halt(); }
  /** この面ならではの返事: [したこと, 言う言葉]。無ければ null（ふつうの聞きとりへ） */
  own(o) { const k = o.kind, way = ["dir", "here", "more"].includes(k);
    if (k === "cross") return this.order({ cross: true }) || this.cmd?.cross ? ["橋を渡りはじめた", "よし、渡るね！"] : this.holding ? ["板に乗って、橋をささえている", "先に渡って！"] : ["まだ橋が無いので、渡れない", "橋がないと、そっちへ行けないよ！"];
    if (!way) return null; if (this.holding) return ["橋をささえているので、動けない", "いま離れると、橋が消えちゃうよ！"]; if (this.done.ai || this.at.ai === this.home("ai")) return null; if (k === "dir") { this.later = { dir: o.dir, m: o.m }; return ["渡ったあとで、そうする", "渡ったら、そうするね！"]; } return ["まだ橋が無いので、渡れない", "橋がないと、そっちへ行けないよ！"]; }
  /** 次にすることを、人に見せる 1 行 */
  guide() { const { a } = this.role, { me, ai } = this.ans, red = me === null ? "赤の番号" : `赤${me}`, blue = ai === null ? "青の番号" : `青${ai}`; if (!a) return this.done.me ? `そのまま！ ${blue} の場所を教えよう` : this.done.ai ? `${red} に乗れば、とびらが開きます` : `ふたり同時に乗ると、とびらが開きます`; const over = this.at.me > this.n;
    if (a === "me") return this.at.ai <= this.n ? (this.at.ai === this.n && !this.done.me ? `${red} に乗ると、橋が出ます` : "そのまま！ 相棒が渡ります") : this.at.ai % 1 ? "そのまま！ 相棒が渡ります" : this.done.ai ? "橋が出ています。渡ろう！" : `${blue} の場所を教えて、橋を出してもらおう`;
    return over && !(this.at.me % 1) ? (this.done.me ? "そのまま！ 相棒が渡ります" : `${red} に乗って、相棒を渡そう`) : this.done.ai ? "橋が出ています。渡ろう！" : `${blue} の場所を教えて、橋を出してもらおう`; }
  /** 番号を伝える言葉 */
  lines() { const { me, ai } = this.ans, { a } = this.role, blue = this.known.has(ai) ? `青${ai}は、ボクが行くね！` : `青${ai}は、どこにあるかな？`; if (!a) return this.done.ai ? `きみは赤${me}！ きみも乗って！` : `最後は、ふたりで乗ろう！ きみは赤${me}！ ${blue}`; if (a === "me") return this.at.ai > this.n ? blue : this.done.me ? "よし、渡るね！" : `きみは赤${me}！ 踏むと、橋が出るよ！`; return this.at.me > this.n ? `きみは赤${me}！ 踏むと、橋が出るよ！` : this.done.ai ? "いまのうちに渡って！" : `次は、ボクが橋を出すね！ ${blue}`; }
  /** いまの流れ（AI の目線） */
  plan() { const { a } = this.role, n = this.n, { me, ai } = this.ans, red = `赤${me ?? "（計算中）"}`, blue = `青${ai ?? "（計算中）"}`; if (!a) return `最後の島。相棒が${red}、あなたが${blue} に、ふたり同時に乗ると、とびらが開く。先に乗った人は、そのまま待つ`;
    if (a === "me") return this.at.ai <= n ? (this.done.me ? "相棒が橋を出している。いまは、あなたが渡る番" : `相棒が${red} に乗ると橋が出る。出たら、あなたが先に渡る`) : this.done.ai ? "あなたが板に乗って橋を出している。いまは、相棒が渡ってくる番" : `あなたは渡り終えた。次は、あなたが${blue} の板をさがして乗り、橋を出して、相棒を渡す`;
    return this.at.me <= n ? (this.done.ai ? "あなたが板に乗って橋を出している。いまは、相棒が先に渡る番" : `次は、あなたが${blue} の板に乗って橋を出し、相棒を先に渡す`) : this.done.me ? "相棒が橋を出している。いまは、あなたが渡る番" : `相棒は渡り終えた。相棒が${red} に乗ると橋が出て、あなたも渡れる`; }
  /** つないだ AI に伝える、いまの様子 */
  state() { const i = (w) => (this.at[w] % 1 ? "橋の上" : `手前から ${this.at[w] + 1} つめの島`); return [`あなたのいる島: ${i("ai")}。相棒のいる島: ${i("me")}`, `橋: ${this.up ? `出ている（${this.done.ai ? "あなた" : "相棒"}が乗っているから）` : "出ていない"}`, `いまの流れ: ${this.plan()}`, ...(this.holding ? ["あなたは、いま降りてはいけない（橋が消える）"] : [])]; }
  /** 練習用の AI: 場所を知らないときの歩き方 */
  explore(R) { const L = Object.keys(DIRS).filter((d) => this.room(d) > 1.1); return { dir: L[Math.floor(R() * L.length)] ?? "右", m: 2 + R() * 2.5 }; }
  fall(w) { const p = w === "me" ? this.me : this.b, i = clamp(Math.floor(this.at[w]), 0, LANDS - 2), x = this.f.bx[i], z = far(i) + 0.75; this.at[w] = i; if (w === "me") { this.warp = { x, z }; Object.assign(p, { x, z }); } else { this.cmd = null; this.b.put(x, z); } this.life--; this.log.push(w === "me" ? "相棒が落ちた" : "あなたが落ちた"); this.say("fall", { who: w }); if (this.life <= 0) this.end("out"); }
  step(dt, move = 0) {
    if (this.over || !this.me) return; this.t += dt; this.left = Math.max(0, this.left - dt); this.pt += dt; const { me, b, n } = this, last = n === LANDS - 1, g = n, { b: B } = this.role;
    for (const p of this.near()) if (!this.known.has(p.no)) { this.known.set(p.no, p); this.say("found", { no: p.no, hit: p.no === this.aim }); }
    // どこに乗っているか
    const old = { ...this.done }, G = this.goal, on = (p, no, r) => { const q = this.f.by.get(no); return dist(p, q) < r; }; this.done.me = on(me, G.me, PLATE); this.done.ai = on(b, G.ai, 0.36) && b.v < 0.2 && (!this.cmd || this.cmd.to?.no === G.ai); for (const w of ["me", "ai"]) if (this.done[w] !== old[w]) this.say(this.done[w] ? "step" : "off", { who: w, no: G[w] });
    // ちがう赤い板に、しばらく立っていた
    const P = this.f.posts.find((p) => p.who === "me" && dist(p, me) < PLATE * 0.85); if (P?.no !== this.dwell.no) this.dwell = { no: P?.no ?? null, t: 0, said: false }; else if (P && P.no !== G.me && this.ans.me !== null && !this.dwell.said && this.at.me === this.home("me") && move < 1 && (this.dwell.t += dt) > 0.9) { this.dwell.said = true; if (P.no === this.ans.me) { this.hint.me = P.no; this.ans.me = null; } this.wrong("me", P.no); }
    // 橋
    if (!last) { const was = this.out[g]; if (this.up) { this.idle = 0; this.out[g] = Math.min(1, was + dt / 0.7); if (was < 1 && this.out[g] >= 1) this.say("bridge", { g }); } else { this.idle += dt; if (this.idle > GRACE) { this.out[g] = Math.max(0, was - dt / FOLD); if (was >= 0.5 && this.out[g] < 0.5) this.say("gone", { g }); } } }
    for (const [w, p] of [["me", me], ["ai", b]]) { const i = this.where(p, w === "me" ? 0.3 : 0); if (i % 1) { const k = Math.floor(i); if (this.out[k] < 0.45) { this.fall(w); if (this.over) return; continue; } } if (i > this.top[w] && !(i % 1)) { this.top[w] = i; this.say("crossed", { who: w }); } this.at[w] = i; }
    // そろったか
    if (last) { this.both = this.done.me && this.done.ai ? this.both + dt : 0; if (this.both > 0.8) { this.n++; this.best = Math.max(this.best, this.n); this.end("goal"); return; } }
    else if (this.at.me === g + 1 && this.at.ai === g + 1 && this.done[B]) { this.out[g] = 1; this.n++; this.best = Math.max(this.best, this.n); this.log.push(`橋を渡った（${this.n} つめ）`); this.goal = this.f.order[this.n]; this.fresh(); this.idle = 9; this.both = 0; this.say("pair", { n: this.n }); this.say("call", {}); }
    // AI の体
    if (this.cmd) { if (this.cmd.cross && !this.up && !(this.at.ai % 1)) { this.cmd = null; b.stop(); } else { this.resume(); if (Math.hypot(b.x - this.cmd.at[0], b.z - this.cmd.at[1]) < 0.14) { const c = this.cmd; b.stop(); this.cmd = null; this.log.push(c.to ? `${c.to.no} 番に乗った` : c.text + (c.cross ? "" : "歩いた")); if (c.to && c.to.no !== this.goal.ai) { this.hint.ai = c.to.no; this.ans.ai = null; this.wrong("ai", c.to.no); } else if (!c.to && !c.cross) this.say("arrive"); } } }
    else if (this.can("ai")) { if ((this.go += dt) > 0.8 && this.order({ cross: true })) { this.go = 0; this.say("cross"); } } else this.go = Math.min(0, this.go + dt); if (this.later && this.aim !== null && !this.cmd) { if (!this.known.has(this.aim)) this.order(this.later); this.later = null; }
    this.dodge(); if (this.left <= 0) this.end("time");
  }
  end(k) { super.end(k); if (k === "goal") this.log[this.log.length - 1] = "ふたりで乗って、とびらが開いた"; }
}
