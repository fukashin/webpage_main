// 戦士。たてがみの輪 1 つ = 歌 1 つ（10 秒で 1 周）。とげの長さ = 声の大きさ、とげの傾き = 声の高さ。歌を足すと輪が増える
import { EL } from "../core/words.js?v=6d0d4f3a"; import { INK, mix, shape, poly, circle, P, mark } from "./draw.js?v=6d0d4f3a";
const N = 34, AT = (i) => (i * 100 / N) | 0;
/** rings: [{ loud[100], pitch[100], color, upto 0〜1 }]。内側から外側へ */
export function mane(g, rings, { now = null, grow = 1, spin = 0 } = {}) {
  for (let k = rings.length - 1; k >= 0; k--) {
    const r = rings[k], r0 = 66 + k * 27, len0 = k === rings.length - 1 ? 44 : 25, pts = [], last = k === rings.length - 1 ? grow : 1, hot = now && now.k === k ? now.p * N : -9;
    for (let i = 0; i < N; i++) { const o = AT(i), l = Math.max(r.loud[o] ?? 0, r.loud[o + 1] ?? 0, r.loud[o + 2] ?? 0) * (r.upto == null || i / N <= r.upto ? 1 : 0), pt = r.pitch[o] ?? r.pitch[o + 1] ?? 0, a = -Math.PI / 2 + (i / N) * Math.PI * 2 + spin, w = Math.PI / N, near = Math.max(0, 1 - Math.abs(i - hot) / 2.5), len = r0 + (7 + l * len0 + near * 22 * l) * last, tilt = Math.max(-1, Math.min(1, pt / 9)) * 0.09; pts.push([Math.cos(a - w) * r0, Math.sin(a - w) * r0], [Math.cos(a + tilt) * len, Math.sin(a + tilt) * len]); }
    shape(g, poly(pts), k % 2 ? mix(r.color, "#ffffff", 0.28) : r.color, 4);
    if (hot >= 0) { const a = -Math.PI / 2 + (hot / N) * Math.PI * 2 + spin, l = r.loud[Math.min(99, Math.floor(now.p * 100))] ?? 0; shape(g, circle(Math.cos(a) * (r0 + 20 + l * len0), Math.sin(a) * (r0 + 20 + l * len0), 6), "#fff", 3); }
  }
}
export const ringsOf = (verses) => verses.map((v) => ({ loud: v.m.loud, pitch: v.m.pitch, color: EL[v.judge.el].color }));
const top = (s) => Object.entries(s).sort((a, b) => b[1] - a[1])[0][0];
/** o: { rings, el, stats, hz, open 口 0〜1, t, now, lean, hurt, down, win, avg } 足もとが (0,0)、背はおよそ 330 */
export function warrior(g, o) {
  const c = EL[o.el].color, t = o.t ?? 0, st = o.stats ?? { hp: 1, atk: 0, def: 0, spd: 0, cri: 0 }, kind = top(st), low = o.hz ? Math.max(0, Math.min(1, (260 - o.hz) / 160)) : 0.4, bw = 40 + low * 20 + (kind === "hp" ? 12 : 0), bob = Math.sin(t * 5) * 3 * (o.down ? 0 : 1), hy = -208 + bob, arm = o.win ? -1 : 0, sw = o.swing ?? 0;
  g.save(); if (o.down) { g.translate(-40, -30); g.rotate(-1.35); g.translate(0, 40); } else g.rotate((o.lean ?? 0) + (o.hurt ?? 0) * -0.14);
  // 足とからだ（はっぴ）
  for (const s of [-1, 1]) shape(g, P(`M${s * bw * 0.45} -52V-14C${s * bw * 0.45} -4 ${s * (bw * 0.45 + 24)} -8 ${s * (bw * 0.45 + 26)} 0H${s * (bw * 0.45 - 12)}V-50Z`), "#fff", 5);
  const body = P(`M${-bw * 0.7} -128C${-bw * 1.2} -80 ${-bw * 1.15} -50 ${-bw * 1.05} -34H${bw * 1.05}C${bw * 1.15} -50 ${bw * 1.2} -80 ${bw * 0.7} -128Z`); shape(g, body, c, 5);
  g.save(); g.clip(body); g.fillStyle = "#fff"; g.fillRect(-9, -130, 18, 100); g.fillStyle = INK; g.fillRect(-bw * 1.3, -64, bw * 2.6, 11); g.restore(); shape(g, P(`M-9 -126V-36M9 -126V-36`), null, 4);
  // 道具: いちばん高い力で変わる
  const hand = (s, up) => [s * (bw + 34), -98 + up * 66 - (s > 0 ? sw * 34 : 0)], limb = (s, up) => { const [x, y] = hand(s, up); shape(g, P(`M${s * bw * 0.72} -112Q${s * (bw + 18)} ${-104 + up * 20} ${x} ${y}`), null, 17); g.save(); g.lineWidth = 8; g.lineCap = "round"; g.strokeStyle = mix(c, "#ffffff", 0.35); g.stroke(P(`M${s * bw * 0.72} -112Q${s * (bw + 18)} ${-104 + up * 20} ${x} ${y}`)); g.restore(); shape(g, circle(x, y, 11), "#fff", 4); return [x, y]; };
  const L = limb(-1, arm), Rr = limb(1, arm); g.save(); g.translate(...Rr); g.rotate(0.5 - sw * 1.5 + (o.win ? -0.5 : 0));
  if (kind === "atk") { shape(g, P("M-5 16V-54H5V16Z"), "#c98a4b", 4); shape(g, P("M-28 -88H28V-50H-28Z"), "#fff", 5); shape(g, P("M-28 -78H28M-28 -60H28"), null, 4); }
  if (kind === "spd") { for (const a of [-0.5, 0, 0.5]) { g.save(); g.rotate(a); shape(g, P("M0 0L-13 -62Q0 -74 13 -62Z"), "#fff", 4); g.restore(); } }
  if (kind === "cri") { shape(g, P("M-4 40V-62H4V40Z"), INK, 3); shape(g, circle(0, -74, 17, 20), "#fff", 5); shape(g, P("M-15 -78H15M-13 -66H13M0 -93V-56"), null, 2.5); }
  if (kind === "hp") { shape(g, P("M-6 10L-3 -44H3L6 10Z"), "#fff", 4); shape(g, circle(0, -52, 15, 19), "#fff", 4); }
  if (kind === "def") { shape(g, P("M-34 -40H34V8C34 34 14 46 0 54C-14 46 -34 34 -34 8Z"), "#fff", 5); mark(g, o.el, 0, 0, 1.5, c); } g.restore();
  // 顔とたてがみ
  g.save(); g.translate(0, hy); g.scale(0.92, 0.92); mane(g, o.rings, { now: o.now, grow: o.grow ?? 1 }); face(g, o, c); g.restore(); g.restore();
}
export function face(g, o, c) {
  const open = o.open ?? 0, bl = (o.t ?? 0) % 3.7 < 0.12, a = o.avg ?? {}, sharp = (a.dyn ?? 0) + (a.tempo ?? 0) * 0.5; shape(g, circle(0, 0, 60, 57), "#fff", 5);
  for (const s of [-1, 1]) { g.fillStyle = mix(c, "#ffffff", 0.35); g.fill(circle(s * 37, 14, 11, 8)); if (o.down) shape(g, P(`M${s * 24 - 8} -14L${s * 24 + 8} 0M${s * 24 + 8} -14L${s * 24 - 8} 0`), null, 5); else if (bl || o.win) shape(g, P(`M${s * 24 - 10} -4Q${s * 24} -15 ${s * 24 + 10} -4`), null, 5); else { g.fillStyle = INK; g.fill(circle(s * 23, -7, 8, 10)); g.fillStyle = "#fff"; g.fill(circle(s * 23 + 3, -11, 3)); } shape(g, P(`M${s * 12} ${-26 + sharp * 4}L${s * 37} ${-28 - sharp * 5}`), null, 6); }
  const h = 3 + open * 24; if (open > 0.06) { const m = circle(0, 25, 15 + open * 7, h * 0.72 + 2); shape(g, m, "#c8283c", 5, INK, 0); g.save(); g.clip(m); g.fillStyle = "#ff9db0"; g.fill(circle(0, 27 + h * 0.75, 13, h * 0.5)); g.restore(); } else shape(g, P(o.down ? "M-12 30Q0 20 12 30" : "M-13 23Q0 33 13 23"), null, 5);
  mark(g, o.el, 0, -41, 0.85, c, 3);
}
