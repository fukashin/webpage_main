// 市街戦（試作）のルール。画面・声・AI からはなれた、計算だけの部分。乱数は種から（同じ種なら同じ試合）
// 戦うのはロボット。機体は全部同じ。差がつくのは「どこにいるか」だけ: 高さ・射線・遮蔽・見つかっているか
export const W = 25, H = 19, FH = 0.9, EYE = 0.45, TEAM = 4;
const half = [ // 青がわ（下）。赤がわは、真ん中を中心に 180 度まわした所に、同じ形で置く
  { name: "病院", mate: "ホテル", x: 2, y: 11, w: 4, d: 3, n: 3 }, { name: "学校", mate: "デパート", x: 8, y: 13, w: 5, d: 3, n: 2 },
  { name: "銀行", mate: "駅", x: 15, y: 12, w: 3, d: 3, n: 4 }, { name: "マンション", mate: "タワー", x: 3, y: 6, w: 3, d: 3, n: 5 } ];
export const BUILD = half.flatMap((b) => [{ ...b }, { ...b, name: b.mate, x: W - b.x - b.w, y: H - b.y - b.d }]).map(({ mate, ...b }, id) => ({ id, ...b }));
const cars = [[9, 9], [11, 11], [10, 7], [6, 10], [6, 15], [14, 16], [13, 11], [7, 12]]; export const CARS = cars.flatMap(([x, y]) => [[x, y], [W - 1 - x, H - 1 - y]]);
/** 塀・コンテナ（h = 高さ）。通れない。低い階からは向こうが見えず、高い階からは、こえて見える */
const walls = [[8, 11, 1.1], [16, 10, 1.1], [12, 12, 1.1], [10, 11, 1.1], [1, 15, 1.1], [2, 15, 1.1], [3, 15, 1.1], [18, 13, 1.1], [18, 14, 1.1], [22, 14, 1.9], [23, 14, 1.9], [7, 8, 1.9], [7, 9, 1.1], [1, 9, 1.1], [2, 9, 1.1], [6, 17, 1.1], [15, 17, 1.1], [16, 16, 1.1], [10, 17, 1.1], [20, 16, 1.9], [21, 16, 1.9]]; export const WALLS = walls.flatMap(([x, y, h]) => [[x, y, h], [W - 1 - x, H - 1 - y, h]]);
export const ZONE = { x: 12, y: 9, rx: 2, ry: 1 }; export const inPlaza = (p) => p.f === 0 && Math.abs(p.x - ZONE.x) <= ZONE.rx && Math.abs(p.y - ZONE.y) <= ZONE.ry;
/** 効かせるルール。切ると、待ちの強さがどう変わるかを sim.mjs で見る */
export const RULES = { zone: true, reveal: true, dial: true, suppress: true, drone: true, mortar: true, shift: true, blast: true, spot: true, sound: true, parts: true };
export const TUNE = { goal: 45, limit: 300, walk: 1.05, run: 1.6, stairs: 1.8, hp: 100, dmg: 26, fire: 1.6, aim: 1, view: 15, stealth: 7, roofStealth: 10, droneOn: 12, droneWait: 18, mortarFirst: 20, mortarWait: 45, mortarFly: 3.5, turn: 40, soon: 15, bombs: 2, plant: 5, fuse: 1.5, drop: 2, defuse: 3 };

/** 装備。1 機に 1 つ。dmg = 1 発の威力（体力 100） */
export const GEAR = {
  std: { name: "標準", mark: "", dmg: 26, text: "くせがなく、1 発の威力がいちばん高い" },
  silent: { name: "消音", mark: "消", dmg: 22, text: "撃っても、銃声・割れた窓・光が出ない。威力は低い" },
  blade: { name: "近接", mark: "刃", dmg: 13, text: "気づかれずにとなりまで行けば一撃で、相手は報告もできない。気づかれていたら、浅い傷だけ。銃はとても弱い" },
  scout: { name: "観測", mark: "観", dmg: 21, text: "22 マス先まで見え、かくれた敵も見つけやすい。見ている敵に、味方の弾がよく当たる" } };
/** 強化パーツ。ビルの中に落ちている。拾った機体にすぐ付く */
export const PARTS = {
  armor: { name: "装甲板", text: "耐久が 35 ふえる" }, repair: { name: "修理キット", text: "耐久が 50 もどる" }, legs: { name: "軽い足", text: "動きが 1.3 倍はやい" },
  sole: { name: "消音ソール", text: "歩いても足音なし・走っても小さい" }, scope: { name: "スコープ", text: "弾が 1.2 倍当たりやすい" }, rapid: { name: "早うち", text: "撃つ間が 2 割みじかい" } };
export const has = (u, k) => u.parts.includes(k);
export const gearOf = (u) => GEAR[u.gear];

// ---------- 場所（マス × 階）。f: 0 = 道、1〜n = その階、n+1 = 屋上 ----------
const at = Array.from({ length: H }, () => Array(W).fill(null)); for (const b of BUILD) for (let y = b.y; y < b.y + b.d; y++) for (let x = b.x; x < b.x + b.w; x++) at[y][x] = b;
const car = new Set(CARS.map(([x, y]) => x + "," + y)); export const buildAt = (x, y) => at[y]?.[x] ?? null, isCar = (x, y) => car.has(x + "," + y); const wall = new Map(WALLS.map(([x, y, h]) => [x + "," + y, h])), stuck = (x, y) => isCar(x, y) || wall.has(x + "," + y);
const top = at.map((L, y) => L.map((b, x) => (b ? b.n * FH : wall.get(x + "," + y) ?? 0)));
export const NODES = [], IDX = new Map(), key = (x, y, f) => (y * W + x) * 8 + f;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const b = at[y][x]; if (!b) { if (!stuck(x, y)) add(x, y, 0, null); } else for (let f = 1; f <= b.n + 1; f++) add(x, y, f, b); }
function add(x, y, f, b) { const edge = b && (x === b.x || y === b.y || x === b.x + b.w - 1 || y === b.y + b.d - 1); const n = { i: NODES.length, x, y, f, b, roof: !!b && f === b.n + 1, edge: !b || edge, z: b ? (f - 1) * FH : 0, to: [] }; IDX.set(key(x, y, f), n); NODES.push(n); }
export const node = (x, y, f) => (x < 0 || x >= W || y < 0 || y >= H ? undefined : IDX.get(key(x, y, f))); // 端の外は無し（見ないと、左の端が右の端とつながる）
// NODES は爆破で詰まるので、番号では引かない
for (const n of NODES) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const diag = dx && dy, b = buildAt(n.x + dx, n.y + dy), m = n.b ? (b === n.b ? node(n.x + dx, n.y + dy, n.f) : n.f === 1 && !b && !diag ? node(n.x + dx, n.y + dy, 0) : null) : b ? (diag ? null : node(n.x + dx, n.y + dy, 1)) : node(n.x + dx, n.y + dy, 0); if (!m) continue; if (diag && (!!buildAt(n.x + dx, n.y) !== !!n.b || !!buildAt(n.x, n.y + dy) !== !!n.b || stuck(n.x + dx, n.y) || stuck(n.x, n.y + dy))) continue; n.to.push([m.i, diag ? 1.41 : 1, 0]); }
for (const b of BUILD) { const cx = b.x + (b.w >> 1), cy = b.y + (b.d >> 1); for (let f = 1; f <= b.n; f++) { const a = node(cx, cy, f), c = node(cx, cy, f + 1); a.to.push([c.i, 0, 1]); c.to.push([a.i, 0, 1]); } b.stair = [cx, cy]; }

/** ビルの高さを、試合の形に合わせる（爆破で低くなる）。NODES には、いまある場所だけが入る。射線の覚えも、街の形ごとに分ける */
const ALL = NODES.slice(), FULL = BUILD.map((b) => b.n), memo = new Map(); let cur = "";
export function city(h = FULL) { const k = h.join(); if (k === cur) return; cur = k; h.forEach((n, i) => { const b = BUILD[i]; b.n = n; for (let y = b.y; y < b.y + b.d; y++) for (let x = b.x; x < b.x + b.w; x++) top[y][x] = n * FH; }); NODES.length = 0; for (const n of ALL) { if (n.b) { n.gone = n.f > n.b.n + 1; n.roof = n.f === n.b.n + 1; } if (!n.gone) NODES.push(n); } if (!memo.has(k)) { if (memo.size > 24) for (const q of memo.keys()) if (q !== FULL.join()) { memo.delete(q); break; } memo.set(k, [new Map(), new Map()]); } [seen, viewed] = memo.get(k); }
/** 緊急用のはしご: 広場から遠い側の外かべに 1 本。どの階からも道まで一気に降りる（登れない）。to の 3 つめは、かかる秒 */
export const slide = (f) => 0.65 + 0.3 * f; { const D = [[0, -1], [0, 1], [-1, 0], [1, 0]]; for (let i = 0; i < BUILD.length; i += 2) { const b = BUILD[i], L = ALL.filter((n) => n.b === b && n.f === 1 && n.edge).flatMap((n) => D.map(([dx, dy]) => ({ n, dx, dy, o: buildAt(n.x + dx, n.y + dy) ? null : node(n.x + dx, n.y + dy, 0) }))).filter((c) => c.o && !(c.n.x === b.stair[0] && c.n.y === b.stair[1])).sort((p, q) => Math.hypot(q.o.x - 12, q.o.y - 9) - Math.hypot(p.o.x - 12, p.o.y - 9))[0]; for (const [m, x, y, dx, dy] of [[b, L.n.x, L.n.y, L.dx, L.dy], [BUILD[i + 1], W - 1 - L.n.x, H - 1 - L.n.y, -L.dx, -L.dy]]) { m.ladder = { x, y, dx, dy }; const o = node(x + dx, y + dy, 0); for (let f = 2; f <= m.n + 1; f++) node(x, y, f).to.push([o.i, 0, slide(f)]); } } }
const secs = (e, speed = TUNE.walk) => (e[2] === 1 ? TUNE.stairs : e[2] || e[1] / speed);
/** 射線: 目の高さどうしを結び、あいだのビルに当たらないか。自分と相手のいるマスは見ない（窓から外が見える） */
let seen = new Map(), viewed = new Map();
export function los(a, b) { const k = a.i < b.i ? a.i * 4096 + b.i : b.i * 4096 + a.i; let v = seen.get(k); if (v === undefined) seen.set(k, (v = trace(a, b))); return v; }
function trace(a, b) {
  if (a.b && a.b === b.b && a.f === b.f) return true; if (a.b && !a.edge && !a.roof) return false; if (b.b && !b.edge && !b.roof) return false;
  const dx = b.x - a.x, dy = b.y - a.y, za = a.z + EYE, zb = b.z + EYE, N = Math.ceil(Math.hypot(dx, dy) * 6); if (!N) return false; // 同じマスの上下の階
  const L = Math.hypot(dx, dy); if (Math.abs(a.z - b.z) > L * 1.5) return false; // 高い窓の真下は死角
  for (let i = 1; i < N; i++) { const t = i / N, x = Math.round(a.x + dx * t), y = Math.round(a.y + dy * t); if ((x === a.x && y === a.y) || (x === b.x && y === b.y)) continue; if (za + (zb - za) * t < top[y][x]) return false; }
  return true;
}
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** その場所から見える場所（道と、窓・屋上） */
export function view(n) { let v = viewed.get(n.i); if (!v) viewed.set(n.i, (v = NODES.filter((m) => m !== n && m.edge && Math.hypot(m.x - n.x, m.y - n.y) <= TUNE.view && los(n, m)))); return v; }
/** 遮蔽: 撃たれにくさ（1 = 丸見え）。窓・屋上・車のかげ。高い所からは、車ごしに撃てる。同じ階に入られたら、窓は役に立たない */
export function cover(t, s) {
  if (t.b && t.b === s.b && t.f === s.f) return 1; if (t.b) return t.roof ? (s.z > t.z + 0.5 ? 0.9 : 0.6) : 0.5;
  const dx = s.x - t.x, dy = s.y - t.y, L = Math.hypot(dx, dy) || 1; if ((s.z - t.z) / L > 0.3) return 1;
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if ((x || y) && stuck(t.x + x, t.y + y) && (x * dx + y * dy) / L / Math.hypot(x, y) > 0.75) return 0.45; return 1;
}
/** 道を探す（かかる秒数で）。avoid(node) → 足す秒 */
export function path(from, to, avoid = null) {
  if (to.gone || from.gone) return null; const D = new Float64Array(ALL.length).fill(Infinity), P = new Int32Array(ALL.length).fill(-1), Q = [[0, from.i]]; D[from.i] = 0;
  while (Q.length) { let k = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[k][0]) k = i; const [d, i] = Q[k]; Q[k] = Q[Q.length - 1]; Q.pop(); if (d > D[i]) continue; if (i === to.i) break; for (const q of ALL[i].to) { const j = q[0]; if (ALL[j].gone) continue; const e = d + secs(q) + (avoid ? avoid(ALL[j]) : 0); if (e < D[j]) { D[j] = e; P[j] = i; Q.push([e, j]); } } }
  if (D[to.i] === Infinity) return null; const L = []; for (let i = to.i; i !== from.i; i = P[i]) L.push(ALL[i]); return { time: D[to.i], way: L.reverse() };
}

// ---------- 試合 ----------
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export function newGame({ seed = 1, rules = {}, gear = [] } = {}) {
  city(); const rnd = rng(seed), R = { ...RULES, ...rules }, xs = [7, 11, 13, 17], units = [];
  for (const side of [0, 1]) xs.forEach((x, k) => { const n = side ? node(W - 1 - x, 0, 0) : node(x, H - 1, 0); units.push({ id: side * TEAM + k, side, no: k + 1, at: n, way: [], step: 0, run: false, hp: TUNE.hp, sup: 0, cool: 0, aim: 0, target: null, still: 0, shots: 0, fired: -9, order: "hold", mark: null, dead: false, fire: "free", free: -9, asked: -99, job: null, plan: null, quiet: false, stepAt: 0, gear: gear[side]?.[k] ?? "std", cut: 0, parts: [], max: TUNE.hp, search: null }); });
  return { t: 0, R, units, rnd, parts: R.parts ? scatter(rng(seed + 999)) : [], found: [new Set(), new Set()], lost: [new Set(), new Set()], empty: [new Set(), new Set()], h: FULL.slice(), goals: goalList(rng(seed + 7777)), turn: 0, charges: [], fuses: [], alarm: [null, null], glass: new Set(), sounds: [[], []], since: [new Map(), new Map()], stock: [TUNE.bombs, TUNE.bombs], plans: [[], []], score: [0, 0], known: [new Map(), new Map()], drone: [0, 1].map((side) => ({ side, on: false, x: 0, y: 0, to: null, left: 0, ready: 0 })), mortar: [0, 1].map(() => ({ ready: TUNE.mortarFirst })), shells: [], events: [], over: null, seen: [new Set(), new Set()] };
}
/** 目標の順番: 広場 → ある建物の屋上 → 反対側の同じ形の建物の屋上 → 広場 … （どちらの側も同じだけ近い） */
function goalList(r) { const p = half.map((_, i) => i * 2).sort(() => r() - 0.5), L = [null]; for (let k = 0; k < 8; k++) { const i = p[k % p.length], f = r() < 0.5 ? 0 : 1; L.push(BUILD[i + f], BUILD[i + 1 - f], null); } return L; }
/** パーツを置く: 4 組のビルから 3 組。両側の同じ場所に、同じ物を 1 つずつ */
function scatter(r) { const mix = (L) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; }, T = mix(Object.keys(PARTS)), P = []; mix(half.map((_, i) => i * 2)).slice(0, 3).forEach((i, k) => { const L = ALL.filter((n) => n.b === BUILD[i] && !n.roof), n = L[Math.floor(r() * L.length)]; for (const m of [n, node(W - 1 - n.x, H - 1 - n.y, n.f)]) P.push({ id: P.length, kind: T[k], n: m, by: null }); }); return P; }
/** その側が「まだ部品がある」と思っているビルか。敵に取られても、見ていなければ分からない */
export const partsIn = (G, b, side) => !G.empty[side].has(b.id) && G.parts.some((p) => p.n.b === b); // empty = もう無いと分かったビル
export const partShown = (G, p, side) => G.found[side].has(p.id) && !G.lost[side].has(p.id) && p.by?.side !== side;
function take(G, u, p) { p.by = u; const o = 1 - u.side; G.empty[u.side].add(p.n.b.id); if (G.seen[o].has(u.id)) { G.empty[o].add(p.n.b.id); G.lost[o].add(p.id); say(G, { k: "stolen", side: o, p }); } u.parts.push(p.kind); if (p.kind === "armor") { u.max += 35; u.hp += 35; } if (p.kind === "repair") u.hp = Math.min(u.max, u.hp + 50); say(G, { k: "part", u, p }); }
/** パーツさがし: 分かっていれば取りに行く。分からなければ、近い階から 1 つずつ見て回る */
function seek(G, u) { const s = u.search, p = G.parts.find((p) => p.n.b === s.b && partShown(G, p, u.side)); let to = p?.n; if (!to) { if (!partsIn(G, s.b, u.side) || !(s.fs = s.fs.filter((f) => f <= s.b.n)).length) { u.search = null; G.empty[u.side].add(s.b.id); say(G, { k: "nopart", u, b: s.b }); return; } const f = s.fs.shift(); if (u.at.b === s.b && u.at.f === f) return; to = node(...s.b.stair, f); } const w = path(u.at, to); if (!w) { u.search = null; return; } u.way = w.way; u.step = 0; u.order = "move"; }
export const goalOf = (G) => (G.R.shift ? G.goals[G.turn] : null);
/** 次の目標。知らせるのは、変わる 15 秒前から。まだなら undefined */
export const nextGoal = (G) => (G.R.shift && goalLeft(G) <= TUNE.soon ? G.goals[G.turn + 1] : undefined); export const goalLeft = (G) => TUNE.turn * (G.turn + 1) - G.t;
export const atGoal = (n, b) => (b ? n.b === b && n.roof : inPlaza(n)), inGoal = (G, n) => atGoal(n, goalOf(G)), goalName = (b) => (b ? `${b.name}の屋上` : "広場");
const say = (G, e) => { G.events.push({ t: G.t, ...e }); };
export const alive = (G, side) => G.units.filter((u) => u.side === side && !u.dead);
/** 命令。to: 行き先（node）、mark: 制圧する場所（node） */
export function order(G, u, act, { to = null, mark = null, run = false, quiet = false } = {}) {
  if (u.dead || G.over) return false; if (act !== "plant") u.job = null; u.search = null; if (act !== "suppress") u.quiet = quiet && !run;
  if (act === "search") { if (!to?.n) return false; const at = u.at.b === to ? u.at.f : 1; Object.assign(u, { way: [], step: 0, run: false, mark: null, order: "move", search: { b: to, fs: Array.from({ length: to.n }, (_, i) => i + 1).sort((a, b) => Math.abs(a - at) - Math.abs(b - at)) } }); return true; }
  if (act === "escape") { const b = u.at.b; if (!b || u.at.f < 2) return false; const l = b.ladder, a = path(u.at, node(l.x, l.y, u.at.f)); if (!a) return false; Object.assign(u, { way: [...a.way, node(l.x + l.dx, l.y + l.dy, 0)], step: 0, run: false, mark: null, order: "move" }); return true; }
  if (act === "plant") { if (!G.R.blast || !canPlant(G, u.side, to)) return false; const p = NODES.filter((n) => n.b === to && n.f === 1 && n.edge).map((n) => ({ n, p: path(u.at, n) })).filter((x) => x.p).sort((a, b) => a.p.time - b.p.time)[0]; if (!p) return false; if (p.p.way[0] !== u.way[0]) u.step = 0; Object.assign(u, { way: p.p.way, run, order: "plant", mark: null, job: { b: to, left: TUNE.plant } }); return true; }
  if (act === "move") { const from = u.step > 0 && u.way[0] ? u.at : u.at, p = path(from, to); if (!p) return false; if (!p.way.length) { u.way = []; u.order = "hold"; return true; } if (p.way[0] !== u.way[0]) u.step = 0; Object.assign(u, { way: p.way, run, order: "move", mark: null }); return true; }
  if (act === "hold") { Object.assign(u, { way: [], step: 0, run: false, order: "hold", mark: null }); return true; }
  if (act === "suppress") { if (!G.R.suppress) return false; Object.assign(u, { way: [], step: 0, order: "suppress", mark, until: G.t + 9 }); return true; }
  return false;
}
/** 爆薬: 1 階で 5 秒かけてしかける。1 試合に 2 つ */
export const canPlant = (G, side, b) => b.n > 1 && !G.charges.some((c) => c.side === side && c.b === b) && G.stock[side] > G.units.filter((u) => !u.dead && u.side === side && u.job && u.job.b !== b).length;
export function detonate(G, side, b = null) { const L = G.charges.filter((c) => c.side === side && (!b || c.b === b)); if (!L.length || G.over) return false; G.charges = G.charges.filter((c) => !L.includes(c)); for (const c of L) { G.fuses.push({ ...c, at: G.t + TUNE.fuse }); say(G, { k: "fuse", side, b: c.b }); } return true; }
/** 上の 2 階ぶんがくずれる。上にいた機体は落ちて大きく傷つく（味方も） */
function collapse(G, { b, side }) { const was = b.n, n = Math.max(1, was - TUNE.drop); G.h[b.id] = n; city(G.h); say(G, { k: "collapse", b, was, n, side }); for (const u of G.units) { if (u.at.b === b) { const f = u.at.f, x = u.at.x, y = u.at.y; if (f > n) u.at = node(x, y, n + 1); if (!u.dead) { u.way = []; u.step = 0; u.job = null; u.search = null; u.order = "hold"; u.mark = null; u.sup = 1; u.shots = 0; hurt(G, u, f > n + 1 ? 75 : f === n + 1 ? 45 : 15, null, "fall"); } } else if (u.way.some((m) => m.gone)) { const to = u.way[u.way.length - 1]; if (!order(G, u, "move", { to: to.gone ? node(to.x, to.y, n + 1) : to, run: u.run })) order(G, u, "hold"); } if (u.mark?.gone) u.mark = null; } for (const K of G.known) for (const [id, k] of K) if (k.n.gone) K.delete(id); for (const p of G.parts) if (p.n.gone) p.n = node(p.n.x, p.n.y, n + 1); for (const s of G.shells) if (s.n.gone) s.n = node(s.n.x, s.n.y, n + 1); G.charges = G.charges.filter((c) => c.b !== b || n > 1); }
/** いま撃ってよいか（「撃たずに待つ」機体は、「撃て」「今だ」と言われるまで撃たない） */
export const mayFire = (G, u) => u.fire === "free" || G.t < u.free; export const release = (G, u) => { u.free = G.t + 8; };
export function sendDrone(G, side, x, y) { const d = G.drone[side]; if (!G.R.drone || G.t < d.ready || G.over) return false; if (!d.on) { d.on = true; d.x = side ? W / 2 : W / 2; d.y = side ? -1 : H; d.left = TUNE.droneOn; } d.to = { x, y }; return true; }
export function fireMortar(G, side, n) { const m = G.mortar[side]; if (!G.R.mortar || G.t < m.ready || G.over) return false; m.ready = G.t + TUNE.mortarWait; G.shells.push({ side, n, at: G.t + TUNE.mortarFly }); say(G, { k: "shell", side, n }); return true; }
/** 砲撃が n に落ちたとき、at にいる機体に当たるか（味方にも当たる） */
export const inBlast = (n, at) => Math.hypot(at.x - n.x, at.y - n.y) <= 1.7 && (n.b ? at.b === n.b : !at.b);
/** 砲撃で当たってしまう味方 */
export const ownInBlast = (G, side, n) => G.units.filter((u) => u.side === side && !u.dead && inBlast(n, u.at));
export const moving = (u) => u.way.length > 0;
/** side が、いま相手 e を見ているか */
function spots(G, s, e) { if (!los(s.at, e.at)) return false; const d = dist(s.at, e.at), eye = s.gear === "scout"; if (d > (eye ? 22 : TUNE.view)) return false; if (e.gear !== "silent" && G.t - e.fired < 1.5) return true; if (moving(e) && e.quiet) return d <= (e.gear === "blade" ? 3 : e.at.b ? 6 : 9) * (eye ? 1.7 : 1); if (moving(e) || !e.at.b) return true; return d <= (e.at.roof ? TUNE.roofStealth : TUNE.stealth) * (eye ? 1.7 : 1); }
function hurt(G, u, dmg, by, how, blind = !by || !(G.t - (G.known[u.side].get(by.id)?.t ?? -99) < 3)) { if (u.dead) return; u.hp -= dmg; if (u.hp <= 0) { u.dead = true; u.hp = 0; u.way = []; say(G, { k: "down", u, by, how, blind }); } else say(G, { k: "hit", u, by, how, blind: how === "gun" && blind }); }
export function tick(G, dt = 0.1) {
  if (G.over) return; city(G.h); G.t += dt; const U = G.units; if (G.R.shift && G.turn < G.goals.length - 2) { const was = nextGoal(G); if (G.t >= TUNE.turn * (G.turn + 1)) { G.turn++; G.told = false; say(G, { k: "goal", b: goalOf(G) }); } else if (was !== undefined && !G.told) { G.told = true; say(G, { k: "next", b: was }); } }
  // 動く
  for (const u of U) { if (u.dead) continue; u.sup = Math.max(0, u.sup - dt * 0.2); u.cool -= dt; u.still += dt;
    if (u.way.length) { const next = u.way[0], e = u.at.to.find(([i]) => i === next.i), sec = secs(e, (u.run ? TUNE.run : u.quiet ? TUNE.walk * 0.6 : TUNE.walk) * (has(u, "legs") ? 1.3 : 1)); if (e[2] > 0 && e[2] !== 1 && !u.sliding) { u.sliding = true; say(G, { k: "slide", u }); if (G.R.sound && !G.seen[1 - u.side].has(u.id) && alive(G, 1 - u.side).some((v) => Math.hypot(v.at.x - u.at.x, v.at.y - u.at.y) < 9)) sound(G, 1 - u.side, u.at, "step"); } u.step += (dt / sec) * (1 - 0.35 * u.sup); u.still = 0; u.shots = 0; if (u.step >= 1) { u.at = next; u.way.shift(); u.step = 0; u.sliding = false; if (!u.way.length) { if (!u.job) u.order = "hold"; u.run = false; say(G, { k: "arrive", u }); } } }
    if (u.order === "suppress" && G.t > u.until) { u.order = "hold"; u.mark = null; } }
  // パーツ: 同じ階に入ると見つかる。ふむと拾う
  for (const p of G.parts) if (p.by) { const o = 1 - p.by.side, u = partShown(G, p, o) && U.find((u) => !u.dead && u.side === o && u.at.b === p.n.b && u.at.f === p.n.f); if (u) { G.lost[o].add(p.id); G.empty[o].add(p.n.b.id); say(G, { k: "stolen", side: o, p }); if (u.search) { u.way = []; u.step = 0; } } } else for (const u of U) { if (u.dead || u.at.b !== p.n.b || u.at.f !== p.n.f) continue; if (!G.found[u.side].has(p.id)) { G.found[u.side].add(p.id); say(G, { k: "found", u, p }); if (u.search) { u.way = []; u.step = 0; } } if (u.at === p.n) { take(G, u, p); break; } }
  for (const u of U) if (!u.dead && u.search && !u.way.length) seek(G, u);
  // 爆薬をしかける・はずす・くずれる
  for (const u of U) if (!u.dead && !u.way.length && u.at.b && u.at.f === 1) { const b = u.at.b; if (u.job?.b === b) { if (u.job.left === TUNE.plant) for (const e of U) if (!e.dead && e.side !== u.side && e.at.b === b) { G.alarm[e.side] = { b, t: G.t }; say(G, { k: "noise", side: e.side, b }); break; } u.job.left -= dt; if (u.job.left <= 0) { u.job = null; u.order = "hold"; G.stock[u.side]--; G.charges.push({ side: u.side, b, t: G.t }); say(G, { k: "planted", u, b }); } } else { const c = G.charges.find((c) => c.b === b && c.side !== u.side); if (c && u.still > TUNE.defuse) { G.charges = G.charges.filter((x) => x !== c); say(G, { k: "defused", u, b }); } } }
  for (const f of G.fuses.filter((f) => f.at <= G.t)) collapse(G, f); G.fuses = G.fuses.filter((f) => f.at > G.t);
  // ドローン
  for (const d of G.drone) if (d.on) { const L = Math.hypot(d.to.x - d.x, d.to.y - d.y); if (L > 0.1) { const k = Math.min(1, (3.2 * dt) / L); d.x += (d.to.x - d.x) * k; d.y += (d.to.y - d.y) * k; } else d.left -= dt; let lost = false; for (const e of U) if (!e.dead && e.side !== d.side && !e.target && (e.at.edge || e.at.roof) && Math.hypot(e.at.x - d.x, e.at.y - d.y) < 6 && G.rnd() < 0.05 * dt) lost = true; if (lost || d.left <= 0) { d.on = false; d.ready = G.t + TUNE.droneWait; say(G, { k: lost ? "droneDown" : "droneBack", side: d.side }); } }
  // 見つける
  for (const side of [0, 1]) { const now = new Set(), d = G.drone[side]; for (const e of U) { if (e.dead || e.side === side) continue; const byEye = U.some((s) => !s.dead && s.side === side && spots(G, s, e)), byDrone = d.on && (!e.at.b || e.at.roof ? Math.hypot(e.at.x - d.x, e.at.y - d.y) < 4.5 : e.at.edge && Math.hypot(e.at.x - d.x, e.at.y - d.y) < 3.5); if (byEye || byDrone) { now.add(e.id); if (!G.seen[side].has(e.id)) G.since[side].set(e.id, G.t); if (!G.seen[side].has(e.id) && !(G.t - (G.known[side].get(e.id)?.t ?? -99) < 5)) say(G, { k: "spot", side, e, how: byEye ? "eye" : "drone" }); G.known[side].set(e.id, { n: e.at, t: G.t }); } } G.seen[side] = now; for (const [id, k] of G.known[side]) if (U[id].dead || G.t - k.t > 12) G.known[side].delete(id); }
  if (G.R.sound) steps(G);
  // 撃つ
  for (const u of U) { if (u.dead || u.run || (u.job && !u.way.length)) { u.target = null; continue; } if (u.sup >= 0.85) continue;
    if (u.gear === "blade") { const e = U.find((e) => !e.dead && e.side !== u.side && e.at.f === u.at.f && Math.hypot(e.at.x - u.at.x, e.at.y - u.at.y) < 1.6 && los(u.at, e.at)); u.cut = e && mayFire(G, u) && u.cool <= 0 ? u.cut + dt : 0; if (u.cut > 0.4) { u.cut = 0; slash(G, u, e); continue; } }
    if (u.order === "suppress" && u.mark && los(u.at, u.mark)) { if (u.cool > 0) continue; u.cool = 0.45; shoot(G, u, u.mark, U.filter((e) => !e.dead && e.side !== u.side && e.at.f === u.mark.f && Math.hypot(e.at.x - u.mark.x, e.at.y - u.mark.y) < 1.7 && los(u.at, e.at))[0], true); continue; }
    let best = null, bs = 0; for (const e of U) { if (e.dead || e.side === u.side || !G.seen[u.side].has(e.id) || !los(u.at, e.at) || dist(u.at, e.at) > TUNE.view) continue; const c = chance(G, u, e) * (e === u.target ? 1.25 : 1) * (1 + (TUNE.hp - e.hp) / 200); if (c > bs) { bs = c; best = e; } }
    if (best && !mayFire(G, u)) { if (G.t - u.asked > 9) say(G, { k: "ask", u, e: best }); u.asked = G.t; best = null; } if (best && u.fire !== "free") u.free = Math.max(u.free, G.t + 3);
    if (best !== u.target) { u.target = best; u.aim = TUNE.aim + (moving(u) ? 0.5 : 0); } if (!best) continue; u.aim -= dt; if (u.aim > 0 || u.cool > 0) continue; u.cool = TUNE.fire * (has(u, "rapid") ? 0.8 : 1) * (0.85 + 0.3 * G.rnd()); shoot(G, u, best.at, best, false); }
  // 砲撃
  for (const s of G.shells.filter((s) => s.at <= G.t)) { say(G, { k: "boom", n: s.n, side: s.side }); for (const e of U) { if (e.dead) continue; const d = Math.hypot(e.at.x - s.n.x, e.at.y - s.n.y); if (!inBlast(s.n, e.at)) continue; const top = e.at.b ? e.at.b.n + 1 - e.at.f : 0, dmg = !e.at.b ? 65 : top === 0 ? 75 : top === 1 ? 35 : 15; e.sup = 1; hurt(G, e, dmg * (1 - d * 0.2), null, "shell"); } } G.shells = G.shells.filter((s) => s.at > G.t);
  // 広場
  if (G.R.zone) { const c = [0, 1].map((s) => alive(G, s).filter((u) => inGoal(G, u.at)).length); G.hold = c[0] && !c[1] ? 0 : c[1] && !c[0] ? 1 : c[0] ? "x" : null; if (G.hold === 0 || G.hold === 1) G.score[G.hold] += dt; }
  const L = [0, 1].map((s) => alive(G, s).length), win = !L[0] && !L[1] ? "draw" : !L[1] ? 0 : !L[0] ? 1 : G.R.zone && G.score[0] >= TUNE.goal ? 0 : G.R.zone && G.score[1] >= TUNE.goal ? 1 : null;
  if (win !== null) end(G, win, !L[0] || !L[1] ? "kill" : "zone"); else if (G.t >= TUNE.limit) { const a = G.score[0] - G.score[1] || L[0] - L[1]; end(G, a > 0.5 ? 0 : a < -0.5 ? 1 : "draw", "time"); }
}
function end(G, win, why) { G.over = { win, why }; say(G, { k: "over", win, why }); }
/** 当たる見こみと、その内わけ。{ p, why: [[わけ, 倍率], …] } */
export function odds(G, u, e, list = true) {
  const s = u.at, t = e.at, d = dist(s, t), c = cover(t, s), why = list ? [] : null, slope = (s.z - t.z) / (Math.hypot(s.x - t.x, s.y - t.y) || 1); let p = Math.max(0.16, 0.66 - 0.028 * d); const mul = (k, w) => { p *= k; why?.push([w, k]); }; why?.push([`距離 ${Math.round(d)} マス`, p]);
  if (t.b && t.b === s.b && t.f === s.f) why?.push(["同じ階で、かくれる所なし", 1]); else if (c < 1) mul(c, t.b ? (t.roof ? "相手は屋上のへり" : "相手は窓の中") : "相手は物かげ"); else if (slope > 0.3 && list && nearCover(t)) why.push(["上からなので、物かげが効かない", 1]);
  if (slope < -0.25) mul(0.85, "下から撃ち上げ"); if (moving(e)) mul(e.run ? 0.5 : 0.65, e.run ? "相手は走っている" : "相手は動いている"); else if (c < 1 && e.still > 4 && G.t - e.fired > 4) mul(0.8, "相手は身を低くしている");
  if (moving(u)) mul(0.4, "動きながら撃つ"); if (has(u, "scope")) mul(1.2, "スコープ"); if (G.R.suppress && u.sup > 0.05) mul(1 - 0.7 * u.sup, "撃たれて、ねらえない"); if (G.R.dial && e.shots > 1.05) mul(1 + Math.min(1, (e.shots - 1) * 0.16), "相手は同じ場所から撃ちつづけている"); const h = G.R.spot ? helped(G, u, e) : 0; if (h) mul(h, h > 1.3 ? "観測の機体が見ている" : "味方かドローンが見ている"); return { p: Math.min(0.95, p), why };
}
const nearCover = (t) => [-1, 0, 1].some((y) => [-1, 0, 1].some((x) => stuck(t.x + x, t.y + y)));
/** 観測の助け: 撃つ機体のほかに、だれかが相手を見ている */
const helped = (G, u, e) => { let k = 0; const d = G.drone[u.side]; if (d.on && Math.hypot(e.at.x - d.x, e.at.y - d.y) < 4.5 && (!e.at.b || e.at.roof || e.at.edge)) k = 1.2; for (const v of G.units) if (v.id !== u.id && !v.dead && v.side === u.side && los(v.at, e.at) && dist(v.at, e.at) <= (v.gear === "scout" ? 22 : TUNE.view)) k = Math.max(k, v.gear === "scout" ? 1.45 : 1.2); return k; };
export const chance = (G, u, e) => odds(G, u, e, false).p;
/** 音。場所は 2 マスほどぼけていて、何階か・何機かは分からない。k: "step" 足音・"gun" 見えない所からの銃声・"from" 消音の弾が来た方（もっとぼける） */
function sound(G, side, n, k, blur = 2) { const s = { x: n.x + (G.rnd() - 0.5) * blur * 2, y: n.y + (G.rnd() - 0.5) * blur * 2, t: G.t, k }; G.sounds[side] = [...G.sounds[side].filter((q) => G.t - q.t < 4), s]; say(G, { k: "sound", side, s }); }
function steps(G) { for (const e of G.units) { if (e.dead || !moving(e) || e.quiet || (has(e, "sole") && !e.run) || G.t < e.stepAt) continue; e.stepAt = G.t + (e.run ? 0.9 : 1.4); const o = 1 - e.side; if (G.seen[o].has(e.id)) continue; const far = e.run ? (has(e, "sole") ? 5 : 9) : 5; if (alive(G, o).some((v) => Math.hypot(v.at.x - e.at.x, v.at.y - e.at.y) < (moving(v) ? far * 0.5 : far))) sound(G, o, e.at, "step"); } }
/** 近接: 相手の側のだれかに 1.5 秒より長く見られていたら、浅い傷だけ。気づかれていなければ一撃で、何にやられたかも伝わらない */
export const sneaking = (G, u) => { const o = 1 - u.side; return !G.seen[o].has(u.id) || G.t - (G.since[o].get(u.id) ?? G.t) < 1.5; };
function slash(G, u, e) { const o = e.side, blind = sneaking(G, u); say(G, { k: "slash", u, n: e.at }); u.cool = 2.6; hurt(G, e, blind ? 999 : 30, u, "blade", blind); if (blind) { G.known[o].delete(u.id); G.seen[o].delete(u.id); } }
function shoot(G, u, n, e, wild) { u.fired = G.t; u.shots += wild ? 0.35 : 1; const hit = e && G.rnd() < chance(G, u, e) * (wild ? 0.3 : 1); if (e && G.R.suppress) e.sup = Math.min(1, e.sup + (wild ? 0.17 : 0.15)); say(G, { k: "shot", u, n, hit: !!hit, wild }); const mute = u.gear === "silent"; if (!mute && u.at.b && !u.at.roof && !G.glass.has(u.at.i)) { G.glass.add(u.at.i); say(G, { k: "glass", n: u.at }); } if (hit) hurt(G, e, gearOf(u).dmg, u, "gun");
  // 撃つと場所がばれる: 見える所に相手がいれば、はっきり。だれからも見えなければ、銃声だけ
  if (mute) { if (hit && G.R.sound) sound(G, 1 - u.side, u.at, "from", 3); return; }
  if (G.R.reveal) { const o = 1 - u.side, L = alive(G, o); if (L.some((v) => dist(v.at, u.at) < 20 && los(v.at, u.at))) G.known[o].set(u.id, { n: u.at, t: G.t }); else if (G.R.sound && L.some((v) => Math.hypot(v.at.x - u.at.x, v.at.y - u.at.y) < 16)) sound(G, o, u.at, "gun", 1.5); } }
/** 名前（人に見せる・声で言う） */
export const nameOf = (n) => (n.b ? `${n.b.name}の${n.roof ? "屋上" : n.f + "階"}` : inPlaza(n) ? "広場" : `${n.b ? "" : near(n)}の道`);
const near = (n) => BUILD.reduce((a, b) => { const d = Math.hypot(b.x + b.w / 2 - 0.5 - n.x, b.y + b.d / 2 - 0.5 - n.y); return d < a[0] ? [d, b.name] : a; }, [99, ""])[1];
city();
