// 座っているとき、あいている手をひざの上に置く。身ぶりや、カップを持つ手など、ひざからはなれる手は、ももの中へもぐらない高さまで持ち上げる
import * as T from "three";
import { V } from "./kit.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (x) => ((x = clamp(x, 0, 1)), x * x * (3 - 2 * x)), SIDES = ["left", "right"];
/** ももの太さ（m）。ももの付け根 0 → ひざ 1 を 0.1 きざみで（Dot-Tripo01 の体を計った） */
const THICK = [0.092, 0.092, 0.087, 0.083, 0.076, 0.072, 0.067, 0.061, 0.056, 0.052, 0.052], thick = (f) => { f = clamp(f, 0, 1) * 10; const i = Math.min(9, Math.floor(f)); return THICK[i] + (THICK[i + 1] - THICK[i]) * (f - i); };
/** 手の置き方。f: ももの付け根 0 → ひざ 1 の、どこに手のひらを置くか。in: 指先を内へ向ける角度、down: 指先を下げる角度（手首を少しうかせて、そで口がももに入らないように）、up: 手のひらの骨と、ももの間（m）、out: 外へずらす割合 */
export const LAP = { f: 0.94, in: 0.2, down: 0.3, up: 0.021, out: 0, curl: [10, 20, 14], thumb: 10 };

export function makeLap(b, hands) {
  const st = { w: { left: 0, right: 0 }, v: { left: 0, right: 0 }, lift: { left: [0, 0], right: [0, 0] }, more: { left: { hint: [0.3, -1, -0.2] }, right: { hint: [0.3, -1, -0.2] } } };
  const legs = SIDES.map(() => ({ h: V(), a: V(), n: V(), L: 1 })), p = V(), q = V(), F = V(), N = V(), W = V(), side = V(), bx = V(), bz = V(), up = V(0, 1, 0), m4 = new T.Matrix4(), qh = new T.Quaternion(), gq = new T.Quaternion(), gr = new T.Quaternion(), q0 = new T.Quaternion(), own = new T.Quaternion();
  const at = (o, node) => o.setFromMatrixPosition(node.matrixWorld);
  /** 点 p（太さ r）が、ももの中にあるとき、あと何 m 上げれば出るか */
  const need = (p, r) => { let m = 0; for (const l of legs) { q.subVectors(p, l.h); const f = q.dot(l.a) / l.L; if (f < 0 || f > 1.08) continue; q.addScaledVector(l.a, -f * l.L); const y = q.dot(l.n), x2 = Math.max(0, q.lengthSq() - y * y), R = thick(f) + r; if (x2 < R * R) m = Math.max(m, Math.sqrt(R * R - x2) - y); } return m; };
  /** want: 左右の手を置く場所（f。0 = 置かない）、using: 左右の手を身ぶりに使っている強さ、grip: 左右の手で物を持っている強さ（どちらも 0〜1） */
  function tick(B, dt, want, using, grip) {
    const s = b.seat.in ? 0 : b.sit; if (s < 0.02) { for (const n of SIDES) { st.w[n] = st.v[n] = 0; st.lift[n].fill(0); } return; }
    SIDES.forEach((n, i) => { const l = legs[i], U = B[n + "UpperLeg"], K = B[n + "LowerLeg"]; K.updateWorldMatrix(true, false); at(l.h, U); at(l.a, K).sub(l.h); l.L = l.a.length(); l.a.divideScalar(l.L); l.n.copy(up).addScaledVector(l.a, -l.a.y).normalize(); });
    side.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw)); const on = ease((s - 0.3) / 0.45), near = ease((s - 0.1) / 0.3); // 腰を下ろす途中から、よけはじめる
    SIDES.forEach((n, i) => {
      const m = i ? -1 : 1, U = B[n + "UpperArm"], g = st.lift[n], fw = (o) => (o.x - b.x) * Math.sin(b.yaw) + (o.z - b.z) * Math.cos(b.yaw);
      // 1) ももにもぐらない高さまで、肩から上げる
      own.copy(U.quaternion); U.parent.updateWorldMatrix(true, false); U.parent.getWorldQuaternion(gq); let sum = 0; const turn = (a) => U.quaternion.premultiply(gr.setFromAxisAngle(side, -a).premultiply(q0.copy(gq).invert()).multiply(gq));
      for (let k = 0; k < 7; k++) {
        U.updateWorldMatrix(false, true); const z0 = fw(at(W, U)); let a = 0; const see = (r) => { const d = need(p, r); if (d > 0) a = Math.max(a, d / Math.max(0.12, fw(p) - z0)); };
        at(p, B[n + "Hand"]); see(0.045); for (const [f, r] of [["MiddleProximal", 0.02], ["LittleProximal", 0.018], ["IndexDistal", 0.012], ["MiddleDistal", 0.012], ["LittleDistal", 0.012], ["ThumbDistal", 0.012]]) { at(p, B[n + f]); see(r); }
        if (a < 0.001 || sum > 1.3) break; a = Math.min(a, 0.4); sum += a; turn(a);
      }
      sum *= near; if (sum > g[0]) { g[0] = Math.min(sum, g[0] + 14 * dt); g[1] = 0; } else { g[1] += ((sum - g[0]) * 100 - 20 * g[1]) * dt; g[0] = Math.max(sum, g[0] + g[1] * dt); } // 上げるのはすぐ、もどすのはゆっくり
      U.quaternion.copy(own); { const a = g[0] * (1 - grip[i]); if (a > 1e-4) turn(a); }
      // 2) あいていれば、ひざの上へ
      const to = (want[i] ? 1 : 0) * on * (1 - Math.max(using[i], grip[i])); st.v[n] += ((to - st.w[n]) * 100 - 20 * st.v[n]) * dt; st.w[n] = clamp(st.w[n] + st.v[n] * dt, 0, 1); if (want[i]) st.f = { ...st.f, [n]: st.f?.[n] === undefined ? want[i] : st.f[n] + (want[i] - st.f[n]) * Math.min(1, dt * 4) };
      const k = ease(st.w[n]); if (k < 0.002) return; const l = legs[i], f = st.f[n];
      N.copy(l.n).addScaledVector(side, m * LAP.out).normalize(); N.addScaledVector(l.a, -N.dot(l.a)).normalize(); F.copy(l.a).multiplyScalar(Math.cos(LAP.in)).addScaledVector(q.crossVectors(N, l.a), (q.dot(side) * m > 0 ? -1 : 1) * Math.sin(LAP.in));
      p.copy(l.h).addScaledVector(l.a, f * l.L).addScaledVector(N, thick(f)); const c = Math.cos(LAP.down), d = Math.sin(LAP.down); q.copy(F); F.multiplyScalar(c).addScaledVector(N, -d); N.multiplyScalar(c).addScaledVector(q, d);
      W.copy(p).addScaledVector(N, LAP.up).addScaledVector(F, -0.1); bx.copy(F).multiplyScalar(m); bz.crossVectors(bx, N); qh.setFromRotationMatrix(m4.makeBasis(bx, N, bz));
      hands.reach(B, n, W, qh, k, st.more[n]);
      for (const o of ["Index", "Middle", "Ring", "Little"]) ["Proximal", "Intermediate", "Distal"].forEach((j, x) => { const r = B[n + o + j]?.rotation; if (r) r.z += ((-m * LAP.curl[x] * Math.PI) / 180 - r.z) * k; });
      const th = (LAP.thumb * Math.PI) / 180; for (const [j, x, y] of [["Metacarpal", 0.55, 0.1], ["Proximal", 0.15, 0.45], ["Distal", 0, 0.6]]) { const r = B[n + "Thumb" + j]?.rotation; if (r) { r.x += (th * x - r.x) * k; r.y += (m * th * y - r.y) * k; } }
    });
  }
  return { tick, st, need, legs };
}
