// 手首に無理のない腕の形をさがす係。手の中の 1 点（ラケットの面のまん中・手のひら）を決めた所に置いたまま、手の向きとひじの場所を、毎コマ少しずつ良いほうへ動かす
import * as T from "three";

const over = (x, l) => (x > l ? x - l : x < -l ? x + l : 0), V = () => new T.Vector3(), Q = () => new T.Quaternion();
/** 曲げてよい大きさ（rad）。flex: 手のひら・甲のほう、side: 親指・小指のほう、turn: 前腕のひねり。out: ひじを体のまん中からはなす長さ（m） */
export const WRIST = { flex: 0.55, side: 0.22, turn: 1.0, out: 0.25 };

const RATE = 20; // 手の向きとひじの回りが変わる速さの上限（rad/秒）

export function makeWrist(body, hands, n, point, axis) { // point: 手の骨から見た、決めた所に置く点。axis: 手の骨から見た、向きを見る軸（ラケットの先・指）
  const m = n === "left" ? 1 : -1, sh = V(), W = V(), u = V(), el = V(), dl = V(), hin = V(), pole = V(), side = V(), e = V(), y = V(), d = V(), f = V(), bx = V(), by = V(), bz = V(), o = V(), m4 = new T.Matrix4(), ql = Q(), qr = Q(), q = Q(), qt = Q(), best = Q(), was = Q(), qd = Q();
  const N = 4, K = 18, st = { q: Q(), phi: 0, on: false, W, pole, flex: 0, side: 0, turn: 0 }, r0 = new Float64Array(K), r1 = new Float64Array(K), J = new Float64Array(K * N), A = new Float64Array(N * (N + 1)), x = new Float64Array(N);
  let a = 0, c = 0, sy = 0, cy = 1, wt = 0, phi0 = 0;
  /** 手の向き qh・ひじの回り phi のときの、無理の大きさ */
  function cost(qh, phi, at, want, r) {
    W.copy(point).applyQuaternion(qh).negate().add(at); u.subVectors(W, sh); const L = u.length(), dd = Math.max(0.1, Math.min((a + c) * 0.995, L)); u.normalize();
    pole.set(m * 0.75 * cy - 0.3 * sy, -1, -m * 0.75 * sy - 0.3 * cy); pole.addScaledVector(u, -pole.dot(u)).normalize(); side.crossVectors(u, pole); pole.multiplyScalar(Math.cos(phi)).addScaledVector(side, Math.sin(phi));
    const ca = Math.max(-1, Math.min(1, (a * a + dd * dd - c * c) / (2 * a * dd))); el.copy(u).multiplyScalar(ca).addScaledVector(pole, Math.sqrt(1 - ca * ca)); dl.copy(u).multiplyScalar(dd).addScaledVector(el, -a).normalize(); hin.crossVectors(el, dl).normalize();
    bx.copy(dl).multiplyScalar(m); by.copy(hin).multiplyScalar(-m); bz.crossVectors(bx, by); ql.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
    qr.copy(ql).invert().multiply(qh); if (qr.w < 0) qr.set(-qr.x, -qr.y, -qr.z, -qr.w); const tn = 2 * Math.atan2(qr.x, qr.w); f.set(1, 0, 0).applyQuaternion(qr.invert()); const fl = Math.atan2(f.y, f.x), sd = Math.atan2(f.z, Math.hypot(f.x, f.y)); st.flex = fl; st.side = sd; st.turn = tn;
    y.set(0, 1, 0).applyQuaternion(qh).sub(want.n); d.copy(axis).applyQuaternion(qh).sub(want.d); e.copy(sh).addScaledVector(el, a); const ox = e.x - body.x, oz = e.z - body.z, ex = (ox * cy - oz * sy) * m, ez = ox * sy + oz * cy;
    r[0] = 3.2 * over(fl, WRIST.flex) + 0.3 * fl; r[1] = 4.5 * over(sd, WRIST.side) + 0.4 * sd; r[2] = 2.6 * over(tn, WRIST.turn) + 0.22 * tn;
    r[3] = want.wn * y.x; r[4] = want.wn * y.y; r[5] = want.wn * y.z; r[6] = want.wd * d.x; r[7] = want.wd * d.y; r[8] = want.wd * d.z;
    r[9] = 9 * Math.max(0, WRIST.out - ex); r[10] = 8 * Math.max(0, e.y - sh.y + 0.06); r[11] = 0.25 * phi; r[12] = 12 * Math.max(0, L - (a + c) * 0.99); r[13] = 5 * Math.max(0, -0.14 - ez);
    qd.copy(was).invert().premultiply(qh); const g = (qd.w < 0 ? -2 : 2) * wt; r[14] = g * qd.x; r[15] = g * qd.y; r[16] = g * qd.z; r[17] = wt * (phi - phi0); // 前のコマから、急に変えない
    let s = 0; for (let i = 0; i < K; i++) s += r[i] * r[i]; return s;
  }
  const turn = (o2, qh, i, h) => { qt.set(i === 0 ? h / 2 : 0, i === 1 ? h / 2 : 0, i === 2 ? h / 2 : 0, 1).normalize(); return o2.copy(qt).multiply(qh); };
  /** at: 点を置く所（世界）、want: { n 手の甲の向き, d 軸の向き, wn・wd それぞれの大事さ }。st.q・st.W・st.pole に答えが入る */
  function solve(B, at, want, dt, times = 3) {
    const up = B[n + "UpperArm"]; a = B[n + "LowerArm"].position.length(); c = B[n + "Hand"].position.length(); up.parent.updateWorldMatrix(true, false); up.updateWorldMatrix(false, false); sh.setFromMatrixPosition(up.matrixWorld); sy = Math.sin(body.yaw); cy = Math.cos(body.yaw);
    if (!st.on) { st.on = true; st.phi = 0; st.q.copy(want.q); times = 40; wt = 0; } else wt = Math.min(1.2, 0.5 / (60 * Math.max(dt, 1 / 240)));
    const top = times > 9 ? 9 : dt * RATE; was.copy(st.q); phi0 = st.phi;
    let now = cost(st.q, st.phi, at, want, r0), lam = 0.08;
    for (let k = 0; k < times; k++) {
      const h = 1e-3; for (let i = 0; i < N; i++) { if (i < 3) cost(turn(q, st.q, i, h), st.phi, at, want, r1); else cost(st.q, st.phi + h, at, want, r1); for (let j = 0; j < K; j++) J[j * N + i] = (r1[j] - r0[j]) / h; }
      for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) { let s = i === j ? lam : 0; for (let l = 0; l < K; l++) s += J[l * N + i] * J[l * N + j]; A[i * (N + 1) + j] = s; } let s = 0; for (let l = 0; l < K; l++) s -= J[l * N + i] * r0[l]; A[i * (N + 1) + N] = s; }
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { const g = A[j * (N + 1) + i] / A[i * (N + 1) + i]; for (let l = i; l <= N; l++) A[j * (N + 1) + l] -= g * A[i * (N + 1) + l]; }
      for (let i = N - 1; i >= 0; i--) { let s = A[i * (N + 1) + N]; for (let j = i + 1; j < N; j++) s -= A[i * (N + 1) + j] * x[j]; x[i] = s / A[i * (N + 1) + i]; }
      const len = Math.hypot(x[0], x[1], x[2]), kq = len > 0.35 ? 0.35 / len : 1, dp = Math.max(-0.3, Math.min(0.3, x[3])); qt.set((x[0] * kq) / 2, (x[1] * kq) / 2, (x[2] * kq) / 2, 1).normalize(); best.copy(qt).multiply(st.q); const p2 = st.phi + dp, s2 = cost(best, p2, at, want, r1);
      if (s2 < now) { st.q.copy(best); st.phi = p2; now = s2; r0.set(r1); lam *= 0.5; } else lam *= 6;
    }
    const ag = was.angleTo(st.q); if (ag > top) { best.copy(was).slerp(st.q, top / ag); st.q.copy(best); } st.phi = Math.max(phi0 - top, Math.min(phi0 + top, st.phi)); cost(st.q, st.phi, at, want, r0); st.cost = now; return st;
  }
  return { st, solve, reset: () => { st.on = false; } };
}
