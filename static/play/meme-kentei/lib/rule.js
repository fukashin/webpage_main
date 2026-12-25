// 載せ方の決まり（公開に出してよいかの判定は、ここ 1 か所だけ）
// 手元のサーバー・公開用の書き出し・画面・試験が、みんなこのファイルを使う
export const TYPES = {
  A: { name: "みんなの言い回し", note: "持ち主がはっきりしない言い回し。お手本は、このサイトのために新しく録った声" },
  B: { name: "本人公認", note: "配信者や個人が元のもの。本人の許可をもらってから載せる" },
  C: { name: "解説だけ", note: "作品・曲・芸能人のもの。解説と公式へのリンクだけで、声の採点はしない" },
  D: { name: "動物の声", note: "鳴き声を人の声でまねるもの。人の動画や録音の切り抜きは使わない" },
};
export const KYOKA = {
  mikakunin: "公開前の確認がまだ",
  kakuninzumi: "公開前の確認ずみ",
  iraimae: "依頼まえ",
  iraichu: "依頼中（返事待ち）",
  ok: "本人の許可あり",
  kotowari: "お断り",
  torisage: "取り下げ",
};
const isUrl = (u) => /^https?:\/\//.test(u ?? "");

// 声を試せるのは A・B・D。C は、まちがって音声が書いてあっても出さない
export const canTry = (m) => m.type === "A" || m.type === "B" || m.type === "D";

// 公開に出せない理由（空なら出せる）
export function reasons(m) {
  const r = [];
  const st = m.kyoka?.status;
  if (!/^[a-z0-9_-]{1,40}$/.test(m.id ?? "")) r.push("id が正しくない");
  if (!TYPES[m.type]) r.push("種類（A・B・C・D）が無い");
  if (m.koukai !== true) r.push("公開の印が無い");
  if (st === "torisage" || st === "kotowari") r.push(KYOKA[st]);
  if (m.mihon) return r;                          // 架空の見本。持ち主も出典もいない
  if (m.type === "B") {
    if (st !== "ok") r.push("本人の許可がまだ");
    else if (!m.kyoka.hi || !m.kyoka.kiroku) r.push("許可の日か、許可の記録の場所が書かれていない");
    if (!m.credit) r.push("クレジットが無い");
  } else if (st !== "kakuninzumi" || !m.kyoka?.hi) r.push("公開前の確認がまだ");
  if (!m.mochinushi) r.push("持ち主の欄が空（分からないときは「不明」と書く）");
  if (!m.shutten?.some((s) => isUrl(s.url))) r.push("出典の URL が無い");
  if (m.type === "C" && !m.koushiki?.some((s) => isUrl(s.url))) r.push("公式へのリンクが無い");
  return r;
}
export const isPublic = (m) => reasons(m).length === 0;

// 公開してよい欄だけを写す（許可の記録の場所・内部のメモは外に出さない）
const PUBLIC_KEYS = ["id", "kyu", "title", "yomi", "type", "mihon", "koukai", "mochinushi", "credit", "shutten", "koushiki", "imi", "itsu", "doko", "bamen", "kaisetsu", "rei", "quiz"];
const VOICE_KEYS = ["say", "kotsu", "audio", "otehon", "karioto"];
export function publicItem(m) {
  const o = {};
  for (const k of canTry(m) ? [...PUBLIC_KEYS, ...VOICE_KEYS] : PUBLIC_KEYS) if (m[k] !== undefined) o[k] = m[k];
  o.kyoka = { status: m.kyoka?.status, hi: m.kyoka?.hi };
  return o;
}
export function publicView(data) {
  return { mode: "public", site: { kyu: data.site?.kyu, renraku: data.site?.renraku }, memes: data.memes.filter(isPublic).map(publicItem) };
}
export const publicAudio = (data) => data.memes.filter((m) => isPublic(m) && canTry(m) && m.audio).map((m) => m.audio);
