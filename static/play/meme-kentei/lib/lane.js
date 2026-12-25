// 音程バーの絵: 横＝時間、たて＝声の高さ。お手本はカラオケのような横棒、自分の声は上をなぞる線
// お手本の声の高さを、横棒のならびにする（高さが 1.3 半音より動いたら、次の棒へ）
export function toBars(an) {
  const out = [];
  let b = null;
  const end = () => { if (b && b.v.length >= 3) { const s = [...b.v].sort((x, y) => x - y); out.push({ a: b.a, b: b.a + b.v.length, semi: s[s.length >> 1] }); } b = null; };
  for (let i = 0; i < an.n; i++) {
    if (!an.voiced[i]) { end(); continue; }
    if (b && b.v.length >= 7 && Math.abs(an.semi[i] - b.v.reduce((x, y) => x + y) / b.v.length) > 1.3) end();
    b ??= { a: i, v: [] };
    b.v.push(an.semi[i]);
  }
  end();
  return out;
}

export class Lane {
  constructor(canvas, ref) {
    this.c = canvas; this.an = ref.an; this.bars = toBars(ref.an);
    const s = this.bars.map((b) => b.semi), lo = Math.min(...s, ref.an.semiMed - 3), hi = Math.max(...s, ref.an.semiMed + 3);
    this.lo = lo - 3; this.hi = hi + 3;
    this.hits = new Uint8Array(ref.an.n);
    this.reset();
  }
  reset() { this.trace = []; this.head = null; this.grow = null; this.offset = 0; this.span = this.an.dur * 1.12 + 0.15; this.hits.fill(0); }
  // 自分の声の 1 点を足す。声の低い人・高い人でも重なるよう、お手本との差の真ん中だけ全体をずらす
  add(t, semi) {
    this.head = t; this.span = Math.max(this.span, t + 0.15);
    this.trace.push({ t, semi });
    if (semi == null) return;
    const i = Math.round(t * 100), d = [];
    for (const p of this.trace) { const k = Math.round(p.t * 100); if (p.semi != null && this.an.voiced[k]) d.push(this.an.semi[k] - p.semi); }
    if (d.length) { d.sort((a, b) => a - b); this.offset = d[d.length >> 1]; } else this.offset = this.an.semiMed - semi;
    if (this.an.voiced[i] && Math.abs(semi + this.offset - this.an.semi[i]) < 2) for (let k = i - 1; k <= i + 1; k++) if (k >= 0 && k < this.hits.length) this.hits[k] = 1;
  }
  // 採点が終わったら、採点と同じ合わせ方で描き直す
  settle(res) {
    const U = res.user;
    this.offset = res.offset; this.head = null;
    this.trace = Array.from({ length: U.n }, (_, j) => ({ t: j * 0.01, semi: U.voiced[j] ? U.semi[j] : null }));
    this.span = Math.max(this.an.dur, U.dur) * 1.04 + 0.05;
    this.hits.fill(0);
    for (const [i, j] of res.path) if (this.an.voiced[i] && U.voiced[j] && Math.abs(U.semi[j] + this.offset - this.an.semi[i]) < 2) this.hits[i] = 1;
  }
  draw({ bar, hit, line, grid, head }) {
    const dpr = devicePixelRatio || 1, W = this.c.clientWidth, H = this.c.clientHeight, g = this.c.getContext("2d");
    if (this.c.width !== Math.round(W * dpr) || this.c.height !== Math.round(H * dpr)) { this.c.width = Math.round(W * dpr); this.c.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const pad = 24, X = (t) => pad + (t / this.span) * (W - pad * 2), th = Math.max(12, Math.min(24, H / 13));
    const Y = (s) => H - th - ((Math.max(this.lo, Math.min(this.hi, s)) - this.lo) / (this.hi - this.lo)) * (H - th * 2);
    g.fillStyle = grid; for (let i = 0; i <= 8; i++) g.fillRect(0, th + ((H - th * 2) * i) / 8, W, 1);
    const box = (a, b, s, color) => { if (b <= a) return; g.fillStyle = color; g.beginPath(); g.roundRect(X(a / 100), Y(s) - th / 2, Math.max(3, X(b / 100) - X(a / 100) - 2), th, th / 2); g.fill(); };
    for (const b of this.bars) {
      box(b.a, this.grow == null ? b.b : Math.min(b.b, this.grow * 100), b.semi, bar);
      for (let i = b.a; i < b.b; i++) if (this.hits[i]) { let j = i; while (j < b.b && this.hits[j]) j++; box(i, j, b.semi, hit); i = j; }
    }
    g.strokeStyle = line; g.lineWidth = Math.max(5, th * 0.36); g.lineCap = g.lineJoin = "round"; g.beginPath();
    let pen = 0, last = null;
    for (const p of this.trace) {
      if (p.semi == null) { if (last == null || p.t - last.t > 0.05) pen = 0; continue; }
      const x = X(p.t), y = Y(p.semi + this.offset);
      if (pen) g.lineTo(x, y); else { g.moveTo(x, y); g.lineTo(x + 0.1, y); } pen = 1; last = p;
    }
    g.stroke();
    if (this.head != null) {
      const x = X(this.head); g.fillStyle = head; g.fillRect(x - 1.5, 0, 3, H);
      if (last && this.head - last.t < 0.12) { g.beginPath(); g.arc(X(last.t), Y(last.semi + this.offset), th * 0.62, 0, 7); g.fill(); }
    }
  }
}
