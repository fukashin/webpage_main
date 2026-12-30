// はじめの画面の絵: 夕方の検問に人がならび、虫めがねがひとりでに調べてまわる。日がくれると、うしろに群れが来る。舞台は検査と同じ物（stage.mjs）を借りる
import * as T from "three"; import { makeVisitors, visible } from "./guests.js?v=52e1ed76"; import { canvas } from "./skin.js?v=52e1ed76";
const $ = (i) => document.getElementById(i), DAY = 40, TURN = 9, smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** 日の高さ: 0 = 夕方・1 = 夜（くれる → 夜 → 夜明け → 夕方） */
const dusk = (t) => { const s = t % DAY; return 0.1 + 0.9 * (smooth(6, 17, s) - smooth(32, 39, s)); };

/** 題字: 小さく書いてから大きくのばし、ドット絵の字にする */
export function logo(c, small, big) {
  const W = (c.width = 172), H = (c.height = 104), g = c.getContext("2d", { willReadFrequently: true }), set = (px) => (g.font = `900 ${px}px "Yu Gothic UI","Yu Gothic","Meiryo","Hiragino Sans","Noto Sans JP",sans-serif`), mask = (s, px, x, y, w) => { g.clearRect(0, 0, W, H); set(px); g.fillStyle = "#fff"; g.textBaseline = "alphabetic"; const k = w / g.measureText(s).width; g.save(); g.translate(x, y); g.scale(k, 1); g.fillText(s, 0, 0); g.restore(); const d = g.getImageData(0, 0, W, H).data; return Uint8Array.from({ length: W * H }, (_, i) => (d[i * 4 + 3] > 105 ? 1 : 0)); };
  const A = mask(small, 25, 5, 25, 104), B = mask(big, 74, 3, 95, 158), out = g.createImageData(W, H), dot = (i, r, q, b) => { out.data.set([r, q, b, 255], i * 4); }, near = (M, x, y, r) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (M[(y + j) * W + x + i] && x + i >= 0 && x + i < W && y + j >= 0) return true; return false; };
  const sky = [[255, 244, 196], [255, 206, 110], [255, 140, 66], [226, 66, 48]], ramp = (k) => { const p = Math.max(0, Math.min(2.999, k * 3)), i = Math.floor(p), f = p - i; return sky[i].map((v, n) => Math.round(v + (sky[i + 1][n] - v) * f)); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (B[i]) dot(i, ...ramp((Math.floor(y / 4) * 4 - 32) / 66)); else if (A[i]) dot(i, 255, 246, 226); else if (near(B, x, y, 2) || near(A, x, y, 2)) dot(i, 22, 12, 20); else if (x > 3 && y > 3 && (near(B, x - 2, y - 2, 2) || near(A, x - 2, y - 2, 2))) dot(i, 112, 26, 30); }
  g.putImageData(out, 0, 0);
}

/** うしろの群れ: 影の板と、赤い目 */
function crowd(S) {
  const body = [0, 1, 2].map((k) => { const c = canvas(26, 44), g = c.getContext("2d"), r = (col, ...a) => { g.fillStyle = col; g.fillRect(...a); }, d = "#120d1a"; r(d, 9, 2, 8, 9); r(d, 11, 10, 4, 3); r(d, 7, 12, 12, 15); if (k === 0) { r(d, 1, 13, 7, 3); r(d, 1, 16, 3, 7); r(d, 18, 13, 7, 3); } else if (k === 1) { r(d, 5, 13, 3, 15); r(d, 18, 12, 6, 3); r(d, 22, 8, 3, 6); } else { r(d, 4, 13, 4, 13); r(d, 18, 13, 4, 14); r(d, 6, 3, 5, 6); } r(d, 7, 26, 5, 17); r(d, 14, 26, 5, k === 1 ? 14 : 17); r("#ff4a2a", 10, 6, 2, 2); r("#ff4a2a", 14, 6, 2, 2); const t = new T.CanvasTexture(c); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace; return t; });
  const P = new T.Group(), L = Array.from({ length: 13 }, (_, i) => { const o = new T.Mesh(new T.PlaneGeometry(1.06, 1.8), new T.MeshBasicMaterial({ map: body[i % 3], transparent: true, opacity: 0, fog: false, depthWrite: false })); o.userData = { x: -6.5 + i * 0.95 + Math.sin(i * 5.3) * 0.4, z: -10.5 + Math.abs(Math.sin(i * 2.7)) * 4 }; o.renderOrder = o.userData.z + 20; P.add(o); return o; }); S.add(P);
  return { P, move(t, k) { P.visible = k > 0.01; L.forEach((o, i) => { const u = o.userData; o.material.opacity = Math.min(1, k * 1.6 - (i % 4) * 0.2); o.position.set(u.x + Math.sin(t * 0.8 + i) * 0.08, 0.88 + Math.abs(Math.sin(t * 1.3 + i * 2)) * 0.05, u.z + k * 1.6); o.rotation.z = Math.sin(t * 1.3 + i * 2) * 0.05; }); } };
}

/** getStage = 検査の舞台をもらう */
export function makeTitle(getStage) {
  const cv = $("tview"), none = () => {}; let on = false, st = null, back = null, D = null, t0 = 0, last = 0, no = 0, aim = null, eyes = [];
  logo($("tlogo").querySelector("canvas"), "夜明けの", "検問");
  const glow = () => { eyes = []; st.who.forEach((p) => { if (!p.v.sick) return; for (const s of [-1, 1]) { const o = new T.Mesh(new T.SphereGeometry(0.0085, 8, 6), new T.MeshBasicMaterial({ color: 0xff3a1c, transparent: true, opacity: 0, fog: false })); o.position.set(s * 0.031, 0.012, 0.0775); p.top.add(o); eyes.push(o); } }); };
  function frame(now) { if (!on) return; requestAnimationFrame(frame); if (now - last < 32) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; const t = (now - t0) / 1000 + 3, k = dusk(t), n = Math.floor(t / TURN), s = t % TURN, P = st.P, night = k > 0.72;
    if (n !== no) { no = n; aim = null; st.show(n % st.who.length); }
    st.tool = night ? "light" : "lens"; const go = s > 1.5 && s < TURN - 0.9 && now - t0 > 1200; if (go && !aim) { const v = st.who[n % st.who.length].v, L = v.marks.filter((m) => visible(v, m) && m.part !== "legL" && m.part !== "legR"), near = () => Math.abs(Math.atan2(Math.sin(st.turn), Math.cos(st.turn))) < 0.9; let p = null; if (!night) for (const m of L.sort((a, b) => b.part.startsWith("arm") - a.part.startsWith("arm"))) { p = st.find(m); if (p && near()) break; p = null; st.face(0); } /* うしろを向かないと見えないきずは、さがさない */ const e = st.eyeAt(1); aim = p || [e[0] - 6, e[1] + cv.clientHeight * (night ? 0.075 : 0.012)]; if (!P.on) { P.x = aim[0] + 190; P.y = aim[1] + 240; } }
    P.on = go; if (go) { const q = Math.min(1, dt * 3.2); P.x += (aim[0] + Math.sin(t * 1.1) * 9 - P.x) * q; P.y += (aim[1] + Math.cos(t * 0.9) * 7 - P.y) * q; }
    const g = smooth(0.8, 1, k); for (const o of eyes) o.material.opacity = g * (0.75 + 0.25 * Math.sin(t * 3)); back.move(t, smooth(0.55, 1, k)); st.light(k); st.frame(now); }
  return { open(seed = 5) { if (on) return; st = getStage(); st.canvas = cv; D = makeVisitors(seed); for (const v of D.list) v.open.arms = true; st.onFind = st.onEye = st.onFace = st.onLit = none; st.load(D.list); st.wide = { y: 1.0, h: 1.95, x: 0.2 }; glow(); back ??= crowd(st.scene); no = 0; aim = null; on = true; t0 = performance.now(); last = 0; requestAnimationFrame(frame); }, close() { if (!on) return; on = false; back.P.visible = false; st.P.on = false; st.tool = "lens"; st.wide = null; }, get on() { return on; }, /** 確かめ用 */ skip(sec) { t0 -= sec * 1000; } };
}
