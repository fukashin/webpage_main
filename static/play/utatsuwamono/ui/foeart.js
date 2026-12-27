// 敵 3 体の絵（自作）。足もとが (0,0)、左向き。o: { t, hurt 0〜1, act 0〜1（攻撃）, trick 0〜1, down }
import { INK, mix, shape, poly, circle, P } from "./draw.js?v=6d0d4f3a";
export const BG = { shiin: ["#b9c4e6", "#8f9cd0"], gorobe: ["#f3b65b", "#dc8f35"], soramimi: ["#f29ab4", "#dc6f93"] };
export function foe(g, id, o = {}) {
  const t = o.t ?? 0, h = o.hurt ?? 0, a = o.act ?? 0, k = o.trick ?? 0; g.save(); if (o.down) { g.translate(0, 0); g.rotate(1.25); g.translate(-30, -10); } else { g.translate(h * 16 - a * 60, 0); g.rotate(h * 0.1 - a * 0.08); } ({ shiin, gorobe, soramimi })[id](g, t, h, a, k, o); g.restore();
}
const eye = (g, x, y, r, dead, s = 1) => { if (dead) shape(g, P(`M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`), null, 5); else { g.fillStyle = INK; g.fill(circle(x, y, r, r * 1.25 * s)); g.fillStyle = "#fff"; g.fill(circle(x - r * 0.35, y - r * 0.45, r * 0.35)); } };
function shiin(g, t, h, a, k, o) {
  const y = Math.sin(t * 2.2) * 9 - 22, w = (i) => Math.sin(t * 4 + i) * 7; g.save(); g.translate(0, o.down ? 0 : y);
  shape(g, P(`M-92 -40C-104 -190 -66 -272 0 -272C68 -272 104 -190 94 -40Q${80 + w(0)} -4 60 -24Q${36} ${8 + w(1)} 16 -20Q${-8} ${10 + w(2)} -28 -20Q${-52} ${6 + w(3)} -66 -20Q-88 -2 -92 -40Z`), "#fff", 6); g.fillStyle = "#dfe4f6"; g.fill(P("M52 -240C104 -190 96 -90 84 -40Q74 -16 62 -30C72 -110 74 -190 52 -240Z"));
  eye(g, -44, -178, 11, o.down); eye(g, 14, -178, 11, o.down); shape(g, P("M-62 -208L-34 -200M34 -208L6 -200"), null, 5);
  shape(g, P(h > 0.3 ? "M-34 -132Q-14 -152 6 -132Q-14 -112 -34 -132Z" : "M-36 -134H6M-30 -142V-126M-20 -142V-126M-10 -142V-126M0 -142V-126"), h > 0.3 ? "#c8283c" : null, 5);   // 口はチャック
  const u = k * 26; shape(g, P(`M-86 ${-86}Q-70 ${-120 - u} -26 ${-116 - u}L-24 ${-162 - u}Q-14 ${-172 - u} -6 ${-162 - u}L-8 ${-100 - u}Q-26 -70 -70 -62Z`), "#fff", 5); g.restore();
  if (k > 0.05) { g.globalAlpha = k; for (const r of [150, 190]) shape(g, circle(-20, -160 + y, r), null, 4, "#fff"); g.globalAlpha = 1; }
}
function gorobe(g, t, h, a, k, o) {
  const b = Math.sin(t * 1.4) * 2; const c = k > 0.05 ? mix("#8b8f9c", "#ffffff", k * 0.4) : "#8b8f9c";
  shape(g, poly([[-128, 0], [-150, -88], [-112, -190], [-50, -246 + b], [40, -252 + b], [112, -196], [148, -92], [126, 0]]), c, 7); g.save(); g.clip(poly([[-128, 0], [-150, -88], [-112, -190], [-50, -246 + b], [40, -252 + b], [112, -196], [148, -92], [126, 0]])); g.fillStyle = "#6f7382"; g.fill(poly([[40, -260], [160, -200], [160, 10], [70, 10], [98, -96], [70, -190]])); g.restore();
  shape(g, P(`M-118 -196Q-92 -238 -52 -244Q-10 -276 44 -254Q92 -240 112 -198Q82 -214 60 -196Q36 -218 6 -200Q-22 -220 -48 -198Q-84 -214 -118 -196Z`), "#4d9c4f", 5); shape(g, P("M-20 -262V-282M-20 -282Q-38 -296 -44 -282Q-34 -272 -20 -282Q-6 -300 6 -286Q-6 -274 -20 -282"), "#7cc46a", 4);
  shape(g, poly([[-98, -168], [-40, -150], [-44, -136], [-100, -148]]), INK, 3); shape(g, poly([[60, -168], [4, -150], [8, -136], [62, -148]]), INK, 3); eye(g, -62, -126, 9, o.down, 0.7); eye(g, 26, -126, 9, o.down, 0.7); shape(g, poly([[-34, -122], [-2, -122], [6, -88], [-40, -88]]), "#a6aab6", 5); shape(g, P(h > 0.3 ? "M-52 -66Q-16 -86 22 -66" : "M-56 -68H26"), null, 6);
  shape(g, poly([[-150, -62], [-60, -58], [-20, -40], [40, -56], [146, -66], [150, -30], [30, -10], [-20, -18], [-70, -8], [-152, -26]]), "#a0a4b1", 6); shape(g, P("M-20 -40L-60 -58M-20 -18L30 -10"), null, 4); if (k > 0.05) { g.globalAlpha = k; shape(g, circle(0, -130, 178, 170), null, 8, "#fff"); g.globalAlpha = 1; }
}
function soramimi(g, t, h, a, k, o) {
  const f = Math.sin(t * 2.6) * 0.05 + k * 0.22; for (const s of [-1, 1]) { g.save(); g.translate(s * 62, -190); g.rotate(s * f); shape(g, P(`M0 -44C${s * 30} -104 ${s * 128} -108 ${s * 126} -22C${s * 124} 40 ${s * 74} 50 ${s * 62} 74C${s * 46} 98 ${s * 8} 84 0 40Z`), "#ffd9b8", 6); shape(g, P(`M${s * 26} -34C${s * 52} -72 ${s * 98} -60 ${s * 92} -14C${s * 88} 16 ${s * 52} 14 ${s * 52} 40`), null, 5); g.restore(); }
  shape(g, P("M-82 0C-98 -70 -70 -112 0 -114C70 -112 98 -70 84 0Z"), "#6b3fa8", 6); shape(g, P("M-34 -110L0 -40L34 -110Z"), "#fff", 5); for (const y of [-30, -14]) { g.fillStyle = INK; g.fill(circle(0, y, 4)); }
  shape(g, circle(0, -178, 78, 74), "#ffd9b8", 6); shape(g, P("M-56 -236L-66 -300L-30 -270L0 -312L30 -270L66 -300L56 -236Q0 -254 -56 -236Z"), "#f2b705", 6); shape(g, circle(0, -266, 8), "#e8412c", 4);
  eye(g, -34, -186, 9, o.down); eye(g, 18, -186, 9, o.down); shape(g, P("M-52 -212L-22 -208M36 -216L6 -206"), null, 6); shape(g, P("M-66 -154Q-40 -172 -10 -156Q20 -172 48 -154Q24 -138 -8 -146Q-42 -138 -66 -154Z"), "#fff", 5); if (h > 0.2 || a > 0.2) shape(g, circle(-8, -130, 14, 10), "#c8283c", 5);
  shape(g, P(`M80 -70Q118 -92 ${104 + k * -20} -146`), null, 18); shape(g, circle(104 - k * 20, -150, 13), "#ffd9b8", 5); shape(g, P(`M96 ${-160}L58 ${-206}Q50 -226 74 -224L112 -168Z`), "#fff", 4);   // 耳に当てるラッパ
}
