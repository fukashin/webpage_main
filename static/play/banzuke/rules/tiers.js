// 番付（ティア表）の決まり。画面・サーバー・テストが、どれもここを使う。
// ここは計算だけ。ブラウザの物（document など）も、Node の物（fs など）も使わない。

/** 段。上から S・A・B・C・D。 */
export const TIERS = ["S", "A", "B", "C", "D"];
/** まんなかの段（AI が時間切れのとき、ゲームが代わりに置く段）。 */
export const MID = "B";
/** 理由の字数の上限。 */
export const WHY_MAX = 40;
/** 1 お題の物の数。 */
export const ITEMS_MIN = 8, ITEMS_MAX = 10;
/** 物の名前の字数の上限（札に 2 行で入る長さ）。 */
export const NAME_MAX = 10;

export const isTier = (t) => typeof t === "string" && TIERS.includes(t);
export const tierNo = (t) => TIERS.indexOf(t);

/** 2 つの置き方の近さ。同じ段で 2、1 段ずれで 1、それより遠いと 0。 */
export function pointsFor(a, b) {
  const i = tierNo(a), j = tierNo(b);
  if (i < 0 || j < 0) return 0;
  const d = Math.abs(i - j);
  return d === 0 ? 2 : d === 1 ? 1 : 0;
}

/** このお題に、ドットちゃんの表があるか。 */
export const hasTable = (topic) => !!(topic && topic.dotchan && topic.dotchan.place && isComplete(topic, topic.dotchan.place));

/** 全部の物が、どこかの段に置かれているか。 */
export function isComplete(topic, place) {
  return !!place && topic.items.every((it) => isTier(place[it.id]));
}

/**
 * 2 枚の番付をくらべる。a・b は {物の id: 段}。
 * pct … 一致度（%）。同じ段は 1 個分、1 段ずれは半分として数える。
 * same … 同じ段だった数。near … 1 段ずれの数。far … それより遠い数。
 */
export function compareTables(topic, a, b) {
  const rows = topic.items.map((it) => ({ id: it.id, a: a[it.id], b: b[it.id], pts: pointsFor(a[it.id], b[it.id]) }));
  const n = rows.length, pts = rows.reduce((s, r) => s + r.pts, 0);
  return {
    rows,
    n,
    pct: n ? Math.round((100 * pts) / (2 * n)) : 0,
    same: rows.filter((r) => r.pts === 2).length,
    near: rows.filter((r) => r.pts === 1).length,
    far: rows.filter((r) => r.pts === 0).length,
  };
}

/** 一致度の一言。 */
export function matchWord(pct) {
  if (pct >= 85) return "好みが そっくり！";
  if (pct >= 65) return "かなり 気が合う";
  if (pct >= 45) return "にているような、ちがうような";
  return "好みは 人それぞれ！";
}

/** 表を {S: [物…], A: […], …} の形にする。order（置いた順の id の並び）があれば、段の中はその順。 */
export function tableOf(topic, place, order) {
  const out = Object.fromEntries(TIERS.map((t) => [t, []]));
  const rank = new Map((order || []).map((id, i) => [id, i]));
  const items = [...topic.items].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6));
  for (const it of items) if (isTier(place?.[it.id])) out[place[it.id]].push(it);
  return out;
}

/** 置き方を、短い字の並びにする（お題の物の並び順に、段の文字を 1 字ずつ。10 個なら 10 字）。全部置いていなければ null。 */
export function packPlace(topic, place) {
  return isComplete(topic, place) ? topic.items.map((it) => place[it.id]).join("") : null;
}
/** packPlace の逆。字数や字が合わなければ null。 */
export function unpackPlace(topic, s) {
  if (typeof s !== "string" || s.length !== topic.items.length || ![...s].every(isTier)) return null;
  return Object.fromEntries(topic.items.map((it, i) => [it.id, s[i]]));
}

/**
 * 「どの物をどの段に置いたか」を 1 つのデータにまとめる（みんなの表を貯める仕組みを足すときに、これを送る）。
 * 例 {v: 1, topic: "onigiri", rev: 1, mode: "mine", place: "SSAAABBCCD"}。全部置いていなければ null。
 */
export function packBoard(topic, place, mode = "mine") {
  const s = packPlace(topic, place);
  return s ? { v: 1, topic: topic.id, rev: topic.rev || 1, mode, place: s } : null;
}

/** packBoard の逆。お題・版・字数が合わなければ null。 */
export function unpackBoard(topic, rec) {
  if (!rec || rec.v !== 1 || rec.topic !== topic.id || (rec.rev || 1) !== (topic.rev || 1)) return null;
  return unpackPlace(topic, rec.place);
}

/** 画面に出す短い文にそろえる（改行やタグの記号を落として、字数を切る）。 */
export function cleanText(s, max = WHY_MAX) {
  if (typeof s !== "string") return "";
  const t = [...s.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim()];
  return t.length > max ? t.slice(0, max - 1).join("") + "…" : t.join("");
}

/** 札に出す分だけの、物のデータ（番号は画面の札と同じ 1 からの番号）。 */
const publicItem = (it, i) => ({ no: i + 1, id: it.id, name: it.name, ...(it.emoji ? { emoji: it.emoji } : it.mark ? { mark: it.mark, color: it.color } : {}) });

/** AI・見る用の画面・ルームに渡すお題（ドットちゃんの表は入れない）。 */
export function publicTopic(topic) {
  return { id: topic.id, rev: topic.rev || 1, title: topic.title, genre: topic.genre || "", icon: topic.icon || "", items: topic.items.map(publicItem) };
}

/** お題の一覧（topics/index.json）に載せる 1 行。 */
export function indexRow(topic) {
  return { id: topic.id, title: topic.title, genre: topic.genre, icon: topic.icon || "", n: topic.items.length, table: hasTable(topic) };
}

/** お題のデータが決まりに合っているか。合わない所の文を並べて返す（空なら問題なし）。 */
export function checkTopic(topic, genres) {
  const bad = [];
  if (!topic || typeof topic !== "object") return ["お題が読めない"];
  if (!/^[a-z][a-z0-9-]{1,23}$/.test(topic.id || "")) bad.push("id は英小文字・数字・ハイフン");
  if (!topic.title || [...topic.title].length > 14) bad.push("title は 14 字まで");
  if (!topic.genre || (genres && !genres.includes(topic.genre))) bad.push(`ジャンルがおかしい: ${topic.genre}`);
  if (!Array.isArray(topic.items) || topic.items.length < ITEMS_MIN || topic.items.length > ITEMS_MAX) return [...bad, `物は ${ITEMS_MIN}〜${ITEMS_MAX} 個`];
  const ids = new Set(), names = new Set();
  for (const it of topic.items) {
    if (!/^[a-z][a-z0-9-]{0,15}$/.test(it.id || "")) bad.push(`物の id がおかしい: ${it.id}`);
    if (ids.has(it.id)) bad.push(`物の id が重なっている: ${it.id}`);
    if (!it.name || [...it.name].length > NAME_MAX) bad.push(`物の名前は ${NAME_MAX} 字まで: ${it.name}`);
    if (names.has(it.name)) bad.push(`物の名前が重なっている: ${it.name}`);
    // 絵は無くてよい（文字だけの札になる）。付けるなら、絵文字か、札（mark と color）
    if (it.mark != null && !([...it.mark].length <= 2 && /^#[0-9a-f]{6}$/i.test(it.color || ""))) bad.push(`札（mark）は 2 字までで、色（color）が要る: ${it.id}`);
    ids.add(it.id);
    names.add(it.name);
  }
  const d = topic.dotchan;
  if (d != null) {
    if (!isComplete(topic, d.place)) bad.push("ドットちゃんの表に、置いていない物がある");
    for (const k of Object.keys(d.place || {})) if (!ids.has(k)) bad.push(`ドットちゃんの表に、お題に無い物がある: ${k}`);
    for (const it of topic.items) {
      const w = d.why?.[it.id];
      if (!w) bad.push(`理由が無い: ${it.id}`);
      else if ([...w].length > WHY_MAX) bad.push(`理由は ${WHY_MAX} 字まで: ${it.id}`);
    }
    if (!["draft", "ai"].includes(d.by)) bad.push("dotchan.by は draft か ai");
  }
  return bad;
}
