// マイクなしで試すための、合成の歌い手 3 人（歌詞もふしも自作）。試験でも同じ物を使う
// ふしの書き方: かな+高さ（MIDI）[:拍]（書かなければ 0.5 拍）、-:拍 = 休み、!0.4 = ここからの大きさ、~40 = ここからの拍のゆれ（ミリ秒）
import { synthesize, SYN_SR } from "./lib/synth.js?v=6d0d4f3a";

export const SINGERS = [
  { id: "honoo", name: "はやくちの熱血", bpm: 152, verses: [
    { lyrics: "燃えろ燃えろ 炎の太陽 負けない俺の 熱い声",
      fushi: "!0.7 も64 え64 ろ67:1 も64 え64 ろ67:1 -:.5 !1 ほ69 の69 お71 の69 た72 い72 よ71 う69 -:.5 !0.8 ま67 け67 な69 い69 お67 れ64 の64:1 -:.5 !1 あ72 つ72 い71 こ69 え72:2.5" },
    { lyrics: "それから嵐を こえてゆけ 燃えろ燃えろ 雷よ",
      fushi: "!0.7 そ64 れ64 か65 ら67 あ69 ら69 し67 を64:1 -:.5 !0.9 こ67 え67 て69 ゆ71 け72:1 -:.5 !1 も64 え64 ろ67:1 も64 え64 ろ67:1 -:.5 か72 み72 な71 り69 よ72:2.5" },
    { lyrics: "みんなで叫べ 最後の太陽 燃えろ燃えろ 勝つまで歌え",
      fushi: "!0.8 み67 ん67 な69 で69 さ71 け71 べ72:1 -:.5 !1 さ72 い72 ご71 の69 た74 い74 よ72 う71 -:.5 も64 え64 ろ67:1 も64 え64 ろ67:1 -:.5 !1.1 か74 つ74 ま72 で71 う72 た74 え76:2" } ] },
  { id: "meshi", name: "のんびり腹ぺこ", bpm: 74, verses: [
    { lyrics: "おなかがすいた ラーメン食べたい", fushi: "!0.5 お57 な57 か59 が59 す57:1 い55 た55:1.5 -:.5 !0.6 ら57:1 あ57 め59 ん59 た57 べ57 た55 い52:1.5" },
    { lyrics: "おにぎりも食べたい 海の魚", fushi: "!0.5 お57 に57 ぎ59 り59 も57 た57 べ57 た55 い52:1.5 -:.5 !0.6 う57:1 み59 の57 さ55 か55 な52:1.5" },
    { lyrics: "でもねきみと 食べるカレーが好き", fushi: "!0.5 で57 も57 ね59:1 き59 み57 と55:1 -:.5 !0.6 た57 べ57 る59 か60 れ59 え59 が57 す55 き52:1.5" } ] },
  { id: "yoru", name: "ささやく夜", bpm: 92, verses: [
    { lyrics: "月の夜に ひとり泣いた", fushi: "~70 !0.25 つ69:1 き71:1 の69 よ67:1 る66 に64:2 -:1.5 ひ64:1 と66 り67:1 !0.35 な71:1 い69 た64:2.5" },
    { lyrics: "遠い星に きみの声", fushi: "~70 !0.25 と69 お71:1 い69 ほ67:1 し66:1 に64:2 -:1.5 !0.4 き71:1 み73 の71 こ69:1 え64:3" },
    { lyrics: "やがて朝が ひかる花", fushi: "~70 !0.3 や64 が66 て67:1 あ69:1 さ71 が69:2 -:1.5 !0.6 ひ71:1 か73 る74:1 !1 は76:1 な73:3" } ] },
  { id: "tame", name: "じらしの雷", bpm: 96, verses: [
    { lyrics: "まだだ まだだ 今だ 雷", fushi: "!0.35 ま57 だ57 だ55:1 -:1.5 ま57 だ59 だ57:1 -:1.5 !0.6 い60 ま62 だ60:1 -:2 !1.2 か69 み69 な71 り69:2" },
    { lyrics: "夜の街 光の価値 静かに待って 稲妻", fushi: "!0.5 よ57 る57 の59 ま60 ち57:1 -:.5 ひ57 か57 り59 の59 か60 ち57:1 -:.5 !0.3 し55 ず55 か57 に57 ま57 っ57 て55 -:1.5 !1.2 い69 な69 ず71 ま69:2" },
    { lyrics: "最後の最後 声を出そう せーの 太陽", fushi: "!0.5 さ57 い57 ご59 の59 さ60 い60 ご59:1 -:.5 !0.7 こ60 え60 を62 だ62 そ64 う62:1 -:.5 せ64:1 え64 の62 -:2 !1.3 た71 い71 よ72 う72:2" } ] },
];

const ROW = { か: "k", が: "g", さ: "s", ざ: "z", た: "t", だ: "d", な: "n", は: "h", ば: "b", ぱ: "p", ま: "m", や: "y", ら: "r", わ: "w" };
const KANA = {};
"あいうえお".split("").forEach((c, i) => { KANA[c] = "aiueo"[i]; });
["かきくけこ", "がぎぐげご", "さしすせそ", "ざじずぜぞ", "たちつてと", "だぢづでど", "なにぬねの", "はひふへほ", "ばびぶべぼ", "ぱぴぷぺぽ", "まみむめも", "らりるれろ"].forEach((r) => [...r].forEach((c, i) => { KANA[c] = ROW[r[0]] + "aiueo"[i]; }));
Object.assign(KANA, { や: "ya", ゆ: "yu", よ: "yo", わ: "wa", を: "o", ん: "n", し: "shi", じ: "ji", ち: "chi", つ: "tsu", ふ: "fu", ぢ: "ji", づ: "zu", っ: "", ー: "" });
export const romaji = (k) => KANA[k] ?? "a";

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** ふし → 音符のならび { k かな, key, t 秒, d 秒, amp } */
export function notesOf(fushi, bpm, seed = 1) {
  const beat = 60 / bpm, R = rng(seed), out = []; let t = 0.25, amp = 0.7, jit = 0;
  for (const w of fushi.split(/\s+/)) {
    if (w[0] === "!") { amp = +w.slice(1); continue; } if (w[0] === "~") { jit = +w.slice(1) / 1000; continue; }
    const m = w.match(/^(.)(\d+)?(?::([\d.]+))?$/), d = (m[3] ? +m[3] : 0.5) * beat;
    if (m[1] !== "-") out.push({ k: m[1], key: +m[2], t: Math.max(0.05, t + (jit ? (R() + R() + R() - 1.5) * jit * 1.6 : 0)), d, amp });
    t += d;
  }
  for (let i = 0; i < out.length - 1; i++) out[i].d = Math.min(out[i].d, out[i + 1].t - out[i].t);
  return out;
}
/** 音符 → 声（10 秒きっかり） */
export function render(notes, { sec = 10, octave = 0, level = 0.5 } = {}) {
  const rec = []; let at = 0;
  for (const n of notes) {
    if (n.t > at + 0.004) { rec.push({ rest: n.t - at }); at = n.t; }
    const hz = 440 * 2 ** ((n.key - 69 + octave * 12) / 12), d = Math.max(0.06, n.d - 0.025);
    rec.push({ say: romaji(n.k) || "a", dur: d, f0: [hz * 0.985, hz, hz], amp: n.amp }); at += d;
  }
  const y = synthesize(rec), x = new Float32Array(Math.round(sec * SYN_SR));
  x.set(y.subarray(0, x.length)); for (let i = 0; i < x.length; i++) x[i] *= level;
  return { x, sr: SYN_SR };
}
export const sing = (singer, k) => render(notesOf(singer.verses[k].fushi, singer.bpm, 11 + k), { level: 0.55 });
