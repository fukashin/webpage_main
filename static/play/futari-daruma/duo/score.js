// 面ごとの点数（画面なしで動く）
export const TIME = 5, SAFE = 300, CLEAN = 200, AGAIN = 100, HARD = 1.5, RANK = [[1500, "S"], [1250, "A"], [1000, "B"], [0, "C"]];
/** 点数。rows: [名前, 中身, 点]。時間・ミスの点は、クリアしたときだけ。again: その面をやりなおした回数 */
export function score(G, S, level, again = 0) {
  const win = G.over === "goal", rows = [[S.need, `${G.n} × ${S.per}`, G.n * S.per]]; if (win) { const f = S.fast, l = Math.floor(f ? G.saved : G.left), hit = G.R.LIFE - G.life; rows.push([f ? "はやさ" : "のこり時間", `${l} 秒 × ${f ?? TIME}`, l * (f ?? TIME)], [S.noHit, hit ? `${hit} 回` : "0 回", Math.round((SAFE * G.life) / G.R.LIFE / 10) * 10], [f ? "ノーミス" : "まちがい", f ? (G.miss ? "なし" : "達成") : `${G.miss} 回`, G.miss ? 0 : CLEAN]); if (G.cost) rows.push(["見直し", `${G.peeks} 回`, -G.cost]); if (again) rows.push(["やりなおし", `${again} 回`, -Math.min(5, again) * AGAIN]); }
  let base = Math.max(0, rows.reduce((n, r) => n + r[2], 0)); const rank = win ? RANK.find(([n]) => base >= n)[1] : null; if (level === "normal") { rows.push(["むずかしさ", `ふつう × ${HARD}`, Math.round(base * (HARD - 1))]); base += Math.round(base * (HARD - 1)); } return { rows, total: base, rank, win };
}
