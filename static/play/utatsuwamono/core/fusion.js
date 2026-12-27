// 歌と歌のつなぎ目で出る合体技。前の歌の属性 × 新しい歌の属性で、名前が決まる（ぜんぶ自作）
const T = {
  "hi-hi": "大炎上", "hi-mizu": "湯けむり大噴火", "hi-mori": "焼きいも乱れ撃ち", "hi-kaze": "火炎たつまき", "hi-hikari": "真夏の太陽", "hi-yoru": "打ち上げ花火", "hi-koi": "燃える片思い", "hi-meshi": "強火チャーハン", "hi-koe": "雄たけび火柱",
  "mizu-mizu": "大しぶき", "mizu-mori": "雨あがりのジャングル", "mizu-kaze": "通り雨", "mizu-hikari": "虹の大橋", "mizu-yoru": "真夜中の満ち潮", "mizu-koi": "涙の告白", "mizu-meshi": "大盛りみそ汁", "mizu-koe": "うがいキャノン",
  "mori-mori": "千年の大木", "mori-kaze": "落ち葉あらし", "mori-hikari": "木もれ日の矢", "mori-yoru": "ふくろうの目", "mori-koi": "恋の花ざかり", "mori-meshi": "山の幸フルコース", "mori-koe": "こだまの森",
  "kaze-kaze": "特大つむじ風", "kaze-hikari": "かみなり雲", "kaze-yoru": "すきま風のささやき", "kaze-koi": "うわさの風", "kaze-meshi": "いいにおいの追い風", "kaze-koe": "千の口ぶえ",
  "hikari-hikari": "まぶしすぎる朝", "hikari-yoru": "月と太陽の追いかけっこ", "hikari-koi": "ひと目でドキン", "hikari-meshi": "無敵の朝ごはん", "hikari-koe": "夜明けの一声",
  "yoru-yoru": "まっくら闇", "yoru-koi": "真夜中の長電話", "yoru-meshi": "夜食のゆうわく", "yoru-koe": "特大のいびき",
  "koi-koi": "両思い", "koi-meshi": "手作り弁当", "koi-koe": "夕日にさけぶ告白",
  "meshi-meshi": "食べ放題", "meshi-koe": "いただきますの大合唱", "koe-koe": "大合唱",
};
export const FUSIONS = Object.keys(T).length;
export const fusion = (a, b) => ({ els: [a, b], name: T[`${a}-${b}`] ?? T[`${b}-${a}`] });
