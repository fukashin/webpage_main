// 検査: 夕方に来る 6 人から、中に入れる人をえらぶ（3 人まで）。計算だけの部分。乱数は種から
// 感染した人には、かならず体のどこかに「傷口」がある。でも元気な人にも、にたきず・熱・うそ がある。決め手は 1 つではなく、かさなり
import { BUILD, BASE, JOBS, rng } from "./rules.js?v=821c9df9";
import { POOL, pickNames } from "./names.js?v=821c9df9";
export const LIMIT = 3, DUSK = 300; // DUSK = 日没までの秒
/** 調べ方。sec = その動作にかかる秒。scan = 目で見てまわる分（AI と試し役だけ。人は本当に時間がたつ） */
export const WAYS = {
  from: { name: "どこから来た？", kind: "talk", sec: 5 }, hurt: { name: "けがはないか？", kind: "talk", sec: 5 }, what: { name: "このきずは何だ？", kind: "talk", sec: 5 },
  arms: { name: "そでをまくって", kind: "pose", sec: 4, scan: 9 }, legs: { name: "すそをまくって", kind: "pose", sec: 4, scan: 9 }, neck: { name: "えりと髪を上げて", kind: "pose", sec: 4, scan: 6 }, peel: { name: "ほうたいを取って", kind: "pose", sec: 10 },
  face: { name: "顔色を見る", kind: "look", sec: 0, scan: 6 }, eyes: { name: "目に光を当てる", kind: "look", sec: 0, scan: 6 }, temp: { name: "体温をはかる", kind: "tool", sec: 8 }, bag: { name: "荷物を見る", kind: "tool", sec: 8 } };
export const PART = { armL: "左うで", armR: "右うで", legL: "左足", legR: "右足", neck: "首", face: "顔" };
/** その部分が見えるようになる、たのみ方（顔は、はじめから見える） */
export const OPEN = { armL: "arms", armR: "arms", legL: "legs", legR: "legs", neck: "neck", face: null };
// きずやしるしの種類。real = 本当は何か（答え合わせ用）・wound = きずのなかま（聞かれたら言うかどうか迷う物）
export const KIND = {
  bite: { real: "感染した人のかみあと", wound: 1 }, claw: { real: "感染した人のひっかききず", wound: 1 },
  dog: { real: "犬のかみあと", wound: 1 }, kid: { real: "子どものかみあと", wound: 1 }, fence: { real: "金網のきず", wound: 1 }, cut: { real: "ガラスの切りきず", wound: 1 }, burn: { real: "やけど", wound: 1 }, bruise: { real: "ぶつけたあざ", wound: 1 }, bug: { real: "虫さされ", wound: 1 },
  mole: { real: "ほくろ" }, scar: { real: "古いきずあと" }, tattoo: { real: "いれずみ" }, dirt: { real: "よごれ" } };
const HOW = { dog: "犬にかまれた", kid: "こわがった子どもにかまれた", fence: "金網をこえるときに引っかけた", cut: "ガラスで切った", burn: "火の近くを通って、やけどした", bruise: "ころんで、ぶつけた", bug: "虫にさされた", mole: "ただのほくろ", scar: "子どものころの、きずあと", tattoo: "むかし入れた、いれずみ", dirt: "ただのよごれ" };
const ITEM = { 病院: "病院の診察券", ホテル: "ホテルの部屋のかぎ", 学校: "学校の名札", デパート: "デパートの紙ぶくろ", 駅: "駅の切符", マンション: "マンションのかぎ", タワー: "タワーの入館証" };
const JUNK = ["水のボトル", "家族の写真", "かんづめ", "懐中電灯", "手ぶくろ", "ノート", "古いラジオ", "タオル"];
/** 目で見た様子の言葉。何であるかは言わない（にた物は、同じ言葉になる） */
export function seenAs(m) {
  const web = m.web > 0.3 ? "。まわりの血管が、黒っぽくすけている" : "";
  if (m.kind === "bite" || m.kind === "kid") return (m.clear > 0.62 ? `丸く 2 列にならんだ、小さなきず（はば ${m.cm.toFixed(0)} センチくらい）` : "あざの中に、赤い点がいくつか") + web;
  if (m.kind === "claw" || m.kind === "fence") return `ななめに ${m.n} 本ならんだきず` + web;
  return { dog: "あなのような、深いきずが 4 つ", cut: "細い切りきずが 1 本", burn: "赤くただれた所", bruise: m.n > 1 ? "あざの中に、赤い点がいくつか" : "青むらさきのあざ", bug: `赤くふくれた点が ${m.n} つ`, mole: "黒い点", scar: "白っぽい、古いきずあと", tattoo: "黒いもよう", dirt: "黒っぽいよごれ" }[m.kind];
}
export function makeVisitors(seed = 1) {
  const r = rng(seed + 4242), pick = (L) => L[Math.floor(r() * L.length)], mix = (L) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
  const near = (m, s) => m + (r() + r() + r() - 1.5) * s * 1.2, lim = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const places = BUILD.filter((b) => b !== BASE).map((b) => b.name), hot = mix(places.slice()).slice(0, 2), cold = places.filter((p) => !hot.includes(p)), names = mix(POOL.slice()), jobs = mix(Object.keys(JOBS));
  const nSick = r() < 0.35 ? 2 : r() < 0.7 ? 3 : 4, sick = new Set(mix([0, 1, 2, 3, 4, 5]).slice(0, nSick));
  const list = Array.from({ length: 6 }, (_, i) => {
    const age = r(), v = { id: i, name: names[i], job: jobs[i], sick: sick.has(i), tone: Math.floor(r() * 3), pitch: 0.75 + r() * 0.7, marks: [], seen: {}, asked: {}, open: {}, known: {},
      look: { seed: Math.floor(r() * 1e6), hair: Math.floor(r() * 5), tint: age > 0.75 ? 3 : Math.floor(r() * 3), skin: Math.floor(r() * 4), long: r() < 0.5, age, build: near(0, 0.5), tall: near(0, 0.5), beard: r() < 0.25 } };
    // 夜中に発症する時刻が早い人ほど、しるしが強い（p = 1 がいちばん進んだ人）
    const p = r(), spot = (part) => ({ part, u: part === "face" ? pick([0.38, 0.41, 0.59, 0.62]) : 0.12 + r() * 0.76, v: part === "face" ? 0.37 + r() * 0.08 : part === "neck" ? 0.46 + r() * 0.16 : 0.25 + r() * 0.5 }), used = [];
    const put = (kind, o = {}) => { let s; for (let k = 0; k < 20; k++) { s = spot(o.part ?? pick(["armL", "armL", "armR", "armR", "legL", "legR", "neck", "face"])); if (used.every((q) => q.part !== s.part || Math.hypot(q.u - s.u, (q.v - s.v)) > 0.24)) break; } used.push(s);
      const m = { id: v.marks.length, kind, ...s, rot: r() * 6.28, seed: Math.floor(r() * 1e6), clear: 0.3 + r() * 0.7, n: { claw: 3 + Math.floor(r() * 2), fence: 2 + Math.floor(r() * 3), bug: 1 + Math.floor(r() * 3), bruise: r() < 0.45 ? 3 : 1 }[kind] ?? 1, cm: { bite: 3.3 + r() * 1.5, kid: 2.6 + r() * 1.3, dog: 4 + r() }[kind] ?? 2.5, web: 0, wrap: false, ...o }; v.marks.push(m); return m; };
    const wound = ["armL", "armR", "legL", "legR", "neck", "neck"], runner = !v.sick && r() < 0.28, tired = !v.sick && r() < 0.3, thin = !v.sick && r() < 0.28;
    if (v.sick) { v.turnAt = 255 - p * 135; const w = put(r() < 0.75 ? "bite" : "claw", { part: pick(wound), web: lim(near(p * 0.9 - 0.2, 0.2)) }); w.wrap = w.part !== "neck" && r() < 0.42; v.lie = pick(w.kind === "claw" ? ["fence", "fence", "cut", "dog"] : ["dog", "bruise", "bruise", "cut", "fence", "bug", "kid"]); w.say = HOW[v.lie]; }
    else { v.turnAt = null; if (r() < 0.75) { const w = put(pick(["dog", "kid", "fence", "fence", "cut", "bruise", "bruise", "burn", "bug"]), { part: pick(wound) }); w.wrap = w.part !== "neck" && w.kind !== "bug" && r() < 0.4; if (r() < 0.14) w.web = 0.35 + r() * 0.3; // もともと血管がすけて見える人
      if (r() < (w.kind === "kid" ? 0.5 : 0.18)) w.say = HOW[pick(["bruise", "fence", "cut", "dog"])]; } } // 元気な人も、かばったり、おぼえちがいをする
    for (const kind of mix(["mole", "scar", "dirt", "bug", "bruise", "cut", "tattoo"]).slice(0, 2 + Math.floor(r() * 2))) { put(kind, kind === "tattoo" ? { part: pick(["armL", "armR", "legL", "legR", "neck"]) } : {}); }
    for (const m of v.marks) m.say ??= HOW[m.kind];
    mix(v.marks).forEach((m, k) => (m.id = k));
    v.temp = Math.round((v.sick ? near(36.7 + p * 1.2, 0.4) : near(36.55, 0.35) + (runner ? 0.7 + r() * 0.5 : 0)) * 10) / 10;
    v.pale = lim(v.sick ? near(0.3 + p * 0.35, 0.2) : near(thin ? 0.55 : 0.26, 0.2)); v.flush = runner ? 0.7 : r() * 0.35;
    v.react = Math.round(lim(v.sick ? near(0.38 + p * 0.65, 0.25) : near(tired ? 0.75 : 0.38, 0.2), 0.2, 1.6) * 16) / 10; // ひとみが小さくなりきるまでの秒
    v.red = r() < (v.sick ? 0.45 : tired ? 0.8 : 0.2); v.breath = v.sick ? near(15 + p * 10, 4) : runner ? 27 : near(15.5, 3.5); v.shake = v.sick ? (p > 0.5 && r() < 0.6 ? 1 : 0) : r() < 0.18 ? 1 : 0; v.sweat = runner || (v.sick && r() < p * 0.7); v.stain = r() < (v.sick ? 0.5 : 0.35) ? pick(["blood", "blood", "mud"]) : null;
    const leg = v.marks.find((m) => KIND[m.kind].wound && m.kind !== "bug" && OPEN[m.part] === "legs"); v.limp = !!leg && r() < 0.6;
    v.first = v.limp ? "足を引きずっている" : v.breath > 23 ? "息が速い" : v.shake ? "手がふるえている" : v.sweat ? "あせをかいている" : pick(["落ち着いている", "つかれた顔をしている", "あたりを気にしている"]);
    v.from = pick(r() < (v.sick ? 0.65 : 0.25) ? hot : cold); v.saysFrom = hot.includes(v.from) && r() < (v.sick ? 0.6 : 0.35) ? pick(cold) : v.from;
    const main = v.marks.filter((m) => KIND[m.kind].wound), big = main.find((m) => m.kind === "bite" || m.kind === "claw") ?? main[0]; v.tells = !main.length ? "none" : r() < (v.sick ? 0.5 : 0.3) ? "none" : v.sick && r() < 0.35 ? pick(["bruise", "cut", "fence"]) : big ? (v.sick ? v.lie : big.kind) : "none";
    v.bag = mix([...(r() < 0.75 ? [ITEM[v.from]] : []), ...(r() < (v.sick ? 0.4 : 0.15) ? ["熱を下げる薬"] : []), ...(r() < (v.sick ? 0.3 : 0.12) ? ["血のついたタオル"] : [])].concat(mix(JUNK.slice()).slice(0, 2))).slice(0, 4);
    return v; });
  return { seed, hot, list, left: DUSK };
}
/** 練習用の 2 人。1 人めは感染が進んだ人（手順を教える）、2 人めは元気だけど、まぎらわしい人 */
export function practice() { const base = () => ({ tone: 0, pitch: 1, seen: {}, asked: {}, open: {}, known: {}, stain: null, shake: 0, sweat: false, limp: false, flush: 0.2 }), m = (id, kind, part, u, v, o = {}) => ({ id, kind, part, u, v, rot: 0.3, seed: 40 + id, clear: 1, n: 1, cm: 2.5, web: 0, wrap: false, ...o });
  return { seed: 0, practice: true, hot: ["病院", "ホテル"], left: DUSK, list: [
    { ...base(), id: 0, name: "中村", job: "学生", sick: true, turnAt: 130, first: "つかれた顔をしている", look: { seed: 4242, hair: 0, tint: 0, skin: 0, long: false, age: 0.3, build: 0, tall: 0, beard: false }, temp: 38.1, pale: 0.78, react: 1.8, red: true, breath: 23, from: "病院", saysFrom: "学校", tells: "none", bag: ["病院の診察券", "水のボトル", "熱を下げる薬"], marks: [m(0, "mole", "face", 0.58, 0.42, { say: HOW.mole }), m(1, "bite", "armL", 0.5, 0.5, { cm: 4.6, web: 0.8, say: HOW.bruise })] },
    { ...base(), id: 1, name: "山本", job: "看護師", sick: false, turnAt: null, pitch: 1.3, first: "息が速い", look: { seed: 977, hair: 1, tint: 1, skin: 2, long: true, age: 0.4, build: -0.1, tall: -0.2, beard: false }, temp: 37.3, pale: 0.2, flush: 0.8, react: 0.6, red: false, breath: 27, from: "駅", saysFrom: "駅", tells: "kid", bag: ["駅の切符", "家族の写真", "タオル"], marks: [m(0, "kid", "armR", 0.5, 0.52, { cm: 2.8, say: HOW.kid }), m(1, "scar", "legL", 0.48, 0.5, { say: HOW.scar }), m(2, "bug", "neck", 0.62, 0.5, { n: 2, say: HOW.bug })] }] }; }
const TONE = [["です", "ました", "んです"], ["だよ", "たよ", "んだ"], ["だ", "た", "んだ"]];
/** いま目で見える所にあるか（そで・えり・ほうたい） */
export const visible = (v, m) => (!OPEN[m.part] || v.open[OPEN[m.part]]) && (!m.wrap || v.open.peel);
export const wraps = (v) => v.marks.filter((m) => m.wrap && v.open[OPEN[m.part]]);
const spend = (D, s) => { D.left = Math.max(0, D.left - s); };
/** 見つけた（虫めがねを当てた）。初めてなら true */
export function spot(v, m) { const k = m.wrap && !v.open.peel ? `w${m.id}` : m.id; if (v.seen[k]) return false; v.seen[k] = true; v.last = m.id; return true; }
/** たのむ・聞く・はかる。返り値: { say: 本人の言葉, note: 手帳の 1 行 }。時間がなければ null。scan = 見てまわるのもまとめてする（AI と試し役） */
export function inspect(D, v, way, scan = false) {
  if (way !== "what" && v.known[way]) return v.known[way]; if (D.left <= 0) return null; const [is, did, noda] = TONE[v.tone], polite = v.tone === 0; let say = "", note = "";
  const see = () => { if (scan) for (const m of v.marks) if (OPEN[m.part] === (way === "face" ? null : way === "peel" ? OPEN[m.part] : way) && (way !== "peel" || (m.wrap && v.open[OPEN[m.part]]))) spot(v, m); };
  if (way === "what") { const L = v.marks.filter((m) => v.seen[m.id] && !v.asked[m.id] && visible(v, m)), m = L.find((m) => m.id === v.last) ?? L.sort((a, b) => (KIND[b.kind].wound ?? 0) - (KIND[a.kind].wound ?? 0))[0]; if (!m) return { say: "", note: "", none: true }; const hid = v.tells === "none" && v.known.hurt && KIND[m.kind].wound; say = `${m.say}${/ほくろ|きずあと|いれずみ|よごれ/.test(m.say) ? is : noda}${hid ? `。言うと、入れてもらえないと思っ${polite ? "て……" : "たんだ"}` : ""}`; v.asked[m.id] = m.say; spend(D, WAYS.what.sec); return { say, note: `${PART[m.part]}のきず:「${m.say}」`, mark: m }; }
  if (way === "peel" && !wraps(v).length) return { say: "", note: "", none: true };
  if (way === "from") { say = `${v.saysFrom}から来${did}`; note = `「${v.saysFrom}から来た」`; if (v.breath > 23 && r2(v) < 0.8) { say += `。ずっと走ってきた${noda}`; note += "「走ってきた」"; } }
  if (way === "hurt") { say = v.tells === "none" ? (polite ? "いいえ、けがはありません" : "どこも、けがはないよ") : `${HOW[v.tells]}${noda}。たいしたことはない${polite ? "です" : ""}`; note = v.tells === "none" ? "「けがはない」" : `「${HOW[v.tells]}」`; }
  if (way === "temp") note = `体温 ${v.temp.toFixed(1)} 度`; if (way === "bag") note = v.bag.join("・");
  if (way === "eyes") note = `ひとみが小さくなるまで ${v.react.toFixed(1)} 秒${v.red ? "。白目が赤い" : ""}`;
  if (way === "face") note = `顔色は、${v.pale < 0.25 ? "よい" : v.pale < 0.45 ? "ふつうに見える" : v.pale < 0.65 ? "少し青白い。つかれのせいかもしれない" : "灰色がかって見える"}`;
  if (["arms", "legs", "neck", "peel"].includes(way)) { v.open[way] = true; note = ""; } see(); spend(D, WAYS[way].sec + (scan ? (WAYS[way].scan ?? 0) : 0)); return (v.known[way] = { say, note });
}
const r2 = (v) => (v.look.seed % 100) / 100;
/** 手帳の中身（分かった事だけ）。[見出し, 中身] の並び。人の画面と AI の両方で使う */
export function notes(v) {
  const L = [], k = v.known; if (k.from) L.push(["来た所", k.from.note]); if (k.bag) L.push(["荷物", k.bag.note]); if (k.hurt) L.push(["けが", k.hurt.note]); if (k.temp) L.push(["体温", k.temp.note.replace("体温 ", "")]); if (k.face?.note) L.push(["顔", k.face.note]); if (k.eyes?.note) L.push(["目", k.eyes.note]);
  for (const m of v.marks) { if (v.seen[m.id]) L.push([PART[m.part], seenAs(m) + (v.asked[m.id] ? ` →「${v.asked[m.id]}」` : ""), m]); else if (v.seen[`w${m.id}`]) L.push([PART[m.part], "ほうたい。下は見えない", m]); } return L; }
/** 答え合わせ: 本当は何だったか */
export const truth = (v) => [...v.marks.filter((m) => KIND[m.kind].wound && m.kind !== "bug").map((m) => `${PART[m.part]}に${KIND[m.kind].real}${m.say !== HOW[m.kind] ? `（「${m.say}」は${v.sick ? "うそ" : "かんちがいか、だれかをかばった"}）` : ""}`), v.saysFrom !== v.from && `本当は${v.from}から来た`, v.temp >= 37.4 && `体温 ${v.temp.toFixed(1)} 度`].filter(Boolean);
/** 検査のときの言葉 → { way } か { act: "in" | "out" | "next" | "night" } か { view } か { pick: 番号 }。名字があれば { name } も付く */
export function hearGate(raw) { const { t, names } = pickNames(raw.normalize("NFKC")), c = gateWord(t); return names.length ? { ...c, name: names[0] } : c; }
function gateWord(raw) { const t = raw.normalize("NFKC").replace(/[\s、。,.!！?？]/g, "");
  const way = /包帯|ほうたい|放題|繃帯/.test(t) ? "peel" : /何の(傷|きず)|(傷|きず|それ|これ)[はって]*(何|なん|なに|どうした)|説明/.test(t) ? "what" : /どこ|何処|どっち|出身/.test(t) ? "from" : /体温|たいおん|熱|ねつ|測|計/.test(t) ? "temp" : /荷物|にもつ|かばん|カバン|鞄|バッグ|持ち物/.test(t) ? "bag" : /目を|目見|^目|瞳|ひとみ|芽を/.test(t) ? "eyes" : /腕|うで|手を見|袖|そで/.test(t) ? "arms" : /足|脚|あし|裾|すそ|すね/.test(t) ? "legs" : /首|くび|襟|えり|髪|かみを|帽子/.test(t) ? "neck" : /顔/.test(t) ? "face" : /けが|怪我|ケガ|傷|かまれ|噛まれ|痛/.test(t) ? "hurt" : null; if (way) return { way };
  if (/後ろ|うしろ|回れ|まわれ|背中/.test(t)) return { view: "back" }; if (/前を向|正面|こっちを/.test(t)) return { view: "front" };
  if (/夜を|夜に|終わり|しめ切|締め切/.test(t)) return { act: "night" }; if (/断|ことわ|帰れ|かえれ|だめ|ダメ|駄目|お引き取り/.test(t)) return { act: "out" }; if (/入れ|はいれ|いれて|通れ|とおれ|通せ|入って|どうぞ|合格|採用|伊礼|伊兵衛/.test(t)) return { act: "in" }; if (/次|つぎ/.test(t)) return { act: "next" }; const n = /([1-6一二三四五六])(番|人目)/.exec(t); return n ? { pick: "一二三四五六".includes(n[1]) ? "一二三四五六".indexOf(n[1]) + 1 : +n[1] } : {}; }
