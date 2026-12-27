// 仮のお手本を作る小さな合成器（声っぽい音・電子音・ノイズ）。
// お題の JSON の "karioto" を読んで、その場で音を作る。本物の録音ファイルがあれば、そちらが使われる。
// 書き方（1 つずつ順に鳴る）:
//   { "say": "ka", "dur": 0.2, "f0": [220, 300], "amp": 1 }   声（子音＋母音。"n" は「ん」）。f0 は Hz、点を並べると線でつなぐ
//   { "rest": 0.4 }                                           無音
//   { "tone": 880, "to": 660, "dur": 0.5, "decay": 4, "wave": "sine" | "square" | "tri", "amp": 0.5 }  電子音
//   { "noise": 0.3, "lo": 2000, "hi": 6000, "amp": 0.3 }      ノイズ（秒）
export const SYN_SR = 22050;

const VOWELS = {
  a: [[800, 1], [1250, 0.6], [2700, 0.25]],
  i: [[320, 1], [2400, 0.45], [3100, 0.3]],
  u: [[360, 1], [1250, 0.4], [2500, 0.2]],
  e: [[520, 1], [1950, 0.5], [2750, 0.25]],
  o: [[520, 1], [880, 0.7], [2650, 0.2]],
  n: [[260, 1], [1100, 0.12], [2600, 0.05]],
};

function bandpass(fc, q, sr) {
  const w = 2 * Math.PI * fc / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al;
  return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
function bq(f, x) {
  const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
  f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y;
  return y;
}
// 再現できる乱数（同じお題は毎回同じ音）
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }

function interp(pts, t) {         // t: 0..1
  if (!Array.isArray(pts)) return pts;
  if (pts.length === 1) return pts[0];
  const x = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x));
  return pts[i] + (pts[i + 1] - pts[i]) * (x - i);
}

export function synthesize(recipe, sr = SYN_SR) {
  const rand = rng(7);
  const out = [];
  let phase = 0, lp = 0;
  const push = (v) => out.push(v);

  const voice = (n, f0pts, vowel, amp, { att = 0.012, rel = 0.03 } = {}) => {
    const fs = VOWELS[vowel] ?? VOWELS.a;
    const flt = fs.map(([fc]) => bandpass(fc, vowel === "n" ? 4 : 6, sr));
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const vib = 1 + 0.006 * Math.sin(2 * Math.PI * 5.2 * i / sr);
      const f0 = interp(f0pts, t) * vib * (1 + 0.003 * rand());
      phase += f0 / sr; if (phase >= 1) phase -= 1;
      const src = 2 * phase - 1;                 // のこぎり波（声帯の代わり）
      lp += 0.35 * (src - lp);
      let v = 0;
      for (let k = 0; k < 3; k++) v += bq(flt[k], lp) * fs[k][1];
      v += rand() * 0.004;                       // 息のまじり
      const e = Math.min(1, i / (att * sr), (n - i) / (rel * sr));
      push(v * 2.2 * amp * Math.max(0, e));
    }
  };
  const noise = (n, lo, hi, amp, shape = "flat") => {
    const fc = Math.sqrt(lo * hi), q = fc / Math.max(50, hi - lo);
    const f1 = bandpass(fc, Math.max(0.5, q), sr), f2 = bandpass(fc, Math.max(0.5, q), sr);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const e = shape === "burst" ? Math.exp(-t * 5) : Math.min(1, i / (0.01 * sr), (n - i) / (0.02 * sr));
      push(bq(f2, bq(f1, rand())) * amp * 2.5 * e);
    }
  };

  for (const p of recipe) {
    const amp = p.amp ?? 1;
    if (p.rest != null) { for (let i = 0; i < Math.round(p.rest * sr); i++) push(0); continue; }
    if (p.noise != null) { noise(Math.round(p.noise * sr), p.lo ?? 1000, p.hi ?? 6000, amp * 0.5); continue; }
    if (p.tone != null) {
      const n = Math.round((p.dur ?? 0.3) * sr);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const f = p.to != null ? p.tone + (p.to - p.tone) * t : p.tone;
        ph += f / sr; ph -= Math.floor(ph);
        let w = Math.sin(2 * Math.PI * ph);
        if (p.wave === "square") w = (ph < 0.5 ? 1 : -1) * 0.5;
        if (p.wave === "tri") w = 1 - 4 * Math.abs(ph - 0.5);
        const e = Math.min(1, i / (0.005 * sr)) * (p.decay ? Math.exp(-t * p.decay) : Math.min(1, (n - i) / (0.02 * sr)));
        push(w * amp * 0.6 * e);
      }
      continue;
    }
    if (p.say != null) {
      const dur = p.dur ?? 0.25;
      const f0 = p.f0 ?? 200;
      const s = String(p.say).toLowerCase();
      if (s === "n") { voice(Math.round(dur * sr), f0, "n", amp * 0.7); continue; }
      const vw = s.slice(-1), cons = s.slice(0, -1);
      let used = 0;
      const burst = { k: [1500, 3500], g: [1200, 3000], t: [3000, 6000], d: [2500, 5000], p: [500, 1500], b: [400, 1200] };
      const fric = { s: [4500, 8000], sh: [2500, 6000], h: [800, 5000], f: [800, 4000], z: [4000, 7500], j: [2500, 6000], ch: [2500, 6000], ts: [4000, 8000] };
      if (burst[cons]) { const n = Math.round(0.022 * sr); noise(n, ...burst[cons], amp * 0.6, "burst"); used += n; for (let i = 0; i < Math.round(0.012 * sr); i++) push(0); used += Math.round(0.012 * sr); }
      else if (fric[cons]) { const n = Math.round((cons === "h" ? 0.05 : 0.08) * sr); noise(n, ...fric[cons], amp * (cons === "h" ? 0.25 : 0.45)); used += n; }
      else if (cons === "m" || cons === "n") { const n = Math.round(0.05 * sr); voice(n, interp(Array.isArray(f0) ? f0 : [f0], 0), "n", amp * 0.6, { rel: 0.005 }); used += n; }
      else if (cons === "w" || cons === "y") { const n = Math.round(0.035 * sr); voice(n, interp(Array.isArray(f0) ? f0 : [f0], 0), cons === "w" ? "u" : "i", amp * 0.7, { rel: 0.002 }); used += n; }
      else if (cons === "r") { const n = Math.round(0.018 * sr); for (let i = 0; i < n; i++) push(0); used += n; }
      voice(Math.max(Math.round(0.03 * sr), Math.round(dur * sr) - used), f0, vw, amp);
    }
  }
  // 大きさをそろえる（いちばん大きい所を 0.8）
  let mx = 1e-6;
  for (const v of out) mx = Math.max(mx, Math.abs(v));
  const y = new Float32Array(out.length + Math.round(0.15 * sr));
  for (let i = 0; i < out.length; i++) y[i] = out[i] * 0.8 / mx;
  return y;
}
