// 盤と駒の決まり（画面にも声にもよらない部分）。リアルタイム: 駒は命令の場所へ 1 マスずつ歩き、見えている敵が届けば自分で攻める
// 盤の大きさ・地形はステージ（stages.mjs）で決まる。勝ち: 相手の大将をたおす、か、相手の基地をこわす
import { stageOf } from "./stages.js?v=2e7bed93";

/** いまの盤の大きさ（newGame で決まる。1 度に 1 試合だけ動かす前提） */
export let W = 9, H = 9;
let TW = null; /** いまの盤のやぐらのマス（無ければ null。「やぐら」という言葉を読むため） */
export const towerAt = () => TW;
export const COLS = "ABCDEFGHIJK";
export const at = (x, y) => y * W + x;
export const X = (i) => i % W, Y = (i) => Math.floor(i / W);
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const cellName = (i) => COLS[X(i)] + (Y(i) + 1);
export const dist = (a, b) => Math.max(Math.abs(X(a) - X(b)), Math.abs(Y(a) - Y(b)));

/**
 * step: 1 マス歩く秒（平地）、cool: 攻めてから次まで、range: 届く距離、sight: 見える距離、aim: 歩いたあと撃てない秒
 * turn: 向きを変えるのにかかる秒。front: 前に並べる駒。trait: 編成の画面に出す特徴
 */
export const KINDS = {
  sho: { name: "大将", hp: 10, turn: 1.4, step: 3.8, cool: 4.8, dmg: 1, range: [1, 1], sight: 2, front: false, trait: "たおされたら負け。まわり 2 マスの味方は、攻めが 2 割速くなる（号令）" },
  tate: { name: "盾", hp: 12, turn: 2.4, step: 3.6, cool: 4.6, dmg: 1, range: [1, 1], sight: 2, front: true, trait: "前 3 マスに入った敵は、下がることしかできない（攻撃はできる）。となりの味方は、弓・鉄砲の傷が 1 へる" },
  yari: { name: "槍", hp: 8, turn: 1.8, step: 2.4, cool: 4.2, dmg: 2, range: [1, 1], sight: 2, front: true, trait: "強い一突き。騎兵には 2 倍きく" },
  yumi: { name: "弓", hp: 6, turn: 1.6, step: 3.2, cool: 5.5, dmg: 1, range: [2, 2], sight: 3, aim: 2.5, front: false, trait: "2 マス先を撃つ（丘の上なら 3）。歩いたあとは少し構えなおす" },
  hohei: { name: "歩兵", hp: 9, turn: 1.4, step: 2.8, cool: 4.0, dmg: 1, range: [1, 1], sight: 2, front: true, trait: "森でも遅くならない。止まっていると、見張りで 1 マス遠くまで見える" },
  kihei: { name: "騎兵", hp: 8, turn: 1.6, step: 1.4, cool: 4.5, dmg: 2, range: [1, 1], sight: 3, front: true, trait: "とても速い。走ってきた最初の一撃は +1（突撃）。森・川はとても遅い。槍に弱い" },
  kenshi: { name: "剣士", hp: 7, turn: 1, step: 2.6, cool: 2.8, dmg: 2, range: [1, 1], sight: 2, front: true, trait: "攻めが速い（連撃）。体力は少なめ" },
  teppo: { name: "鉄砲", hp: 5, turn: 2.2, step: 3.4, cool: 9, dmg: 3, range: [2, 4], sight: 3, aim: 3.5, front: false, trait: "2〜4 マス先に大きな一撃。たまこめが遅い。撃つと音で場所が知られる" },
};
// ---------- 向き（0 = 上、時計回りに 8 つ） ----------
export const DIRS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
export const dirTo = (a, b) => (Math.round(Math.atan2(X(b) - X(a), Y(b) - Y(a)) / (Math.PI / 4)) + 8) % 8;
export const ahead = (team) => (team ? 4 : 0);
/** target から見て、from はどっち側か: "front"（前とななめ前）| "side"（真横）| "back"（うしろとななめうしろ） */
export function sideOf(target, from) { if (target.at === from) return "front"; const d = Math.abs(dirTo(target.at, from) - target.dir), n = Math.min(d, 8 - d); return n <= 1 ? "front" : n === 2 ? "side" : "back"; }
export const SIDE_MUL = { front: 1, side: 1.5, back: 2 };
export const KIND_LIST = Object.keys(KINDS);
export const BASE_HP = 20;
export const TERRAIN = {
  plain: { name: "平地", cost: 1 },
  rock: { name: "岩", cost: Infinity },
  forest: { name: "森", cost: 1.5 },
  water: { name: "川", cost: 2.2 },
  hill: { name: "丘", cost: 1.3 },
};
const CH = { ".": "plain", "#": "rock", f: "forest", "~": "water", "^": "hill", B: "plain", R: "plain", T: "plain" }; // T: やぐら
/** 駒と地形で変わる歩きにくさ */
export const walkCost = (G, p, c) => { const t = G.terrain[c]; if (p.kind === "hohei" && t === "forest") return 1; if (p.kind === "kihei" && t === "forest") return 2.5; if (p.kind === "kihei" && t === "water") return 3; return TERRAIN[t].cost; };

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 盤の大きさを、この試合に合わせる（1 つのサーバーで、いくつもの試合を進めるとき） */
export const useBoard = (G) => { W = G.W; H = G.H; TW = G.tower?.at ?? null; };

/** 基地のまわりの並び（大将はまん前、前に出る駒は 2 段目、うしろの駒は 1 段目のよこ） */
function slots(G, base, team) {
  const bx = X(base), by = Y(base), dy = team ? -1 : 1, ok = (x, y) => inside(x, y) && G.terrain[at(x, y)] !== "rock" && !G.bases.some((b) => b.at === at(x, y));
  const row = (k, D) => D.map((dx) => (G.duel && team ? -dx : dx)).filter((dx) => ok(bx + dx, by + dy * k)).map((dx) => at(bx + dx, by + dy * k));
  return { king: at(bx, by + dy), front: row(2, [0, -1, 1, -2, 2, -3, 3]), back: [...row(1, [-1, 1, -2, 2]), ...row(3, [-1, 1])] };
}

/** lineup: 青の編成（大将は必ず入る）。stage: stages.mjs の id */
export function newGame({ seed = Date.now(), stage = 3, lineup = null, foe = null, duel = false, place = null } = {}) { // place: 青のはじめの場所 { 駒の種類: マス }（なければ、いつもの並び）
  // foe: 赤の編成（なければステージどおり）、duel: 人どうし（左右・順番の有利をなくす）
  const S = stageOf(stage); let tower = null;
  H = S.map.length; W = S.map[0].length;
  const terrain = [], bases = [];
  S.map.forEach((row, r) => [...row].forEach((ch, x) => { const y = H - 1 - r; terrain[at(x, y)] = CH[ch]; if (ch === "T") tower = { at: at(x, y), team: null, by: null, t: 0 }; if (ch === "B") bases[0] = { team: 0, at: at(x, y), hp: S.base ?? BASE_HP, max: S.base ?? BASE_HP }; if (ch === "R") bases[1] = { team: 1, at: at(x, y), hp: S.base ?? BASE_HP, max: S.base ?? BASE_HP }; }));
  const G = { duel, seed, R: rng(seed), time: 0, stage: S.id, W, H, pieces: [], bases, terrain, winner: null, why: "", over: false, limit: S.time ?? 600, night: !!S.night, goal: S.goal ?? null, guns: S.gun ? [GUN.first, GUN.first] : null, shells: [], fx: [], kiai: duel ? null : { next: KIAI.first }, tower, relief: S.relief ?? 0, foeGun: S.foeGun ?? 1 }; // tower: やぐら { at, team: 取っている側, by: いま取ろうとしている側, t: その秒 }、relief: 相手の駒が、たおれてからもどる秒（0 = もどらない）、foeGun: 相手の大砲のたまる速さ（倍）
  // guns: 大砲が次に撃てる時刻（青・赤）、shells: 飛んでいる弾 { team, at, land }
  TW = tower?.at ?? null;
  G.rocks = new Set(terrain.map((t, i) => (t === "rock" ? i : -1)).filter((i) => i >= 0));
  const hpOf = (team, kind) => KINDS[kind].hp * (team && !duel ? (kind === "sho" ? S.boss ?? 1 : S.tough ?? 1) : 1); // boss・tough: 相手の大将・ほかの駒の体力（倍）
  const mine = ["sho", ...(lineup ?? S.roster).filter((k) => k !== "sho" && KINDS[k])].slice(0, S.limit);
  for (const [team, list] of [[0, mine], [1, ["sho", ...(foe ?? S.foe).filter((k) => k !== "sho")]]]) {
    const sl = slots(G, bases[team].at, team);
    for (const kind of list) { const c = kind === "sho" ? sl.king : KINDS[kind].front ? sl.front.shift() ?? sl.back.shift() : sl.back.shift() ?? sl.front.shift(); G.pieces.push({ id: `${team}${kind}`, team, kind, at: c, hp: hpOf(team, kind), max: hpOf(team, kind), order: null, walk: 0, cool: 0, still: 0, charge: false, dir: ahead(team), turn: 0, calm: 0 }); }
  }
  if (place) arrange(G, 0, place);
  return G;
}
/** はじめに置けるマス: 自分の基地の側の 3 列で、岩・基地でない所 */
export const canPlace = (G, team, c) => (team ? H - 1 - Y(c) : Y(c)) < 3 && !G.rocks.has(c) && !G.bases.some((b) => b.at === c);
/** 選んだ場所へ置く。置けない・重なる物は、いつもの場所か、空いている近いマスへ */
export function arrange(G, team, place) {
  const L = G.pieces.filter((p) => p.team === team), used = new Set(), rest = [];
  for (const p of L) { const c = place[p.kind]; if (Number.isInteger(c) && c >= 0 && c < W * H && canPlace(G, team, c) && !used.has(c)) { p.at = c; used.add(c); } else rest.push(p); }
  for (const p of rest) { if (used.has(p.at)) p.at = Array.from({ length: W * H }, (_, i) => i).filter((i) => canPlace(G, team, i) && !used.has(i) && !rest.some((q) => q !== p && q.at === i)).sort((a, b) => dist(a, p.at) - dist(b, p.at))[0] ?? p.at; used.add(p.at); }
}

export const alive = (G) => G.pieces.filter((p) => p.hp > 0);
export const byId = (G, id) => G.pieces.find((p) => p.id === id);
export const pieceOf = (G, team, kind) => G.pieces.find((p) => p.team === team && p.kind === kind && p.hp > 0);
export const baseOf = (G, team) => G.bases[team];
export const terrainAt = (G, c) => G.terrain[c];
const isBase = (G, c) => G.bases.some((b) => b.at === c);
export const isRanged = (k) => KINDS[k].range[1] > 1;
/** 届く距離（丘の上の弓・鉄砲は 1 マス遠くまで） */
export const reach = (G, p) => { const r = KINDS[p.kind].range; return [r[0], r[1] + (isRanged(p.kind) && G.terrain[p.at] === "hill" ? 1 : 0)]; };
export const inRange = (G, p, c) => { const d = dist(p.at, c), r = reach(G, p); return d >= r[0] && d <= r[1] && (d < 2 || clear(G, p.at, c)); };
/** a から b へ、弾がまっすぐ通るか。間に岩があると止まる（かどをかすめるだけなら通る。大砲は上から落ちるので関係ない） */
export function clear(G, a, b) {
  const ax = X(a), ay = Y(a), dx = X(b) - ax, dy = Y(b) - ay;
  for (const r of G.rocks) { if (r === a || r === b) continue; let t0 = 0, t1 = 1; for (const [o, d, c] of [[ax, dx, X(r)], [ay, dy, Y(r)]]) { const lo = c - 0.4 - o, hi = c + 0.4 - o; if (!d) { if (lo > 0 || hi < 0) t1 = -1; } else { t0 = Math.max(t0, Math.min(lo / d, hi / d)); t1 = Math.min(t1, Math.max(lo / d, hi / d)); } } if (t0 < t1) return false; }
  return true;
}

// ---------- 視界 ----------
const sightOf = (G, p) => KINDS[p.kind].sight - (G.night ? 1 : 0) + (G.terrain[p.at] === "hill" ? 1 : 0) + (p.kind === "hohei" && p.still >= 3 ? 1 : 0);
/** そのチームに見えるマス（駒の視界・丘で +1・歩兵の見張り +1・自分の基地のまわり） */
export function sight(G, team) {
  const S = new Set();
  const add = (c, r) => { for (let x = X(c) - r; x <= X(c) + r; x++) for (let y = Y(c) - r; y <= Y(c) + r; y++) if (inside(x, y)) S.add(at(x, y)); };
  for (const p of alive(G)) if (p.team === team) add(p.at, sightOf(G, p));
  add(G.bases[team].at, 1); if (G.tower?.team === team) add(G.tower.at, 2);
  return S;
}
/** 敵の駒が見えるか。森の中は、となりからしか見えない */
export function canSee(G, team, e, S = sight(G, team)) {
  if (e.team === team) return true;
  if (!S.has(e.at)) return false;
  if (G.terrain[e.at] === "forest") return alive(G).some((p) => p.team === team && dist(p.at, e.at) <= 1);
  return true;
}
export const visibleFoes = (G, team, S = sight(G, team)) => alive(G).filter((e) => e.team !== team && canSee(G, team, e, S));

// ---------- 盾のおさえ ----------
/** 盾がおさえるマス（向いている方の、ななめをふくむ前 3 マス） */
export const guardCells = (p) => [7, 0, 1].map((k) => DIRS[(p.dir + k) % 8]).map(([dx, dy]) => [X(p.at) + dx, Y(p.at) + dy]).filter(([x, y]) => inside(x, y)).map(([x, y]) => at(x, y));
/** この駒をおさえている敵の盾（いなければ undefined） */
export const heldBy = (G, p) => alive(G).find((q) => q.team !== p.team && q.kind === "tate" && guardCells(q).includes(p.at));

// ---------- 歩く ----------
/** 次の 1 歩（地形の重さで遠回りも考える）。ほかの駒・基地はよける。盾におさえられたマスからは、下がる 1 歩だけ。進めないなら null */
export function nextStep(G, p, to, round = null) { // round: 横・うしろへ回りこむ相手（その前は、よけて通る）
  if (to == null || p.at === to) return null;
  const busy = new Set(alive(G).filter((q) => q !== p).map((q) => q.at)), N = W * H, cost = Array(N).fill(Infinity), done = Array(N).fill(false);
  const pass = (c) => !G.rocks.has(c) && !isBase(G, c);
  // おさえられたマス → 下がる向きと、よけて通るか。見えている盾だけで考える（となりの盾は必ず見える）
  // 行き先が盾の守る 3 列のうしろなら、よけずにまっすぐ行って盾で止まる。3 列の外なら、回って行く（回りこむには、よこのマスを言う）
  const back = new Map(); for (const q of visibleFoes(G, p.team)) if (q.kind === "tate") { const [ux, uy] = DIRS[q.dir], rx = X(to) - X(q.at), ry = Y(to) - Y(q.at), wall = !round && Math.abs(rx * uy - ry * ux) <= 1 && rx * ux + ry * uy <= 0; for (const c of guardCells(q)) back.set(c, { ux, uy, avoid: !wall }); }
  const face = new Set(round ? [7, 0, 1].map((k) => DIRS[(round.dir + k) % 8]).map(([dx, dy]) => [X(round.at) + dx, Y(round.at) + dy]).filter(([x, y]) => inside(x, y)).map(([x, y]) => at(x, y)) : []);
  const barred = (from, dest) => { const b = back.get(from); return !!b && (X(dest) - X(from)) * b.ux + (Y(dest) - Y(from)) * b.uy <= 0; };
  cost[to] = 0;
  for (;;) { // 行き先から逆にたどる（121 マスまでなので単純な形で十分）
    let u = -1, b = Infinity; for (let i = 0; i < N; i++) if (!done[i] && cost[i] < b) { b = cost[i]; u = i; } if (u < 0) break; done[u] = true;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { if (!dx && !dy) continue; const x = X(u) + dx, y = Y(u) + dy; if (!inside(x, y)) continue; const v = at(x, y); if (!pass(v) && v !== p.at) continue;
      const w = walkCost(G, p, u) * (dx && dy ? 1.01 : 1) + (busy.has(u) && u !== to ? 3 : 0) + (!pass(u) ? 99 : 0) + (barred(v, u) && back.get(v).avoid ? 30 : 0) + (face.has(u) ? 4 : 0); if (cost[u] + w < cost[v]) cost[v] = cost[u] + w; }
  }
  let best = null, bc = Infinity;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { if (!dx && !dy) continue; const x = X(p.at) + dx, y = Y(p.at) + dy; if (!inside(x, y)) continue; const c = at(x, y); if (!pass(c) || busy.has(c) || barred(p.at, c)) continue; const v = cost[c] + walkCost(G, p, c); if (v < bc) { bc = v; best = c; } }
  return best != null && cost[best] < cost[p.at] + 0.5 ? best : null;
}

/** 回りこむ先: e の横・うしろで、p が届く立ち位置のうち、いちばん近い所 */
export function flankCell(G, p, e) {
  const r = reach(G, p), busy = new Set(alive(G).filter((q) => q !== p).map((q) => q.at)); let best = null, bs = 1e9;
  for (let x = X(e.at) - r[1]; x <= X(e.at) + r[1]; x++) for (let y = Y(e.at) - r[1]; y <= Y(e.at) + r[1]; y++) {
    if (!inside(x, y)) continue; const c = at(x, y), d = dist(c, e.at), s = sideOf(e, c); if (d < r[0] || s === "front" || (d > 1 && !clear(G, c, e.at)) || G.rocks.has(c) || isBase(G, c) || busy.has(c)) continue;
    const v = dist(p.at, c) + (s === "side" ? 0.6 : 0) + (heldBy(G, { ...p, at: c }) ? 6 : 0); if (v < bs) { bs = v; best = c; }
  }
  return best;
}

// ---------- 大砲（面 3 から。どこへでも落とせるが、落ちるまでに間があり、敵味方の区別がない。基地には効かない） ----------
export const GUN = { first: 45, every: 75, fly: 6, hit: 4, near: 2 };
/** やぐら: 取るのにかかる秒・取っている側の大砲のたまる速さ（倍） */
export const TOWER = { take: 3, gun: 2 };
export const gunWait = (G, team) => (G.guns ? Math.max(0, G.guns[team] - G.time) : Infinity);
export function fireGun(G, team, cell) { if (gunWait(G, team) > 0 || cell == null) return false; G.guns[team] = G.time + GUN.every; G.shells.push({ team, at: cell, land: G.time + GUN.fly }); return true; }
/** c から、弾の落ちる所（まわり 1 マスまで）を出るのに、いちばん近い空きマス */
export function escapeCell(G, p, c) {
  const L = alive(G).filter((q) => q !== p), busy = new Set([...L.map((q) => q.at), ...L.filter((q) => q.order?.run).map((q) => q.order.to)]); let best = null, bs = 1e9; // 同じ所へ 2 つ逃げない
  for (let i = 0; i < W * H; i++) { if (dist(i, c) < 2 || dist(i, p.at) > 3 || busy.has(i) || G.rocks.has(i) || isBase(G, i) || G.shells.some((s) => dist(s.at, i) <= 1)) continue; const v = dist(p.at, i) * 3 + walkCost(G, p, i) + Math.hypot(X(i) - X(p.at), Y(i) - Y(p.at)) * 0.1; if (v < bs) { bs = v; best = i; } }
  return best;
}

/** 命令: face{dir}（その向きのまま待つ） | chase の flank: 横・うしろへ回りこんでから攻める | move{to} | attack{at}（そのマスを攻める・見えなくても撃てる） | chase{id}（見えている敵を追う） | base（相手の基地へ。hunt: 途中で敵が見えたら追う） | hold */
export function setOrder(G, id, order) { const p = byId(G, id); if (!p || p.hp <= 0) return false; p.order = order; if (!order || ["hold", "attack", "face"].includes(order.type)) p.walk = 0; return true; }

/** 与える傷（槍は騎兵に 2 倍・騎兵の突撃 +1・盾のとなりは弓/鉄砲の傷 -1 → 横からは 1.5 倍・うしろからは 2 倍） */
// ---------- 声のわざ（1 人用の青だけ）: 気合いがたまると、「わーーー！」（衝撃波）か「槍、巨大化！」のどちらかが使える ----------
export const KIAI = { first: 20, every: 45, giant: 12, stun: 2 };
export const kiaiWait = (G, team) => (G.kiai && team === 0 ? Math.max(0, G.kiai.next - G.time) : Infinity);
export const isGiant = (G, p) => (p.giant ?? 0) > G.time;
/** 巨大化: 少しの間、攻撃 2 倍・受ける傷 半分 */
export function makeGiant(G, p) { if (!p || p.hp <= 0 || kiaiWait(G, p.team) > 0) return false; G.kiai.next = G.time + KIAI.every; p.giant = G.time + KIAI.giant; G.fx.push({ type: "giant", id: p.id, at: p.at }); return true; }
/** 衝撃波: 大将のまわり power + 1 マスの敵を、power マス（多くて 2）はじき飛ばして、少し止める。岩・はし・ほかの駒にぶつかったら 1 の傷 */
export function fireWave(G, team, power = 1) {
  const king = pieceOf(G, team, "sho"); if (!king || kiaiWait(G, team) > 0) return false; power = Math.max(1, Math.min(3, power)); G.kiai.next = G.time + KIAI.every; const hits = [], r = power + 1;
  for (const e of alive(G).filter((q) => q.team !== team && dist(q.at, king.at) <= r).sort((a, b) => dist(b.at, king.at) - dist(a.at, king.at))) { // 遠い方から飛ばす（つまらないように）
    const [dx, dy] = DIRS[dirTo(king.at, e.at)]; let wall = false; for (let i = 0; i < Math.min(2, power); i++) { const x = X(e.at) + dx, y = Y(e.at) + dy, c = at(x, y); if (!inside(x, y) || G.rocks.has(c) || isBase(G, c) || alive(G).some((q) => q !== e && q.at === c)) { wall = true; break; } e.at = c; }
    if (wall) e.hp = Math.max(e.kind === "sho" ? 1 : 0, e.hp - 1); e.stun = G.time + KIAI.stun + power; e.walk = 0; hits.push({ id: e.id, at: e.at, wall }); if (e.hp <= 0) { e.order = null; G.fx.push({ type: "down", id: e.id, at: e.at }); }
  }
  G.fx.push({ type: "wave", team, at: king.at, r, power, hits }); return true;
}

export function damage(G, p, target) {
  let d = KINDS[p.kind].dmg * (isGiant(G, p) ? 2 : 1);
  if (target.kind && p.kind === "yari" && target.kind === "kihei") d *= 2;
  if (p.kind === "kihei" && p.charge) d += 1;
  if (target.kind && isRanged(p.kind) && alive(G).some((q) => q.team === target.team && q.kind === "tate" && q !== target && dist(q.at, target.at) <= 1)) d = Math.max(0, d - 1);
  return target.kind ? d * SIDE_MUL[sideOf(target, p.at)] * (isGiant(G, target) ? 0.5 : 1) : d;
}

const dirGap = (p, c) => { const d = Math.abs(dirTo(p.at, c) - p.dir); return Math.min(d, 8 - d); };
/** 名指しでねらっている、届くマス（まずそちらへ向く） */
const aimed = (G, p) => { const o = p.order, c = o?.type === "attack" ? o.at : o?.type === "chase" ? byId(G, o.id)?.at : null; return c != null && c !== p.at && inRange(G, p, c) ? c : null; };
/** 止まっている駒の向き: 前の敵と組み合っている間は変えない。そうでなければ、近くの敵の方へ、turn 秒かけて向く。敵がいなければ、相手の陣の方へもどる */
function face(G, p, S, dt) {
  const k = KINDS[p.kind], foes = visibleFoes(G, p.team, S).filter((e) => dist(e.at, p.at) <= Math.max(3, k.range[1])).sort((a, b) => dist(a.at, p.at) - dist(b.at, p.at) || a.hp - b.hp);
  let want = p.dir; p.calm = foes.length ? 0 : p.calm + dt;
  if (p.order?.type === "face") want = p.order.dir;
  else if (aimed(G, p) != null) { if (dirGap(p, aimed(G, p)) > 1) want = dirTo(p.at, aimed(G, p)); }
  else if (foes.length) { if (sideOf(p, foes[0].at) !== "front" && !foes.some((e) => inRange(G, p, e.at) && sideOf(p, e.at) === "front")) want = dirTo(p.at, foes[0].at); }
  else if (p.calm > 3) want = ahead(p.team);
  if (want === p.dir) { p.turn = 0; return; }
  p.turn += dt; if (p.turn >= k.turn) { p.dir = want; p.turn = 0; }
}

/** 時間を dt 秒すすめる。起きたことを返す（画面の動き・声のきっかけ） */
export function tick(G, dt) {
  const ev = G.fx.splice(0);
  if (G.over) return ev;
  G.time += dt;
  const S = [sight(G, 0), sight(G, 1)], turnOrder = alive(G); if (G.duel && Math.round(G.time * 10) % 2) turnOrder.reverse(); // 人どうしは、先に動く側を交代にする
  for (const p of turnOrder) {
    if (p.hp <= 0) continue;
    const k = KINDS[p.kind], o = p.order, foeBase = G.bases[1 - p.team];
    const king = pieceOf(G, p.team, "sho"), rally = king && king !== p && dist(king.at, p.at) <= 2 ? 1.25 : 1; // 号令: 間かくが 2 割短い
    p.cool = Math.max(0, p.cool - dt * rally); if ((p.stun ?? 0) > G.time) continue; // 衝撃波で目を回している
    // 追っている敵が見えなくなったら、最後に見えた所へ向かう
    if (o?.type === "chase") { const e = byId(G, o.id); if (!(e?.hp > 0)) p.order = null; else if (!canSee(G, p.team, e, S[p.team])) p.order = { type: "move", to: e.at, lost: true }; }
    // 「E8 攻撃」でそこにいた敵を撃っているとき: 届いて見えている間は、動いた先をねらう（空のマスを撃ち続けないように）。届かなくなったら、その場でほかの敵を撃つ
    if (o?.type === "attack" && o.id != null) { const e = byId(G, o.id); if (e?.hp > 0 && canSee(G, p.team, e, S[p.team]) && inRange(G, p, e.at)) o.at = e.at; else p.order = { type: "hold" }; }
    // 「攻撃」で敵を探しているとき: 近くに見えたら追う
    if (o?.type === "base" && o.hunt) { const e = visibleFoes(G, p.team, S[p.team]).filter((e) => dist(e.at, p.at) <= 4).sort((a, b) => dist(a.at, p.at) - dist(b.at, p.at) || a.hp - b.hp)[0]; if (e) p.order = { type: "chase", id: e.id }; }
    const q = p.order;
    const prey = q?.type === "chase" ? byId(G, q.id) : null;
    if (q?.flank) { q.till ??= G.time + 15; if (G.time > q.till || (inRange(G, p, prey.at) && sideOf(prey, p.at) !== "front")) q.flank = false; } // 回りこめたら（または 15 秒たったら）、ふつうに攻める
    const spot = q?.flank ? flankCell(G, p, prey) : null, to = q?.type === "move" ? q.to : prey ? spot ?? prey.at : q?.type === "base" ? foeBase.at : null;
    const held = heldBy(G, p); if (held && p.held !== held.id) ev.push({ type: "held", id: p.id, by: held.id, at: p.at }); p.held = held?.id ?? null;
    const there = to == null || to === p.at || (prey && spot == null && inRange(G, p, prey.at)) || (q.type === "base" && inRange(G, p, to));
    if (!there) {
      p.walk += dt * (q.run ? 2 : 1); p.still = 0; // run: 大砲をよけるときは、走る（2 倍）
      // 次の 1 歩は、平地 1 マスぶん歩いてから調べる（毎回調べると重い）
      const ready = p.walk >= k.step, step = ready ? nextStep(G, p, to, spot != null ? prey : null) : null, need = ready ? k.step * walkCost(G, p, step ?? p.at) : Infinity;
      if (p.walk >= need) {
        p.walk = 0;
        if (step == null) ev.push({ type: "blocked", id: p.id });
        else { ev.push({ type: "move", id: p.id, from: p.at, to: step }); p.left = { at: p.at, t: G.time }; p.dir = dirTo(p.at, step); p.turn = 0; p.at = step; if (k.aim) p.cool = Math.max(p.cool, k.aim); if (p.kind === "kihei") p.charge = true; if (q.type === "move" && step === to) { p.order = null; ev.push({ type: "arrive", id: p.id, at: step }); } }
      }
    } else { p.walk = 0; p.still += dt; if (p.still > 2) p.charge = false; face(G, p, S[p.team], dt); }
    if (p.cool > 0) continue;
    // 攻められるのは、向いている方（前とななめ前）だけ。横・うしろの敵は、まず向きを変えてから（基地は、どの向きでも）
    // 攻める順: 「ここを撃て」 → 追っている敵 → 見えている敵（大将・体力の少ない順）→ 基地
    let target = null;
    const cur = p.order, aim = aimed(G, p), front = (c) => dirGap(p, c) <= 1;
    if (cur?.type === "attack") { if (aim != null && (front(aim) || aim === foeBase.at)) target = alive(G).find((e) => e.team !== p.team && e.at === cur.at) ?? (foeBase.at === cur.at ? foeBase : { miss: cur.at }); }
    else if (cur?.type === "chase" && aim != null && front(aim)) target = byId(G, cur.id);
    if (!target) { const C = visibleFoes(G, p.team, S[p.team]).filter((e) => inRange(G, p, e.at) && front(e.at)); C.sort((a, b) => (b.kind === "sho") - (a.kind === "sho") || a.hp - b.hp); target = C[0] ?? null; }
    if (!target && inRange(G, p, foeBase.at) && foeBase.hp > 0) target = foeBase;
    if (!target) continue;
    p.cool = k.cool;
    if (target.miss != null) { ev.push({ type: "miss", id: p.id, at: target.miss, loud: p.kind === "teppo" }); if (visibleFoes(G, p.team, S[p.team]).some((e) => inRange(G, p, e.at))) p.order = { type: "hold" }; continue; } // 空だったら、届く敵を撃つのにもどる
    const d = damage(G, p, target), side = target.kind ? sideOf(target, p.at) : null; p.charge = false;
    target.hp = Math.max(0, target.hp - d);
    if (target === foeBase) { ev.push({ type: "hitBase", id: p.id, team: foeBase.team, from: p.at, at: foeBase.at, dmg: d, hp: foeBase.hp, loud: p.kind === "teppo" }); if (foeBase.hp <= 0) ev.push({ type: "baseDown", team: foeBase.team }); continue; }
    ev.push({ type: "hit", id: p.id, target: target.id, from: p.at, at: target.at, dmg: d, side, loud: p.kind === "teppo" });
    if (target.hp <= 0) { target.order = null; ev.push({ type: "down", id: target.id, at: target.at }); }
  }
  if (G.tower) { // やぐら: 上に TOWER.take 秒いた側の物になる。はなれても、取り返されるまで続く
    const T = G.tower, p = alive(G).find((q) => q.at === T.at), by = p && p.team !== T.team ? p.team : null; T.t = by != null && by === T.by ? T.t + dt : 0; T.by = by;
    if (by != null && T.t >= TOWER.take) { T.team = by; T.by = null; T.t = 0; ev.push({ type: "tower", team: by, id: p.id, at: T.at }); }
  }
  if (G.guns) for (const t of [0, 1]) if (G.time - dt < G.guns[t]) { G.guns[t] -= dt * ((G.tower?.team === t ? TOWER.gun - 1 : 0) + (t ? G.foeGun - 1 : 0)); if (G.time >= G.guns[t]) ev.push({ type: "gunReady", team: t }); }
  if (G.relief) for (const p of G.pieces) if (p.team === 1 && p.kind !== "sho" && p.hp <= 0) { // 援軍: たおれた相手の駒が、基地からもどってくる（基地のまわりが空いていれば）
    p.back ??= G.time + G.relief; if (G.time < p.back) continue; const home = G.bases[1].at, busy = new Set(alive(G).map((q) => q.at)); let c = null;
    for (let i = 0; i < W * H && c == null; i++) if (dist(i, home) === 1 && !busy.has(i) && !G.rocks.has(i) && !isBase(G, i)) c = i;
    if (c != null) { Object.assign(p, { hp: p.max, at: c, order: null, walk: 0, cool: 2, still: 0, charge: false, dir: ahead(1), turn: 0, calm: 0, held: null, back: null }); ev.push({ type: "relief", id: p.id, at: c }); }
  }
  for (const s of G.shells.filter((s) => G.time >= s.land)) {
    const hits = alive(G).filter((p) => dist(p.at, s.at) <= 1).map((p) => { const d = p.at === s.at ? GUN.hit : GUN.near; p.hp = Math.max(0, p.hp - d); return { id: p.id, dmg: d }; });
    ev.push({ type: "boom", team: s.team, at: s.at, hits }); for (const h of hits) { const p = byId(G, h.id); if (p.hp <= 0) { p.order = null; ev.push({ type: "down", id: p.id, at: p.at }); } }
  }
  G.shells = G.shells.filter((s) => G.time < s.land);
  const lost = [0, 1].map((t) => !pieceOf(G, t, "sho") || G.bases[t].hp <= 0);
  if (lost[0] || lost[1]) { G.over = true; G.winner = lost[0] && lost[1] ? -1 : lost[0] ? 1 : 0; G.why = G.winner < 0 ? "同時" : G.bases[1 - G.winner].hp <= 0 ? "基地をこわした" : "大将をたおした"; }
  if (!G.over && G.goal && G.time >= G.limit) { G.over = true; G.winner = G.goal === "hold" ? 0 : 1; G.why = G.goal === "hold" ? "守りきった" : "時間切れ（攻め落とせなかった）"; }
  if (!G.over && G.time >= G.limit) { const hp = [0, 1].map((t) => G.bases[t].hp + (pieceOf(G, t, "sho")?.hp ?? 0)); G.over = true; G.winner = hp[0] === hp[1] ? -1 : hp[0] > hp[1] ? 0 : 1; G.why = "時間切れ（基地と大将の体力）"; }
  if (G.over) ev.push({ type: "over", winner: G.winner, why: G.why });
  return ev;
}
