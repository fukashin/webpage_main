// だるまさんの AI。選べる行動から 1 つと、長さ・止まる所を返すだけ。座標は送れない
import { makeCall, parse } from "../link/ai.js"; import { DIRS, STOPS, NEED, SENSE, HALF, DEEP } from "./core.js";
export const FAR = { すこし: 2, ふつう: 4, 遠く: 7 };
export const MANUAL = `あなたは「だるまさんがころんだ」に挑戦しています。呼ばれた番号の柱のボタンを、時間内に ${NEED} 本押せばクリア。
分かるのは、歌の進み方と、まわり ${SENSE}m の柱の番号、前に近くを通って覚えた柱だけ。遠くの番号は分からない。人の助言者には、部屋が全部見えている。
方角の言葉: 奥 = 前 = だるまの方。手前 = 後ろ = 入口の方。
答えは JSON だけ: {"act": 選べる行動から 1 つ, "far": 歩く長さ, "stop": 止まる所, "line": 声に出すひとこと（15 字まで）}
- 助言に方角があれば、その方角の行動を選ぶ。「奥へ」なら「奥へ歩く」、「右の手前」なら「右手前へ歩く」
- 「◯番へ行く」が選べるときは、それを選ぶ（着いたら、体が勝手にボタンを押す）
- 助言が無いときは、まだ歩いていない方へ歩いてさがす
- far: すこし（2 歩）・ふつう（4 歩）・遠く（7 歩）
- stop: 早め（安全・遅い）・ふつう・ぎりぎり（速い・見つかりやすい）。3 回見つかると失敗`;
/** いま選べる行動 → 指示。呼ばれた番号の場所が分かっていれば、そこへ行くだけ。壁の方は選べない */
export function choices(G) { const no = G.aim; if (G.known.has(no) || G.near().some((p) => p.no === no)) return { [`${no}番へ行く`]: { to: no } }; return Object.fromEntries(Object.keys(DIRS).filter((d) => G.room(d) > 1.2).map((d) => [`${d}へ歩く`, { dir: d }])); }
const age = (s) => (s < 1.5 ? "いま" : `${Math.round(s)} 秒前`);
/** advice: [{ text, at（秒）, call（そのとき呼ばれていた番号） }] */
export function ask(G, advice = [], memo = "") {
  const v = G.view(), P = (L) => L.map((p) => `${p.no}番（${p.dir} ${p.m}m）`).join("、") || "なし", hit = [...v.near, ...v.known].find((p) => p.no === v.call), now = advice.filter((a) => a.call === v.call), old = advice.filter((a) => a.call !== v.call).slice(-2);
  const L = [`呼ばれた番号: ${v.call}（${v.pressed}/${v.need} 本押した）。のこり ${v.left} 秒。見つかってよいのは、あと ${v.life - 1} 回。`, `いる所: 奥へ ${v.at.deep}m・${v.at.side === 0 ? "まんなか" : (v.at.side > 0 ? "右" : "左") + Math.abs(v.at.side) + "m"}。`, `近くの柱: ${P(v.near)}`, `覚えている柱: ${P(v.known.slice(0, 14))}`]; if (v.last) L.push(`直前: ${v.last}`); if (memo) L.push(`前の挑戦のメモ: ${memo}`);
  const been = G.log.filter((x) => /歩いた$/.test(x)).slice(-4); if (been.length) L.push(`さっき歩いた: ${been.map((x) => x.replace("歩いた", "")).join("、")}`); L.push(`選べる行動: ${Object.keys(choices(G)).join("、")}`); L.push(hit ? `${v.call} 番の場所は分かっている（${hit.dir} ${hit.m}m）。` : `${v.call} 番の場所は、まだ分からない。`); if (old.length) L.push(`前の番号のときの助言（参考）: ${old.map((a) => `「${a.text}」`).join(" ")}`); if (now.length) L.push(`いまの番号への助言（いちばん新しい物を優先）: ${now.slice(-3).map((a) => `「${a.text}」（${age(G.t - a.at)}）`).join(" ")}`); return L.join("\n");
}
const SCHEMA = (can) => ({ type: "object", properties: { act: { type: "string", enum: can }, far: { type: "string", enum: Object.keys(FAR) }, stop: { type: "string", enum: Object.keys(STOPS) }, line: { type: "string", maxLength: 16 } }, required: ["act", "far", "stop", "line"], additionalProperties: false });
/** 返事を読む。選べない行動・余計な項目（座標など）は使わない */
export function read(s, G) { const o = parse(s), C = choices(G); if (!o || typeof o !== "object" || !Object.hasOwn(C, o.act)) return null; return { ...C[o.act], m: Object.hasOwn(FAR, o.far) ? FAR[o.far] : 4, stop: Object.hasOwn(STOPS, o.stop) ? o.stop : "ふつう", line: typeof o.line === "string" ? o.line.replace(/\s+/g, " ").slice(0, 30) : "" }; }
export function makeBrain(o) { const call = makeCall(o); return { async act(G, advice, memo) { return read(await call([{ role: "system", content: MANUAL }, { role: "user", content: ask(G, advice, memo) }], { schema: SCHEMA(Object.keys(choices(G))), max_tokens: 80, temperature: 0.3 }), G); },
  async memo(G, said, old) { const s = await call([{ role: "system", content: "だるまさんがころんだの挑戦者として、次の挑戦の自分へのメモを、日本語で 80 字までで書く。下に書いてあることだけを使う。前置きは書かない。" }, { role: "user", content: `結果: ${G.n} 本押して${{ goal: "クリア", out: "3 回見つかって失敗", time: "時間ぎれ" }[G.over]}\n出来ごと: ${G.log.slice(-10).join("、")}\n助言: ${said.slice(-6).join(" / ") || "なし"}\n前のメモ: ${old || "なし"}` }], { max_tokens: 140 }); return s.trim().replace(/\s+/g, " ").slice(0, 160); } }; }
/** 練習用の AI。覚えた柱と、助言の方角の言葉だけで動く */
export function practice(rand = Math.random) {
  const been = []; const dirIn = (s) => { const b = /後ろ|手前|てまえ|うしろ|下|戻/.test(s), f = !b && /前|奥|おく|上/.test(s), r = /右/.test(s), l = /左/.test(s), k = (r ? "右" : l ? "左" : "") + (f ? "奥" : b ? "手前" : ""); return Object.hasOwn(DIRS, k) ? k : null; };
  return { async act(G, advice) { const v = G.view(), hit = [...v.near, ...v.known].find((p) => p.no === v.call), stop = v.life <= 1 ? "早め" : "ふつう"; if (hit) return { to: v.call, stop, line: `${v.call} 番、分かる！` };
    const a = advice.filter((x) => x.call === v.call && !x.used).at(-1), d = a && dirIn(a.text); if (d) { a.used = true; const n = a.text.match(/[0-9０-９]+(?=\s*(m|歩|メートル|めーとる|ほ))/); return { dir: d, m: n ? +n[0].normalize("NFKC") : /少し|ちょっと/.test(a.text) ? 1.5 : /ずっと|遠|いちばん|端/.test(a.text) ? 7 : 4, stop, line: `${d}だね、わかった！` }; }
    been.push([G.b.x, G.b.z]); let best = null, bv = -1; for (const k in DIRS) for (const m of [3, 5]) { const x = G.b.x + DIRS[k][0] * m, z = G.b.z + DIRS[k][1] * m; if (Math.abs(x) > G.R.HALF || z > 0 || z < -G.R.DEEP + 0.5) continue; const s = Math.min(...been.map((q) => Math.hypot(q[0] - x, q[1] - z))) + rand(); if (s > bv) { bv = s; best = [k, m]; } } return { dir: best?.[0] ?? "奥", m: best?.[1] ?? 3, stop, line: "どこかな…" }; }, async memo(G) { return `${G.known.size} 本の場所を覚えた。`; } };
}
