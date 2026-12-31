// 空の町の並び方。まん中の島と、まわりのジャンルの島と、光る橋。歩ける所と高さもここで決める
export const D = Math.PI / 180, R0 = 26, RI = 16.5, FAR = 70, WIDE = 2.3;
/** 島の順（北から時計まわり）。サイトにジャンルが増えたら、あいた所に自動で足す */
const LOOK = {
  voice: ["#cf4fd6", -1.5], shooting: ["#7fae1c", 1], sim: ["#5b8def", 3.5], action: ["#ff7a4d", -2.5], slow: ["#57b86a", 5], board: ["#9b6cf0", 0.5],
  ai: ["#1fb6c9", 6], dot: ["#ffb81f", -2], together: ["#f2709c", 2.5], town: ["#3a4270", -3.5],
};
export const dir = (a) => [Math.sin(a * D), -Math.cos(a * D)];
export function makePlan(data) {
  const keys = [...data.genres.filter((g) => data.games.some((x) => x.genre === g.key)), ...(data.games.some((x) => x.genre === "town") ? [{ key: "town", en: "NIGHT TOWN", label: "夜の町", note: "いまのドットピアの町へ" }] : [])], step = 360 / keys.length;
  const isles = keys.map((g, i) => {
    const a = step / 2 + step * i, [x, z] = dir(a), [color, y] = LOOK[g.key] ?? ["#7d8aa5", 1], games = data.games.filter((x) => x.genre === g.key), n = games.length, span = Math.min(230, 46 * (n - 1));
    const I = { ...g, i, a, color, x: x * FAR, z: z * FAR, y, ry: -a * D, games: [] };
    const at = (deg, r) => { const u = deg * D + I.ry, s = Math.sin(u), c = Math.cos(u); return [I.x + s * r, I.z + c * r]; }; I.at = at; // deg 0 = まん中の島の方
    I.games = games.map((x, k) => { const deg = 180 + (n > 1 ? -span / 2 + (span / (n - 1)) * k : 0), p = at(deg, 11), s = at(deg, 7.2); return { ...x, isle: I, deg, x: p[0], z: p[1], y, ry: Math.atan2(I.x - p[0], I.z - p[1]), stand: s, color }; });
    return I;
  });
  const bridges = isles.map((I) => { const [dx, dz] = dir(I.a); return { I, dx, dz, r0: R0 - 1.2, r1: FAR - RI + 1.2 }; });
  /** 自分の島と、おとなりの島（町から南へはなれた所。橋はなく、空を飛んで行く）。R は広さで、自分の島は途中で変わる。公開版（homes: false）には無い */
  const homes = data.homes === false ? [] : [{ home: "mine", i: 100, label: "わたしの家", note: "記録のトロフィーが飾られる所", x: 0, y: 0, z: 250, ry: 0, R: 11, color: "#57b86a" }, { home: "panda", i: 101, label: "げんきなパンダの島", note: "おとなりさんの、できあがりの見本", x: 50, y: 0, z: 236, ry: 0, R: 19, color: "#f58bb3" }];
  const mix = (t) => t * t * (3 - 2 * t), isleOf = (x, z, pad = 0) => (Math.hypot(x, z) < R0 + pad ? null : isles.find((I) => Math.hypot(x - I.x, z - I.z) < RI + pad) ?? homes.find((H) => Math.hypot(x - H.x, z - H.z) < H.R + pad));
  /** 橋の上の割合（0〜1）と、まん中からのずれ */
  const onBridge = (b, x, z) => { const r = x * b.dx + z * b.dz, s = x * -b.dz + z * b.dx; return { r, s, t: (r - b.r0) / (b.r1 - b.r0) }; };
  /** 高さ。歩けない所は null */
  const ground = (x, z) => {
    if (Math.hypot(x, z) <= R0 - 0.7) return 0; const I = isles.find((I) => Math.hypot(x - I.x, z - I.z) <= RI - 0.7); if (I) return I.y; if (homes.some((H) => Math.hypot(x - H.x, z - H.z) <= H.R - 0.7)) return 0;
    for (const b of bridges) { const q = onBridge(b, x, z); if (q.t >= -0.05 && q.t <= 1.05 && Math.abs(q.s) <= WIDE) return b.I.y * mix(Math.max(0, Math.min(1, q.t))); }
    return null;
  };
  /** 歩ける所へ寄せる（ふちにそって、すべる） */
  const clamp = (x, z) => {
    if (ground(x, z) !== null) return [x, z]; const L = [], c = (cx, cz, R) => { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1; L.push([cx + (dx / d) * R, cz + (dz / d) * R]); };
    c(0, 0, R0 - 0.72); for (const I of isles) c(I.x, I.z, RI - 0.72); for (const H of homes) c(H.x, H.z, H.R - 0.72);
    for (const b of bridges) { const q = onBridge(b, x, z), r = Math.max(b.r0, Math.min(b.r1, q.r)), s = Math.max(-WIDE + 0.02, Math.min(WIDE - 0.02, q.s)); L.push([r * b.dx - s * b.dz, r * b.dz + s * b.dx]); }
    return L.sort((p, q) => Math.hypot(p[0] - x, p[1] - z) - Math.hypot(q[0] - x, q[1] - z))[0];
  };
  /** 島から島への道（橋の両はしを通る） */
  const route = (from, to) => { const L = [], leg = (I, out) => { const b = bridges[I.i], p = [b.r0 - 1, b.r1 + 1].map((r) => [r * b.dx, r * b.dz]); L.push(...(out ? p.reverse() : p)); }; if (from === to) return L; if (from) leg(from, true); if (to) leg(to, false); return L; };
  /** まん中の島の見どころ。橋の正面に来ないよう、橋と橋のあいだのうち、もとの向きにいちばん近い所へ置く（左右は同じ形） */
  const gaps = Array.from({ length: keys.length }, (_, k) => step * k).filter((a) => a > 1 && a < 176), seat = {}; for (const a of [45, 90, 135]) { const b = gaps.filter((x) => !Object.values(seat).includes(x)).sort((p, q) => Math.abs(p - a) - Math.abs(q - a) || p - q)[0] ?? a; seat[a] = b; } const rest = gaps.filter((x) => !Object.values(seat).includes(x)).sort((p, q) => q - p)[0], bench = rest ? [rest, 360 - rest] : [167, 193];
  const mid = (a, r) => { const [x, z] = dir(a); return { x: x * r, z: z * r, ry: -a * D, a }; };
  return { isles, homes, bridges, ground, clamp, route, isleOf, onBridge, games: isles.flatMap((I) => I.games), mid: { stage: mid(0, keys.length > 9 ? 17.5 : 19), news: mid(seat[45], 20.5), tower: mid(seat[90], 20), podium: mid(360 - seat[90], 19.5), fresh: mid(360 - seat[45], 20.5), home: mid(seat[135], 20), shop: mid(360 - seat[135], 20) }, /** 広場のベンチの向き */ bench };
}
