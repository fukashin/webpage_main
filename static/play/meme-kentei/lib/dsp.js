// 音の下ごしらえと特徴の取り出し（ブラウザーでも node でも動く。外へは何も送らない）
// すべて 16 kHz・モノラルで扱う。1 コマ = 10 ms（160 サンプル）

export const SR = 16000;
export const HOP = 160;      // 10 ms
const WIN = 400;             // 25 ms（音の大きさ・声色）
const NFFT = 512;
const NMEL = 26;
const NCEP = 13;

// ---- サンプリングの変換（窓つき sinc） ----
export function resample(x, from, to = SR) {
  if (from === to) return Float32Array.from(x);
  const ratio = to / from;
  const n = Math.floor(x.length * ratio);
  const y = new Float32Array(n);
  const cut = Math.min(1, ratio) * 0.95;      // 折り返しを防ぐ
  const half = 12;                             // 片側のタップ（入力側の単位）
  const span = Math.ceil(half / Math.min(1, ratio));
  for (let i = 0; i < n; i++) {
    const t = i / ratio;
    const c = Math.floor(t);
    let s = 0, w = 0;
    for (let k = c - span + 1; k <= c + span; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = (t - k) * cut;
      const sinc = d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d);
      const win = 0.5 + 0.5 * Math.cos(Math.PI * (t - k) / (span + 1));
      const h = sinc * win;
      s += x[k] * h; w += h;
    }
    y[i] = w ? s / w : 0;
  }
  return y;
}

// ---- FFT（基数 2、その場で） ----
const fftCache = new Map();
function fftTables(n) {
  if (fftCache.has(n)) return fftCache.get(n);
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(-2 * Math.PI * i / n); sin[i] = Math.sin(-2 * Math.PI * i / n); }
  const t = { rev, cos, sin };
  fftCache.set(n, t);
  return t;
}
export function fft(re, im) {
  const n = re.length, { rev, cos, sin } = fftTables(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0; j < half; j++) {
        const k = j * step, a = i + j, b = a + half;
        const tr = re[b] * cos[k] - im[b] * sin[k];
        const ti = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}

// ---- メル帯のフィルター ----
let melBank = null;
function mel(f) { return 2595 * Math.log10(1 + f / 700); }
function imel(m) { return 700 * (Math.pow(10, m / 2595) - 1); }
function getMelBank() {
  if (melBank) return melBank;
  const lo = mel(60), hi = mel(7600);
  const pts = [];
  for (let i = 0; i < NMEL + 2; i++) pts.push(Math.floor((NFFT + 1) * imel(lo + (hi - lo) * i / (NMEL + 1)) / SR));
  melBank = [];
  for (let m = 1; m <= NMEL; m++) {
    const w = new Float32Array(NFFT / 2 + 1);
    for (let k = pts[m - 1]; k < pts[m]; k++) w[k] = (k - pts[m - 1]) / Math.max(1, pts[m] - pts[m - 1]);
    for (let k = pts[m]; k <= pts[m + 1]; k++) w[k] = (pts[m + 1] - k) / Math.max(1, pts[m + 1] - pts[m]);
    melBank.push(w);
  }
  return melBank;
}
const hamming = Float32Array.from({ length: WIN }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WIN - 1)));

// ---- 1 コマずつ: 音の大きさ（dB）と MFCC ----
export function frameFeatures(x) {
  const nf = Math.max(1, Math.floor((x.length - WIN) / HOP) + 1);
  const db = new Float32Array(nf);
  const mfcc = [];
  const bank = getMelBank();
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  const logm = new Float64Array(NMEL);
  for (let f = 0; f < nf; f++) {
    const o = f * HOP;
    let e = 0;
    re.fill(0); im.fill(0);
    for (let i = 0; i < WIN; i++) {
      const v = (x[o + i] ?? 0);
      e += v * v;
      // 高い音を少し持ち上げる（プリエンファシス）
      const pv = v - 0.97 * (x[o + i - 1] ?? 0);
      re[i] = pv * hamming[i];
    }
    db[f] = 10 * Math.log10(e / WIN + 1e-10);
    fft(re, im);
    for (let m = 0; m < NMEL; m++) {
      let s = 0;
      const w = bank[m];
      for (let k = 0; k <= NFFT / 2; k++) if (w[k]) s += w[k] * (re[k] * re[k] + im[k] * im[k]);
      logm[m] = Math.log(s + 1e-8);
    }
    // 弱すぎる帯はそろえる（無音に近い帯の雑音で声色が大きくぶれないように。約 40 dB 下まで）
    let lmax = -1e9;
    for (let m = 0; m < NMEL; m++) lmax = Math.max(lmax, logm[m]);
    for (let m = 0; m < NMEL; m++) logm[m] = Math.max(logm[m], lmax - 9.2);
    const c = new Float32Array(NCEP);
    for (let k = 0; k < NCEP; k++) {
      let s = 0;
      for (let m = 0; m < NMEL; m++) s += logm[m] * Math.cos(Math.PI * k * (m + 0.5) / NMEL);
      c[k] = s * Math.sqrt((k === 0 ? 1 : 2) / NMEL);
    }
    mfcc.push(c);
  }
  return { db, mfcc };
}

// ---- 声の高さ（YIN） ----
// 返り値: 1 コマごとの Hz（0 = 声になっていない）と、確からしさ（0〜1）
export function yinPitch(x, nf, { fmin = 60, fmax = 1000, thresh = 0.12 } = {}) {
  const W = 480;                       // 30 ms
  const tmin = Math.floor(SR / fmax), tmax = Math.ceil(SR / fmin);
  const d = new Float64Array(tmax + 2);
  const f0 = new Float32Array(nf), conf = new Float32Array(nf);
  for (let f = 0; f < nf; f++) {
    const o = f * HOP + (WIN - W) / 2;   // 音の大きさのコマと中心をそろえる
    if (o + W + tmax >= x.length) { f0[f] = 0; continue; }
    for (let tau = 1; tau <= tmax; tau++) {
      let s = 0;
      for (let i = 0; i < W; i++) { const v = x[o + i] - x[o + i + tau]; s += v * v; }
      d[tau] = s;
    }
    // 累積平均で正規化
    let run = 0;
    d[0] = 1;
    for (let tau = 1; tau <= tmax; tau++) { run += d[tau]; d[tau] = run > 0 ? d[tau] * tau / run : 1; }
    let best = -1;
    for (let tau = tmin; tau <= tmax; tau++) {
      if (d[tau] < thresh) {
        while (tau + 1 <= tmax && d[tau + 1] < d[tau]) tau++;
        best = tau; break;
      }
    }
    if (best < 0) {
      // しきい値を割らなければ、いちばん低い所（ただし弱い）
      let mv = 1e9;
      for (let tau = tmin; tau <= tmax; tau++) if (d[tau] < mv) { mv = d[tau]; best = tau; }
      if (mv > 0.35) { f0[f] = 0; conf[f] = 0; continue; }
    }
    // 放物線で細かく
    const a = d[best - 1] ?? d[best], b = d[best], c = d[best + 1] ?? d[best];
    const den = a - 2 * b + c;
    const shift = den !== 0 ? 0.5 * (a - c) / den : 0;
    const tau = best + Math.max(-1, Math.min(1, shift));
    f0[f] = SR / tau;
    conf[f] = Math.max(0, Math.min(1, 1 - b));
  }
  return { f0, conf };
}

export function median(arr) {
  if (!arr.length) return 0;
  const s = Array.from(arr).sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = Array.from(arr).sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
}

// ---- 1 本の音を全部しらべる ----
// x: 16 kHz の Float32Array。前後の無音は切り落とす（反応の遅れは採点しない）
// fmax: 声として探す高さの上限（Hz）
export function analyze(raw, { fmax = 1000 } = {}) {
  // 音がファイルのいちばん端から始まっていても、前後に同じだけ余白が残るように、無音を足す（お手本と録音の頭がずれないように）
  const PAD = 6, x = new Float32Array(raw.length + PAD * 2 * HOP); x.set(raw, PAD * HOP);
  const all = frameFeatures(x);
  const peak = Math.max(...all.db);
  const floor = percentile(all.db.length > PAD * 3 ? all.db.slice(PAD, all.db.length - PAD) : all.db, 0.05);   // 足した無音は数えない
  const th = Math.max(peak - 32, Math.min(floor + 8, peak - 15), -62);
  const lo = Math.max(peak - 42, Math.min(floor + 3, peak - 20));
  // 前後の切り落とし（2 コマ続けて越えたら音の始まり）
  let s = 0, e = all.db.length - 1;
  while (s < e - 1 && !(all.db[s] > th && all.db[s + 1] > th)) s++;
  while (e > s + 1 && !(all.db[e] > th && all.db[e - 1] > th)) e--;
  s = Math.max(0, s - 3); e = Math.min(all.db.length - 1, e + 3);
  const n = Math.max(1, e - s + 1);

  const { f0: f0all, conf: confAll } = yinPitch(x, all.db.length, { fmax });
  const db = all.db.slice(s, e + 1);
  const mfcc = all.mfcc.slice(s, e + 1);
  const loud = new Float32Array(n), active = new Uint8Array(n);
  const rough = new Float32Array(n);   // ざらつき（0 = 澄んだ声、1 = 音の高さが無い）
  const f0 = new Float32Array(n), semi = new Float32Array(n), voiced = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    loud[i] = Math.max(0, Math.min(1, (db[i] - lo) / (peak - lo)));
    active[i] = db[i] > th ? 1 : 0;
    const hz = f0all[s + i], cf = confAll[s + i];
    rough[i] = active[i] ? 1 - cf : 0;
    if (active[i] && hz > 0 && cf > 0.6 && db[i] > peak - 32) { f0[i] = hz; voiced[i] = 1; semi[i] = 12 * Math.log2(hz / 110); }
  }
  // 声の高さのならし: 1 つ飛びの点を消し、オクターブの飛びを直し、5 点の中央値でならす
  fixOctaves(semi, voiced);
  const sm = Float32Array.from(semi);
  for (let i = 0; i < n; i++) {
    if (!voiced[i]) continue;
    const w = [];
    for (let k = -2; k <= 2; k++) if (voiced[i + k]) w.push(semi[i + k]);
    sm[i] = median(w);
    if (w.length < 2) voiced[i] = 0;    // ぽつんと 1 点だけの声は捨てる
  }
  const vs = [];
  for (let i = 0; i < n; i++) if (voiced[i]) vs.push(sm[i]);
  const semiMed = median(vs);
  return {
    n, peak, range: peak - lo, dur: n * HOP / SR, startSec: (s - PAD) * HOP / SR, db, loud, active, mfcc, rough,
    semi: sm, voiced, semiMed, voicedRatio: vs.length / n,
    semiRange: vs.length ? percentile(vs, 0.95) - percentile(vs, 0.05) : 0,
  };
}

// 動物の声: 鳥のような高い音（約 4000 Hz まで）も拾う。人の声の高さなら、まちがいの少ないふつうの範囲で見直す
export function analyzeWide(x) {
  const hi = analyze(x, { fmax: 4000 });
  return hi.voicedRatio > 0.05 && 110 * 2 ** (hi.semiMed / 12) > 900 ? hi : analyze(x);
}

function fixOctaves(semi, voiced) {
  const n = semi.length;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      if (!voiced[i]) continue;
      const w = [];
      for (let k = -7; k <= 7; k++) if (k && voiced[i + k]) w.push(semi[i + k]);
      if (w.length < 4) continue;
      const m = median(w);
      const d = semi[i] - m;
      if (d > 9) semi[i] -= 12; else if (d < -9) semi[i] += 12;
    }
  }
}

// ---- DTW（帯の中だけ）。返り値は [[i, j], ...] と、道のりのコストの平均 ----
export function dtw(A, B, dist, bandFrac = 0.45) {
  const n = A.length, m = B.length;
  const band = Math.max(Math.abs(n - m) + 10, Math.ceil(Math.max(n, m) * bandFrac));
  const INF = 1e18;
  const D = new Float64Array((n + 1) * (m + 1)).fill(INF);
  const P = new Uint8Array((n + 1) * (m + 1));   // 1: 斜め 2: 上 3: 左
  const idx = (i, j) => i * (m + 1) + j;
  D[0] = 0;
  for (let i = 1; i <= n; i++) {
    const jc = Math.round(i * m / n);
    const j0 = Math.max(1, jc - band), j1 = Math.min(m, jc + band);
    for (let j = j0; j <= j1; j++) {
      const c = dist(A[i - 1], B[j - 1]);
      const dg = D[idx(i - 1, j - 1)], up = D[idx(i - 1, j)] + 0.02, lf = D[idx(i, j - 1)] + 0.02;
      let best = dg, p = 1;
      if (up < best) { best = up; p = 2; }
      if (lf < best) { best = lf; p = 3; }
      D[idx(i, j)] = best + c; P[idx(i, j)] = p;
    }
  }
  const path = [];
  let i = n, j = m;
  if (D[idx(n, m)] >= INF) {           // 念のため: 帯の外なら斜めに
    for (let k = 0; k < Math.max(n, m); k++) path.push([Math.floor(k * n / Math.max(n, m)), Math.floor(k * m / Math.max(n, m))]);
    return { path, cost: 1 };
  }
  while (i > 0 && j > 0) {
    path.push([i - 1, j - 1]);
    const p = P[idx(i, j)];
    if (p === 1) { i--; j--; } else if (p === 2) i--; else j--;
  }
  path.reverse();
  return { path, cost: D[idx(n, m)] / path.length };
}
