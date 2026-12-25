// 声 → 操作。マイクの音をその場で聞き、「右足・左足・強い声・うしろ跳び・ガード」に変える
// 言葉は聞き取らない。見るのは声の高さと大きさだけ（だから遅れが小さい）。node でも動く。外へは何も送らない

const SR = 16000;
const W = 400;                    // 25 ms
const TMIN = 14, TMAX = 230;      // 約 70〜1140 Hz
const NEED = W + TMAX + 2;        // 1 回の計算に使う長さ（約 40 ms）
const STEP = 160;                 // 10 ms ごとに 1 コマ

function lowpass(fc, sr) {
  const w = 2 * Math.PI * fc / sr, al = Math.sin(w) / (2 * 0.7071), c = Math.cos(w), a0 = 1 + al;
  return { b0: (1 - c) / 2 / a0, b1: (1 - c) / a0, a1: -2 * c / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
function run(f, x) {
  const y = f.b0 * x + f.b1 * f.x1 + f.b0 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
  f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y;
  return y;
}

// 直近の音から声の高さを 1 つ（YIN）。声でなければ 0
const D = new Float64Array(TMAX + 2);
export function pitchOf(x, o) {
  let sum = 0;
  for (let tau = 1; tau <= TMAX + 1; tau++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const v = x[o + i] - x[o + i + tau]; s += v * v; }
    sum += s;
    D[tau] = sum > 0 ? s * tau / sum : 1;
  }
  let best = 0;
  for (let tau = TMIN; tau <= TMAX; tau++) {
    if (D[tau] < 0.18) { while (tau < TMAX && D[tau + 1] < D[tau]) tau++; best = tau; break; }
  }
  if (!best) return 0;
  const a = D[best - 1], b = D[best], c = D[best + 1], den = a - 2 * b + c;
  return SR / (best + (den ? Math.max(-1, Math.min(1, 0.5 * (a - c) / den)) : 0));
}

// マイクのかけら → 10 ms ごとの { t, hz, db }
export class PitchStream {
  constructor(sr) {
    this.sr = sr; this.f1 = lowpass(3500, sr); this.f2 = lowpass(3500, sr);
    this.buf = new Float32Array(NEED + STEP); this.prev = 0; this.pos = 0; this.fill = 0; this.n = 0;
    this.pow = []; this.acc = 0;
  }
  push(chunk) {
    const out = [], inc = this.sr / SR;
    for (let i = 0; i < chunk.length; i++) {
      const raw = chunk[i];
      this.acc += raw * raw; this.cnt = (this.cnt ?? 0) + 1;
      const y = run(this.f2, run(this.f1, raw));
      while (this.pos <= 1) {                       // 前の点と今の点の間を線でつなぎ、16 kHz に落とす
        this.buf[NEED + this.fill++] = this.prev + (y - this.prev) * this.pos;
        this.pos += inc;
        if (this.fill === STEP) {
          this.buf.copyWithin(0, STEP); this.fill = 0; this.n++;
          this.pow.push(this.acc / Math.max(1, this.cnt)); this.acc = 0; this.cnt = 0;
          if (this.pow.length > 2) this.pow.shift();   // 大きさは直近 20 ms
          const p = this.pow.reduce((a, b) => a + b, 0) / this.pow.length;
          const db = 10 * Math.log10(p + 1e-10);
          out.push({ t: this.n * STEP / SR, hz: db > -65 ? pitchOf(this.buf, 0) : 0, db });
        }
      }
      this.pos -= 1; this.prev = y;
    }
    return out;
  }
}

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };

// 音程調整: まわりの音 → 普通の声の「あー」。その高さを真ん中とする
const NEEDS = { quiet: 80, mid: 80 };                          // それぞれに要るコマ数（1 コマ 10 ms）
export const EDGE = 2;                                         // 真ん中から何半音はなれたら、高い声・低い声か
export class Calibrator {
  constructor() { this.stage = "quiet"; this.hz = []; this.db = []; this.base = null; }
  get progress() { return this.stage === "done" ? 1 : Math.min(1, this.db.length / NEEDS[this.stage]); }
  feed(f) {
    if (this.stage === "done") return;
    if (this.stage === "quiet") {
      this.db.push(f.db);
      if (this.db.length >= NEEDS.quiet) { this.floor = med(this.db); this.db = []; this.stage = "mid"; }
      return;
    }
    if (!f.hz || f.db <= Math.max(this.floor + 10, -58)) return;
    this.hz.push(f.hz); this.db.push(f.db);
    if (this.db.length >= NEEDS.mid) { this.base = { hz: med(this.hz), db: med(this.db), floor: this.floor, hi: EDGE, lo: EDGE }; this.stage = "done"; }
  }
}

export const DEFAULTS = { loud: 7 };      // パンチになる声の大きさ（普通の声 + dB）

// { t, hz, db } → 操作。base = { hz 真ん中, hi・lo 高い・低いの境目（半音）, db, floor }
// 返り値: ["R" 右足 | "L" 左足 | "punch" 強い声 | "back"]。ガードは this.guard
export class VoiceCmd {
  constructor(base, opt = {}) { this.base = base; this.opt = { ...DEFAULTS, ...opt }; this.reset(); }
  reset() {
    this.zone = null; this.cand = null; this.candT = 0; this.holdT = 0; this.leftZone = null; this.leftT = 0;
    this.voiced = false; this.silT = -1; this.loud = false; this.quietT = 0; this.guard = false; this.semi = null; this.recent = [];
    this.lastFoot = null;
  }
  get gate() { return Math.max(this.base.floor + 8, this.base.db - 18); }
  get punchDb() { return Math.min(this.base.db + this.opt.loud, -8); }
  zoneOf(s) {
    const { hi, lo } = this.base;                       // 境目でふらつかないよう、出るときは少し甘く
    if (this.zone === "H" && s > hi - 0.7) return "H";
    if (this.zone === "L" && s < 0.7 - lo) return "L";
    return s >= hi ? "H" : s <= -lo ? "L" : "M";
  }
  feed(f) {
    const ev = [], { t, db } = f;
    // ---- 強い声 = パンチ（大きくなった瞬間に出す） ----
    if (!this.loud && db >= this.punchDb) {
      this.loud = true; this.quietT = 0; this.guard = false; ev.push("punch");
    } else if (this.loud) {
      if (db < this.punchDb - 4) { if (!this.quietT) this.quietT = t; if (t - this.quietT >= 0.05) { this.loud = false; this.afterPunch = true; } } else this.quietT = 0;
    }
    const on = db > this.gate && f.hz > 0;
    this.semi = on ? 12 * Math.log2(f.hz / this.base.hz) : null;
    if (!on) {
      this.recent = [];
      if (this.silT < 0) this.silT = t;
      if (t - this.silT >= 0.07) {                       // 70 ms とぎれたら、声が終わったとみなす（子音の短い切れ目は無視）
        this.voiced = false; this.zone = null; this.cand = null; this.guard = false; this.leftZone = null;
        if (!this.loud) this.afterPunch = false;
      }
      return ev;
    }
    this.silT = -1;
    this.recent.push(this.semi); if (this.recent.length > 3) this.recent.shift();
    if (this.recent.length < 2) return ev;
    const s = med(this.recent), z = this.zoneOf(s);
    if (this.loud) { this.zone = z; this.cand = null; this.holdT = t; this.leftZone = null; this.voiced = true; return ev; }
    if (this.afterPunch) {                               // パンチの声の残りでは、足を出さない
      if (!this.voiced || this.zone === null) this.afterPunch = false;
      else { this.afterPunch = false; this.zone = z; this.holdT = t; return ev; }
    }
    if (z !== this.zone) {
      if (z !== this.cand) { this.cand = z; this.candT = t; }
      if (this.zone === "H" || this.zone === "L") { this.leftZone = this.zone; this.leftT = t; this.zone = "M"; this.holdT = t; this.guard = false; if (z === "M") { this.cand = null; } return ev; }
      const need = this.voiced ? 0.02 : 0.045;           // 声の出だしは、強い声かどうかを少しだけ待つ
      if (t - this.candT >= need) {
        const from = this.leftZone, transit = this.candT - this.leftT;
        this.zone = z; this.cand = null; this.holdT = this.candT; this.guard = false;
        if (z === "H" || z === "L") {
          if (this.voiced && from === z) { /* 同じ高さに戻っただけ: 何もしない */ }
          else if (z === "L" && this.voiced && from && transit >= 0.12 && transit <= 0.9) ev.push("back");   // 高→低へすべらせる
          else ev.push(z === "H" ? "R" : "L");
          this.leftZone = null;
        }
        this.voiced = true;
      }
    } else {
      this.cand = null;
      if (t - this.holdT >= 0.38) this.guard = true;     // 同じ高さで伸ばす = ガード
    }
    return ev;
  }
}
