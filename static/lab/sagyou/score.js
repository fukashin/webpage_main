// 記録の板（スコアとランキング）。決まりの案は ウェブサイト！/docs/スコアとランキングの決まり.md。
// スコアを送るのは、この sendScore だけ。サイトの1行（c.js）が入っていなければ、何も起きない（まだ入れていない）。
// AI（ドットちゃん）の記録は、ここからは送らない（決まりの案の 8。決まってから）。見る用の画面からも送らない。

/** 皮むきの記録の板。受け口の設定に登録する中身と同じ。 */
export const BOARDS = {
  today: { label: "きょう台でむいた個数", kind: "count", order: "high", unit: "個", min: 1, max: 3000 },
  trial: { label: "ためしむき（きょうの実を、はじめのピーラーで1個）", kind: "time", order: "low", unit: "秒", min: 3000, max: 600000 },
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

/** このブラウザの中に残す、きょうの記録（台でむいた個数・ためしむきのベスト）。 */
const KEY = "sagyou-mine-v1";
function load(day) {
  try {
    const o = JSON.parse(localStorage.getItem(KEY));
    if (o && o.day === day) return o;
  } catch {}
  return { day, today: 0, trial: null };
}
function keep(o) {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {}
}
/** 台で1個むいた（このブラウザの人が）。きょうの個数を返す。 */
export function countFruit(day) {
  const o = load(day);
  o.today++;
  keep(o);
  sendScore("today", o.today);
  return o.today;
}
/** ためしむきの時間（ミリ秒）。{best: きょうのベスト, newBest: 更新したか} を返す。 */
export function trialDone(day, ms) {
  const o = load(day);
  const newBest = o.trial == null || ms < o.trial;
  if (newBest) o.trial = ms;
  keep(o);
  sendScore("trial", ms);
  return { best: o.trial, newBest };
}
export const mine = (day) => load(day);
