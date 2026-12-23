// 部屋や外の景色を作るときの道具（模様・角の丸い箱・影）。set.mjs と shrine.mjs が使う
import * as T from "three";

export const D = Math.PI / 180, V = (x, y, z) => new T.Vector3(x, y, z);
let seed = 7; export const reseed = (n) => { seed = n; }; export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
export const tex = (w, h, draw, rep) => {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }); draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...rep); }
  return t;
};
export const shade = (hex, k) => "#" + new T.Color(hex).multiplyScalar(k).getHexString();
/** 板の模様 */
export const planks = (base, n, { w = 1024, h = 1024, joint = true, vary = 0.16 } = {}) => tex(w, h, (g) => {
  const b = h / n;
  for (let i = 0; i < n; i++) {
    let x = joint ? -rnd() * w * 0.5 : 0;
    while (x < w) {
      const len = joint ? w * (0.45 + rnd() * 0.4) : w; g.fillStyle = shade(base, 1 - vary / 2 + rnd() * vary); g.fillRect(x, i * b, len, b);
      g.save(); g.beginPath(); g.rect(x, i * b, len, b); g.clip(); g.globalAlpha = 0.1; g.strokeStyle = shade(base, 0.5); g.lineWidth = 1.6;
      for (let k = 0; k < 9; k++) { const y = i * b + rnd() * b, a = rnd() * 7; g.beginPath(); g.moveTo(x, y); for (let q = 0; q <= 8; q++) g.lineTo(x + (len * q) / 8, y + Math.sin(q * 0.9 + a) * b * 0.07); g.stroke(); }
      g.restore(); g.fillStyle = shade(base, 0.55); g.globalAlpha = 0.55; if (joint) g.fillRect(x, i * b, 3, b); g.globalAlpha = 1; x += len;
    }
    g.fillStyle = shade(base, 0.5); g.globalAlpha = 0.6; g.fillRect(0, i * b, w, 3); g.globalAlpha = 1;
  }
});
export const M = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, ...o });
export const glowing = (color, o = {}) => new T.MeshBasicMaterial({ color, ...o });

export function rbox(w, h, d, r = 0.02) {
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01); const s = new T.Shape(), x = w / 2 - r, y = h / 2 - r;
  s.moveTo(-x, -y - r + r * 0); s.absarc(x, -y, r * 0.999, -Math.PI / 2, 0); s.absarc(x, y, r * 0.999, 0, Math.PI / 2); s.absarc(-x, y, r * 0.999, Math.PI / 2, Math.PI); s.absarc(-x, -y, r * 0.999, Math.PI, Math.PI * 1.5);
  const g = new T.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: 0, bevelThickness: 0, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * r) / 2);
  // 前と後ろの角も丸める
  const g2 = new T.ExtrudeGeometry(s, { depth: Math.max(1e-4, d - 2 * r), bevelEnabled: true, bevelSize: 0, bevelOffset: -r, bevelThickness: r, bevelSegments: 4, curveSegments: 4 });
  const s2 = new T.Shape(); const X = w / 2, Y = h / 2, q = r; s2.moveTo(-X + q, -Y); s2.lineTo(X - q, -Y); s2.quadraticCurveTo(X, -Y, X, -Y + q); s2.lineTo(X, Y - q); s2.quadraticCurveTo(X, Y, X - q, Y); s2.lineTo(-X + q, Y); s2.quadraticCurveTo(-X, Y, -X, Y - q); s2.lineTo(-X, -Y + q); s2.quadraticCurveTo(-X, -Y, -X + q, -Y);
  g.dispose(); g2.dispose();
  const o = new T.ExtrudeGeometry(s2, { depth: Math.max(1e-4, d - 2 * r), bevelEnabled: true, bevelSize: r, bevelOffset: -r, bevelThickness: r, bevelSegments: 3, curveSegments: 4 });
  o.translate(0, 0, -(d - 2 * r) / 2); return o;
}

/** S に物を足す道具 */
export function makeTools(S) {
  const add = (geo, mat, p = [0, 0, 0], r = [0, 0, 0], to = S, sh = 3) => { const m = new T.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r.map((a) => a * D)); m.castShadow = !!(sh & 1); m.receiveShadow = !!(sh & 2); to.add(m); return m; };
  const box = (w, h, d, mat, p, r, to, rr = 0.015) => add(rbox(w, h, d, rr), mat, p, r, to);
  const cyl = (a, b, h, mat, p, r, to, n = 24) => add(new T.CylinderGeometry(a, b, h, n), mat, p, r, to);
  const ball = (r, mat, p, sc, to) => { const m = add(new T.SphereGeometry(r, 20, 14), mat, p, [0, 0, 0], to); if (sc) m.scale.set(...sc); return m; };
  // ---- 影（足もとの、ぼんやりした暗さ） ----
  const soft = tex(128, 128, (g) => { const a = g.createRadialGradient(64, 64, 8, 64, 64, 64); a.addColorStop(0, "rgba(30,14,10,.62)"); a.addColorStop(0.55, "rgba(30,14,10,.34)"); a.addColorStop(1, "rgba(30,14,10,0)"); g.fillStyle = a; g.fillRect(0, 0, 128, 128); });
  const shadeM = new T.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }), blob = (w, d, p, yaw = 0, o = 1) => { const m = add(new T.PlaneGeometry(w, d), o === 1 ? shadeM : Object.assign(shadeM.clone(), { opacity: o }), p, [-90, 0, yaw], S, 0); m.renderOrder = 1; return m; };
  return { add, box, cyl, ball, soft, blob };
}

/** 体の影。返す関数を、毎コマ (体の様子, 骨) で呼ぶ */
export function bodyShadow(S, { add, blob }) {
  // 影だけを落とす、体の身がわり
  const ghostM = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), ghosts = [["hips", "head", 0.15], ["head", null, 0.15], ["leftUpperLeg", "leftLowerLeg", 0.07], ["rightUpperLeg", "rightLowerLeg", 0.07], ["leftLowerLeg", "leftFoot", 0.055], ["rightLowerLeg", "rightFoot", 0.055], ["leftUpperArm", "leftLowerArm", 0.06], ["rightUpperArm", "rightLowerArm", 0.06], ["leftLowerArm", "leftHand", 0.055], ["rightLowerArm", "rightHand", 0.055]].map(([a, b, r]) => { const m = add(b ? new T.CylinderGeometry(r, r, 1, 10) : new T.SphereGeometry(r, 14, 10), ghostM, undefined, undefined, S, 1); m.frustumCulled = false; return [m, a, b]; });
  const feetBlob = [blob(0.34, 0.42, [0, 0.016, 0], 0, 0.8), blob(0.34, 0.42, [0, 0.016, 0], 0, 0.8)], bodyBlob = blob(0.85, 0.85, [0, 0.015, 0], 0, 0.55), pa = V(), pb = V(), Yx = V(0, 1, 0);
  return (body, B) => {
    if (B) { for (const [m, a, b] of ghosts) { B[a].getWorldPosition(pa); if (!b) { m.position.copy(pa).y += 0.1; continue; } B[b].getWorldPosition(pb); m.position.lerpVectors(pa, pb, 0.5); pb.sub(pa); m.scale.y = pb.length(); m.quaternion.setFromUnitVectors(Yx, pb.normalize()); }
      body.feet.forEach((f, i) => { const m = feetBlob[i]; m.position.x = f.x + Math.sin(f.yaw) * 0.06; m.position.z = f.z + Math.cos(f.yaw) * 0.06; m.rotation.z = f.yaw; m.material.opacity = 0.8 * (1 - Math.min(1, f.y * 7)); }); B.hips.getWorldPosition(pa); bodyBlob.position.x = pa.x; bodyBlob.position.z = pa.z; bodyBlob.material.opacity = 0.5 * (1 - body.sit); }
  };
}
