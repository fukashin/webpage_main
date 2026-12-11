// 記録の板（スコアとランキング）。決まりは ウェブサイト！/docs/スコアとランキングの決まり.md。
// スコアを送るのは、この sendScore だけ。サイトの 1 行（c.js）が入っていなければ、何も起きない（まだ入れていない）。
// AI（ドットちゃん）の表・見る用の画面からは送らない。

/** 番付の記録の板。受け口の設定に登録する中身と同じ。 */
export const BOARDS = {
  topics: { label: "つけた番付の数", kind: "count", order: "high", unit: "題", min: 1, max: 500 },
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
