// 言葉の一覧（お金のかからない判定）。「漢字/よみ」の組。よみの頭の * は、ひらがなで書かれたときは拾わない印（「負けない」の「ない」など、ほかの言葉に化けるため）
export const EL = {
  hi:     { name: "火", who: "ホムラ",   color: "#e8412c", does: "もえうつる（あとからも傷が入る）" },
  mizu:   { name: "水", who: "シズク",   color: "#1f7fd6", does: "うるおす（体力が少しもどる）" },
  mori:   { name: "森", who: "コモレビ", color: "#2f9a4a", does: "根をはる（盾がつく）" },
  kaze:   { name: "風", who: "ビュウ",   color: "#35b5b0", does: "ふきぬける（2 回当たる）" },
  hikari: { name: "光", who: "ピカリ",   color: "#f2b705", does: "まぶしい（敵の次の一撃が外れる）" },
  yoru:   { name: "夜", who: "ヨイヤミ", color: "#5b3fa8", does: "ねむくなる（敵の次の一撃がおくれる）" },
  koi:    { name: "恋", who: "トキメキ", color: "#ec5a94", does: "ときめく（敵の力が 5 秒弱まる）" },
  meshi:  { name: "飯", who: "モグモグ", color: "#e07b1f", does: "たべる（体力がよくもどる）" },
  koe:    { name: "声", who: "ラララ",   color: "#3a3f4b", does: "ひびく（そのぶん強く当たる）" },
};
export const EL_IDS = Object.keys(EL);
const LIST = {
  hi: "炎/ほのお 火/ひ 火花/ひばな 花火/はなび 火事/かじ 火山/かざん 燃え/もえ 燃やせ/もやせ 燃やし/もやし 熱い/あつい 熱く/あつく 熱/ねつ 情熱/じょうねつ 焼け/やけ 焼い/やい マグマ/まぐま 爆発/ばくはつ 真っ赤/まっか 赤い/あかい 灼熱/しゃくねつ 噴火/ふんか 煙/けむり 焦げ/こげ ファイヤー/ふぁいやー ファイア/ふぁいあ メラメラ/めらめら ボーボー/ぼーぼー 夏/なつ 血/ち 怒り/いかり 竜/りゅう ドラゴン/どらごん",
  mizu: "水/みず 海/うみ 川/かわ 雨/あめ 波/なみ 涙/なみだ 泉/いずみ 滝/たき 湖/みずうみ 雪/ゆき 氷/こおり 泳/およ 流れ/ながれ しずく/しずく プール/ぷーる お風呂/おふろ 風呂/ふろ 魚/さかな クジラ/くじら イルカ/いるか カエル/かえる 船/ふね 港/みなと 濡れ/ぬれ 冷たい/つめたい 汗/あせ 傘/かさ 梅雨/つゆ 泣い/*ない 泣き/*なき 泣く/*なく サメ/さめ ザブーン/ざぶーん ぽたぽた/ぽたぽた",
  mori: "森/もり 木/き 山/やま 花/はな 桜/さくら 葉っぱ/はっぱ 草/くさ 草原/そうげん 根っこ/ねっこ 種/たね 大地/だいち 土/つち 岩/いわ 石/*いし 畑/はたけ 庭/にわ きのこ/きのこ どんぐり/どんぐり 熊/くま ウサギ/うさぎ 虫/むし セミ/せみ ひまわり/ひまわり たんぽぽ/たんぽぽ 林/はやし ジャングル/じゃんぐる 森林/しんりん 猫/ねこ 犬/いぬ ゴリラ/ごりら 動物/どうぶつ 芽/め 咲/さ 道/みち",
  kaze: "風/かぜ 空/そら 雲/くも 嵐/あらし 飛べ/とべ 飛ぶ/とぶ 飛び/とび 飛ん/とん 飛行機/ひこうき 翼/つばさ 羽/はね 鳥/とり カラス/からす 走れ/はしれ 走る/はしる 走っ/はしっ 走り/はしり 駆け/かけ 自由/じゆう 旅/たび 台風/たいふう 竜巻/たつまき 自転車/じてんしゃ 電車/でんしゃ 新幹線/しんかんせん 秋/あき ひらひら/ひらひら びゅうびゅう/びゅうびゅう 青空/あおぞら 大空/おおぞら",
  hikari: "光/ひかり 光る/ひかる 光っ/ひかっ 太陽/たいよう 朝/あさ 朝日/あさひ 夕日/ゆうひ 日差し/ひざし 雷/かみなり 稲妻/いなずま 輝/かがや まぶしい/まぶしい 眩しい/まぶしい 虹/にじ キラキラ/きらきら ピカピカ/ぴかぴか 金/*きん 黄金/おうごん 宝/*たから 宝石/ほうせき ダイヤ/だいや 電気/でんき 希望/きぼう 明日/あした 未来/みらい 晴れ/はれ 昼/ひる ライト/らいと 天使/てんし 神様/かみさま 奇跡/きせき",
  yoru: "夜/よる 夜中/よなか 真夜中/まよなか 今夜/こんや 月/つき 月夜/つきよ 満月/まんげつ 星/ほし 流れ星/ながれぼし 星空/ほしぞら 闇/やみ 影/かげ 夢/ゆめ 眠/ねむ おやすみ/おやすみ 寝る/*ねる 寝たい/ねたい 寝ない/*ねない 布団/ふとん 枕/まくら お化け/おばけ 幽霊/ゆうれい フクロウ/ふくろう コウモリ/こうもり 暗い/*くらい 黒い/くろい 静か/しずか 宇宙/うちゅう 悪魔/あくま 夕暮れ/ゆうぐれ 残業/ざんぎょう 徹夜/てつや",
  koi: "恋/こい 愛/*あい 好き/すき 大好き/だいすき 愛し/あいし ハート/はーと 胸/むね キス/きす デート/でーと 結婚/けっこん 会いたい/あいたい 逢いたい/あいたい 抱きしめ/だきしめ 手をつな/てをつな ドキドキ/どきどき ときめ/ときめ 片思い/かたおもい 初恋/はつこい 告白/こくはく 彼女/かのじょ 彼氏/かれし 君だけ/きみだけ 可愛い/かわいい かわいい/かわいい 笑顔/えがお 瞳/ひとみ 優し/やさし ラブ/らぶ 約束/やくそく 手紙/てがみ",
  meshi: "ご飯/ごはん 飯/めし ラーメン/らーめん カレー/かれー おにぎり/おにぎり 寿司/すし 肉/にく 焼肉/やきにく 焼き鳥/やきとり 唐揚げ/からあげ パン/ぱん 餅/もち お茶/おちゃ お酒/おさけ ビール/びーる 米/こめ 卵/たまご 味噌汁/みそしる うどん/うどん そば/そば ピザ/ぴざ ハンバーグ/はんばーぐ ポテト/ぽてと ケーキ/けーき アイス/あいす チョコ/ちょこ プリン/ぷりん りんご/りんご バナナ/ばなな みかん/みかん 食べ/たべ 食う/*くう 食っ/*くっ お腹/おなか 腹/はら 腹ペコ/はらぺこ 美味しい/おいしい うまい/うまい おかわり/おかわり 甘い/あまい たこ焼き/たこやき 弁当/べんとう おやつ/おやつ お菓子/おかし 味/あじ チャーハン/ちゃーはん 餃子/ぎょうざ 台所/だいどころ",
};
// 属性の言葉とまちがえやすいもの（先に取りのぞく）
const SKIP = "つもり ほしい 欲しい きもち 気持ち もちろん さけべ さけぶ さけん 叫 にくい それから はなす はなし はなれ 離れ なつかし 懐かし ひとり ふたり とりあ とりも おかげ あきら あきれ このたび かさな おもいだ かわる かわい かわら すきま あいつ あいだ つきあ ちかづき よると によって なみに いきて あさって いわない いわれ いわく いしき こいつ きんし からだ こめて あめりか くさい むしろ むしして いつか みちゃ うみだ やまない やまほど そらす そらし もりあが もりもり くまなく あせる あせり はらう かげん ひるま つちかう かさね もえる力 からいば そばに そばで 今日 味方 一味 意味 金曜 月曜 火曜 水曜 木曜 日曜 土曜 何月 正月 一月 二月 三月 年月 人気 空気 本気 元気 石川 明日香 生き 行き とまら とんで".split(" ");
const KATA = /[ァ-ヶ]/g;
/** ひらがなにそろえる（長さは変えない） */
export const hira = (s) => s.replace(KATA, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const clean = (s) => String(s ?? "").normalize("NFKC").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
const DICT = [];
for (const [el, s] of Object.entries(LIST)) for (const p of s.split(" ")) { const [k, q] = p.split("/"), r = q.replace("*", ""); DICT.push({ f: hira(k), el, r, show: k }); if (q === r && r.length >= 2 && hira(k) !== r) DICT.push({ f: r, el, r, show: k }); }
for (const w of SKIP) DICT.push({ f: hira(w), el: null });
const BY = new Map(); for (const d of DICT.sort((a, b) => b.f.length - a.f.length)) { const c = d.f[0]; BY.has(c) || BY.set(c, []); BY.get(c).push(d); }
export const WORD_COUNT = DICT.filter((d) => d.el).length;

/** 歌詞から、属性の言葉を前から順に拾う → [{ text, base（同じ言葉か見る形）, el, at, len, read }] */
export function findWords(lyrics) {
  const h = hira(lyrics), out = [];
  for (let i = 0; i < h.length;) { const d = (BY.get(h[i]) ?? []).find((q) => h.startsWith(q.f, i)); if (!d) { i++; continue; } if (d.el) out.push({ text: lyrics.slice(i, i + d.f.length), base: d.r, el: d.el, at: i, len: d.f.length, read: d.r }); i += d.f.length; }
  return out;
}
/** その言葉の属性（一覧になければ null） */
export const elementOf = (w) => findWords(w)[0]?.el ?? null;

/** 歌の中のくり返し（2 字以上）。[{ text, n }]、多い順 */
export function repeats(lyrics) {
  const h = hira(lyrics).replace(/[、。,.!?！？「」…〜~]/g, " "), seen = new Map();
  for (let L = 6; L >= 2; L--) for (let i = 0; i + L <= h.length; i++) { const s = h.slice(i, i + L); if (/\s/.test(s) || /^[ぁぃぅぇぉっゃゅょー]/.test(s) || seen.has(s)) continue; let n = 0, p = -L; while ((p = h.indexOf(s, p + L)) >= 0) n++; if (n >= 2) seen.set(s, { text: lyrics.slice(i, i + L), key: s, n, L }); }
  const a = [...seen.values()].filter((r) => r.L >= 3 || r.n >= 3).sort((x, y) => y.n * y.L - x.n * x.L), keep = []; for (const r of a) if (!keep.some((k) => k.key.includes(r.key) || r.key.includes(k.key))) keep.push(r); return keep;
}
/** 言葉の長さ（拍の数）。漢字は、一覧になければ 2 拍と見る */
export function moras(lyrics, words, segs) {
  const m = new Array(lyrics.length).fill(1), h = hira(lyrics);
  for (let i = 0; i < h.length; i++) m[i] = /[\s、。,.!?！？「」…〜~・]/.test(h[i]) || /[ゃゅょぁぃぅぇぉ]/.test(h[i]) ? 0 : /[ぁ-んー]/.test(h[i]) ? 1 : /[一-龠々]/.test(h[i]) ? 2 : 1;
  const cnt = (y) => [...y].filter((c) => !/[ゃゅょぁぃぅぇぉ]/.test(c)).length; for (const s of segs ?? []) if (s.yomi !== "？") for (let i = 0; i < s.len; i++) m[s.at + i] = cnt(s.yomi) / s.len;   // よみが分かれば、その拍の数
  for (const w of words) { const n = [...w.read].filter((c) => !/[ゃゅょぁぃぅぇぉ]/.test(c)).length; for (let i = 0; i < w.len; i++) m[w.at + i] = n / w.len; } return m;
}
