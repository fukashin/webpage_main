// 声の譜面: ことばを「横＝時間、たて＝声の高さ」に置いた見取り図。コツの番号を、その場所に立てる
// 元は karioto（kana・dur・f0・rest）。録音のお手本に替えたときは、JSON に fumen を同じ形で書けばそちらを使う
const NS = "http://www.w3.org/2000/svg";
const s = (tag, a = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
const pts = (f0) => (Array.isArray(f0) ? f0 : [f0, f0]);
// 録音のお手本で fumen が書かれていないときは、録音から線を作る（かなは付かない）
export function fumenOf(m) {
  if (m.fumen) return m.fumen;
  if (m._ref?.source === "file") return (m._auto ??= autoFumen(m._ref.an));
  return m.karioto ?? [];
}
function autoFumen(an) {
  const out = [], q = (a) => { const n = Math.min(6, Math.max(2, Math.round(a.length / 8))); return Array.from({ length: n }, (_, i) => a[Math.round((i / (n - 1)) * (a.length - 1))]); };
  let quiet = 0;
  const rest = () => { if (quiet) out.push({ rest: quiet * 0.01 }); quiet = 0; };
  for (let i = 0; i < an.n;) {
    let j = i; const f = [];
    while (j < an.n && an.voiced[j]) { f.push(110 * 2 ** (an.semi[j] / 12)); j++; }
    if (f.length >= 5) { rest(); out.push({ dur: f.length * 0.01, f0: q(f) }); i = j; } else { const step = Math.max(1, j - i); quiet += step; i += step; }
  }
  rest();
  return out.some((p) => p.f0) ? out : [];
}
export const fumenDur = (m) => fumenOf(m).reduce((a, p) => a + (p.rest ?? p.dur ?? 0.25), 0);

export function drawFumen(el, m, { pins = true, active = null } = {}) {
  const parts = fumenOf(m);
  el.replaceChildren();
  if (!parts.length) return { head() {} };
  const W = Math.max(280, el.clientWidth), H = 190, L = 16, top = 62, bot = 142;
  const total = fumenDur(m), X = (t) => L + (t / total) * (W - L * 2);
  const all = parts.filter((p) => p.f0 != null).flatMap((p) => pts(p.f0)).map(Math.log2);
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 0.5) { const c = (hi + lo) / 2; lo = c - 0.25; hi = c + 0.25; }       // ほぼ平らな言い方は、平らに見せる
  const Y = (f) => bot - ((Math.log2(f) - lo) / (hi - lo)) * (bot - top);
  const g = s("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", height: H, role: "img", "aria-label": `声の動きの図: ${m.say ?? m.title}` });
  g.append(s("text", { x: 4, y: top - 44, class: "ax" }, "高い"), s("text", { x: 4, y: H - 8, class: "ax" }, "低い"), s("text", { x: W - 4, y: top - 44, class: "ax", "text-anchor": "end" }, `時間（ぜんぶで ${total.toFixed(1)} 秒）`));
  let t = 0;
  for (const p of parts) {
    const d = p.rest ?? p.dur ?? 0.25, x0 = X(t), x1 = X(t + d);
    if (p.rest != null) {
      if (p.rest >= 0.15) {
        g.append(s("rect", { x: x0 + 2, y: top - 30, width: Math.max(2, x1 - x0 - 4), height: bot - top + 40, class: "rest" }));
        if (x1 - x0 > 44 && p.rest >= 0.25) g.append(s("text", { x: (x0 + x1) / 2, y: (top + bot) / 2, class: "resttx", "text-anchor": "middle" }, "ため"), s("text", { x: (x0 + x1) / 2, y: (top + bot) / 2 + 16, class: "resttx", "text-anchor": "middle" }, `${p.rest.toFixed(1)}秒`));
      }
    } else if (p.f0 != null) {
      const ps = pts(p.f0), step = (x1 - x0 - 3) / (ps.length - 1);
      g.append(s("polyline", { points: ps.map((f, i) => `${x0 + 1.5 + i * step},${Y(f)}`).join(" "), class: "koe", "stroke-width": 6 + 5 * Math.min(1.4, p.amp ?? 1) }));
      if (p.kana) g.append(s("text", { x: (x0 + x1) / 2, y: Math.min(...ps.map(Y)) - 13, class: "kana", "text-anchor": "middle", "font-size": Math.max(12, Math.min(26, (x1 - x0) * 0.95)) }, p.kana));
    }
    t += d;
  }
  if (pins) (m.kotsu ?? []).forEach((k, i) => {
    if (k.at == null) return;
    // at は仮の音（karioto）の秒で書いてあるので、録音の長さに合わせて動かす
    const base = !m.fumen && m._ref?.source === "file" && m.karioto ? m.karioto.reduce((a, p) => a + (p.rest ?? p.dur ?? 0.25), 0) : total;
    const x = X(Math.min((k.at / base) * total, total));
    const p = s("g", { class: `pin ${k.me}${active === i ? " on" : ""}` });
    p.append(s("line", { x1: x, x2: x, y1: bot + 6, y2: bot + 20 }), s("circle", { cx: x, cy: bot + 30, r: 11 }), s("text", { x, y: bot + 34.5, "text-anchor": "middle" }, i + 1));
    g.append(p);
  });
  const head = s("line", { y1: 12, y2: bot + 10, class: "head", x1: -9, x2: -9 });
  g.append(head);
  el.append(g);
  // k: 0〜1（お手本の中の位置）。null で隠す
  return { head(k) { const x = k == null ? -9 : X(k * total); head.setAttribute("x1", x); head.setAttribute("x2", x); } };
}
