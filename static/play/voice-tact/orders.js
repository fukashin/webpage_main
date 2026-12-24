// 読み取った命令（speech.mjs の cmds）を、駒の動き（rules.mjs の order）にする。人の側・練習の相手で共通。
// 敵の場所は「そのチームに見えている物」だけを使う（霧の中の敵は、マスを撃つ命令で当てる）
import { alive, at, dist, inRange, pieceOf, setOrder, X, Y, H, W, cellName, KINDS, visibleFoes, baseOf, terrainAt, isRanged, reach, dirTo, ahead, GUN, fireGun, escapeCell } from "./rules.js?v=ba472f39";

const nearestFoe = (G, p) => visibleFoes(G, p.team).sort((a, b) => dist(p.at, a.at) - dist(p.at, b.at) || a.hp - b.hp)[0];
/** 自分の陣の方へ 2 マス */
export const backCell = (p) => { const dy = p.team === 0 ? -2 : 2, y = Math.min(H - 1, Math.max(0, Y(p.at) + dy)); return at(X(p.at), y); };

/** 1 つの駒への命令。返り値: 説明の文（字幕用）か null */
export function orderOne(G, p, cmd) {
  if (!p || p.hp <= 0) return null;
  const c = cmd.cell, name = KINDS[p.kind].name, foeBase = baseOf(G, 1 - p.team);
  const e = c != null ? visibleFoes(G, p.team).find((f) => f.at === c) : null;
  if (cmd.act === "dodge") { const s = G.shells.find((s) => dist(s.at, p.at) <= 1), b = s && escapeCell(G, p, s.at); if (b == null) return null; setOrder(G, p.id, { type: "move", to: b, run: true }); return `${name}は ${cellName(b)} へよける`; }
  if (cmd.act === "face") { const dir = c != null ? dirTo(p.at, c) : (ahead(p.team) + { front: 0, right: 2, back: 4, left: 6 }[cmd.dir]) % 8; if (c === p.at) return null; setOrder(G, p.id, { type: "face", dir }); return `${name}は${c != null ? ` ${cellName(c)} ` : { front: "前", right: "右", back: "後ろ", left: "左" }[cmd.dir]}を向く`; }
  if (cmd.act === "flank") {
    const t = e ?? (c != null ? visibleFoes(G, p.team).filter((f) => dist(f.at, c) <= 1).sort((a, b) => dist(a.at, c) - dist(b.at, c))[0] : nearestFoe(G, p));
    if (t) { setOrder(G, p.id, { type: "chase", id: t.id, flank: true }); return `${name}で${KINDS[t.kind].name}の横・うしろへ回りこむ`; }
    if (c == null) { setOrder(G, p.id, { type: "base", hunt: true }); return `${name}は敵を探して前へ`; }
  }
  if (cmd.act === "hold") { setOrder(G, p.id, { type: "hold" }); return `${name}は待機`; }
  if (cmd.act === "back") { const b = backCell(p); setOrder(G, p.id, { type: "move", to: b }); return `${name}は ${cellName(b)} へ下がる`; }
  if (cmd.act === "base" || c === foeBase.at) { setOrder(G, p.id, { type: "base" }); return `${name}は相手の基地へ`; }
  if (e) { if (isRanged(p.kind) && inRange(G, p, c)) { setOrder(G, p.id, { type: "attack", at: c }); return `${name}で ${cellName(c)} を撃つ`; } setOrder(G, p.id, { type: "chase", id: e.id }); return `${name}で ${cellName(c)} の${KINDS[e.kind].name}を追う`; }
  if (c != null) {
    // 見えないマスへの「攻撃」: 弓・鉄砲は届けば撃つ。ほかの駒はそこへ行く（着いたら、見えた敵を攻める）
    if (cmd.act === "attack" && inRange(G, p, c)) { setOrder(G, p.id, { type: "attack", at: c }); return `${name}で ${cellName(c)} を攻める`; }
    if (terrainAt(G, c) === "rock") return `${cellName(c)} は岩で入れない`;
    setOrder(G, p.id, { type: "move", to: c }); return `${name}は ${cellName(c)} へ`;
  }
  if (cmd.act === "attack") { const t = nearestFoe(G, p); if (!t) { if (p.kind === "sho") return `${name}: 見えている敵がいない`; setOrder(G, p.id, { type: "base", hunt: true }); return `${name}は敵を探して前へ`; } setOrder(G, p.id, { type: "chase", id: t.id }); return `${name}で近くの${KINDS[t.kind].name}を追う`; }
  return null;
}

/** 命令の相手の駒（みんな・前衛・後衛・1 つ）。大将は、みんなで攻めるときも前に出さない */
export const targets = (G, team, cmd) => cmd.kind === "all" ? alive(G).filter((p) => p.team === team && !(p.kind === "sho" && ["attack", "go", "base"].includes(cmd.act))) : cmd.kind === "front" || cmd.kind === "rear" ? alive(G).filter((p) => p.team === team && p.kind !== "sho" && KINDS[p.kind].front === (cmd.kind === "front")) : [pieceOf(G, team, cmd.kind)].filter(Boolean);

/** いまその命令の相手がいるか（大砲は駒ではない） */
export const canDo = (G, team, cmd) => (cmd.act === "gun" ? !!G.guns : targets(G, team, cmd).length > 0);

/** 命令をまとめて。返り値: 説明の文のならび */
export function apply(G, team, cmds) {
  const out = [];
  for (const cmd of cmds) {
    if (cmd.act === "gun") { if (fireGun(G, team, cmd.cell)) out.push(`大砲を ${cellName(cmd.cell)} へ（${GUN.fly} 秒後に落ちる）`); continue; }
    const L = targets(G, team, cmd);
    for (const p of L) { const s = orderOne(G, p, cmd); if (s) out.push(s); }
  }
  return out;
}

/** target から、撃てる距離だけはなれた所（弓・鉄砲の立ち位置）。丘があれば丘 */
export function bowSpot(G, p, target) {
  let best = null, bs = 1e9; const far = Math.max(3, reach(G, p)[1]);
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
    const c = at(x, y), d = dist(c, target); if (d < 2 || d > far || G.rocks.has(c) || G.bases.some((b) => b.at === c)) continue;
    if (alive(G).some((q) => q !== p && q.at === c)) continue;
    const near = alive(G).filter((e) => e.team !== p.team && dist(e.at, c) <= 1).length, s = dist(p.at, c) + near * 3 - (terrainAt(G, c) === "hill" ? 1.5 : 0) + (terrainAt(G, c) === "water" ? 2 : 0);
    if (s < bs) { bs = s; best = c; }
  }
  return best;
}
