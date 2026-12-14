// 記録の板（スコアとランキング）。決まりは ウェブサイト！/docs/スコアとランキングの決まり.md。
// 送るのは、この sendScore だけ。サイトの 1 行（c.js）が入っていなければ、何も起きない（まだ入れていない）。
// 人が 1 人で遊ぶ画面（コンピュータの相手）からだけ送る。サーバーの卓・見る用の画面からは送らない。

/** 記録の板。受け口の設定に登録する中身と同じ。 */
export const BOARDS = {
  wins: { label: "勝った回数", kind: "count", order: "high", unit: "回", min: 1, max: 9999 },
};

/** 記録を送る。board は BOARDS の名前、value は整数。 */
export function sendScore(board, value) {
  const b = BOARDS[board];
  if (!b) return false;
  const v = Math.round(value);
  if (!(v >= b.min && v <= b.max)) return false;
  try {
    if (window.civildotCount && typeof window.civildotCount.score === "function") {
      window.civildotCount.score(board, v);
      return true;
    }
  } catch {}
  return false;
}
