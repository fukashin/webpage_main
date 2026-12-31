// 前転。体のまん中（腰のあたり）で回り、いちばん低い所が、いつも地面にふれるようにする
/** 回り終わるまでの秒 */ export const ROLL = 0.66;
/** 進みぐあい k → 回った角度 */ export const turn = (k) => 6.28318 * (k - Math.sin(6.28318 * k) * 0.055);
/** node を a だけ前へ回す。pts = 体の丸み [高さ, 前後, 半径]（回す前の場所）、c = 回るまん中 [高さ, 前後]、amt = 地面へ合わせる強さ */
export function tumble(node, a, pts, c, amt = 1, y0 = 0) { const s = Math.sin(a), k = Math.cos(a); let m = 9; for (const [y, z, r] of pts) m = Math.min(m, y * k - z * s - r); node.rotation.x = a; node.position.y = y0 - (m + y0) * amt; node.position.z = c[1] - (c[0] * s + c[1] * k); return m; }
