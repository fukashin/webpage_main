// コンピュータの相手（決まりで動く、かんたんな頭）と、ゲームが代わりに置くときの決め方。
// ブラウザの 1 人用・サーバーの CPU の席・時間切れの代わりの手、の 3 か所で使う。
//
//   easy   … やさしい: 置ける所から、でたらめに近く（多くひっくり返る所を少しだけ好む）
//   normal … ふつう: かどが好き・かどのそばはきらい・へりは少し好き・多くひっくり返る所が好き（少しゆらぎ）
//   hard   … つよい: ふつう ＋ 次の人に「かど」や大きい手をゆずらない（1 手先まで見る）

import { legalMoves, flipsAt, isCorner, isEdge, nearOpenCorner, givesCorner, clone, play } from "./board.js";

export const LEVELS = [
  { id: "easy", name: "やさしい" },
  { id: "normal", name: "ふつう" },
  { id: "hard", name: "つよい" },
];

/** 時間切れ・返事が決まりに合わないとき、ゲームが代わりに置く所。かどがあれば かど、なければ いちばん多くひっくり返る所（同じなら、番号の小さい所）。 */
export function fallbackPick(g, color) {
  const list = legalMoves(g, color);
  if (!list.length) return -1;
  const corner = list.find((m) => isCorner(g.n, m.idx));
  if (corner) return corner.idx;
  let best = list[0];
  for (const m of list) if (m.flips.length > best.flips.length) best = m;
  return best.idx;
}

/** 場所の点（ふつう・つよい が使う）。 */
function spotScore(g, color, m) {
  let s = m.flips.length;
  if (isCorner(g.n, m.idx)) s += 40;
  else if (nearOpenCorner(g, m.idx)) s -= 14;
  else if (isEdge(g.n, m.idx)) s += 4;
  return s;
}

/** CPU が置く所（場所の番号）。置けなければ -1。rnd は 0〜1 の乱数を返す関数。 */
export function cpuPick(g, color, level = "normal", rnd = Math.random) {
  const list = legalMoves(g, color);
  if (!list.length) return -1;
  if (list.length === 1) return list[0].idx;
  if (level === "easy") {
    const w = list.map((m) => 1 + Math.sqrt(m.flips.length));
    let x = rnd() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) if ((x -= w[i]) <= 0) return list[i].idx;
    return list[list.length - 1].idx;
  }
  let best = -1, bestScore = -Infinity;
  for (const m of list) {
    let s = spotScore(g, color, m) + rnd() * 3;
    if (level === "hard") {
      if (givesCorner(g, color, m.idx)) s -= 30;
      // 次の人の、いちばんよい手の点を引く（次の人に大きい手を残さない）
      const h = clone(g);
      h.turn = color;
      const r = play(h, m.idx);
      if (r && !h.over && h.turn !== color) {
        const next = legalMoves(h, h.turn);
        let top = 0;
        for (const x of next) top = Math.max(top, spotScore(h, h.turn, x) + (x.flips.filter((f) => h.cells[f] === color).length * 0.5));
        s -= top * 0.6;
      }
    }
    if (s > bestScore) (bestScore = s), (best = m.idx);
  }
  return best;
}

/** 置いたら何個ひっくり返るか（画面のヒント用）。 */
export const flipCount = (g, color, idx) => flipsAt(g, color, idx).length;
