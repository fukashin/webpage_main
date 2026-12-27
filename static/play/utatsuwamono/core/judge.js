// 歌詞の判定（お金のかからない方）と、前の歌とのつながり。AI の判定も、同じ形の答えを返す
import { EL, EL_IDS, findWords, repeats, clean, hira, moras } from "./words.js?v=6d0d4f3a";
import { AXES } from "./config.js?v=6d0d4f3a"; import { unitsOf, rhymesOf, pairOf, bridge, likeness, formOf, isMessy } from "./craft.js?v=6d0d4f3a";

// 特殊能力の一覧。AI も、この中から選ぶだけ。強さの数字は battle.js の決まった式
export const SKILLS = {
  kodama:  { name: "こだま", does: "同じ言葉をくり返しても、効き目が落ちにくい" },
  funbari: { name: "ふんばり", does: "体力が 0 になっても、1 度だけ立ち上がる" },
  negai:   { name: "ねがいごと", does: "体力が半分を切ると、1 度だけ大技" },
  namida:  { name: "なみだの底力", does: "体力がへるほど、技が強くなる" },
  gokigen: { name: "ごきげん", does: "拍のたびに、体力が少しもどる" },
  kimi:    { name: "きみのために", does: "受ける傷が 12% へる" },
  toikake: { name: "といかけ", does: "3 回に 1 回、敵が考えこんで手が止まる" },
  dondon:  { name: "ドドンのリズム", does: "拍の攻撃が 1.3 倍" },
  ikari:   { name: "いかりの声", does: "はじめの 10 秒、攻撃が 1.35 倍" },
  nobiru:  { name: "のびる声", does: "長くのばした所で、盾がつく" },
  hayakuchi: { name: "はやくち", does: "追い打ちが 1.6 倍" },
  shizuka: { name: "しずけさ", does: "息つぎのあとの最初の一撃が 2 倍" },
};
const TRIG = [ // [能力, 言葉の形, わけ]
  ["funbari", /負けない|まけない|負けるな|あきらめ|諦め|立ち上が|たちあが|がんば|頑張|もう一度|もういちど|絶対|ぜったい|まだまだ|勝つまで/, "くじけない言葉"],
  ["namida", /涙|なみだ|泣|寂し|さみし|さびし|悲し|かなし|つらい|ひとり|一人|さよなら|さようなら|失恋|しんどい/, "さみしい言葉"],
  ["ikari", /怒|いかり|むかつ|ゆるさ|許さ|くそ|ばか|バカ|ぶっ|たおす|倒す|たたか|戦|勝つ|勝て|叫/, "はげしい言葉"],
  ["negai", /たい(?=$|[ なのよぜぞわ、。!！])|ほしい|欲しい|願|ねがい|祈|いつか|叶|かなえ|おねがい/, "願う言葉"],
  ["gokigen", /笑|わらっ|わらお|はは|楽し|たのし|嬉し|うれし|最高|さいこう|ハッピー|イエイ|いえい|わーい|ワーイ|元気|好き|踊/, "うれしい言葉"],
  ["kimi", /君|きみ|あなた|お前|おまえ|友|仲間|なかま|みんな|一緒|いっしょ|母|父|守/, "だれかへの言葉"],
  ["toikake", /なぜ|どうして|だれ|誰|何|なに|どこ|[?？]|かな(?=$|[ 、。])|だろう/, "問いかけ"],
];
const DRUM = /(.{1,3}[んンっッーラらー]?)\1/;

/** 歌詞と測った数字 → { by, el, words, skill: { id, why }, note } */
export function judgeLocal(lyrics0, m, yomi = null) {
  const lyrics = clean(lyrics0), words = findWords(lyrics), read = unitsOf(lyrics, yomi, words), rep = repeats(lyrics), n = {};
  for (const w of words) n[w.el] = (n[w.el] ?? 0) + 1;
  const el = Object.keys(n).sort((a, b) => n[b] - n[a] || words.findIndex((w) => w.el === a) - words.findIndex((w) => w.el === b))[0] ?? "koe";
  let skill = null; if (rep[0]?.n >= 2 && rep[0].text.length >= 3) skill = { id: "kodama", why: `「${rep[0].text}」を ${rep[0].n} 回歌った` };
  for (const [id, re, why] of TRIG) { if (skill && id !== "funbari") break; const g = lyrics.match(re); if (g) { skill = { id, why: `「${g[0]}」＝${why}` }; break; } }
  const drum = hira(lyrics).match(/([ぁ-んー]{1,3})\1{1,}/); if (!skill && drum && drum[0].length >= 4) skill = { id: "dondon", why: `「${drum[0].slice(0, 6)}」というリズムの言葉` };
  if (!skill) skill = m.rest > 0.4 ? { id: "shizuka", why: `歌わない間が ${Math.round(m.rest * 100)}% あった` } : m.long >= 1.1 && m.axes.tempo < 0.3 ? { id: "nobiru", why: `${m.long.toFixed(1)} 秒のばした声` } : m.axes.tempo > 0.3 ? { id: "hayakuchi", why: `1 秒に ${m.raw.tempo.toFixed(1)} 音の速さ` } : { id: "dondon", why: "言葉より、リズムで押す歌" };
  return { by: "words", lyrics, el, words, skill, note: "", ...read, rhymes: rhymesOf(read.units) };
}

/** AI の答えを、決まった一覧の中だけに直す。だめな所は、お金のかからない判定で埋める */
export function fromAI(a, lyrics0, m, yomi = null) {
  const base = judgeLocal(lyrics0, m, yomi), L = base.lyrics, words = []; let from = 0;
  for (const w of Array.isArray(a?.words) ? a.words.slice(0, 12) : []) { const t = String(w?.text ?? ""); if (!t || t.length > 12 || !EL_IDS.includes(w.el)) continue; let at = L.indexOf(t, from); if (at < 0) at = L.indexOf(t); if (at < 0 || words.some((q) => at < q.at + q.len && q.at < at + t.length)) continue; from = at + t.length; const known = findWords(t)[0]; words.push({ text: t, base: known?.base ?? hira(t), el: w.el, at, len: t.length, read: known?.read ?? hira(t) }); }
  words.sort((p, q) => p.at - q.at);
  const story = [0, 1, 2].includes(a?.story) ? a.story : null;
  return { ...base, by: "ai", lyrics: L, el: EL_IDS.includes(a?.el) ? a.el : base.el, words: words.length ? words : base.words, skill: SKILLS[a?.skill] ? { id: a.skill, why: String(a.skill_why ?? "").slice(0, 40) || base.skill.why } : base.skill, note: String(a?.reason ?? "").slice(0, 80), story, storyWhy: String(a?.story_why ?? "").slice(0, 40) };
}

const NEXT = /^(それから|そして|だけど|けれど|でもね|でも|だから|やがて|ついに|すると|それでも|そのとき|その時|あれから|さらに|もっと|だって|なのに|ところが|つぎは|次は|さあ|いま|今)/;
const END = { tempo: ["ゆっくり", "はやい"], rhythm: ["ゆれる拍", "きっちりした拍"], dyn: ["おだやか", "強弱の大きい"], range: ["低くまとまった", "高低の大きい"], bright: ["落ちついた声", "明るい声"] };
/** 新しい歌（v）と前の歌たちのつながり → { score 0〜100, items: [{ name, pts, why }] } */
export function linkOf(v, before, odai = []) {
  if (!before.length) return { score: 0, items: [] };
  const items = [], prev = before[before.length - 1], add = (name, pts, why) => items.push({ name, pts, why }), J = v.judge;
  // 1. 同じ言葉がもどってくる
  const old = before.flatMap((b) => b.judge.words.map((w) => w.base)), same = J.words.find((w) => old.includes(w.base)); let back = same?.text;
  if (!back) { const h = hira(J.lyrics).replace(/\s/g, "_"), all = before.map((b) => hira(b.judge.lyrics)).join("|"); for (let L = 8; L >= 3 && !back; L--) for (let i = 0; i + L <= h.length; i++) { const s = h.slice(i, i + L); if (!/[_、。]/.test(s) && !/^[ぁぃぅぇぉっゃゅょーんをはがのにでと]/.test(s) && all.includes(s)) { back = J.lyrics.slice(i, i + L); break; } } }
  const like = Math.max(...before.map((b) => likeness(b.judge.lyrics, J.lyrics)));
  if (like > 0.75) add("くり返し", 8, "前とほとんど同じ歌。驚きが少ないので、つながりは浅い"); else if (back) add("合言葉", 28, `「${back}」が、前の歌からもどってきた`);
  // 2. 話の続き
  const head = J.lyrics.match(NEXT), els = new Set(before.flatMap((b) => b.judge.words.map((w) => w.el))), kin = J.words.find((w) => els.has(w.el) && w.base !== same?.base);
  if (J.story != null) { if (J.story) add("話の続き", J.story * 12, J.storyWhy || "前の歌の続きになっている"); }
  else if (head) add("話の続き", 24, `「${head[0]}」で、前の歌の続きになった`);
  else if (kin && like <= 0.75) add("話の続き", 20, `「${kin.text}」が、前の歌と同じ ${EL[kin.el].name} のなかま`);
  // 3. 歌い方が急に変わる（いちばん大きく変わった物だけ） / 4. 拍がつながる
  const d = Object.keys(AXES).map((k) => [k, v.m.axes[k] - prev.m.axes[k]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  const near = v.m.bpm && prev.m.bpm ? Math.abs(Math.log2(v.m.bpm / prev.m.bpm)) : 1, beat = Math.min(near, Math.abs(near - 1));
  if (Math.abs(d[1]) >= 0.7) { const [a, b] = END[d[0]]; add("転調", Math.round(16 + 10 * Math.min(1, (Math.abs(d[1]) - 0.7) / 0.6)), `${d[1] > 0 ? a : b} → ${d[1] > 0 ? b : a} に、がらっと変わった`); }
  if (beat < 0.06 && v.m.axes.rhythm > -0.2 && prev.m.axes.rhythm > -0.2) add("ノリがつながる", 14, `拍の速さが、前とほとんど同じ（${Math.round(v.m.bpm)}）`);
  const kinds = (J) => new Set(J.words.filter((w) => w.el === J.el).map((w) => w.base)); if (J.el !== "koe" && J.el === prev.judge.el && kinds(J).size >= 2 && new Set([...kinds(J), ...kinds(prev.judge)]).size >= 4) add("色をそろえた", 14, `前も今も ${EL[J.el].name} の言葉で、そろえてきた`);
  // 5. 新しい属性がまざる
  const fresh = J.words.find((w) => els.size && !els.has(w.el)); if (fresh) add("新しい風", 12, `「${fresh.text}」で、${EL[fresh.el].name} がはじめて入った`);
  // 6. 対になる言葉 / 7. 番をまたぐ韻
  const pair = before.map((b) => pairOf(b.judge.lyrics, J.lyrics)).find(Boolean); if (pair) add("対の言葉", 16, `前の「${pair[0]}」と、今の「${pair[1]}」が向かい合っている`);
  const br = bridge(prev, v); if (br && like <= 0.75) add("韻の橋", 18, `前の「${br.a}」と、今の「${br.b}」が韻を踏んでいる（${br.len} 音）`);
  if (isMessy(J.words)) for (const i of items) if (["合言葉", "話の続き", "新しい風", "対の言葉"].includes(i.name)) { i.pts = Math.round(i.pts * 0.5); i.why += "（ただ、言葉が多すぎて目立たない）"; }
  const hit = odaiHits(J, odai); if (hit.length) add("お題", 9 * Math.min(2, hit.length), hit.map((w) => `「${w}」`).join("") + "を歌に入れた");
  const link = { score: Math.round(100 * (1 - Math.exp(-items.reduce((s, i) => s + i.pts, 0) / 62))), items }; v.link = link; link.form = before.length === 2 ? formOf([...before, v]) : null; return link;
}
/** お題の言葉のうち、歌詞に入った物 */
export function odaiHits(J, odai) { const h = hira(J.lyrics), b = J.words.map((w) => w.base); return odai.filter((o) => { const r = findWords(o)[0]?.base; return h.includes(hira(o)) || (r && (b.includes(r) || h.includes(r))); }); }

const STYLE = { tempo: ["どっしり", "はやくち"], rhythm: ["ふらふら", "きっちり"], dyn: ["おだやか", "はげしい"], range: ["まっすぐ", "のびのび"], bright: ["しぶい", "ぴかぴか"] };
/** 歌ぜんぶから、戦士の名前と属性 */
export function identity(verses) {
  const n = {}; for (const v of verses) { n[v.judge.el] = (n[v.judge.el] ?? 0) + 1.5; for (const w of v.judge.words) n[w.el] = (n[w.el] ?? 0) + 1; }
  if (Object.keys(n).length > 1) delete n.koe; const el = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  const avg = {}; for (const k of Object.keys(AXES)) avg[k] = verses.reduce((s, v) => s + v.m.axes[k], 0) / verses.length;
  const [k, a] = Object.entries(avg).sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]))[0]; return { el, name: STYLE[k][a > 0 ? 1 : 0] + EL[el].who, avg };
}
export { moras };
