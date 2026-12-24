// 読み取った命令（speech.mjs の cmds）を、駒の動き（rules.mjs の order）にする。人の側・練習の相手で共通。
// 敵の場所は「そのチームに見えている物」だけを使う（霧の中の敵は、マスを撃つ命令で当てる）
import { KIAI, fireWave, makeGiant, clear, DIRS, inside, alive, at, dist, inRange, pieceOf, setOrder, X, Y, H, W, cellName, KINDS, visibleFoes, baseOf, terrainAt, isRanged, reach, dirTo, ahead, GUN, fireGun, escapeCell } from "./rules.js?v=d6dbbd23";

const nearestFoe = (G, p) => visibleFoes(G, p.team).sort((a, b) => dist(p.at, a.at) - dist(p.at, b.at) || a.hp - b.hp)[0];
/** 声で言うのにかかる時間。この秒数だけ、動く前のマスで言っても通じる */
const LATE = 4;
/** 自分の陣の方へ 2 マス */
export const backCell = (p) => { const dy = p.team === 0 ? -2 : 2, y = Math.min(H - 1, Math.max(0, Y(p.at) + dy)); return at(X(p.at), y); };

/** 1 つの駒への命令。返り値: 説明の文（字幕用）か null */
export function orderOne(G, p, cmd) {
  if (!p || p.hp <= 0) return null;
  const c = cmd.cell, name = KINDS[p.kind].name, foeBase = baseOf(G, 1 - p.team);
  // 「E8 攻撃」と言い終わるまでに敵が動いてしまうので、4 秒前までそのマスにいた、見えている敵もねらえる
  const F = c != null ? visibleFoes(G, p.team) : [], e = F.find((f) => f.at === c) ?? (cmd.act === "attack" && c !== foeBase.at ? F.filter((f) => f.left?.at === c && G.time - f.left.t < LATE).sort((a, b) => b.left.t - a.left.t)[0] : null) ?? null;
  if (cmd.act === "dodge") { const s = G.shells.find((s) => dist(s.at, p.at) <= 1), b = s && escapeCell(G, p, s.at); if (b == null) return null; setOrder(G, p.id, { type: "move", to: b, run: true }); return `${name}は ${cellName(b)} へよける`; }
  if (cmd.act === "face") { const dir = c != null ? dirTo(p.at, c) : (ahead(p.team) + { front: 0, right: 2, back: 4, left: 6 }[cmd.dir]) % 8; if (c === p.at) return null; setOrder(G, p.id, { type: "face", dir }); return `${name}は${c != null ? ` ${cellName(c)} ` : { front: "前", right: "右", back: "後ろ", left: "左" }[cmd.dir]}を向く`; }
  if (cmd.act === "step") { // いまの所から、向きの方へ n マス。盤の外・岩・基地の手前で止まる
    const [dx, dy] = DIRS[(ahead(p.team) + { front: 0, right: 2, back: 4, left: 6 }[cmd.dir]) % 8]; let to = p.at; for (let i = 1; i <= cmd.n; i++) { const x = X(p.at) + dx * i, y = Y(p.at) + dy * i; if (!inside(x, y) || G.rocks.has(at(x, y)) || G.bases.some((b) => b.at === at(x, y))) break; to = at(x, y); }
    if (to === p.at) return `${name}は、それ以上進めない`; setOrder(G, p.id, { type: "move", to }); return `${name}は ${cellName(to)} へ`;
  }
  if (cmd.act === "flank") {
    const t = e ?? (c != null ? visibleFoes(G, p.team).filter((f) => dist(f.at, c) <= 1).sort((a, b) => dist(a.at, c) - dist(b.at, c))[0] : nearestFoe(G, p));
    if (t) { setOrder(G, p.id, { type: "chase", id: t.id, flank: true }); return `${name}で${KINDS[t.kind].name}の横・うしろへ回りこむ`; }
    if (c == null) { setOrder(G, p.id, { type: "base", hunt: true }); return `${name}は敵を探して前へ`; }
  }
  if (["gather", "guard", "home"].includes(cmd.act)) { // 大将・守る味方・自分の基地の、まわりの空いているマスへ（守る駒は、相手の側へ）
    const home = baseOf(G, p.team).at, pal = pieceOf(G, p.team, cmd.act === "guard" ? cmd.foe : "sho"), c = cmd.act === "home" ? home : pal?.at; if (c == null || pal === p) return cmd.act === "home" || pal !== p ? null : `${name}はその場で待つ`;
    const taken = new Set(alive(G).filter((q) => q !== p).flatMap((q) => [q.at, q.team === p.team && q.order?.type === "move" ? q.order.to : -1])), fwd = p.team ? -1 : 1; let best = null, bs = 1e9;
    for (let i = 0; i < W * H; i++) { const d = dist(i, c); if (d < 1 || d > 2 || taken.has(i) || G.rocks.has(i) || G.bases.some((b) => b.at === i)) continue; const front = (Y(i) - Y(c)) * fwd, v = d * 3 - front * (KINDS[p.kind].front ? 1.2 : -0.6) + dist(p.at, i) * 0.4 + (terrainAt(G, i) === "water" ? 2 : 0); if (v < bs) { bs = v; best = i; } }
    if (best == null || best === p.at) { setOrder(G, p.id, { type: "hold" }); return `${name}はその場で守る`; } setOrder(G, p.id, { type: "move", to: best }); return `${name}は ${cellName(best)} へ（${cmd.act === "home" ? "基地" : KINDS[pal.kind].name}のそば）`;
  }
  if (cmd.act === "hold") { setOrder(G, p.id, { type: "hold" }); return `${name}は待機`; }
  if (cmd.act === "back") { const b = backCell(p); setOrder(G, p.id, { type: "move", to: b }); return `${name}は ${cellName(b)} へ下がる`; }
  if (cmd.act === "base" || c === foeBase.at) { setOrder(G, p.id, { type: "base" }); return `${name}は相手の基地へ`; }
  if (e) { if (isRanged(p.kind) && (inRange(G, p, c) || inRange(G, p, e.at))) { setOrder(G, p.id, { type: "attack", at: e.at, id: e.id }); return `${name}で ${cellName(e.at)} の${KINDS[e.kind].name}を撃つ`; } setOrder(G, p.id, { type: "chase", id: e.id }); return `${name}で ${cellName(c)} の${KINDS[e.kind].name}を追う`; }
  if (c != null) {
    // 見えないマスへの「攻撃」: 弓・鉄砲は届けば撃つ。ほかの駒はそこへ行く（着いたら、見えた敵を攻める）
    if (cmd.act === "attack" && inRange(G, p, c)) { setOrder(G, p.id, { type: "attack", at: c }); return `${name}で ${cellName(c)} を攻める`; }
    if (terrainAt(G, c) === "rock") return `${cellName(c)} は岩で入れない`;
    setOrder(G, p.id, { type: "move", to: c }); return `${name}は ${cellName(c)} へ`;
  }
  if (cmd.act === "attack") { const t = (cmd.foe && visibleFoes(G, p.team).filter((f) => f.kind === cmd.foe)[0]) || nearestFoe(G, p); if (!t) { if (p.kind === "sho" && !alone(G, p.team)) return `${name}: 見えている敵がいない`; setOrder(G, p.id, { type: "base", hunt: true }); return `${name}は敵を探して前へ`; } setOrder(G, p.id, { type: "chase", id: t.id }); return `${name}で${cmd.foe === t.kind ? "敵" : "近く"}の${KINDS[t.kind].name}を追う`; }
  return null;
}

/** 大将だけが残ったか（このときは、「攻撃」で大将も敵を探しに行く。両方が大将だけになると、にらみ合いのまま終わるため） */
export const alone = (G, team) => !alive(G).some((p) => p.team === team && p.kind !== "sho");
/** 命令の相手の駒（みんな・前衛・後衛・1 つ）。大将は、みんなで攻めるときも前に出さない（1 人だけになったら出る） */
export const targets = (G, team, cmd) => cmd.kind === "all" ? alive(G).filter((p) => p.team === team && !(p.kind === "sho" && ["attack", "go", "base"].includes(cmd.act) && !alone(G, team))) : cmd.kind === "front" || cmd.kind === "rear" ? alive(G).filter((p) => p.team === team && p.kind !== "sho" && KINDS[p.kind].front === (cmd.kind === "front")) : [pieceOf(G, team, cmd.kind)].filter(Boolean);

/** いまその命令の相手がいるか（大砲は駒ではない） */
export const canDo = (G, team, cmd) => (cmd.act === "gun" ? !!G.guns : targets(G, team, cmd).length > 0);

/** 命令をまとめて。返り値: 説明の文のならび */
export function apply(G, team, cmds) {
  const out = [];
  for (const cmd of cmds) {
    if (cmd.act === "gun") { if (fireGun(G, team, cmd.cell)) out.push(`大砲を ${cellName(cmd.cell)} へ（${GUN.fly} 秒後に落ちる）`); continue; }
    if (cmd.act === "wave") { if (fireWave(G, team, G.loud || 1)) out.push(`衝撃波（強さ ${G.loud || 1}）`); continue; }
    if (cmd.act === "giant") { const p = targets(G, team, cmd)[0]; if (makeGiant(G, p)) out.push(`${KINDS[p.kind].name}が ${KIAI.giant} 秒 巨大化`); continue; }
    const L = targets(G, team, cmd);
    for (const p of L) { const s = orderOne(G, p, cmd); if (s) out.push(s); }
  }
  return out;
}

/** target から、撃てる距離だけはなれた所（弓・鉄砲の立ち位置）。丘があれば丘 */
export function bowSpot(G, p, target) {
  let best = null, bs = 1e9; const far = Math.max(3, reach(G, p)[1]);
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
    const c = at(x, y), d = dist(c, target); if (d < 2 || d > far || !clear(G, c, target) || G.rocks.has(c) || G.bases.some((b) => b.at === c)) continue;
    if (alive(G).some((q) => q !== p && q.at === c)) continue;
    const near = alive(G).filter((e) => e.team !== p.team && dist(e.at, c) <= 1).length, s = dist(p.at, c) + near * 3 - (terrainAt(G, c) === "hill" ? 1.5 : 0) + (terrainAt(G, c) === "water" ? 2 : 0);
    if (s < bs) { bs = s; best = c; }
  }
  return best;
}
