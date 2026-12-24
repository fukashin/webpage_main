// ふたりでだるまさんの AI。計算の答えを出す（solve）・青いボタンへ歩く（act）。歩き方の選び方は、だるまさんと同じ物を使う
import { makeCall, parse } from "../link/ai.js"; import { ask as ask0, choices as walk, practice as one, FAR } from "../daruma/brain.js"; import { CALL, fromMe } from "./core.js"; import { MORE, view } from "./says.js";
/** 止まる所。「ぎりぎり」は、AI のせいで残りの回数がへるので、ふたり用では選べない */
const STOPS = { 早め: 6, ふつう: 8 };
const FREE = "相棒に言うひとこと（15 字まで）", PICK = "「言えるひとこと」から、いまの気持ちに合う 1 つをそのまま写す";
export const MANUAL = `あなたは近くの番号しか見えません。人の相棒と「だるまさんがころんだ」に挑戦しています。あなたは青いボタンを押す。相棒には部屋が全部見えていて、声で場所を教えてくれる。
分かるのは、すぐ近くの柱の番号と、前に近くを通って覚えた柱だけ。
答えは JSON だけ: {"act": 選べる行動から 1 つ, "far": 歩く長さ, "stop": 止まる所, "line": ${FREE}}
- 「◯番へ行く」が選べるときは、それを選ぶ
- 相棒の言葉に方角があれば、かならずその方角の行動を選ぶ。「左手前へ歩いて」なら「左手前へ歩く」
- 「声の方へ来て」なら「声の方へ行く」を選ぶ
- far: すこし（2 歩）・ふつう（4 歩）・遠く（7 歩）。stop: 早め・ふつう`;
export const choices = (G) => { const C = walk(G); if (G.can?.("ai")) C["橋を渡る"] = { cross: true }; if (G.voice && !Object.keys(C)[0]?.endsWith("番へ行く") && Math.hypot(G.voice.x - G.b.x, G.voice.z - G.b.z) > CALL) C["声の方へ行く"] = { voice: true }; return C; };
/** 人の「右」は、AI から見ると右とはかぎらない。AI 用に直した言葉だけを渡す（両方渡すと、小さいモデルは迷う） */
const word = (a) => a.kind === "dir" ? `${a.dir}へ${a.m < 2 ? "すこし" : a.m > 5 ? "遠く" : ""}歩いて` : a.kind === "here" ? "こっちだよ。声の方へ来て" : a.text;
/** 面ごとの説明に替える */ const manual = (G) => (G.quest ? MANUAL.replace(/「だるまさんがころんだ」に挑戦.*?押す。/, G.quest) : MANUAL);
export const ask = (G, advice) => ask0(G, advice.filter((a) => a.call === G.aim).slice(-1).map((a) => ({ ...a, text: word(a) }))).replace(/選べる行動: .*/, `選べる行動: ${Object.keys(choices(G)).join("、")}`);
export function read(s, G) { const o = parse(s), C = choices(G); if (!o || typeof o !== "object" || !Object.hasOwn(C, o.act)) return null; return { ...C[o.act], m: FAR[Object.hasOwn(FAR, o.far) ? o.far : "ふつう"], stop: Object.hasOwn(STOPS, o.stop) ? o.stop : "ふつう", line: typeof o.line === "string" ? o.line.replace(/\s+/g, " ").slice(0, 24) : "" }; }
/** 話しかけられたときの決まり。w: 相棒（自分）の名前・自分の呼び方・話し方 */
/** 旗揚げの面で、話しかけられたときの決まり */
const talkF = (w, G) => `あなたは「${w.name}」。人の相棒と、${G.rule}
自分のことは「${w.me}」、相棒のことは「きみ」と呼ぶ。話し方: ${w.talk ?? "親しい友だちのように話す"}。
答えは JSON だけ: {"say": 相棒に言う言葉, "act": 旗の動き（「できる動き」から 1 つをそのまま写す）, "far": "すこし"}
- say: 時間が短いので、20 字くらいの短い 1 文。答えが分かったときは、色を先に言う（例: ${G.eg ?? "「白！ 森のほうが多いよ！」"}）
- 自分に見えていない問題や選ぶ物は、作らない。相棒が言ったことと、下に書いてあることだけで考える。足りないときは${G.eg ? "、" : "「問題を読んで！」のように、"}短くたずねる
- act: 上げる旗が決まったときだけ旗を動かす。相棒に旗の色を言われたら、そのとおりに上げる。まだ分からないときと、雑談のときは「そのまま」
- 上げている旗で合っているときも「そのまま」`;
export const TALK = (w, G) => { if (G?.flags) return talkF(w, G); const t = talk0(w); return G?.about ? t.replace(/「だるまさんがころんだ」に挑戦しています/, "「ささえる橋」に挑戦しています").replace(/部屋のこと: .*\n/, G.about + "\n").replace("すぐ近くの柱の番号と、前に近くを通って覚えた柱だけ", "すぐ近くの板の番号と、前に近くを通って覚えた板だけ") : t; };
const talk0 = (w) => `あなたは「${w.name}」。人の相棒とふたりで、ひとつの部屋に入って「だるまさんがころんだ」に挑戦しています。相棒と声で会話しながら遊んでいます。
自分のことは「${w.me}」、相棒のことは「きみ」と呼ぶ。話し方: ${w.talk ?? "親しい友だちのように話す"}。
部屋のこと: 番号のついた柱がたくさんあり、上がボタンになっている。赤いボタンは相棒だけ、青いボタンはあなただけが押せる。赤と青を 1 つずつ押せたら 1 組。5 組でとびらが開く。奥の機械が「だるまさんがころんだ」と言い終わると振り向き、動いていると見つかる。
あなたに見えるのは、すぐ近くの柱の番号と、前に近くを通って覚えた柱だけ。相棒には、部屋の全部の番号が見えている。
答えは JSON だけ: {"say": 相棒に言う言葉, "act": 体の動き（「できる動き」から 1 つをそのまま写す）, "far": 歩く長さ}
- say: いま言われたことに、自分の言葉で答える。ふつうの会話の言葉で、1〜2 文・40 字まで。雑談や冗談にも乗る
- 聞かれたことには、下に書いてあることで答える。書いてないことは、正直に「分からない」「まだ見てない」と言う。番号や場所を作らない
- 番号の場所を言うときは、「相棒から見て」の向きを使って、「きみから見て右の前」のように言う
- 前に自分が言った文を、くり返さない。「右とか左で教えて」と毎回は頼まない
- act: ふつうは「そのまま」。相棒が場所や向きを教えてくれたときや、動いてほしいと言われたときだけ、合う動きを選ぶ
- 相棒に「計算がちがう」「そんな番号は無い」と言われたら、act は「計算をやりなおす」
- far: すこし（2 歩）・ふつう（4 歩）・遠く（7 歩）`;
const KEEP = "そのまま";
/** 話しかけられたときに選べる動き */
export const moves = (G) => G.flags ? G.moves() : ({ [KEEP]: { keep: true }, "止まる": { halt: true }, ...(G.aim === null ? (G.can?.("ai") ? { "橋を渡る": { cross: true } } : {}) : G.holding ? {} : choices(G)), ...(G.done.me && G.done.ai ? {} : { "計算をやりなおす": { redo: true } }) });
/** いまの様子（分かっていることだけ）。said: 会話 [{ who: "me"（人）| "ai", text }]・o: 言葉から読みとった向き・did: 体がもう始めた動き */
export function scene(G, text, { said = [], o = null, did = "" } = {}) {
  if (G.flags) return [...G.state(), ...(said.length ? ["これまでの会話:", ...said.slice(G.q?.kind === "D" ? -10 : -6).map((s) => `${s.who === "ai" ? "あなた" : "相棒"}「${s.text}」`)] : []), `いま相棒が言ったこと: 「${text}」`, `できる動き: ${Object.keys(moves(G)).join("、")}`].join("\n");
  const at = (p) => { const r = fromMe(G.me, p); return `相棒から見て ${r.dir}・${r.m} 歩`; }, near = new Set(G.near().map((p) => p.no)), one = (w, n) => { if (G.done[w]) return `${G.goal[w]}。${G.flat ? "いま、乗っている" : "もう押した"}`; if (n === null) return "まだ計算している"; const p = G.known.get(n); return `${n}。${p ? `場所は分かっている（${at(p)}）` : w === "me" ? `あなたは、まだ見ていない（通った所の近くには無かった。相棒がさがす）` : "場所は、まだ分からない（相棒に教えてもらう）"}`; };
  const K = [...G.known.values()].filter((p) => p.no !== G.ans.me && p.no !== G.ans.ai).map((p) => ({ p, d: Math.hypot(p.x - G.b.x, p.z - G.b.z) })).sort((a, b) => a.d - b.d).slice(0, 8).map(({ p }) => `${p.who === "me" ? "赤" : "青"}${p.no}（${at(p)}${near.has(p.no) ? "。いま、すぐ近く" : ""}）`);
  return [`相棒が押す赤い番号（相棒の「自分の番号」「ぼくの番号」「人間側の番号」は、これ）: ${one("me", G.ans.me)}`, `あなたが押す青い番号（相棒の言う「きみの番号」「AI 側の番号」は、これ）: ${one("ai", G.ans.ai)}`, `ほかに見た${G.flat ? "板" : "柱"}: ${K.join("、") || "なし"}`, `あなたのいる所: ${at(G.b)}`, ...(G.state?.() ?? []), `${G.flat ? "渡った橋" : "そろった組"}: ${G.n} / ${G.R.NEED}。のこり ${Math.ceil(G.left)} 秒。${G.flat ? "落ちて" : "見つかって"}よいのは、あと ${Math.max(0, G.life - 1)} 回`, `いまの体: ${G.press ? "ボタンを押している" : G.cmd ? `${G.cmd.to ? G.cmd.text : "歩いている"}${G.phase === "call" || G.flat ? "" : "ところ。機械が見ているので、止まっている"}` : "立って待っている"}`,
    ...(said.length ? ["これまでの会話:", ...said.slice(-8).map((s) => `${s.who === "ai" ? "あなた" : "相棒"}「${s.text}」`)] : []), `いま相棒が言ったこと: 「${text}」`, ...(did ? [`あなたの体は、もう${did}。返事だけでよい（act は「${KEEP}」）`] : o?.kind === "dir" && o.dir ? [`言葉の中の向き: 「${o.dir}へ歩く」のこと`] : []), `できる動き: ${Object.keys(moves(G)).join("、")}`].join("\n");
}
/** 会話の返事を読む。動きが選べない物なら、言葉だけ使う */
export function heard(s, G) { const o = parse(s); if (!o || typeof o !== "object") return null; const M = moves(G), say = typeof o.say === "string" ? o.say.replace(/\s+/g, " ").replaceAll("相棒から見て", "きみから見て").trim().slice(0, 80) : "", a = Object.hasOwn(M, o.act) ? M[o.act] : M[KEEP]; return say || !a.keep ? { ...a, m: FAR[Object.hasOwn(FAR, o.far) ? o.far : "ふつう"], stop: "ふつう", say } : null; }
const SOLVE = { type: "object", properties: { answer: { type: "integer" } }, required: ["answer"], additionalProperties: false };
export function makeBrain(o) { const call = makeCall(o); return { real: true,
  /** 話しかけられた。{ say, と動き } を返す */
  async talk(G, text, { who = { name: "ドットちゃん", me: "ボク" }, signal, ...c } = {}) { const can = Object.keys(moves(G)); return heard(await call([{ role: "system", content: TALK(who, G) }, { role: "user", content: scene(G, text, c) }], { schema: { type: "object", properties: { say: { type: "string" }, act: { type: "string", enum: can }, far: { type: "string", enum: Object.keys(FAR) } }, required: ["say", "act", "far"], additionalProperties: false }, max_tokens: 200, temperature: 0.7, signal }), G); },
  /** 問題を解く。who: 赤（me）か青（ai）か */
  async solve(G, who) { const no = G.hint[who]; const r = parse(await call([{ role: "system", content: '計算の答えを整数で出す。答えは JSON だけ: {"answer": 数}' }, { role: "user", content: `${G.quiz[who]} = ?${no ? `（${no} は、まちがいだった）` : ""}` }], { schema: SOLVE, max_tokens: 24, temperature: no ? 0.7 : 0 })), n = Number(r?.answer); return Number.isInteger(n) ? n : null; },
  /** say: 言えるひとこと。渡すと、line はその中から選ぶ（作っておいた声で話せる） */
  async act(G, advice, say = [], signal, who) { const can = Object.keys(choices(G)), S = say.length; return read(await call([{ role: "system", content: (S ? manual(G).replace(FREE, PICK) : manual(G)) + (!S && who?.talk ? `\n- line の話し方: ${who.talk}。自分のことは「${who.me}」` : "") }, { role: "user", content: ask(G, advice) + (S ? `\n言えるひとこと: ${say.join("／")}` : "") }], { schema: { type: "object", properties: { act: { type: "string", enum: can }, far: { type: "string", enum: Object.keys(FAR) }, stop: { type: "string", enum: Object.keys(STOPS) }, line: S ? { type: "string", enum: say } : { type: "string", maxLength: 16 } }, required: ["act", "far", "stop", "line"], additionalProperties: false }, max_tokens: 80, temperature: 0.3, signal }), G); } }; }
/** 練習用の AI。計算はまちがえない。歩くのは、直した向き・声の方・覚えた柱だけで */
export function practice(rand = Math.random) { const P = one(rand); return { async solve(G, who) { const [a, k, b] = G.quiz[who].split(" "); return k === "×" ? a * b : k === "+" ? +a + +b : a - b; },
  /** 練習用: 聞かれそうなことだけ、決まった言葉で答える */
  async talk(G, text, { o } = {}) { if (G.flags) return G.practise(text, o?.heard); if (G.flat && /橋|どうする|どうすれば|なにを|何を|次/.test(text)) return { keep: true, say: G.lines() }; const s = String(text).normalize("NFKC"), no = G.ans.me, p = no !== null && G.known.get(no), K = { keep: true }, blue = /青|ドットちゃん|そっち|きみの|君の/.test(s); if (/時間|何秒|のこり|残り/.test(s)) return { ...K, say: `のこり ${Math.ceil(G.left)} 秒だよ！` }; if (/番号|ボタン|柱|赤|数字|どこ/.test(s) && !blue) return { ...K, say: G.done.me ? "きみの分は、もう押せてるよ！" : p ? `きみの赤は、前に見たよ！ ${view(fromMe(G.me, p).dir)}` : "うーん、まだ見てないなぁ…" }; if (blue) return { ...K, say: G.done.ai ? "ボクは、もう押したよ！" : G.known.has(G.ans.ai) ? "だいじょうぶ、もう分かってるよ！" : "ヒントがあると、うれしいな！" }; return { ...K, say: MORE[Math.floor(rand() * MORE.length)] }; },
  async act(G, advice) { const C = Object.values(choices(G)); if (C[0]?.to) return { ...C[0], stop: "ふつう", line: "場所、わかった！" }; const a = advice.filter((x) => x.call === G.aim && !x.used).at(-1); if (a?.kind === "dir") { a.used = true; return { dir: a.dir, m: a.m, stop: "ふつう", line: "そっちだね！" }; } if (a && a.kind === "here" && C.some((c) => c.voice)) { a.used = true; return { voice: true, stop: "ふつう", line: "いま行く！" }; } if (advice.some((x) => x.call === G.aim && x.kind !== "talk")) return null; return { ...(G.explore?.(rand) ?? (await P.act(G, []))), line: "どこかな…" }; } }; }
/** AI が人に言う言葉。番号は、AI が出した答えから作る */
export const lines = (G) => { if (G.lines) return G.lines(); const { me, ai } = G.ans, kn = G.known.has(ai), blue = kn ? `青${ai}は、ボクが行くね！` : `青${ai}は、どこにあるかな？`; return G.done.ai ? `ボクは押せた！ あとは、きみの赤${me}！` : G.done.me ? `あとは、ボク！ ${blue}` : `きみは赤${me}！ ${blue}`; };
