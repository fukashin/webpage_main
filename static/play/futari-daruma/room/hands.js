// 手を、決めた所へとどかせる計算（肩とひじ）。大筆・おみくじ・鐘のつなで使う
import * as T from "three";
import { V } from "./kit.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function makeHands(b) {
  const sh = V(), u = V(), el = V(), hin = V(), dl = V(), f = V(), pal = V(), W = V(), tmp = V(), tmp2 = V(), bx = V(), by = V(), bz = V(), m4 = new T.Matrix4(), qp = new T.Quaternion(), qu = new T.Quaternion(), ql = new T.Quaternion(), qh = new T.Quaternion(), qr = new T.Quaternion(), qt = new T.Quaternion(), I = new T.Quaternion();
  const miss = { left: 0, right: 0 }; // 届かなかった長さ（確かめ用）
  /** 体から見た所（左が +x、前が +z）→ 世界の所 */
  const local = (o, x, y, z) => { const s = Math.sin(b.yaw), c = Math.cos(b.yaw); return o.set(b.x + x * c + z * s, y, b.z - x * s + z * c); };
  const shoulder = (B, n, o) => { const up = B[n + "UpperArm"]; up.parent.updateWorldMatrix(true, false); up.updateWorldMatrix(false, false); return o.setFromMatrixPosition(up.matrixWorld); };
  /** 手首を W へ、手の向きを q へ。k: 効かせる強さ（0〜1） */
  function reach(B, n, W, q, k, more = null) { // more（卓球だけ）: hint ひじの向き（体から見て）、pole ひじの向き（世界）、turn 前のコマのひねり（つなげて、手首が裏返るのを防ぐ）
    const m = n === "left" ? 1 : -1, up = B[n + "UpperArm"], lo = B[n + "LowerArm"], ha = B[n + "Hand"], a = lo.position.length(), c = ha.position.length();
    shoulder(B, n, sh); up.parent.getWorldQuaternion(qp);
    u.subVectors(W, sh); miss[n] = k > 0.95 ? Math.max(0, u.length() - (a + c) * 0.995) : 0; const d = clamp(u.length(), 0.1, (a + c) * 0.995); u.normalize(); local(tmp, m * (more?.hint?.[0] ?? 0.55), more?.hint?.[1] ?? -1, more?.hint?.[2] ?? -0.35).sub(local(tmp2, 0, 0, 0)); if (more?.pole) tmp.copy(more.pole); tmp.addScaledVector(u, -tmp.dot(u)).normalize(); // ひじは、外の下へ
    const ca = clamp((a * a + d * d - c * c) / (2 * a * d), -1, 1); el.copy(u).multiplyScalar(ca).addScaledVector(tmp, Math.sqrt(1 - ca * ca)); dl.copy(u).multiplyScalar(d).addScaledVector(el, -a).normalize(); hin.crossVectors(el, dl).normalize();
    // 休みの形: 腕は ±x、ひじの軸は -m*y
    const basis = (o, dir) => { bx.copy(dir).multiplyScalar(m); by.copy(hin).multiplyScalar(-m); bz.crossVectors(bx, by); return o.setFromRotationMatrix(m4.makeBasis(bx, by, bz)); };
    basis(qu, el); basis(ql, dl);
    // 手首のひねりの半分は、前腕で受ける
    qr.copy(ql).invert().multiply(q); if (qr.w < 0) qr.set(-qr.x, -qr.y, -qr.z, -qr.w); if (more) { const a = 2 * Math.atan2(qr.x, qr.w), p = more.turn ?? a; more.turn = p + (a - p) - Math.round((a - p) / (2 * Math.PI)) * 2 * Math.PI; ql.multiply(qt.setFromAxisAngle(bx.set(1, 0, 0), more.turn * 0.6)); } else { qt.set(qr.x, 0, 0, qr.w).normalize(); ql.multiply(I.identity().slerp(qt, 0.6)); }
    up.quaternion.slerp(qr.copy(qp).invert().multiply(qu), k); lo.quaternion.slerp(qr.copy(qu).invert().multiply(ql), k); ha.quaternion.slerp(qr.copy(ql).invert().multiply(q), k);
  }
  /** 点 G を通る軸 p（親指の側が上）の棒をにぎる。slide: 届かないとき、軸に沿ってすべってよい長さ（m）。aim: 指の向き（体から見て、内側・上・前） */
  function grip(B, n, G, p, k, { slide = 0, aim = [0.55, 0, 1] } = {}) {
    const m = n === "left" ? 1 : -1; local(f, -m * aim[0], aim[1], aim[2]).sub(local(tmp, 0, 0, 0)); f.addScaledVector(p, -f.dot(p)).normalize();
    bx.copy(f).multiplyScalar(m); bz.copy(p); by.crossVectors(bz, bx); pal.copy(by).negate(); W.copy(G).addScaledVector(f, -0.078).addScaledVector(pal, -0.03); qh.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
    if (slide) { shoulder(B, n, sh); const L = (B[n + "LowerArm"].position.length() + B[n + "Hand"].position.length()) * 0.99; for (let i = 0, s = 0; i < 3; i++) { const ov = W.distanceTo(sh) - L; if (ov > 0 && s < slide) { const q = Math.min(slide - s, ov * 1.6); s += q; W.addScaledVector(p, q); } } }
    reach(B, n, W, qh, k);
  }
  /** 胸の前で手を合わせる。gap: 手のひらの間（m） */
  function pray(B, k, gap = 0) {
    for (const n of ["left", "right"]) { const m = n === "left" ? 1 : -1; local(f, 0, 0.86, 0.5).sub(local(tmp, 0, 0, 0)).normalize(); local(by, m, 0, 0).sub(local(tmp, 0, 0, 0)); bx.copy(f).multiplyScalar(m); bz.crossVectors(bx, by); qh.setFromRotationMatrix(m4.makeBasis(bx, by, bz)); local(W, m * (0.018 + gap / 2), 1.1, 0.21); reach(B, n, W, qh, k); }
  }
  /** 手の行き先が切りかわったとき（id が変わったとき）、飛ばずになめらかに移す。o は世界の点 */
  const glide = () => { let id = null; const was = V(), off = V(); return (o, now, dt, w = 9) => { if (now !== id) { if (id !== null) off.copy(was).sub(o); id = now; } off.multiplyScalar(Math.exp(-dt * w)); o.add(off); was.copy(o); return o; }; };
  return { glide, miss, local, reach, grip, pray };
}
