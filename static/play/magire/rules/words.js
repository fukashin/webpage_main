// ことばの決まり: お題のことばが、ヒントの中に入っていないか・答えが当たっているか。
// ブラウザ（web/）・サーバー・テストが、同じ物を使う。Node の物は読みこまない。
//
// お題のことば 1 つの形: { word: "うどん", yomi: "うどん", also: ["饂飩"] }
//   word … 画面に出す書き方 / yomi … ひらがなの読み / also … ほかの書き方（漢字・言いかえ。省ける）
// 「同じことば」とみなすのは、word・yomi・also のどれか（ならし方は norm）。

/** ヒント（1 言）の字数の上限。 */
export const HINT_MAX = 24;
/** 話し合いの一言・言い分の字数の上限。 */
export const SAY_MAX = 40;
/** お題の答え（逆転のとき・2 人のとき）の字数の上限。 */
export const GUESS_MAX = 16;
/** 声に出す一言（line）の字数の上限。 */
export const LINE_MAX = 60;

/**
 * くらべるための、ならし方: 全角・半角をそろえる（NFKC）、カタカナをひらがなに、英字は小文字、
 * 空白と記号を落とす。「〜」は「ー」にそろえる（のばす音は残す。「スキー」と「すき」を分けるため）。
 */
export function norm(s) {
  return String(s ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[~〜～]/g, "ー")
    .replace(/[\s、。,.・!?！？「」『』（）()【】\[\]…'"“”‘’:;：；\-＿_/\\]/g, "");
}

/** そのことばの、くらべる形の並び（重なりなし）。 */
export function formsOf(w) {
  if (!w) return [];
  const list = [w.word, w.yomi, ...(Array.isArray(w.also) ? w.also : [])].map(norm).filter(Boolean);
  return [...new Set(list)];
}

/** 文の中に、そのことばが入っていれば、入っていた形を返す（なければ null）。 */
export function saysWord(text, w) {
  const t = norm(text);
  if (!t) return null;
  for (const f of formsOf(w)) if (t.includes(f)) return f;
  return null;
}

/**
 * 答えが当たっているか。answer の中に、ねらいのことば（want）のどれかの形が入っていて、
 * もう一方のことば（other）の形が入っていないこと。長すぎる答え（いろいろ並べた物）は、外れ。
 */
export function judgeGuess(answer, want, other) {
  const t = norm(answer);
  if (!t) return false;
  const wf = formsOf(want);
  if (!wf.some((f) => t.includes(f))) return false;
  if (other && formsOf(other).some((f) => t.includes(f))) return false;
  return t.length <= Math.max(...wf.map((f) => f.length)) + 6;
}

/** 人や AI から来た文を、画面に出せる形にする（制御文字・タグの記号を落とし、字数で切る）。 */
export function cleanText(s, max = LINE_MAX) {
  if (typeof s !== "string") return "";
  const t = s.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  return [...t].slice(0, max).join("");
}

const HIRA = /^[ぁ-ゖー]+$/;

/** お題の組 1 つが、決まりに合っているか。合わない所の並び（空なら合っている）。 */
export function checkPair(p, genres) {
  const bad = [];
  if (!p || typeof p !== "object") return ["組が無い"];
  if (typeof p.id !== "string" || !/^[a-z0-9-]{2,24}$/.test(p.id)) bad.push("id が決まりに合わない");
  if (genres && !genres.includes(p.genre)) bad.push(`ジャンル ${p.genre} が無い`);
  for (const k of ["a", "b"]) {
    const w = p[k];
    if (!w || typeof w.word !== "string" || !w.word) {
      bad.push(`${k} のことばが無い`);
      continue;
    }
    if ([...w.word].length > 10) bad.push(`${k}「${w.word}」が 10 字より長い`);
    if (typeof w.yomi !== "string" || !HIRA.test(w.yomi)) bad.push(`${k}「${w.word}」の読みが ひらがなでない`);
    if (w.also && !Array.isArray(w.also)) bad.push(`${k} の also が並びでない`);
  }
  if (bad.length) return bad;
  // 片方の形が、もう片方の形の中に入っていると、ヒントと答えの判定がまぎれる
  const fa = formsOf(p.a), fb = formsOf(p.b);
  for (const x of fa) for (const y of fb) if (x.includes(y) || y.includes(x)) bad.push(`「${x}」と「${y}」が重なる`);
  return bad;
}
