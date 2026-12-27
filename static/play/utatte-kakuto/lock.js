// オンライン対戦の中身（画面にも通信の形にも触らない）。2 人の画面が同じ試合を同時に計算し、送り合うのは「どの操作をしたか」だけ。声は送らない
// 操作は delay コマ遅らせて使う。そのあいだに相手の操作が届くので、止まらずに進む。届かなければ待つ
export const NETV = 4;                                 // 決まり（rules.js）か通信の形を変えたら上げる。ちがう版どうしは、つながせない
const BITS = ["R", "L", "punch", "back", "throw"], GUARD = 32;
export const encode = (ev, guard) => ev.reduce((n, e) => n | (1 << BITS.indexOf(e)), guard ? GUARD : 0);
export const decode = (n) => ({ ev: BITS.filter((_, i) => n & (1 << i)), guard: !!(n & GUARD) });
export const okInput = (n) => Number.isInteger(n) && n >= 0 && n < 64;
/** 往復の時間（ミリ秒）2 人ぶんから、操作を何コマ遅らせるか */
export const delayOf = (a, b) => Math.max(5, Math.min(18, Math.ceil((a / 2 + b / 2) / (1000 / 60)) + 4));
const BATCH = 3;
export class Lock {
  constructor({ seat, delay, send }) { Object.assign(this, { seat, delay, send }); this.t = 0; this.mine = Array(delay).fill(0); this.theirs = Array(delay).fill(0); this.out = []; this.stall = 0; }
  got(f, d) { if (f !== this.theirs.length) return false; this.theirs.push(...d); return true; }     // 抜けや重なりは無いはず（線は順番どおりに届く）
  flush() { if (this.out.length) { this.send({ t: "i", f: this.mine.length - this.out.length, d: this.out }); this.out = []; } }
  get late() { return this.theirs.length - this.t > this.delay + 6; }   // 自分が遅れている（画面を隠していたなど）。早送りで追いつく
  /** 1 コマ進める。相手の操作がまだなら null。返り値は [席 0 の入力, 席 1 の入力] */
  step(ev, guard) {
    if (this.t >= this.theirs.length) { this.stall++; this.flush(); return null; }
    this.stall = 0; const n = encode(ev, guard); this.mine.push(n); this.out.push(n); if (this.out.length >= BATCH) this.flush();
    const a = decode(this.mine[this.t]), b = decode(this.theirs[this.t]); this.t++; return this.seat ? [b, a] : [a, b];
  }
}
/** 2 人の試合が同じかを確かめる数 */
export function mark(g) { let h = g.seed ^ g.t; for (const f of g.p) for (const v of [f.x * 1000, f.hp, f.breath * 100, f.stun, f.act?.t ?? -1]) h = (Math.imul(h, 31) + Math.round(v)) | 0; return h; }
/** 席 1 の人にも、自分が左に見えるように左右を裏返した写し */
export function flip(g) { const m = (f) => ({ ...f, x: 1000 - f.x, dir: -f.dir, slide: -f.slide }); return { ...g, p: [m(g.p[1]), m(g.p[0])], winner: g.winner === 0 || g.winner === 1 ? 1 - g.winner : g.winner }; }
export const flipEv = (e) => ({ ...e, who: e.who === 0 || e.who === 1 ? 1 - e.who : e.who });
