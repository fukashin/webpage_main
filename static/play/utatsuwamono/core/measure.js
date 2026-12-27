// 歌を測る（ブラウザーでも node でも動く。外へは何も送らない）。AI は使わない
import { SR, HOP, frameFeatures, fft, median, percentile } from "../lib/dsp.js?v=6d0d4f3a";
import { AXES, TAKE } from "./config.js?v=6d0d4f3a";
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), DT = HOP / SR;

/** x: 録音, sr: その速さ → 測った結果 */
export function measure(x0, sr) {
  const x = resample(x0, sr, SR), { db, mfcc } = frameFeatures(x), n = db.length, sec = x.length / SR;
  const peak = percentile(db, 0.98), floor = percentile(db, 0.05);
  const th = Math.max(-58, Math.min(Math.max(floor + 9, peak - 34), peak - 14)), on = new Uint8Array(n);
  for (let i = 0; i < n; i++) on[i] = db[i] > th ? 1 : 0;
  fill(on, 1, 5, 0); fill(on, 0, 8, 1);                             // ぽつんとした物を消し、短い切れ目をつなぐ
  const semi = pitch(resample(x, SR, SR / 2), n, on); octaves(semi);
  const voiced = [...semi].filter((v) => !Number.isNaN(v)), voice = voiced.length * DT, act = count(on) * DT;
  const notes = findNotes(vowelDb(x, n), mfcc, on, semi, db), phrases = runs(on, 1).filter(([a, b]) => b - a >= 12).map(([a, b]) => ({ s: a * DT, e: b * DT }));
  // 休み 0.35 秒より短い切れ目は、同じひと息
  for (let i = phrases.length - 1; i > 0; i--) if (phrases[i].s - phrases[i - 1].e < 0.35) { phrases[i - 1].e = phrases[i].e; phrases.splice(i, 1); }
  const beat = findBeat(notes), sing = phrases.reduce((s, p) => s + p.e - p.s, 0);
  const sm = smooth(db, 9), loudOn = [...sm].filter((_, i) => on[i]);
  const raw = {
    tempo: sing > 0 ? notes.length / sing : 0, rhythm: beat.fit,
    dyn: loudOn.length ? percentile(loudOn, 0.93) - percentile(loudOn, 0.12) : 0,
    range: voiced.length ? percentile(voiced, 0.95) - percentile(voiced, 0.05) : 0,
    bright: brightness(x, on, semi),
  };
  const axes = {}; for (const [k, c] of Object.entries(AXES)) axes[k] = +clamp((raw[k] - c.mid) / c.half, -1, 1).toFixed(3);
  const len = notes.map((q) => q.e - q.t);
  return {
    sec, ok: voice >= TAKE.minVoice && notes.length >= 3, voice, act, raw, axes, notes, phrases, bpm: beat.bpm, beat: beat.p, phase: beat.phase,
    long: len.length ? Math.max(...len) : 0, rest: 1 - sing / sec, hz: voiced.length ? 110 * 2 ** (median(voiced) / 12) : 0,
    loud: curve(sm, on, th, peak, sec), pitch: pitchCurve(semi, sec), peakDb: peak, floorDb: floor,
  };
}

function count(a) { let s = 0; for (const v of a) s += v; return s; }
function runs(a, v) { const o = []; let s = -1; for (let i = 0; i <= a.length; i++) { if (i < a.length && a[i] === v) { if (s < 0) s = i; } else if (s >= 0) { o.push([s, i]); s = -1; } } return o; }
function fill(a, v, max, to) { for (const [s, e] of runs(a, v)) if (e - s < max && (v === 1 || (s > 0 && e < a.length))) a.fill(to, s, e); }
function smooth(a, w) { const o = new Float32Array(a.length), h = w >> 1; for (let i = 0; i < a.length; i++) { let s = 0, c = 0; for (let k = -h; k <= h; k++) if (a[i + k] != null) { s += a[i + k]; c++; } o[i] = s / c; } return o; }
// 声の高さは、つながりで見る。1 オクターブの取りちがえ（半分・2 倍）は、前後とつながる方へ直す
function octaves(semi) {
  const id = []; for (let i = 0; i < semi.length; i++) { let c = 0; for (let k = -4; k <= 4; k++) if (!Number.isNaN(semi[i + k] ?? NaN)) c++; if (!Number.isNaN(semi[i]) && c >= 4) id.push(i); }
  for (let i = 0; i < semi.length; i++) if (!id.includes(i)) semi[i] = NaN; if (id.length < 5) return;
  const md = median(id.map((i) => semi[i])), K = [-12, 0, 12], back = []; let cost = [0, 0, 0];
  id.forEach((i, j) => { const nc = [], bk = []; for (let a = 0; a < 3; a++) { const v = semi[i] + K[a]; let best = 1e9, w = 1; if (j) for (let b = 0; b < 3; b++) { const c = cost[b] + Math.min(14, Math.abs(v - semi[id[j - 1]] - K[b])); if (c < best) { best = c; w = b; } } else best = 0; nc.push(best + (a === 1 ? 0 : 0.03) + 0.012 * Math.abs(v - md)); bk.push(w); } cost = nc; back.push(bk); });
  let a = cost.indexOf(Math.min(...cost)); for (let j = id.length - 1; j >= 0; j--) { semi[id[j]] += K[a]; a = back[j][a]; }
}
// 窓つき sinc で速さを変える（1/256 きざみの表を使い回す）
export function resample(x, from, to) {
  if (from === to) return x; const r = to / from, n = Math.floor(x.length * r), y = new Float32Array(n), cut = Math.min(1, r) * 0.95, H = Math.ceil(12 / Math.min(1, r)), T = new Map();
  const ker = (q) => { let k = T.get(q); if (k) return k; k = new Float32Array(2 * H); let w = 0; for (let i = 0; i < 2 * H; i++) { const d = q / 256 - (i - H + 1), u = d * cut, s = u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u); k[i] = s * (0.5 + 0.5 * Math.cos(Math.PI * d / (H + 1))); w += k[i]; } for (let i = 0; i < 2 * H; i++) k[i] /= w; T.set(q, k); return k; };
  for (let i = 0; i < n; i++) { const t = i / r, c = Math.floor(t), k = ker(Math.round((t - c) * 256)), o = c - H + 1; let s = 0; for (let j = Math.max(0, -o), e = Math.min(2 * H, x.length - o); j < e; j++) s += x[o + j] * k[j]; y[i] = s; }
  return y;
}
// 声の高さ（YIN、8 kHz で速く）。110 Hz からの半音。声でなければ NaN
function pitch(x, n, on) {
  const R = SR / 2, W = 256, lo = Math.floor(R / 900), hi = Math.ceil(R / 70), d = new Float64Array(hi + 2), out = new Float32Array(n).fill(NaN);
  for (let f = 0; f < n; f++) {
    const o = f * HOP / 2 - 28; if (!on[f] || o < 0 || o + W + hi >= x.length) continue; let run = 0, best = -1;
    for (let t = 1; t <= hi; t++) { let s = 0; for (let i = 0; i < W; i++) { const v = x[o + i] - x[o + i + t]; s += v * v; } run += s; d[t] = run > 0 ? s * t / run : 1; }
    let m = 1; for (let t = lo; t < hi; t++) if (d[t] < m) m = d[t]; if (m > 0.35) continue;      // いちばん深い谷とほぼ同じ深さの、最初の谷（2 倍・3 倍の長さを取らない）
    for (let t = lo; t < hi; t++) if (d[t] < Math.max(0.1, m + 0.14)) { while (t + 1 < hi && d[t + 1] < d[t]) t++; best = t; break; } if (best < 1) continue;
    const a = d[best - 1], b = d[best], c = d[best + 1], q = a - 2 * b + c; out[f] = 12 * Math.log2(R / (best + (q > 0 ? Math.max(-1, Math.min(1, 0.5 * (a - c) / q)) : 0)) / 110);
  }
  return out;
}
// 母音の強さ（250〜2500 Hz だけの大きさ、dB）。「さ」「か」の子音を、音の頭に数えないため
function vowelDb(x, n) {
  const w1 = 2 * Math.PI * 250 / SR, w2 = 2 * Math.PI * 2500 / SR, biq = (w, hp) => { const c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al, k = hp ? (1 + c) / 2 : (1 - c) / 2; return [k / a0, (hp ? -2 : 2) * k / a0, k / a0, -2 * c / a0, (1 - al) / a0]; };
  const run = (a, [b0, b1, b2, a1, a2]) => { const y = new Float32Array(a.length); let p = 0, q = 0, r = 0, s = 0; for (let i = 0; i < a.length; i++) { const v = b0 * a[i] + b1 * p + b2 * q - a1 * r - a2 * s; q = p; p = a[i]; s = r; r = v; y[i] = v; } return y; };
  const y = run(run(run(x, biq(w1, true)), biq(w2, false)), biq(w2, false)), o = new Float32Array(n); for (let f = 0; f < n; f++) { let e = 0; for (let i = 0; i < 400; i++) { const v = y[f * HOP + i] ?? 0; e += v * v; } o[f] = 10 * Math.log10(e / 400 + 1e-10); } return o;
}

// 音の頭: 母音の立ち上がり・高さの変わり目・声色の変わり目を足し、山を拾う
function findNotes(vd, mfcc, on, semi, db) {
  const n = vd.length, nov = new Float32Array(n), D = 4;
  for (let i = D; i < n - D; i++) {
    if (!on[i] && !on[i + 1]) continue;
    const up = Math.max(0, (vd[i + 3] + vd[i + 2] + vd[i + 1] - vd[i - 3] - vd[i - 2] - vd[i - 1]) / 3), down = Math.max(0, (vd[i - 3] + vd[i - 2] - vd[i + 2] - vd[i + 3]) / 2);
    let c = 0; for (let k = 1; k < 13; k++) { const d = (mfcc[i + 1][k] + mfcc[i + 2][k] - mfcc[i - 1][k] - mfcc[i - 2][k]) / 2; c += d * d; }
    const a = semi[i - D], b = semi[i + D], j = Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.min(4, Math.abs(b - a));
    nov[i] = Math.min(12, up) / 4 + (down > 3 ? 0 : Math.min(12, Math.sqrt(c)) / 10) + (j > 0.8 ? j / 2 : 0);
  }
  const s = smooth(nov, 5), th = 0.62, GAP = 13, pk = [];
  for (let i = 2; i < n - 2; i++) if (s[i] > th && s[i] >= s[i - 1] && s[i] > s[i + 1] && s[i] >= s[i - 2] && s[i] >= s[i + 2]) pk.push(i);
  const keep = []; for (const i of [...pk].sort((a, b) => s[b] - s[a])) if (keep.every((k) => Math.abs(k - i) >= GAP)) keep.push(i);
  for (const [a] of runs(on, 1)) if (keep.every((k) => k < a - 5 || k > a + 22)) keep.push(a);
  keep.sort((a, b) => a - b);
  const at = (i) => { const w = []; for (let k = i + 3; k < i + 14; k++) if (!Number.isNaN(semi[k] ?? NaN)) w.push(semi[k]); return w.length ? median(w) : NaN; };
  for (let i = keep.length - 1; i > 0; i--) if (keep[i] - keep[i - 1] < 30 && s[keep[i]] < 1.4 && s[keep[i]] < s[keep[i - 1]] * 0.55 && !(Math.abs(at(keep[i]) - at(keep[i - 1])) > 1.6)) keep.splice(i, 1);   // 声の落ちつきぎわのゆれは、新しい音に数えない
  return keep.map((a, i) => {
    let e = a + 3; const lim = keep[i + 1] ?? n; while (e < lim && on[e]) e++;
    let top = -99; const p = []; for (let k = a; k < e; k++) { top = Math.max(top, db[k]); if (!Number.isNaN(semi[k])) p.push(semi[k]); }
    return { t: a * DT, e: e * DT, db: top, semi: p.length ? median(p) : null, w: s[a] };
  }).filter((q) => q.e - q.t >= 0.05);
}

// 拍: 出始めが、等間隔の目盛りにどれだけ乗るか。だんだん速くなってもよいように、4 秒の窓ごとに見て平均する
export function findBeat(notes) {
  const t = notes.map((q) => q.t); if (t.length < 5) return { fit: 0.5, bpm: 0, p: 0, phase: 0 };
  const w = notes.map((q) => 0.5 + Math.min(1, q.w ?? 1)), end = t[t.length - 1], W = 4, starts = []; for (let s = t[0]; s < Math.max(t[0] + 0.1, end - W + 0.8); s += 1.5) starts.push(s);
  const fitAt = (g) => { let sum = 0, c = 0; for (const s of starts) { let re = 0, im = 0, ww = 0, k = 0; for (let i = 0; i < t.length; i++) if (t[i] >= s && t[i] <= s + W) { const a = 2 * Math.PI * t[i] / g; re += w[i] * Math.cos(a); im += w[i] * Math.sin(a); ww += w[i]; k++; } if (k >= 4) { sum += Math.hypot(re, im) / ww * k; c += k; } } return c ? sum / c : 0; };
  // g = いちばん細かい目盛り（0.17〜0.5 秒）。細かい目盛りほど偶然に乗りやすいので、少し引く
  let best = { s: -1 }; for (let g = 0.17; g <= 0.5; g *= 1.006) { const f = fitAt(g), s = f + 0.1 * Math.log2(g / 0.3); if (s > best.s) best = { s, g, f }; }
  let p = best.g; while (p < 0.4) p *= 2; let re = 0, im = 0;      // 拍は 0.4〜0.8 秒（75〜150 bpm）に数える
  for (let i = 0; i < t.length; i++) { const a = 2 * Math.PI * t[i] / p; re += w[i] * Math.cos(a); im += w[i] * Math.sin(a); }
  return { fit: best.f, bpm: 60 / p, p, phase: ((Math.atan2(im, re) / (2 * Math.PI)) * p + p) % p };
}

// 声の明るさ: 声になっている所の、2〜5 kHz と 0.1〜1 kHz の強さの差（dB）
function brightness(x, on, semi) {
  const N = 1024, re = new Float64Array(N), im = new Float64Array(N), v = [];
  for (let i = 0; i < on.length; i += 4) {
    if (!on[i] || Number.isNaN(semi[i])) continue; const o = i * HOP; if (o + N > x.length) break;
    for (let k = 0; k < N; k++) { re[k] = x[o + k] * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / N)); im[k] = 0; } fft(re, im);
    let lo = 1e-9, hi = 1e-9; const b = (f) => Math.round(f * N / SR); for (let k = b(100); k < b(1000); k++) lo += re[k] ** 2 + im[k] ** 2; for (let k = b(2000); k < b(5000); k++) hi += re[k] ** 2 + im[k] ** 2;
    v.push(10 * Math.log10(hi / lo));
  }
  return v.length ? median(v) : AXES.bright.mid;
}
// 絵に使う形（1 秒に 10 点）。大きさは 0〜1、高さは真ん中からの半音（声がなければ null）
function curve(sm, on, th, peak, sec) { const m = Math.round(sec * 10), o = []; for (let i = 0; i < m; i++) { let v = 0; for (let k = i * 10; k < i * 10 + 10; k++) if (on[k]) v = Math.max(v, (sm[k] - th) / Math.max(6, peak - th)); o.push(+clamp(v, 0, 1).toFixed(3)); } return o; }
function pitchCurve(semi, sec) { const all = [...semi].filter((v) => !Number.isNaN(v)), md = all.length ? median(all) : 0, m = Math.round(sec * 10), o = []; for (let i = 0; i < m; i++) { const w = [...semi.slice(i * 10, i * 10 + 10)].filter((v) => !Number.isNaN(v)); o.push(w.length >= 3 ? +(median(w) - md).toFixed(2) : null); } return o; }
