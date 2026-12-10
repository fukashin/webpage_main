// 記録の板（共通の決まりの案: ウェブサイト！/docs/スコアとランキングの決まり.md）。
// アトリエの板は2つ。どちらも「自分も描く」（人が描く画面）の記録で、見本を見ずに描いた絵だけを数える。
//
//   best … 「1枚の最高点」  点（points）・大きいほど上・0〜100 点。機械の点
//   hits … 「1日に当てた数」 個数（count）・大きいほど上・1〜300 枚。その日に、機械にお題どおりに見えた絵の数（日本時間の 0 時で 0 に戻る）
//
// 順位の期間は、週間（直近 7 日）・月間（直近 30 日）・歴代。どれも、その期間の中のいちばんよい記録で並ぶ（受け口が決める）。
// hits は「いちばんよかった1日」の数で並ぶ。日によって条件が変わる板ではない（お題はいつも同じ一覧からのくじ）。
//
// スコアを送るのは sendScore だけ。サイトの受け口（c.js の window.civildotCount）が入るまでは、何も起きない。
// c.js を読みこむ1行は、まだ入れていない（作品名の登録が先）。

export const BOARDS = {
  best: { id: "best", label: "1枚の最高点", kind: "points", order: "high", unit: "点", min: 0, max: 100 },
  hits: { id: "hits", label: "1日に当てた数", kind: "count", order: "high", unit: "枚", min: 1, max: 300 },
};

/** スコアを送る（ここ1か所だけ）。受け口が無ければ何もしない。失敗しても、ゲームは止めない。 */
export function sendScore(board, value) {
  try {
    if (typeof window !== "undefined" && window.civildotCount && typeof window.civildotCount.score === "function") window.civildotCount.score(board, value);
  } catch {}
}

/** 日本時間の日付（"2026-12-10" の形）。 */
export function dayJST(now = Date.now()) {
  return new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 判定が出た時に呼ぶ。送る記録の一覧 [[板, 値], …] と、新しい「きょう当てた数」を返す。
 *   peeked … 見本を見てから描いたか（見た絵は、記録に数えない）
 *   prev   … これまでの「きょう当てた数」 {day, n}（無ければ null）
 */
export function recordsFor(judge, { peeked = false, prev = null, now = Date.now() } = {}) {
  const day = dayJST(now);
  const n = prev && prev.day === day ? prev.n : 0;
  if (peeked || !judge || !judge.known || judge.score == null) return { send: [], hits: { day, n } };
  const send = [["best", judge.score]];
  const hits = { day, n: judge.hit ? Math.min(BOARDS.hits.max, n + 1) : n };
  if (judge.hit) send.push(["hits", hits.n]);
  return { send, hits };
}
