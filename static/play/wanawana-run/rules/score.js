// スコアの板（記録の板）と、記録が出た時に送る値。
// 共通の決まりは、本体サイトの docs/スコアとランキングの決まり.md（板は1つのゲームに3つまで。値は整数。時間はミリ秒）。
// 外のライブラリも DOM も使わない（画面は web/game.js の sendScores が、ここの値をそのまま送る）。
//
// 板の考え方:
//   stage1 … だれでも同じ条件で、すぐ載れる板。ステージ1は短く、わなは1つだけ。
//   total  … 全部のステージをクリアした人の板。ステージごとの「クリアした走り」の時間を足した物（失敗した走りの時間は入れない）。
//   miss   … 死にゲーらしい板。全部のステージをクリアするまでに、やられた回数（R でやり直した分も数える）。少ないほど上。
// 「クリアしたステージの数」は板にしない（5 で頭打ちになり、同じ値の人ばかりが並ぶ）。
// 「きょうのステージ」（日がわり）も板にしない（期間は週間・月間・歴代で、その中のいちばんよい記録で並べる決まり。日ごとに条件が変わる板は作らない）。
// ステージ1を作り変えたら、前の記録と比べられないので、板の名前を変える（stage1b のように）。

export const SCORE_BOARDS = [
  { id: "stage1", label: "ステージ1のクリア時間", kind: "time", order: "low", unit: "", min: 5000, max: 30000 },
  { id: "total", label: "全ステージの合計時間", kind: "time", order: "low", unit: "", min: 30000, max: 180000 },
  { id: "miss", label: "全クリアまでの失敗", kind: "count", order: "low", unit: "回", min: 0, max: 999 },
];

/** tick（1/60 秒）をミリ秒に。 */
export const ticksToMs = (ticks) => Math.round((ticks * 1000) / 60);

/**
 * ステージ stageIdx をクリアした時に送るスコアの並び [[板の名前, 値], …]。
 * stats は、その人のステージごとの成績 [{ deaths, clear }]（clear はクリアした走りの tick。まだなら null）。
 * 板の min〜max から外れる値は入れない（受け口も受け取らない）。
 */
export function scoresOnClear(stats, stageIdx) {
  const out = [];
  const me = stats[stageIdx];
  if (!me || me.clear == null) return out;
  if (stageIdx === 0) out.push(["stage1", ticksToMs(me.clear)]);
  if (stats.every((s) => s.clear != null)) {
    out.push(["total", ticksToMs(stats.reduce((a, s) => a + s.clear, 0))]);
    out.push(["miss", stats.reduce((a, s) => a + s.deaths, 0)]);
  }
  return out.filter(([id, v]) => {
    const b = SCORE_BOARDS.find((x) => x.id === id);
    return Number.isInteger(v) && v >= b.min && v <= b.max;
  });
}
