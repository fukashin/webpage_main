// 相手 3 体。弱点は、戦う前にいつも見せる。weak = 効く言葉、hard = 効きにくい言葉、style = 弱い歌い方（ものさしと向き）
export const FOES = [
  { id: "shiin", name: "シーン", title: "静けさのおばけ", say: "……しーっ。歌うの、やめて？", lose: "……にぎやかなのも、わるくない。",
    hp: 2700, hit: 82, every: 2.3, weak: ["hi", "hikari"], hard: "yoru", style: ["dyn", 1], hint: "声を大きくしたり小さくしたり、強弱をつける", trick: { name: "しーっ", every: 8.5, does: "次のことば技を半分にする。大技だけに頼ると痛い" } },
  { id: "gorobe", name: "ガンコ岩のゴロベエ", title: "動かない大岩", say: "わしは動かん。歌ごときでは、な。", lose: "……いま、ちょっと揺れたな。",
    hp: 3750, hit: 124, every: 3, weak: ["mizu", "mori"], hard: "hi", style: ["tempo", -1], hint: "ゆっくり、どっしり歌う", trick: { name: "てこでも動かん", every: 9, does: "3 秒のあいだ、傷が半分になる。溜めた技だけは通る" } },
  { id: "soramimi", name: "ソラミミ大王", title: "聞きまちがいの王", say: "なに？ いま、なんて言うた？", lose: "聞こえた！ ちゃんと聞こえたぞ！",
    hp: 7000, hit: 96, every: 2.3, weak: ["koi", "meshi"], hard: "kaze", style: ["rhythm", 1], hint: "拍をそろえて、きっちり歌う", trick: { name: "空耳", every: 9.5, does: "ことばを聞きまちがえて、半分にする" } },
];
export const MISHEAR = { hi: "カイロ", mizu: "ミミズ", mori: "おもり", kaze: "はなかぜ", hikari: "ひかがみ", yoru: "ヨーヨー", koi: "コイの滝のぼり", meshi: "名刺", koe: "肥え" };
