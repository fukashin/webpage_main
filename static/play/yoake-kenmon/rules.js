// 夜明けの検問（試作）のルール。画面・声からはなれた、計算だけの部分。乱数は種から（同じ種なら同じ夜）
// 街の形・射線・道さがしは、市街戦（../city/rules.mjs）のものを使う
import { W, H, NODES, BUILD, node, los, dist, path, city, rng, buildAt } from "./city.js?v=52e1ed76";
export { W, H, NODES, BUILD, node, los, dist, path, city, rng };
city(); const ALL = NODES.slice(), FULL = BUILD.map((b) => b.n);
export const B = (name) => BUILD.find((b) => b.name === name), BASE = B("銀行");
export const TUNE = {
  carTell: 262, carAt: 290, carGo: 350, // 迎えの車: 場所が分かる・来る・出る
  ammo: 130, wood: 5, fire: 2, bombs: 1,
  hp: 100, civHp: 45, walk: 1.25, civWalk: 1.1, stairs: 1.6, climb: 1.2, // climb = 味方がバリケードをこえる秒
  dark: 0.08, // 1 マスはなれるごとに、当たりにくくなる分（夜なので大きい）
  range: 13, close: 5, dmg: 26, rate: 0.8, see: 11, heal: 1.6,
  wall: [420, 240], build: 5, plant: 5, fuse: 1.5, burn: 11, burnDmg: 17, burnR: 1.8, fly: 2.5, fireWait: 12,
  push: 1.4, // バリケードの前の階にいる敵 1 体が、1 秒に押す強さ（たまるほど早くこわれる）
  smell: 15, quiet: 24, loud: 3.5,
  // 格闘: 弾がいらず、音もしない。当たると敵がよろける（stun 秒、かみつけない）。となりの 1 体にも当たる（sweep 倍）。poke = バリケードごしに突く
  club: 26, clubRate: 0.95, stun: 1.1, sweep: 0.7, poke: 9, pokeRate: 1.2, tire: 0.1, rest: 0.05, // tire = 1 回なぐるごとの疲れ（1 で息が切れる）・rest = なぐらない間、1 秒に休まる分
 
  // ほかのビルの物資: 箱をさがす秒・1 人のとき戸口で耳をすます秒・つかまれる秒・つかまれた時の痛手
  search: 3, listen: 4, grip: 6, grab: 14, weak: 0.3 }; // weak = つかまれている間の、なぐる力
/** 敵。speed = 1 秒に進むマス、stairs = 1 階のぼる秒、bite = かみつき、smash = バリケードへの痛手 */
export const FOES = {
  walk: { name: "歩く者", hp: 42, speed: 0.62, stairs: 2.6, bite: 9, smash: 8, size: 1 },
  run: { name: "走る者", hp: 26, speed: 1.55, stairs: 1.3, bite: 7, smash: 4, size: 1 },
  climb: { name: "登る者", hp: 34, speed: 1, stairs: 1.6, bite: 9, smash: 5, size: 1, wall: 0.95 }, // 外の壁を登って、屋上から入る（wall = 1 階ぶん登る秒）
  lurk: { name: "ひそむ者", hp: 46, speed: 0.9, stairs: 2, bite: 11, smash: 7, size: 1 }, // 暗い建物の中にかくれていて、入ってきた人につかみかかる
  turned: { name: "発症した仲間", hp: 260, speed: 1.4, stairs: 1.3, bite: 30, smash: 60, size: 1 },
  big: { name: "大型", hp: 260, speed: 0.45, stairs: 3.4, bite: 26, smash: 45, size: 2 } };
export const WAVES = [
  { at: 35, over: 18, dirs: 1, mix: { walk: 20 } },
  { at: 125, over: 24, dirs: 2, mix: { walk: 24, run: 8, climb: 4 } },
  { at: 220, over: 32, dirs: 3, mix: { walk: 34, run: 11, climb: 8, big: 2 } } ];
const DIRS = ["北", "南", "東", "西"], EDGE = { 北: (n) => n.y === 0, 南: (n) => n.y === H - 1, 東: (n) => n.x === W - 1, 西: (n) => n.x === 0 };
/** 迎えの車が来る所（どれか 1 つ） */
export const STOPS = [[12, 9], [4, 10], [20, 10], [12, 1], [12, 17]].map(([x, y]) => ALL.filter((n) => !n.b).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]);
/** 仕事ごとの、夜の働き。club なぐる力・acc 当たりやすさ・rate 撃つ間・speed 足・build ふさぐ速さ・strong ふさいだ物の強さ・heal 同じ階の人を治す・hp 体力・cool 火に平気 */
export const JOBS = {
  警官: { text: "射撃がうまい", acc: 1.2 }, 猟師: { text: "遠くまで、よく当てる。撃つ間は長い", acc: 1.55, rate: 1.4 }, 大工: { text: "ふさぐのが 2 倍速く、1.5 倍じょうぶ。ハンマーでなぐる力が強い", acc: 0.8, club: 1.4, build: 2, strong: 1.5 }, 看護師: { text: "同じ階の人のけがを治す", acc: 0.7, heal: 2.2, club: 0.8 },
  消防士: { text: "体力が多く、火に平気。おので、なぐる力がとても強い", acc: 0.9, club: 1.8, hp: 160, cool: true }, 学生: { text: "足がとても速い。物資を取りに行くのに向く", acc: 0.75, speed: 1.5, club: 0.8 }, 配達員: { text: "物資を 1.5 倍持って帰る", acc: 0.85, speed: 1.15, carry: 1.5 } };
export const CRATE = { ammo: { name: "弾", n: 90 }, wood: { name: "資材", n: 3 }, fire: { name: "焼夷弾", n: 1 } };

import { CREW } from "./names.js?v=52e1ed76";
/** となりのマス（はしごを除く）: [番号, 長さ, 階段か] */
const NEXT = ALL.map((n) => n.to.filter(([, , k]) => !k || k === 1)), NEAR = NEXT.map((L) => new Set(L.map(([j]) => j))), FLOOR = new Map(); for (const n of ALL) if (n.b) { const k = n.b.id * 8 + n.f; FLOOR.has(k) ? FLOOR.get(k).push(n) : FLOOR.set(k, [n]); }
/** 登る道: 道のマス ⇔ となりのビルの屋上のへり */
const UP = ALL.map(() => []); for (const g of ALL) if (!g.b) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const b = buildAt(g.x + dx, g.y + dy); if (b) UP[g.i].push([b, g.x + dx, g.y + dy]); }
const roofs = (g) => UP[g.i].map(([b, x, y]) => node(x, y, b.n + 1));
const say = (G, k, o = {}) => G.events.push({ k, t: G.t, ...o });
const mix = (L, r) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
/** many = 敵の数の倍率（むずかしさ）。guests = 検査で入れた人（いれば、はじめの隊員は 3 人） */
export function newGame({ seed = 1, many = 1, guests = null } = {}) {
  const crew = guests ? 3 : 4, team = crew + (guests?.length ?? 0);
  city(); const rnd = rng(seed), floor = (b, f) => ALL.filter((n) => n.b === b && n.f === f), units = [];
  const spots = mix(floor(BASE, 2), rnd), civ = mix(floor(BASE, 3), rnd);
  for (let i = 0; i < team; i++) { const u = person(i, false, i + 1, spots[i], 2), g = guests?.[i - crew]; u.name = CREW[i]; if (g) { u.name = g.name; u.job0 = g.job; u.gift = JOBS[g.job]; u.guest = g; u.turnAt = g.turnAt; u.hp = u.max = u.gift.hp ?? TUNE.hp; } units.push(u); }
  for (let i = 0; i < 6; i++) units.push(person(team + i, true, i + 1, civ[i], 3));
  const far = mix(BUILD.filter((b) => b !== BASE), rnd), crates = ["ammo", "wood", "ammo", "fire", "ammo", "wood"].map((kind, i) => { const b = far[i], L = floor(b, Math.min(b.n, 1 + Math.floor(rnd() * 2))); return { id: i, kind, n: L[Math.floor(rnd() * L.length)], by: null }; });
  // ひそむ者: 箱のあるビルに 0・1・1・2・2・3 体（どこに何体かは毎晩ちがう）、ほかのビルに 1〜2 体。6 割ほどは、戸口で物音が聞こえる
  const r2 = rng(seed + 777), some = mix([0, 1, 1, 2, 2, 3], r2), lurk = far.map((b, i) => ({ b, f: crates[i]?.n.f ?? 1 + Math.floor(r2() * 2), k: some[i] ?? 1 + Math.floor(r2() * 2), loud: r2() < 0.65 })).filter((l) => l.k);
  const waves = WAVES.map((w) => ({ ...w, from: mix(DIRS.slice(), rnd).slice(0, w.dirs) })), queue = [];
  waves.forEach((w, k) => { const L = mix(Object.entries(w.mix).flatMap(([kind, n]) => Array(Math.round(n * (k ? many : Math.min(many, 1.3)))).fill(kind)), rnd); L.forEach((kind, i) => queue.push({ at: w.at + (i / L.length) * w.over, kind, dir: w.from[Math.floor(rnd() * w.from.length)], wave: k })); });
  return { t: 0, team, calls: [], rnd, units, foes: [], lurk, scout: new Map(), queue: queue.sort((a, b) => a.at - b.at), waves, wave: -1, crates, h: FULL.slice(), walls: new Map(), charges: [], fuses: [], shells: [], burns: [], noise: [], ammo: TUNE.ammo, wood: TUNE.wood, fire: TUNE.fire, bombs: TUNE.bombs, fireAt: 0, seen: new Set(), field: null, fieldAt: -1, events: [], car: { n: STOPS[Math.floor(rng(seed + 555)() * STOPS.length)], told: false, here: false }, kills: 0, shots: 0, nid: 0, over: null, told: -1 };
}
function person(id, civ, no, at, f) { const hp = civ ? TUNE.civHp : TUNE.hp; return { id, civ, no, at, way: [], step: 0, hp, max: hp, dead: false, post: { b: at.b, f, n: null }, fire: "free", cool: 0, target: null, fired: -99, hurtAt: -99, gift: {}, turnAt: null, think: id * 0.1, moved: -9, job: null, kills: 0, safe: false }; }
export const men = (G) => G.units.filter((u) => !u.civ && !u.dead), civs = (G) => G.units.filter((u) => u.civ && !u.dead), saved = (G, civ) => G.units.filter((u) => u.safe && u.civ === civ).length; // 車に乗った人は dead（もう街にいない）で safe
export const floorName = (b, f) => (f > b.n ? "屋上" : `${f}階`), nameOf = (n) => (n.b ? `${n.b.name}の${floorName(n.b, n.f)}` : Math.abs(n.x - 12) <= 2 && Math.abs(n.y - 9) <= 1 ? "広場" : `${near(n).name}の前`), who = (u) => (u.civ ? "避難民" : u.name);
const near = (n) => BUILD.reduce((a, b) => (Math.hypot(b.x + b.w / 2 - 0.5 - n.x, b.y + b.d / 2 - 0.5 - n.y) < Math.hypot(a.x + a.w / 2 - 0.5 - n.x, a.y + a.d / 2 - 0.5 - n.y) ? b : a));

// ---------- バリケード: 階ごとに 1 つ。1 階 = 入口ぜんぶ、2 階より上 = その階へ上がる階段 ----------
const wk = (b, f) => b.id * 8 + f; export const wall = (G, b, f) => G.walls.get(wk(b, f)) ?? null;
/** a → c と進むときに通るバリケード（なければ null） */
const between = (G, a, c) => { if (!G.walls.size) return null; if (!a.b && c.b && c.f === 1) return wall(G, c.b, 1); if (a.b && !c.b && a.f === 1) return wall(G, a.b, 1); return a.b && a.b === c.b && a.f !== c.f ? wall(G, a.b, Math.max(a.f, c.f)) : null; };
export const wallMax = (f) => TUNE.wall[f === 1 ? 0 : 1];

// ---------- 群れの道: 人（と、大きな音）からの「かかる秒」を街ぜんたいに広げる。敵は小さい方へ進む ----------
function spread(G, climb = false) {
  const D = new Float64Array(ALL.length).fill(Infinity), Q = []; const push = (d, i) => { let k = Q.length; Q.push([d, i]); while (k) { const p = (k - 1) >> 1; if (Q[p][0] <= Q[k][0]) break; [Q[p], Q[k]] = [Q[k], Q[p]]; k = p; } };
  const pop = () => { const r = Q[0], l = Q.pop(); if (Q.length) { Q[0] = l; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= Q.length) break; if (c + 1 < Q.length && Q[c + 1][0] < Q[c][0]) c++; if (Q[k][0] <= Q[c][0]) break; [Q[k], Q[c]] = [Q[c], Q[k]]; k = c; } } return r; };
  const from = (n, d) => { if (!n.gone && d < D[n.i]) { D[n.i] = d; push(d, n.i); } };
  for (const u of G.units) if (!u.dead) from(u.at, G.t - u.fired < TUNE.loud ? 0 : u.civ ? TUNE.smell : TUNE.quiet); for (const s of G.noise) from(s.n, s.d);
  const crowd = new Uint8Array(ALL.length); for (const z of G.foes) crowd[z.at.i]++;
  while (Q.length) { const [d, i] = pop(); if (d > D[i]) continue; const a = ALL[i]; for (const [j, len, k] of NEXT[i]) { const c = ALL[j]; if (c.gone) continue; const w = between(G, a, c), e = d + (k === 1 ? 2.6 : len / 0.62) + (w ? 2 + w.hp / 40 : 0) + crowd[j] * 0.5; if (e < D[j]) { D[j] = e; push(e, j); } }
    if (climb && a.roof) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const g = node(a.x + dx, a.y + dy, 0), e = d + a.b.n * 1.2; if (g && e < D[g.i]) { D[g.i] = e; push(e, g.i); } } }
  if (climb) return D; G.field = D; G.fieldAt = G.t; G.wild = G.foes.some((z) => z.kind === "climb") ? spread(G, true) : null;
}
/** 敵の数（重さ）。1 マスに 2 まで */
const load = (G) => { const L = new Uint8Array(ALL.length); for (const z of G.foes) L[(z.next ?? z.at).i] += FOES[z.kind].size; return L; };

// ---------- 命令 ----------
const danger = (G) => { const hot = new Set(); for (const z of G.foes) if (G.seen.has(z.id)) { hot.add(z.at.i); for (const [j] of z.at.to) hot.add(j); } const burn = new Set(G.burns.flatMap((b) => b.on.map((n) => n.i))); return (n) => (hot.has(n.i) ? 6 : 0) + (burn.has(n.i) ? 9 : 0); };
function goTo(G, u, n) { if (!n || n.gone) return false; const go = u.step > 0 && u.way[0] && !u.way[0].gone ? u.way[0] : null; // 歩いている途中なら、次のマスまで行ってから曲がる（始めへもどると、とんで見える）
  if (n === (go ?? u.at)) { u.way = go ? [go] : []; if (!go) u.step = 0; return true; } const p = path(go ?? u.at, n, danger(G)); if (!p) return false; u.way = go ? [go, ...p.way] : p.way; if (!go) u.step = 0; return true; }
const free = (G, u, n) => !n.gone && !G.units.some((v) => v !== u && !v.dead && (v.at === n || v.way[v.way.length - 1] === n));
const onFloor = (b, f) => (FLOOR.get(b.id * 8 + f) ?? []).filter((n) => !n.gone);
/** その階を守る。どの窓・どの場所に立つかは、自分で決める */
export function guard(G, u, b, f) { if (u.dead || f < 1 || f > b.n + 1) return false; const A = onFloor(b, f), L = A.filter((n) => free(G, u, n)); const n = (L.length ? L : A).sort((p, q) => Math.hypot(p.x - u.at.x, p.y - u.at.y) - Math.hypot(q.x - u.at.x, q.y - u.at.y))[0]; if (!goTo(G, u, n)) return false; drop(u); u.post = { b, f, n: null }; u.job = null; u.leaving = false; return true; }
/** 外のその場所に立つ */
export function stand(G, u, n) { const m = ALL.filter((q) => !q.b && free(G, u, q)).sort((p, q) => Math.hypot(p.x - n.x, p.y - n.y) - Math.hypot(q.x - n.x, q.y - n.y))[0]; if (u.dead || !goTo(G, u, m)) return false; drop(u); u.post = { b: null, f: 0, n: m }; u.job = null; u.leaving = false; return true; }
/** ふさぐ。終わったら、もとの持ち場へもどる（ふさいだ階の内がわに残るとき以外） */
export function block(G, u, b, f) { if (u.dead || f < 1 || f > b.n + 1) return false; const w = wall(G, b, f); if (!G.wood || (w && w.hp > wallMax(f) * 0.9)) return false; const s = b.stair, L = onFloor(b, f).filter((n) => free(G, u, n) || n === u.at).sort((p, q) => Math.hypot(p.x - s[0], p.y - s[1]) - Math.hypot(q.x - s[0], q.y - s[1])); const n = f > 1 ? L.find((n) => n.x !== s[0] || n.y !== s[1]) : L.slice().sort((p, q) => Math.hypot(p.x - u.at.x, p.y - u.at.y) - Math.hypot(q.x - u.at.x, q.y - u.at.y))[0]; if (!goTo(G, u, n)) return false; drop(u); u.job = { k: "block", b, f, left: TUNE.build }; return true; }
/** 迎えの車へ行く。まだ来ていなければ、そばで待つ */
export function board(G, u) { if (u.dead || !G.car.told) return false; const n = ALL.filter((q) => !q.b && free(G, u, q)).sort((p, q) => Math.hypot(p.x - G.car.n.x, p.y - G.car.n.y) - Math.hypot(q.x - G.car.n.x, q.y - G.car.n.y))[0]; if (!goTo(G, u, n)) return false; drop(u); u.post = { b: null, f: 0, n, car: true }; u.job = null; return true; }
/** 物資を取りに行く。すでにだれかが向かっている箱なら、いっしょに行く（守る役） */
export function fetch(G, u, c) { if (u.dead || !c || c.by !== null || c.n.gone) return false; const v = c.who == null ? null : G.units[c.who]; if (v && v !== u && !v.dead) return escort(G, u, v); if (!goTo(G, u, c.n)) return false; drop(u); c.who = u.id; u.job = { k: "fetch", c, left: TUNE.search }; return true; }
/** ほかの人について行って、守る */
export function escort(G, u, v) { if (u === v || u.dead || v.dead || v.job?.k !== "fetch") return false; const n = v.job.c.n, L = onFloor(n.b, n.f).filter((m) => m !== n && free(G, u, m)).sort((p, q) => Math.hypot(p.x - n.x, p.y - n.y) - Math.hypot(q.x - n.x, q.y - n.y))[0] ?? n; if (!goTo(G, u, L)) return false; drop(u); u.job = { k: "escort", v, c: v.job.c }; return true; }
/** 取りに行くのをやめて、もとの持ち場へもどる */
export function recall(G, u) { if (u.dead || !["fetch", "escort"].includes(u.job?.k)) return false; drop(u); u.job = null; back(G, u); return true; }
const drop = (u) => { if (u.job?.k === "fetch" && u.job.c.who === u.id) u.job.c.who = null; };
/** 点呼。1 人ずつ、間をあけて答える。発症が近い人は、返事がおかしい */
export function callRoll(G, L) { if (G.over || G.calls.length) return false; L.filter((u) => !u.dead).forEach((u, i) => { const odd = strange(G, u); G.calls.push({ at: G.t + 0.5 + i * 0.9 + (odd ? 0.7 : 0), u, odd }); }); return true; }
export const strange = (G, u) => u.turnAt !== null && G.t > u.turnAt - 40;
const ODD = ["……さむい", "……のどが、かわいた", "……いじょう、なし", "……（返事がない）", "……だいじょうぶ、だいじょうぶ"];
/** 追い出す: 街の外まで歩いて出ていく（とちゅうで発症することもある） */
export function expel(G, u) { if (u.dead || u.civ) return false; const n = ALL.filter((q) => !q.b && (q.x === 0 || q.y === 0 || q.x === W - 1 || q.y === H - 1)).sort((p, q) => Math.hypot(p.x - u.at.x, p.y - u.at.y) - Math.hypot(q.x - u.at.x, q.y - u.at.y))[0]; if (!goTo(G, u, n)) return false; drop(u); u.job = null; u.leaving = true; u.post = { b: null, f: 0, n }; return true; }
function fever(G) {
  for (const c of G.calls.filter((c) => c.at <= G.t)) if (!c.u.dead) say(G, "reply", { u: c.u, odd: c.odd, text: c.odd ? ODD[Math.floor(G.rnd() * ODD.length)] : c.u.hp < c.u.max * 0.5 ? "けがをしています" : c.u.at.b && G.foes.some((z) => z.at.b === c.u.at.b) ? "敵が近い！" : "異常なし" }); G.calls = G.calls.filter((c) => c.at > G.t);
  for (const u of G.units) { if (u.dead) continue; if (u.leaving && !u.way.length && !u.at.b && (u.at.x === 0 || u.at.y === 0 || u.at.x === W - 1 || u.at.y === H - 1)) { u.dead = u.left = true; say(G, "left", { u }); continue; } if (u.turnAt === null) continue;
    for (const s of [36, 16]) if (G.t > u.turnAt - s && (u.coughed ?? 99) > s) { u.coughed = s; say(G, "cough", { b: u.at.b, f: u.at.f, n: u.at }); }
    if (G.t >= u.turnAt) { u.dead = u.turned = true; u.way = []; drop(u); u.job = null; const F = FOES.turned; G.foes.push({ id: G.nid++, kind: "turned", at: u.at, next: null, step: 0, hp: F.hp, max: F.hp, cool: 0.6, ox: 0, oy: 0, fast: 1, was: u }); say(G, "turn", { u, b: u.at.b, f: u.at.f });
      // 不意うち: すぐそばの人にかみつき、その階のバリケードを内がわからこわす
      for (const v of G.units) if (!v.dead && Math.hypot(v.at.x - u.at.x, v.at.y - u.at.y) < 1.6 && v.at.f === u.at.f && v.at.b === u.at.b) hurt(G, v, 35, "turned"); if (u.at.b) for (const f of [u.at.f, u.at.f + 1]) { const w = wall(G, u.at.b, f); if (w) crack(G, w, 1e4); } } } }
export function plant(G, u, b) { if (u.dead || !G.bombs || G.charges.some((c) => c.b === b) || G.units.some((v) => v !== u && !v.dead && v.job?.k === "plant")) return false; const n = onFloor(b, 1).filter((n) => free(G, u, n) || n === u.at).sort((p, q) => Math.hypot(p.x - u.at.x, p.y - u.at.y) - Math.hypot(q.x - u.at.x, q.y - u.at.y))[0]; if (!goTo(G, u, n)) return false; drop(u); u.job = { k: "plant", b, left: TUNE.plant }; return true; }
export function blast(G, b = null) { const c = G.charges.find((c) => !b || c.b === b); if (!c || G.over) return null; G.charges = G.charges.filter((x) => x !== c); G.fuses.push({ b: c.b, at: G.t + TUNE.fuse }); say(G, "fuse", { b: c.b }); return c.b; }
/** 焼夷弾: 道か屋上を燃やす。人も焼ける */
export function firebomb(G, n) { if (G.over || !G.fire || G.t < G.fireAt) return false; if (n.b) n = node(n.x, n.y, n.b.n + 1); G.fire--; G.fireAt = G.t + TUNE.fireWait; G.shells.push({ n, at: G.t + TUNE.fly }); say(G, "shell", { n }); return true; }
export const inFire = (n, m) => (n.b ? m.b === n.b && m.f === n.f : !m.b) && Math.hypot(m.x - n.x, m.y - n.y) <= TUNE.burnR;

// ---------- 夜が進む ----------
const adj = (a, b) => a === b || NEAR[a.i].has(b.i);
const touch = (G, a, b) => adj(a, b) && !between(G, a, b);
function hurt(G, u, d, how) { if (u.dead) return; u.hp -= d; u.hurtAt = G.t; if (u.hp <= 0) { u.hp = 0; u.dead = true; u.way = []; drop(u); u.job = null; say(G, "dead", { u, how }); } else say(G, "hit", { u, how }); }
function wound(G, z, d, by) { z.hp -= d; if (z.hp > 0 || z.dead) return; z.dead = true; G.kills++; if (by) by.kills++; say(G, "kill", { z, by }); }
export function tick(G, dt = 0.1) {
  if (G.over) return; city(G.h); G.t += dt;
  // 波
  G.waves.forEach((w, i) => { if (G.told < i && G.t >= w.at - 15) { G.told = i; say(G, "warn", { i, w }); } if (G.wave < i && G.t >= w.at) { G.wave = i; say(G, "wave", { i, w }); } });
  while (G.queue.length && G.queue[0].at <= G.t) { const q = G.queue.shift(), L = ALL.filter((n) => !n.b && EDGE[q.dir](n)), n = L[Math.floor(G.rnd() * L.length)], F = FOES[q.kind]; G.foes.push({ id: G.nid++, kind: q.kind, at: n, next: null, step: 0, hp: F.hp, max: F.hp, cool: 0, ox: G.rnd() - 0.5, oy: G.rnd() - 0.5, fast: 0.85 + G.rnd() * 0.3 }); }
  G.noise = G.noise.filter((s) => s.until > G.t); if (G.t - G.fieldAt > 0.4) spread(G);
  swarm(G, dt); for (const u of G.units) if (!u.dead) act(G, u, dt);
  fever(G);
  // 焼夷弾・火・爆破
  for (const s of G.shells.filter((s) => s.at <= G.t)) { G.burns.push({ n: s.n, until: G.t + TUNE.burn, on: ALL.filter((m) => !m.gone && inFire(s.n, m)) }); say(G, "burn", { n: s.n }); } G.shells = G.shells.filter((s) => s.at > G.t);
  for (const b of G.burns) { const on = new Set(b.on); for (const z of G.foes) if (on.has(z.at)) wound(G, z, TUNE.burnDmg * dt, null); for (const u of G.units) if (!u.dead && !u.gift.cool && on.has(u.at)) { u.hot = (u.hot ?? 0) + dt; if (u.hot > 0.5) { u.hot = 0; hurt(G, u, 7, "fire"); } } } G.burns = G.burns.filter((b) => b.until > G.t);
  for (const f of G.fuses.filter((f) => f.at <= G.t)) collapse(G, f.b); G.fuses = G.fuses.filter((f) => f.at > G.t);
  G.foes = G.foes.filter((z) => !z.dead); if ((G.lookAt ?? -1) <= G.t) { G.lookAt = G.t + 0.3; look(G); }
  // 迎えの車
  const K = G.car; if (!K.told && G.t >= TUNE.carTell) { K.told = true; say(G, "carTell", { n: K.n }); } if (!K.here && G.t >= TUNE.carAt) { K.here = true; say(G, "car", { n: K.n }); }
  if (K.here) { G.noise.push({ n: K.n, d: TUNE.smell, until: G.t + dt }); for (const u of G.units) if (!u.dead && !u.at.b && Math.hypot(u.at.x - K.n.x, u.at.y - K.n.y) < 1.6) { u.dead = u.safe = true; u.way = []; u.job = null; say(G, "aboard", { u }); } }
  const c = civs(G).length, m = men(G).length, ok = saved(G, true); if (!c && !ok) end(G, false, "civ"); else if (!c && !m) end(G, true, "all"); else if (!m && !saved(G, false)) end(G, false, "men"); else if (G.t >= TUNE.carGo) end(G, ok > 0, "gone");
}
function end(G, win, why) { G.over = { win, why, civ: saved(G, true), men: saved(G, false) }; say(G, "over", G.over); }
/** 見えている敵。暗いので、人の目が届くところだけ */
function look(G) { const U = G.units.filter((u) => !u.dead), old = G.seen; G.seen = new Set(); for (const z of G.foes) if (U.some((u) => (los(u.at, z.at) && dist(u.at, z.at) <= TUNE.see) || adj(u.at, z.at) || reach(G, u.at, z.at)) || z.kind === "turned" || G.burns.some((b) => Math.hypot(b.n.x - z.at.x, b.n.y - z.at.y) < 4 && !z.at.b)) { G.seen.add(z.id); if (z.kind === "big" && !z.told) { z.told = true; say(G, "big", { z }); } } }
function crack(G, w, d) { w.hp -= d; if (w.hp <= 0 && G.walls.delete(wk(w.b, w.f))) say(G, "break", { b: w.b, f: w.f }); }
function swarm(G, dt) {
  // たたかれているバリケードは、うしろにたまった群れにも押される
  for (const w of G.walls.values()) if (G.t - (w.hitAt ?? -9) < 2) { let k = 0; for (const z of G.foes) if (w.f === 1 ? !z.at.b && z.at.x >= w.b.x - 2 && z.at.x <= w.b.x + w.b.w + 1 && z.at.y >= w.b.y - 2 && z.at.y <= w.b.y + w.b.d + 1 : z.at.b === w.b && z.at.f === w.f - 1) k += FOES[z.kind].size; crack(G, w, k * TUNE.push * dt); }
  const L = load(G), here = new Map(); for (const u of G.units) if (!u.dead) here.has(u.at.i) ? here.get(u.at.i).push(u) : here.set(u.at.i, [u]);
  for (const z of G.foes) { const K = FOES[z.kind]; z.cool -= dt; z.biting = null; const F = K.wall && G.wild ? G.wild : G.field;
    if (z.next) { const up = !z.at.b && z.next.roof, e = up ? [0, 0, 1] : z.at.to.find(([j]) => j === z.next.i), w = up ? null : between(G, z.at, z.next); if (w || z.next.gone) { z.step -= dt * K.speed * z.fast; if (z.step <= 0) { z.next = null; z.step = 0; } } /* 目の前でふさがれたら、歩いてもどる（いきなり始めのマスにもどすと、とんで見える） */ else { z.step += (dt / (up ? K.wall * z.next.b.n : e[2] === 1 ? K.stairs : e[1] / K.speed)) * z.fast; if (z.step >= 1) { const inn = z.next.b && z.next.f !== z.at.f ? z.next : null; z.at = z.next; z.next = null; z.step = 0; if (inn) { const k = wk(inn.b, inn.f); G.inside ??= new Map(); if (G.t - (G.inside.get(k) ?? -99) > 15 && G.units.some((u) => !u.dead && u.at.b === inn.b)) say(G, "in", { b: inn.b, f: inn.f }); G.inside.set(k, G.t); } } continue; } }
    let prey = here.get(z.at.i)?.[0]; if (!prey && here.size) for (const [j] of NEXT[z.at.i]) if (here.has(j) && !between(G, z.at, ALL[j])) { prey = here.get(j)[0]; break; }
    if (prey) { z.biting = prey; if (z.cool <= 0) { z.cool = 1.2; hurt(G, prey, K.bite * (0.8 + 0.4 * G.rnd()), z.kind); } continue; }
    let best = null, bv = F[z.at.i] - 0.05, bash = null; for (const [j] of NEXT[z.at.i]) { const n = ALL[j]; if (n.gone || F[j] >= bv) continue; const w = between(G, z.at, n); if (!w && L[j] + K.size > 2) continue; best = n; bv = F[j]; bash = w; }
    if (K.wall && !z.at.b) for (const n of roofs(z.at)) if (n && !n.gone && F[n.i] < bv && L[n.i] + 1 <= 2) { best = n; bv = F[n.i]; bash = null; }
    if (!best) continue; if (bash) { z.bash = bash; if (z.cool <= 0) { z.cool = 1.2; bash.hitAt = G.t; crack(G, bash, K.smash); if (G.t - (bash.said ?? -99) > 20) { bash.said = G.t; say(G, "bang", { b: bash.b, f: bash.f }); } } continue; }
    L[z.at.i] -= K.size; L[best.i] += K.size; z.next = best; z.step = 0; }
}
function act(G, u, dt) {
  u.cool -= dt; u.think -= dt;
  if (u.tired && u.cool <= 0) u.tired = Math.max(0, u.tired - TUNE.rest * dt);
  if (u.job?.k === "escort" && (u.job.v.dead || u.job.v.job?.c !== u.job.c)) { u.job = null; back(G, u); } // 守る相手が、取り終わった・やめた・やられた
  if (u.held) { const z = u.held.z; if (z.dead || G.t >= u.held.until) { u.held = null; if (!z.dead) z.cool = 1.5; say(G, "free", { u, saved: z.dead }); } else { shoot(G, u); return; } }
  if (u.way.length && !(!u.step && listen(G, u, u.way[0]))) { const n = u.way[0], e = u.at.to.find(([j]) => j === n.i); if (n.gone || !e) { u.way = []; u.step = 0; } else { const sec = e[2] === 1 ? TUNE.stairs : e[2] || e[1] / ((u.civ ? TUNE.civWalk : TUNE.walk) * (u.gift.speed ?? 1)); u.step += dt / (sec + (between(G, u.at, n) ? TUNE.climb : 0)); if (u.step >= 1) { u.at = n; u.way.shift(); u.step = 0; if (n.b && G.lurk.length) wake(G, u, n); if (!u.way.length && !u.job) { const p = u.post; if (!u.civ && p.b && u.at.b === p.b && u.at.f === p.f && u.told !== wk(p.b, p.f)) { u.told = wk(p.b, p.f); say(G, "arrive", { u }); } } } } }
  if (!u.way.length && u.job) work(G, u, dt);
  if (G.t - u.hurtAt > 5 && u.hp < u.max && !u.way.length) u.hp = Math.min(u.max, u.hp + TUNE.heal * dt);
  if (u.gift.heal && u.at.b) for (const v of G.units) if (v !== u && !v.dead && v.hp < v.max && v.at.b === u.at.b && v.at.f === u.at.f) v.hp = Math.min(v.max, v.hp + u.gift.heal * dt);
  if (u.think <= 0) { u.think = 0.7; if (u.civ && !u.post.car) scared(G, u); else if (u.post.car) { if (!u.way.length && Math.hypot(u.at.x - G.car.n.x, u.at.y - G.car.n.y) > 1.5) board(G, u); } else if (u.leaving) { if (!u.way.length) expel(G, u); } else if (!u.job) settle(G, u); }
  if (!u.civ) shoot(G, u, dt);
}
/** 戸口で: 物音に気づく。1 人のときは、少し耳をすましてから入る。守る役がいれば、追いつくまで待つ */
function listen(G, u, n) {
  if (u.civ || !n.b || n.b === u.at.b || n.b === BASE) return false; const l = G.lurk.find((l) => l.b === n.b), pals = men(G).filter((v) => v !== u && Math.hypot(v.at.x - u.at.x, v.at.y - u.at.y) < 3).length;
  if (l?.loud && !G.scout.has(n.b)) { G.scout.set(n.b, "noise"); if (!pals) u.hush = G.t + TUNE.listen; say(G, "rustle", { u, b: n.b, alone: !pals }); }
  if (u.job?.k === "fetch" && G.units.some((v) => !v.dead && v.job?.k === "escort" && v.job.v === u && Math.hypot(v.at.x - u.at.x, v.at.y - u.at.y) > 2.5)) { u.stay ??= G.t + 15; if (G.t < u.stay) return true; }
  return G.t < (u.hush ?? 0);
}
/** ひそむ者がいる階に入った: すぐそばからとび出す。はじめの 1 体は、入った人につかみかかる */
function wake(G, u, n) {
  const l = G.lurk.find((l) => l.b === n.b && l.f === n.f); if (!l) return; G.lurk = G.lurk.filter((x) => x !== l); G.scout.set(l.b, "clear"); const near = onFloor(l.b, l.f).filter((m) => m !== n).sort((p, q) => Math.hypot(p.x - n.x, p.y - n.y) - Math.hypot(q.x - n.x, q.y - n.y)), F = FOES.lurk;
  for (let i = 0; i < l.k; i++) { const at = near[Math.min(near.length - 1, i * 2)] ?? n, z = { id: G.nid++, kind: "lurk", at, next: null, step: 0, hp: F.hp, max: F.hp, cool: 0.8 + i * 0.4, ox: G.rnd() - 0.5, oy: G.rnd() - 0.5, fast: 1 }; G.foes.push(z); G.seen.add(z.id); if (!i) { u.held = { z, until: G.t + TUNE.grip }; u.step = 0; } }
  G.fieldAt = -1; say(G, "ambush", { u, b: l.b, f: l.f, n: l.k }); hurt(G, u, TUNE.grab, "lurk");
}
function work(G, u, dt) {
  const j = u.job; if (j.k === "escort") return;
  if (j.k === "fetch") { const c = j.c; if (u.at === c.n && c.by === null) { if (G.foes.some((z) => touch(G, z.at, u.at))) return; if ((j.left -= dt) > 0) return; if (![...G.lurk].some((l) => l.b === c.n.b)) { if (G.scout.get(c.n.b) !== "clear") say(G, "clear", { u, b: c.n.b }); G.scout.set(c.n.b, "clear"); } } u.job = null; if (u.at !== c.n) { c.who = null; return; } u.stay = null; if (c.by === null) { c.by = u.id; const k = Math.ceil(CRATE[c.kind].n * (u.gift.carry ?? 1)); G[c.kind] += k; say(G, "got", { u, c, n: k }); } back(G, u); return; }
  if (u.at.b !== j.b || u.at.f !== (j.k === "plant" ? 1 : j.f)) { u.job = null; return; } if (G.foes.some((z) => touch(G, z.at, u.at))) return; j.left -= dt * (j.k === "block" ? u.gift.build ?? 1 : 1); if (j.left > 0) return; u.job = null;
  if (j.k === "block") { if (!G.wood) { say(G, "nowood", { u }); return; } G.wood--; G.walls.set(wk(j.b, j.f), { b: j.b, f: j.f, hp: wallMax(j.f) * (u.gift.strong ?? 1) }); say(G, "wall", { u, b: j.b, f: j.f }); } else { G.bombs--; G.charges.push({ b: j.b }); say(G, "planted", { u, b: j.b }); } back(G, u);
}
function back(G, u) { const p = u.post; if (u.leaving) { expel(G, u); return; } if (p.b) guard(G, u, p.b, Math.min(p.f, p.b.n + 1)); else if (p.n) stand(G, u, p.n); }
/** 持ち場の中で、よい場所へ自分で動く: 敵がよく見える窓。同じ階に入られたら、はなれて撃つ */
function settle(G, u) {
  const p = u.post; if (!p.b || u.way.length > 1 || u.at.b !== p.b || u.at.f !== p.f) { if (p.b && !u.way.length) back(G, u); return; } if (G.t - u.moved < 1.6) return;
  const Z = G.foes.filter((z) => G.seen.has(z.id)), inn = Z.filter((z) => z.at.b === p.b && z.at.f === p.f), st = node(...p.b.stair, p.f);
  const fist = brawl(G, u), over = fist ? G.foes.filter((z) => G.t - (z.bash?.hitAt ?? -9) < 3 || G.seen.has(z.id)).filter((z) => z.at.b === p.b ? z.at.f === p.f - 1 : p.f === 1 && !z.at.b && Math.abs(z.at.x - u.at.x) < 3 && Math.abs(z.at.y - u.at.y) < 3) : [];
  const score = (n) => { let v = n === u.at ? 0.6 : 0; if (fist && (inn.length || over.length)) { const k = inn.filter((z) => Math.hypot(z.at.x - n.x, z.at.y - n.y) < 1.5).length; return v + (k ? 2.2 - k * 0.6 : 0) + (over.some((z) => reach(G, n, z.at)) ? 1.6 : 0) + (p.f > 1 && over.length && n !== st && Math.hypot(n.x - st.x, n.y - st.y) < 1.5 ? 1.4 : 0) - 0.15 * Math.min(9, ...inn.map((z) => Math.hypot(z.at.x - n.x, z.at.y - n.y))); } if (inn.length) { for (const z of inn) { const d = Math.hypot(z.at.x - n.x, z.at.y - n.y); v += d < 1.5 ? -3 : d < 2.3 ? 0.4 : 0.5; } } else { if (n === st) v -= 2; for (const z of Z) if (los(n, z.at)) { const d = dist(n, z.at); if (d < TUNE.range) v += 0.3 + 0.9 * (1 - d / TUNE.range); } if (n.edge) v += 0.3; } return v; };
  let best = u.at, bv = score(u.at); for (const n of onFloor(p.b, p.f)) if (free(G, u, n)) { const v = score(n) - 0.12 * Math.hypot(n.x - u.at.x, n.y - u.at.y); if (v > bv + 0.25) { bv = v; best = n; } } if (best !== u.at && goTo(G, u, best)) u.moved = G.t;
}
/** 避難民: 同じ階に入られたら、1 つ上へ逃げる */
function scared(G, u) { const b = u.at.b; if (!b) { if (!u.way.length) back(G, u); return; } if (!G.foes.some((z) => z.at.b === b && (z.at.f === u.at.f || (z.next?.b === b && z.next.f === u.at.f)))) { if (!u.way.length && (u.post.b !== b || u.post.f !== u.at.f)) back(G, u); return; } if (u.way.length && u.way[u.way.length - 1].f > u.at.f) return; if (u.at.f <= b.n) { const f = u.at.f + 1; if (guard(G, u, b, f) && G.t - (G.fled ?? -9) > 4) { G.fled = G.t; say(G, "flee", { b, f }); } } else if (!u.way.length) { const Z = G.foes.filter((z) => z.at.b === b && z.at.f === u.at.f), v = (n) => Math.min(...Z.map((z) => Math.hypot(z.at.x - n.x, z.at.y - n.y))); const n = onFloor(b, u.at.f).filter((n) => free(G, u, n)).sort((p, q) => v(q) - v(p))[0]; if (n && v(n) > v(u.at)) goTo(G, u, n); } }
export const aimP = (u, z) => Math.max(0.15, Math.min(0.95, (1.05 - TUNE.dark * dist(u.at, z.at)) * (u.gift.acc ?? 1))) * (u.way.length ? 0.5 : 1) * (z.kind === "run" && z.next ? 0.8 : 1);
/** 弾を使わずに戦うとき: 弾がない・「撃つな」 */
export const brawl = (G, u) => G.ammo <= 0 || u.fire === "hold";
/** バリケードごしに、とどくか（1 階は戸口の外、2 階より上は階段の下） */
const reach = (G, a, c) => { if (a.b && a.b === c.b && a.f === c.f + 1 && wall(G, a.b, a.f)) { const s = a.b.stair; return Math.hypot(a.x - s[0], a.y - s[1]) < 1.5 && Math.hypot(c.x - s[0], c.y - s[1]) < 1.5; } return !!between(G, a, c) && adj(a, c); };
function shoot(G, u) {
  if (u.held) { const z = u.held.z; u.target = z; if (u.cool <= 0) hitClub(G, u, z, TUNE.weak); return; }
  let best = null, bv = -1, poke = false; const fist = brawl(G, u), busy = !!u.job && u.job.k !== "escort" && !u.way.length;
  if (!fist) for (const z of G.foes) { if (z.dead || !G.seen.has(z.id)) continue; const d = dist(u.at, z.at), by = touch(G, u.at, z.at); if (!by && (d > TUNE.range || !los(u.at, z.at))) continue; if (!by && (busy || (u.fire === "close" && d > TUNE.close))) continue; const v = (by ? 30 : 0) + (z.biting ? 6 : 0) + (z.biting?.held?.z === z && d < 5 ? 20 : 0) + 14 - d + (z === u.target ? 1.5 : 0) + (1 - z.hp / z.max) * 2 - (z.kind === "big" ? 3 : 0); if (v > bv) { bv = v; best = z; } }
  if (!best) for (const z of G.foes) { if (z.dead || !G.seen.has(z.id)) continue; const by = touch(G, u.at, z.at), over = !by && !busy && !u.way.length && reach(G, u.at, z.at); if (!by && !over) continue; const v = (by ? 9 : 0) + (z.biting ? 3 : 0) + (z.biting?.held?.z === z ? 6 : 0) + (1 - z.hp / z.max) * 2; if (v > bv) { bv = v; best = z; poke = over; } }
  const club = !!best && (fist || poke); if (best !== u.target) { u.target = best; if (best) u.cool = Math.max(u.cool, 0.25); } if (!best || u.cool > 0) return; if (club) return hitClub(G, u, best, 1, poke);
  G.ammo--; G.shots++; if (G.ammo === 40) say(G, "low"); if (!G.ammo) say(G, "noammo"); u.cool = TUNE.rate * (u.gift.rate ?? 1) * (0.85 + 0.3 * G.rnd()); u.fired = G.t; const hit = G.rnd() < aimP(u, best); say(G, "shot", { u, z: best, hit, n: best.at }); if (hit) wound(G, best, TUNE.dmg, u);
}
function hitClub(G, u, z, k = 1, poke = false) { u.cool = (poke ? TUNE.pokeRate : TUNE.clubRate) * (0.9 + 0.2 * G.rnd()) * (1 + (u.tired ?? 0)); const puff = 1 - 0.5 * (u.tired ?? 0); u.tired = Math.min(1, (u.tired ?? 0) + TUNE.tire * (poke ? 0.7 : k < 1 ? 0.2 : 1)); if (u.tired >= 0.95 && !(G.t - (u.gasp ?? -99) < 25)) { u.gasp = G.t; say(G, "gasp", { u }); } if (!poke && z.kind !== "big" && z.kind !== "turned") z.cool = Math.max(z.cool, TUNE.stun); G.clubs = (G.clubs ?? 0) + 1; say(G, "club", { u, z, poke }); const d = (poke ? TUNE.poke : TUNE.club) * k * puff * (u.gift.club ?? 1) * (0.85 + 0.3 * G.rnd()); wound(G, z, d, u);
  if (k < 1 || poke) return; const y = G.foes.find((y) => y !== z && !y.dead && G.seen.has(y.id) && touch(G, u.at, y.at)); if (y) { if (y.kind !== "big" && y.kind !== "turned") y.cool = Math.max(y.cool, TUNE.stun * 0.7); wound(G, y, d * TUNE.sweep, u); } }
/** 爆破: 中にいた敵は全部つぶれる。上の 2 階がくずれ、残っていた人も大けが */
function collapse(G, b) {
  const was = b.n, n = Math.max(1, was - 2); let k = 0; G.lurk = G.lurk.filter((l) => l.b !== b); for (const z of G.foes) { const d = z.at.b === b ? 999 : !z.at.b && z.at.x >= b.x - 1 && z.at.x <= b.x + b.w && z.at.y >= b.y - 1 && z.at.y <= b.y + b.d ? 70 : 0; if (d) { const a = z.hp; wound(G, z, d, null); if (a > 0 && z.hp <= 0) k++; } if (z.next?.b === b) { z.next = null; z.step = 0; } }
  const In = G.units.filter((u) => u.at.b === b); G.h[b.id] = n; city(G.h); for (const [key, w] of G.walls) if (w.b === b) G.walls.delete(key);
  for (const u of In) { if (u.at.f > n) u.at = node(u.at.x, u.at.y, n + 1); u.way = []; u.step = 0; u.job = null; hurt(G, u, 80, "fall"); } for (const u of G.units) { if (u.post.b === b) u.post.f = Math.min(u.post.f, n + 1); if (u.way.some((m) => m.gone)) { u.way = []; u.step = 0; } }
  for (const c of G.crates) if (c.n.gone) c.n = node(c.n.x, c.n.y, n + 1); for (const s of G.shells) if (s.n.gone) s.n = node(s.n.x, s.n.y, n + 1); for (const f of G.burns) f.on = f.on.filter((m) => !m.gone);
  G.noise.push({ n: node(b.x, b.y + b.d, 0) ?? ALL.find((m) => !m.b), d: 0, until: G.t + 9 }); G.fieldAt = -1; say(G, "collapse", { b, was, n, k });
}
