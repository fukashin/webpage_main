// 作詞の効き目: 韻・溜め・属性のまとまり・連呼・1〜3 番の関係。「言葉が多いほど強い」にならないよう、歌い方のちがう作戦どうしがつり合う形にする
import { hira, findWords, EL } from "./words.js?v=6d0d4f3a"; import { placeWords, placeChars } from "./align.js?v=6d0d4f3a";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;
export const FADE = 0.4, FADE_KODAMA = 0.6;                      // 同じ言葉の 2 回目からの効き目（1 回ごとに、この倍）。こだまの能力があると落ちにくい

// ---------- よみ ----------
/** 歌詞 + よみの部品（yomi.mjs の答え。なくてもよい）+ 拾った言葉 → 文節のならび [{ text, at, len, yomi, end: 行の終わりか }] */
export function unitsOf(lyrics, segs, words) {
  const h = hira(lyrics), gap = (i) => i >= lyrics.length || /[\s、。,.!?！？…]/.test(lyrics[i]); let S = (segs ?? []).filter((s) => s.at >= 0 && s.at + s.len <= lyrics.length && s.yomi).map((s) => ({ ...s, yomi: hira(s.yomi) }));
  if (!S.length) for (let i = 0; i < lyrics.length;) { if (gap(i)) { i++; continue; } let j = i; while (!gap(j)) j++; let first = true; for (let k = i; k < j;) { const w = words.find((q) => q.at === k), len = w ? w.len : 1; S.push({ at: k, len, yomi: w ? w.read : /[ぁ-んー]/.test(h[k]) ? h[k] : "？", start: first }); first = false; k += len; } i = j; }
  for (const w of words) { const a = S.findIndex((s) => s.at === w.at), b = S.findIndex((s) => s.at + s.len === w.at + w.len); if (a >= 0 && b >= a && S[b].yomi !== "？") S.splice(a, b - a + 1, { at: w.at, len: w.len, yomi: w.read, start: S[a].start }); }   // 一覧にある言葉は、一覧の読みを使う（雷 = かみなり）
  const U = []; S.forEach((s) => { const p = U[U.length - 1]; if (!p || s.start || p.at + p.len !== s.at) U.push({ at: s.at, len: s.len, yomi: s.yomi }); else { p.len += s.len; p.yomi += s.yomi; } });
  for (const u of U) { u.text = lyrics.slice(u.at, u.at + u.len); u.end = gap(u.at + u.len); } return { units: U, segs: S };
}
const V = {}; "あかさたなはまやらわがざだばぱ/いきしちにひみりぎじぢびぴ/うくすつぬふむゆるぐずづぶぷ/えけせてねへめれげぜでべぺ/おこそとのほもよろをごぞどぼぽ".split("/").forEach((r, i) => [...r].forEach((c) => { V[c] = "aiueo"[i]; })); Object.assign(V, { ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", ゃ: "a", ゅ: "u", ょ: "o", ん: "n", ゔ: "u" });
/** よみ → 拍ごとの { v 母音, k かな }。「おう」「えい」は、のばす音と同じに見る。っ は、っどうしでそろう */
export function vowels(y) { const o = []; for (const c of hira(y)) { const p = o[o.length - 1]; if (c === "っ") { o.push({ v: "q", k: "っ" }); continue; } if (c === "ー") { if (p) o.push({ v: p.v, k: "ー" }); continue; } if (/[ゃゅょぁぃぅぇぉ]/.test(c) && p) { p.v = V[c]; p.k += c; continue; } let v = V[c] ?? "?"; if (p && c === "う" && p.v === "o") v = "o"; if (p && c === "い" && p.v === "e") v = "e"; o.push({ v, k: c }); } return o; }
/** 2 つのよみの終わりの母音が、何拍そろうか。同じ音（子音まで同じ）だけのときは 0 */
export function match(a, b) { const A = vowels(a), B = vowels(b); let L = 0, same = 0, on = true; while (L < A.length && L < B.length) { const p = A[A.length - 1 - L], q = B[B.length - 1 - L]; if (p.v !== q.v || p.v === "?") break; if (p.k === q.k) { if (on) same++; } else on = false; L++; } return L > same ? { len: L, same, eff: L - same * 0.6 } : { len: 0, same, eff: 0 }; }
const tail = (u, n) => vowels(u.yomi).slice(-n).map((q) => q.k).join("");
/** 韻をさがす → [{ i 踏んだ文節, with 相手, len, eff, a, b }] */
export function rhymesOf(units) {
  const out = [], seen = new Set(); units.forEach((u, i) => { if (seen.has(u.yomi)) return; let best = null; for (let j = Math.max(0, i - 7); j < i; j++) { const w = units[j]; if (w.yomi === u.yomi || (w.yomi.length > 2 && u.yomi.endsWith(w.yomi)) || (u.yomi.length > 2 && w.yomi.endsWith(u.yomi))) continue; const m = match(u.yomi, w.yomi), need = u.end && w.end ? 2 : 3; if (m.len >= need && m.eff >= (need === 2 ? 1.4 : 2.2) && (!best || m.eff > best.eff)) best = { i, with: j, ...m }; } seen.add(u.yomi); if (best) out.push({ ...best, eff: Math.min(6, best.eff), a: units[best.with].text, b: u.text, tail: [tail(units[best.with], best.len), tail(u, best.len)] }); });
  // 頭韻: 3 つより多い行の、出だしの母音が 2 拍そろう（さいふ・たいど・まいにち）
  const heads = units.filter((u, i) => !i || units[i - 1].end), g = {}; for (const u of heads) { const q = vowels(u.yomi); if (q.length >= 3 && !q.slice(0, 2).some((x) => x.v === "?")) (g[q[0].v + q[1].v] ??= []).push(u); }
  for (const L of Object.values(g)) { const kinds = [...new Map(L.map((u) => [vowels(u.yomi).slice(0, 2).map((q) => q.k).join(""), u])).values()]; if (kinds.length < 3) continue; for (let n = 1; n < kinds.length; n++) { const i = units.indexOf(kinds[n]); if (out.some((r) => r.i === i)) continue; out.push({ i, with: units.indexOf(kinds[n - 1]), len: 2, same: 0, eff: 1.5, head: true, a: kinds[n - 1].text, b: kinds[n].text, tail: [kinds[n - 1], kinds[n]].map((u) => vowels(u.yomi).slice(0, 2).map((q) => q.k).join("")) }); } }
  return out.sort((p, q) => p.i - q.i);
}

// ---------- 溜め・連呼・まとまり ----------
const WAIT = /まだ|待|まて|まっ|静か|しずか|そっと|じっと|ためて|溜め|貯め|こらえ|息を|深く|せーの|せえの|いくぞ|行くぞ|いまだ|今だ|さあ|ついに|やっと|3 ?2 ?1|三二一/g;
/** 6 つより多い言葉が、いくつもの属性にちらばっているか */
export function isMessy(words) { const k = [...new Map(words.map((w) => [w.base, w.el])).values()], n = {}; for (const e of k) n[e] = (n[e] ?? 0) + 1; return k.length >= 6 && Math.max(...Object.values(n)) / k.length < 0.45; }
/** 1 つの歌の、言葉ごとの重み。words に { t, n 何回目, fresh 新しさ, since 前の技からの秒, still 直前の静けさ, charge 溜め 0〜1 } をつける */
export function craft(v) {
  const J = v.judge, m = v.m, N = m.notes, K = J.skill?.id === "kodama" ? FADE_KODAMA : FADE, seen = {}; let last = 0, lastAt = 0;
  const words = placeWords(J.lyrics, J.words, m, J.segs).map((w) => {
    const n = (seen[w.base] = (seen[w.base] ?? 0) + 1), since = Math.max(0, w.t - last), pre = N.filter((q) => q.t < w.t - 0.05), p = pre[pre.length - 1], still = p ? clamp(w.t - p.e, 0, 3) + (p.e - p.t >= 0.6 ? 0.4 * (p.e - p.t) : 0) : clamp(w.t - 0.4, 0, 3), hush = still < 0.22 ? 0 : still, wait = (J.lyrics.slice(lastAt, w.at).match(WAIT) ?? []).length;
    const charge = clamp((since - 1.6) * 0.13 + clamp(hush - 0.45, 0, 1.3) * 0.42 + Math.min(2, wait) * 0.15, 0, 1) * (since < 1.2 ? 0.3 : 1); last = w.t; lastAt = w.at + w.len; return { ...w, n, fresh: K ** (n - 1), since: round(since), still: round(hush), wait, charge: round(charge, 2) };
  });
  const kinds = [...new Map(words.map((w) => [w.base, w])).values()], n = {}; for (const w of kinds) n[w.el] = (n[w.el] ?? 0) + 1; const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0], unity = kinds.length ? n[top] / kinds.length : 0, sum = words.reduce((s, w) => s + w.fresh, 0);
  const one = kinds.length >= 3 && unity >= 0.74 ? top : null, messy = isMessy(J.words), at = placeChars(J.lyrics, J.words, m, J.segs), U = J.units ?? [], R = (J.rhymes ?? []).map((r) => { const u = U[r.i]; return { ...r, t: Math.min(m.sec - 0.2, at[Math.min(at.length - 1, u.at + u.len - 1)] + 0.12) }; }), pts = R.reduce((s, r) => s + r.eff, 0);
  return { words, kinds: kinds.length, els: n, top, unity, one, messy, sum, rhymes: R, pts };
}
/** 言葉の新しさの合計 → 言葉の技ぜんぶの大きさ。数を増やしても、だんだん頭打ちになる */
export const amount = (s) => (s <= 0 ? 0 : 1.15 * Math.min(1, s) + 0.75 * (1 - Math.exp(-Math.max(0, s - 1) / 1.5)));
export const TAME = 0.4;                                          // これより溜まったら「溜め技」と呼ぶ
export const CHARGE = 3.2, ONE = 1.3, MESSY = 0.75, RHYME = 1.15;              // 溜めきった技は 1 + 3.2 倍、一色の歌は 1.3 倍、ごちゃまぜは 0.75 倍、韻の技の合計の上限（言葉の技の合計とくらべて）
export const rhymePower = (pts) => RHYME * (1 - Math.exp(-pts / 6));
/** 画面に出す「作詞の効き目」 */
export function styleItems(v) {
  const c = craft(v), out = [], big = c.words.filter((w) => w.charge >= TAME).sort((a, b) => b.charge - a.charge), rep = c.words.filter((w) => w.n >= 3).sort((a, b) => b.n - a.n)[0];
  if (big.length) out.push({ id: "tame", name: "溜め", good: true, why: big.slice(0, 3).map((w) => `「${w.text}」 ${w.still >= 0.4 ? `${w.still} 秒の静けさのあと` : w.wait ? "じらしたあと" : `${w.since} 秒ぶりの言葉`}`).join("、"), eff: `${(1 + CHARGE * big[0].charge).toFixed(1)} 倍` });
  if (c.rhymes.length) out.push({ id: "in", name: "韻", good: true, pairs: c.rhymes, why: [...c.rhymes].sort((a, b) => b.eff - a.eff).slice(0, 4).map((r) => `「${r.a}」と「${r.b}」 ${r.head ? "頭の " : ""}${r.len} 音`).join("、"), eff: `追い打ち ${c.rhymes.length} 回` });
  if (c.one) out.push({ id: "one", name: "一色", good: true, why: `ちがう言葉 ${c.kinds} つのうち ${c.els[c.one]} つが ${EL[c.one].name}`, eff: `${ONE} 倍` });
  if (c.messy) out.push({ id: "messy", name: "ごちゃまぜ", good: null, why: `${c.kinds} つの言葉が ${Object.keys(c.els).length} つの属性に分かれた。手数は多いけれど、1 発は軽い`, eff: `${MESSY} 倍` });
  if (rep) out.push({ id: "rep", name: "連呼", good: false, why: `「${rep.text}」が ${rep.n} 回。聞きなれて、だんだん効かなくなる${v.judge.skill?.id === "kodama" ? "（こだまの力で、少し落ちにくい）" : ""}`, eff: `${rep.n} 回で ${round(c.words.filter((w) => w.base === rep.base).reduce((s, w) => s + w.fresh, 0))} 回ぶん` });
  return out;
}

// ---------- 1 番・2 番・3 番の関係 ----------
const PAIR = "朝/夜 昼/夜 太陽/月 日/月 海/空 海/山 夏/冬 春/秋 昨日/明日 きのう/あした 過去/未来 始ま/終わ はじま/おわ 好き/嫌い 笑/泣 わら/ない 一人/二人 ひとり/ふたり 光/闇 光/影 火/水 炎/氷 熱/冷 上/下 行/帰 男/女 天使/悪魔 強/弱 大き/小さ 出会/別れ さよなら/ただいま おはよう/おやすみ 白/黒 赤/青 雨/晴 遠/近 静か/うるさ 嘘/本当".split(" ").map((p) => p.split("/"));
const ORDER = [["朝", "昼|正午", "夕|日暮れ", "夜|月"], ["春", "夏", "秋", "冬"], ["昨日|きのう|むかし|昔|過去", "今日|きょう|今|いま", "明日|あした|未来|いつか"], ["一|1|ひとつ|ひとり", "二|2|ふたつ|ふたり", "三|3|みっつ|みんな"], ["始ま|はじま|生まれ|最初", "途中|まだ|つづ|続", "終わ|おわ|最後|さいご|ゴール"], ["おはよう", "こんにちは|いただき", "おやすみ|こんばんは|ごちそう"], ["会|出会", "好き|恋|一緒", "別れ|さよなら|ずっと"]];
const grams = (s) => { const h = hira(s).replace(/[\s、。]/g, ""), g = new Set(); for (let i = 0; i + 2 <= h.length; i++) g.add(h.slice(i, i + 2)); return g; };
/** 2 つの歌が、どれだけ同じ歌詞か（0〜1） */
export function likeness(a, b) { const A = grams(a), B = grams(b); if (!A.size || !B.size) return 0; let n = 0; for (const g of A) if (B.has(g)) n++; return n / Math.min(A.size, B.size); }
export function pairOf(a, b) { for (const [p, q] of PAIR) { if (a.includes(p) && !a.includes(q) && b.includes(q)) return [p, q]; if (a.includes(q) && !a.includes(p) && b.includes(p)) return [q, p]; } return null; }
/** 前の歌の行の終わりと、この歌の行の終わりが韻になっているか */
export function bridge(prev, now) { const E = (v) => (v.judge.units ?? []).filter((u) => u.end); let best = null; for (const a of E(prev)) for (const b of E(now)) { if (a.yomi === b.yomi) continue; const m = match(a.yomi, b.yomi); if (m.len >= 3 && m.eff >= 2 && (!best || m.eff > best.eff)) best = { ...m, a: a.text, b: b.text }; } return best; }
/** 3 曲そろったときの、歌ぜんたいの形 → { name, pts, items: [{ name, pts, why }] }。大サビの大きさになる */
export function formOf(vs) {
  if (vs.length < 3) return null; const [a, b, c] = vs, L = vs.map((v) => v.judge.lyrics), items = [], add = (name, pts, why) => items.push({ name, pts, why }), W = vs.map((v) => new Set(v.judge.words.map((w) => w.base))), txt = (v, base) => v.judge.words.find((w) => w.base === base)?.text, same = Math.max(likeness(L[0], L[1]), likeness(L[1], L[2]), likeness(L[0], L[2])); if (same > 0.75) return { name: "", pts: 0, items: [], same: true };
  const link = (v, n) => v.link?.items?.some((i) => n.includes(i.name)); const go = [...W[0]].find((w) => W[2].has(w) && !W[1].has(w)); if (go) add("伏線回収", 34, `1 番の「${txt(a, go)}」が、3 番で帰ってきた`);
  if (link(b, ["話の続き", "合言葉"]) && (link(c, ["転調"]) || (link(c, ["新しい風"]) && /(でも|だけど|けれど|ところが|なのに|ついに|そして|最後)/.test(L[2])))) add("起承転結", 32, "2 番で話が続き、3 番で大きく動いた");
  for (const O of ORDER) { const at = L.map((s) => O.findIndex((r) => new RegExp(r).test(s))); if (at[0] >= 0 && at[1] > at[0] && at[2] > at[1]) { add("時の流れ", 38, L.map((s, i) => `「${s.match(new RegExp(O[at[i]]))[0]}」`).join(" → ")); break; } }
  const p = pairOf(L[0], L[2]) ?? pairOf(L[0], L[1]) ?? pairOf(L[1], L[2]); if (p) add("対の言葉", 20, `「${p[0]}」と「${p[1]}」が向かい合っている`);
  const r1 = bridge(a, b), r2 = bridge(b, c) ?? bridge(a, c); if (r1 && r2) add("韻の橋", 26, `「${r1.a}」「${r1.b}」…「${r2.b}」と、番をまたいで韻がつながった`);
  const E = vs.map((v) => v.judge.el), kinds = new Set(vs.flatMap((v) => v.judge.words.filter((w) => w.el === E[0]).map((w) => w.base))); if (vs.every((v) => craft(v).words.some((w) => w.charge >= 0.5))) add("溜めて落とす", 26, "3 番とも、じらしてから決めの言葉を出した");
  if (E[0] !== "koe" && E.every((e) => e === E[0]) && kinds.size >= 5) add(`${EL[E[0]].name}づくし`, 34, `3 番までずっと ${EL[E[0]].name}。ちがう言葉で ${kinds.size} つ`); else if (new Set(E).size === 3 && !E.includes("koe")) add("三色の歌", 14, E.map((e) => EL[e].name).join("・") + " と、番ごとに色が変わった");
  const up = (k) => vs.every((v, i) => !i || v.m.axes[k] - vs[i - 1].m.axes[k] > 0.15); if (up("dyn")) add("だんだん熱く", 16, "番が進むほど、声の強弱が大きくなった"); else if (up("tempo")) add("だんだん速く", 16, "番が進むほど、速くなった");
  if (vs.filter((v) => isMessy(v.judge.words)).length >= 2) for (const i of items) { i.pts = Math.round(i.pts * 0.4); i.why += "（言葉が多すぎて、目立たない）"; }
  items.sort((x, y) => y.pts - x.pts); return { name: items[0]?.name ?? "", pts: Math.round(100 * (1 - Math.exp(-items.reduce((s, i) => s + i.pts, 0) / 60))), items };
}
export { findWords };
