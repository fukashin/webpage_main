// 旗揚げの問題集（画面なしで動く）。くらべる物の一覧と問い方だけを持ち、赤と白にどれを出すかは、毎回くじで決める（覚えても終わらない）
//   L: [字, くらべる数]。hi / lo: 大きい方・小さい方をたずねる文。hiK / loK: 人が問題を読み上げたと分かる言葉。unit: 答え合わせで見せる数。say: false は、声では読み上げない物（人の画面にだけ出す）
export const KAKU = Object.entries({ 3: "山川", 4: "犬", 5: "石", 6: "竹虫糸耳", 7: "貝", 8: "空", 9: "海星秋", 10: "馬島夏", 11: "魚鳥雪", 12: "森雲道", 14: "歌", 16: "頭", 18: "顔", 19: "鏡", 24: "鷹" }).flatMap(([n, s]) => [...s].map((c) => [c, +n]));
export const THEMES = [
  { id: "kaku", L: KAKU, hi: "画数が多いのは、どっち？", lo: "画数が少ないのは、どっち？", hiK: /多/, loK: /少/, gap: [4, 2], unit: (n) => `${n}画` },
  { id: "omoi", L: [["ハムスター", 1], ["ねこ", 2], ["ひつじ", 3], ["うま", 4], ["キリン", 5], ["ゾウ", 6], ["シロナガスクジラ", 7]], hi: "重いのは、どっち？", lo: "軽いのは、どっち？", hiK: /重|おも/, loK: /軽|かる/, gap: [2, 1] },
  { id: "ashi", L: [["にわとり", 2], ["いぬ", 4], ["カブトムシ", 6], ["クモ", 8], ["カニ", 10]], hi: "足の数が多いのは、どっち？", lo: "足の数が少ないのは、どっち？", hiK: /多/, loK: /少/, gap: [4, 2], unit: (n) => `${n}本` },
  { id: "haya", L: [["カメ", 1], ["チーター", 3], ["新幹線", 4], ["飛行機", 5], ["ロケット", 6]], hi: "速いのは、どっち？", lo: "おそいのは、どっち？", hiK: /速|早|はや/, loK: /遅|おそ/, gap: [2, 1] },
  { id: "hoshi", L: [["水星", 1], ["金星", 2], ["火星", 4], ["木星", 5], ["土星", 6], ["天王星", 7], ["海王星", 8]], hi: "太陽から遠いのは、どっち？", lo: "太陽に近いのは、どっち？", hiK: /遠|とお/, loK: /近|ちか/, gap: [3, 1] },
  { id: "koyo", L: [["節分", 2], ["ひな祭り", 3], ["こどもの日", 5], ["七夕", 7], ["ハロウィン", 10], ["クリスマス", 12]], hi: "一年で、あとに来るのは、どっち？", lo: "一年で、先に来るのは、どっち？", hiK: /あと|後/, loK: /先|さき/, gap: [3, 1], unit: (n) => `${n}月` },
  { id: "taka", L: [["通天閣", 108], ["東京タワー", 333], ["スカイツリー", 634], ["富士山", 3776], ["エベレスト", 8849]], hi: "高いのは、どっち？", lo: "低いのは、どっち？", hiK: /高|たか/, loK: /低|ひく/, gap: [300, 200], unit: (n) => `${n}m` },
  { id: "kita", L: [["沖縄", 1], ["福岡", 3], ["東京", 5], ["仙台", 7], ["札幌", 9]], hi: "北にあるのは、どっち？", lo: "南にあるのは、どっち？", hiK: /北/, loK: /南/, gap: [4, 2] },
  { id: "calc", say: false, hi: "答えが大きいのは、どっち？", lo: "答えが小さいのは、どっち？", hiK: /大き/, loK: /小さ/, gap: [9, 2], unit: (n) => `= ${n}` },
];
export const COLOR = { あお: "#5aa8ff", みどり: "#5fe39a", きいろ: "#ffd34d", ピンク: "#ff8fd0" }, INK = { あお: "字の色が、青いのは、どっち？", みどり: "字の色が、緑なのは、どっち？", きいろ: "字の色が、黄色いのは、どっち？", ピンク: "字の色が、ピンクなのは、どっち？" }, WORD = (c) => `「${c}」と書いてあるのは、どっち？`, BEFORE = "ひとつ前の問題の、正解は、どっち？", FLIP = "きみは正解の旗、ボクは反対の旗！";
/** 指令: [字, 上げる旗] */
export const CMDS = { red: ["赤、上げて！", "白、上げないで、赤、上げて！", "赤、上げて、白、上げないで！"], white: ["白、上げて！", "赤、上げないで、白、上げて！", "白、上げて、赤、上げないで！"], both: ["赤も白も、上げて！"], none: ["赤も白も、上げないで！"] };
export const UP = { red: { red: true, white: false }, white: { red: false, white: true }, both: { red: true, white: true }, none: { red: false, white: false } };
const pick = (L, R) => L[Math.floor(R() * L.length)], I = (R, a, b) => a + Math.floor(R() * (b - a + 1));
/** 1 問。kind: A 問題は AI だけ・選ぶ物は人だけ／B 問題は人だけ・選ぶ物は AI だけ／C おたがいへの指令。old: ひとつ前の問題（思い出す問題に使う） */
export function ask(kind, R, { hard = false, theme = null, old = null, flip = false, late = false } = {}) {
  if (kind === "C") { const K = hard || late ? ["red", "white", "both", "red", "white", "none"] : ["red", "white"], a = pick(K, R), L = a === "none" ? K.filter((k) => k !== "none") : K, b = pick(L.filter((k) => k !== a || (!hard && R() < 0.3)), R), t = (k) => (late || hard ? pick(CMDS[k], R) : CMDS[k][0]); return { kind, theme: "cmd", me: { text: t(a), up: UP[a] }, ai: { text: t(b), up: UP[b] }, flip: false }; }
  const T = theme, sw = R() < 0.5, Q = (q, red, white, ans, o = {}) => ({ kind, theme: T.id ?? T, q, red, white, ans, flip, ...o });
  if (T === "mae") { const w = [old.red, old.white]; if (sw) w.reverse(); const [r, h] = w, good = old[old.ans].t; return Q(BEFORE, { t: r.t }, { t: h.t }, r.t === good ? "red" : "white", { hiK: /前|さっき|正解/, loK: null, best: good }); }
  if (T === "ink") { const N = Object.keys(COLOR), a = pick(N, R), b = pick(N.filter((x) => x !== a), R), word = R() < 0.5, w = [{ t: a, c: b }, { t: b, c: a }]; if (sw) w.reverse(); return Q(word ? WORD(a) : INK[a], ...w, (word ? w[0].t : w[0].c) === a ? "red" : "white"); }
  let a, b; if (T.id === "calc") { const one = () => (R() < (hard ? 0.8 : 0.6) ? [I(R, hard ? 4 : 2, 9), I(R, 3, 9)] : null), mk = () => { const m = one(); if (m) return [`${m[0]}×${m[1]}`, m[0] * m[1]]; const x = I(R, 11, hard ? 48 : 30), y = I(R, 6, hard ? 39 : 19); return [`${x}+${y}`, x + y]; }; do { a = mk(); b = mk(); } while (Math.abs(a[1] - b[1]) < T.gap[+hard] || Math.abs(a[1] - b[1]) > 22); } else do { a = pick(T.L, R); b = pick(T.L, R); } while (Math.abs(a[1] - b[1]) < T.gap[+hard]);
  const hi = R() < 0.6, f = ([t, v]) => ({ t, v, note: T.unit?.(v) ?? "" }), w = [f(a), f(b)], red = (hi ? w[0].v > w[1].v : w[0].v < w[1].v); return Q(hi ? T.hi : T.lo, ...w, red ? "red" : "white", { hiK: T.hiK, loK: T.loK });
}
import { PAL_SAID } from "./pal.js";
/** 声に出す文 */
export const SAID = [...PAL_SAID, ...THEMES.flatMap((t) => [t.hi, t.lo]), ...Object.keys(COLOR).flatMap((c) => [INK[c], WORD(c)]), BEFORE, FLIP, ...Object.values(CMDS).flat().map((t) => `きみは、${t}`), ...THEMES.filter((t) => t.say !== false).flatMap((t) => t.L.flatMap(([w]) => [`赤は、${w}だよ！`, `白は、${w}だよ！`]))];
