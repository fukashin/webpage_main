// まぎれっ子さがしの決まり（計算だけ）。ブラウザ（1 台をみんなで回す形）とサーバー（AI の席）とテストが、同じ物を使う。
//
// 3〜4 人（ふつうの形）:
//   みんなに「なかま」のお題、1 人だけに、近いけれどちがう「まぎれっ子」のお題を配る。だれがまぎれっ子かは、本人も知らない。
//   1 人ずつ番に、お題のヒントを 1 言ずつ（決まった周回だけ）→ 話し合い（1 人 1 言。省ける）→ 投票。
//   いちばん票を集めた人がまぎれっ子なら、なかまの勝ち。ただし、まぎれっ子は、なかまのお題を当てれば逆転勝ち。
//   まぎれっ子でない人がえらばれたら、まぎれっ子の勝ち。票が同じなら、同じだった人の中で 1 回だけ決選。それでも同じなら、まぎれっ子の逃げ切り。
//
// 2 人（「おそろい？」の形）:
//   半分の確率で 2 人に同じお題、半分で近いけれどちがうお題を配る（まぎれっ子は、いるかもしれないし、いないかもしれない）。
//   交代でヒントを言ったあと、それぞれ「おそろい」か「ちがう」かを決め、ちがうと思ったら相手のお題を当てる。
//   おそろい・ちがうが当たれば 1 点。ちがうときに相手のお題も当てれば、もう 1 点。点の多いほうの勝ち。

import { judgeGuess } from "./words.js";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

/** 人数ごとの、ヒントのふだんの周回。 */
export const lapsFor = (n) => (n <= 2 ? 3 : 2);

/** 0 以上 1 未満を返す、種から決まる乱数（テストと、同じ回の再現のため）。 */
export function seededRng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const pick = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));

/**
 * お題を配る。pair は {a, b}（お題の組）、n は人数（2〜4）。
 * 返り値: { n, mode: "wolf" | "duo", major: "a"|"b", wolf: まぎれっ子の席（0 から。いなければ -1）, words: 席ごとのことば, keys: 席ごとの "a"|"b", same: 2 人のとき同じお題か }
 */
export function deal(pair, n, rng = Math.random) {
  if (!(n >= MIN_PLAYERS && n <= MAX_PLAYERS)) throw new Error(`人数は ${MIN_PLAYERS}〜${MAX_PLAYERS}`);
  const major = rng() < 0.5 ? "a" : "b", minor = major === "a" ? "b" : "a";
  if (n === 2) {
    const same = rng() < 0.5;
    const keys = same ? [major, major] : pick(rng, 2) === 0 ? [major, minor] : [minor, major];
    return { n, mode: "duo", major, wolf: -1, same, keys, words: keys.map((k) => pair[k]) };
  }
  const wolf = pick(rng, n);
  const keys = Array.from({ length: n }, (_, i) => (i === wolf ? minor : major));
  return { n, mode: "wolf", major, wolf, same: false, keys, words: keys.map((k) => pair[k]) };
}

/**
 * ヒントの番の順番。返り値は [{seat, lap}] の並び。
 * 3 人以上は、周ごとに、はじめの人を 1 つずらす（同じ人が続けて言わない）。2 人は、交代のまま。
 */
export function hintOrder(n, laps, first = 0) {
  const out = [];
  for (let lap = 0; lap < laps; lap++) for (let k = 0; k < n; k++) out.push({ seat: (first + (n > 2 ? lap : 0) + k) % n, lap: lap + 1 });
  return out;
}

/**
 * 票を数える。votes は席ごとの「入れた先の席」（入れていなければ null）。among は、入れてよい先（決選のとき）。
 * 返り値: { counts: 席ごとの票の数, top: いちばん多い席の並び, caught: 1 人に決まればその席（決まらなければ null） }
 */
export function tally(votes, n, among = null) {
  const counts = Array(n).fill(0);
  votes.forEach((to, from) => {
    if (to == null || to === from || to < 0 || to >= n) return;
    if (among && !among.includes(to)) return;
    counts[to]++;
  });
  const max = Math.max(...counts);
  const top = max > 0 ? counts.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0) : [];
  return { counts, top, caught: top.length === 1 ? top[0] : null };
}

/** 入れてよい先（自分以外。決選なら、その中から）。自分しか残らないときは、ほかの全員。 */
export function voteChoices(n, seat, among = null) {
  const all = Array.from({ length: n }, (_, i) => i).filter((i) => i !== seat);
  if (!among) return all;
  const c = among.filter((i) => i !== seat);
  return c.length ? c : all;
}

/**
 * ふつうの形の勝ち負け。dealt は deal の結果、caught は投票でえらばれた席（決まらなければ null）、
 * guess はまぎれっ子の答え（逆転のチャンスがなかった・答えなかったときは null）、pair はお題の組。
 * 返り値: { winner: "major" | "wolf", how, guessOk }
 *   how … "caught"（つかまった）/ "reversed"（つかまったけど、お題を当てて逆転）/ "wrong"（ちがう人がえらばれた）/ "escaped"（決まらなかった）
 */
export function wolfOutcome(dealt, caught, guess, pair) {
  if (caught == null) return { winner: "wolf", how: "escaped", guessOk: false };
  if (caught !== dealt.wolf) return { winner: "wolf", how: "wrong", guessOk: false };
  const minor = dealt.major === "a" ? "b" : "a";
  const guessOk = guess != null && judgeGuess(guess, pair[dealt.major], pair[minor]);
  return guessOk ? { winner: "wolf", how: "reversed", guessOk } : { winner: "major", how: "caught", guessOk };
}

/** その席から見た、ふつうの形の勝ち負け（"win" | "lose"）。 */
export const sideOf = (dealt, seat) => (seat === dealt.wolf ? "wolf" : "major");
export const meOf = (dealt, out, seat) => (sideOf(dealt, seat) === out.winner ? "win" : "lose");

/**
 * 2 人の形の点。answers は席ごとの { same: true|false|null, guess: 答え|null }。
 * 返り値: { points: [p0, p1], marks: 席ごとの { sameOk, guessOk }, winner: 0|1|null（引き分けは null） }
 */
export function duoOutcome(dealt, answers, pair) {
  const marks = [0, 1].map((i) => {
    const a = answers[i] || {};
    const sameOk = typeof a.same === "boolean" && a.same === dealt.same;
    const theirs = pair[dealt.keys[1 - i]], mine = pair[dealt.keys[i]];
    const guessOk = !dealt.same && a.same === false && a.guess != null && judgeGuess(a.guess, theirs, mine);
    return { sameOk, guessOk };
  });
  const points = marks.map((m) => (m.sameOk ? 1 : 0) + (m.guessOk ? 1 : 0));
  return { points, marks, winner: points[0] === points[1] ? null : points[0] > points[1] ? 0 : 1 };
}

/** 2 人の形の、その席から見た勝ち負け。 */
export const duoMe = (out, seat) => (out.winner == null ? "draw" : out.winner === seat ? "win" : "lose");
