// 記録の板（スコアとランキング）。決まりは ウェブサイト！/docs/スコアとランキングの決まり.md。
// 期間は 週間（直近 7 日）・月間（直近 30 日）・歴代。並べ方は、その期間の中のいちばんよい記録（2026-12-10 にユーザーが決めた）。
// 日ごとに条件が変わる板は作らない（ためしむきの実は、いつも同じ）。
// スコアを送るのは、この sendScore だけ。サイトの1行（c.js）が入っていなければ、何も起きない（まだ入れていない）。
// AI（ドットちゃん）の記録は、ここからは送らない。見る用の画面・撮影用の画面からも送らない。

/** 皮むきの記録の板。受け口の設定に登録する中身と同じ。 */
export const BOARDS = {
  day: { label: "1日にむいた個数", kind: "count", order: "high", unit: "個", min: 1, max: 3000 },
  total: { label: "これまでにむいた個数", kind: "count", order: "high", unit: "個", min: 1, max: 1000000 },
  trial: { label: "ためしむき（はじめのピーラーで、りんご1個）", kind: "time", order: "low", unit: "秒", min: 3000, max: 600000 },
};

/** 記録を送る。board は BOARDS の名前、value は整数（時間はミリ秒）。 */
export function sendScore(board, value) {
  const b = BOARDS[board];
  if (!b) return;
  const v = Math.round(value);
  if (!(v >= b.min && v <= b.max)) return;
  try {
    window.civildotCount && window.civildotCount.score(board, v);
  } catch {}
}

/** このブラウザの中に残す、自分の記録（その日の個数・これまでの個数・ためしむきのベスト）。 */
const KEY = "sagyou-mine-v2";
function load(day) {
  let o = null;
  try {
    o = JSON.parse(localStorage.getItem(KEY));
  } catch {}
  if (!o || typeof o !== "object") o = { day, day_n: 0, total: 0, trial: null };
  if (o.day !== day) {
    o.day = day; // 日付が変わったら、その日の個数だけ 0 から
    o.day_n = 0;
  }
  return o;
}
function keep(o) {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {}
}
/** 台で1個むいた（このブラウザの人が）。{day: その日の個数, total: これまでの個数} を返す。 */
export function countFruit(day) {
  const o = load(day);
  o.day_n++;
  o.total++;
  keep(o);
  sendScore("day", o.day_n);
  sendScore("total", o.total);
  return { day: o.day_n, total: o.total };
}
/** ためしむきの時間（ミリ秒）。{best: これまでのベスト, newBest: 更新したか} を返す。 */
export function trialDone(day, ms) {
  const o = load(day);
  const newBest = o.trial == null || ms < o.trial;
  if (newBest) o.trial = ms;
  keep(o);
  sendScore("trial", ms);
  return { best: o.trial, newBest };
}
export const mine = (day) => load(day);
