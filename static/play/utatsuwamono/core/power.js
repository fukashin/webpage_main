// 強さの数字。AI には決めさせず、ここの決まった式だけで出す
import { AXES } from "./config.js?v=6d0d4f3a";
export const STATS = { hp: "体力", atk: "攻撃", def: "守り", spd: "速さ", cri: "会心" };
// ものさしの両はしが、どの力になるか（左 = −1、右 = +1）。5 つの力に 2 つずつ。どちらのはしでも足す合計は同じ＝上手い下手ではなく、歌い方で形が変わる
export const SIDES = {
  tempo:  { name: "速さ",     ends: [["ゆっくり", "atk"], ["はやい", "spd"]] },
  rhythm: { name: "拍",       ends: [["ゆれる", "cri"], ["きっちり", "def"]] },
  dyn:    { name: "強弱",     ends: [["おだやか", "hp"], ["大きい", "atk"]] },
  range:  { name: "高低",     ends: [["まとまる", "def"], ["ひろい", "cri"]] },
  bright: { name: "声の響き", ends: [["落ちつき", "hp"], ["明るい", "spd"]] },
};
export const BASE = 10, FIRST = 10, NEXT = 5;                    // 元の力（1 つにつき）、1 回目・2 回目からの、ものさし 1 本ぶんの点
/** 新しい歌が足す力。link = つながりの点（0〜100）。つながるほど、同じ歌でも多く足される（最大 2.2 倍） */
export function gain(axes, k, link = 0) {
  const per = k === 0 ? FIRST : NEXT * (1 + 1.2 * link / 100), out = { hp: 0, atk: 0, def: 0, spd: 0, cri: 0 }, from = [];
  for (const key of Object.keys(AXES)) { const a = axes[key], [L, R] = SIDES[key].ends, l = per * (1 - a) / 2, r = per * (1 + a) / 2; out[L[1]] += l; out[R[1]] += r; from.push({ key, a, left: { label: L[0], stat: L[1], pts: l }, right: { label: R[0], stat: R[1], pts: r } }); }
  return { add: out, from, per };
}
/** 歌を全部足した力 */
export function build(verses) {
  const s = { hp: BASE, atk: BASE, def: BASE, spd: BASE, cri: BASE }; verses.forEach((v, k) => { const g = gain(v.m.axes, k, v.link?.score ?? 0); for (const q in s) s[q] += g.add[q]; }); return s;
}
export const total = (s) => Math.round(Object.values(s).reduce((a, b) => a + b, 0));
