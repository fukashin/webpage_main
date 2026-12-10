// 人が手で描いた線（点がたくさん）を、ドットちゃんと同じ決まりの線（2〜12 個の点）にする。
// 大事な点（角・ふくらみのてっぺん）から順に残す。残した点を、なめらかな線でつなぎ直して画面に出す。

import { MAX_PTS, PAPER } from "./strokes.js";

const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v) => Math.max(0, Math.min(PAPER, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 点 p から、線分 a-b までの遠さ。 */
function away(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (!len2) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/**
 * @param {number[][]} raw 手で描いた点の並び [[x,y], …]（紙の目盛りで）
 * @returns {{pts: number[][], closed?: true} | null} 短すぎて線にならなければ null
 */
export function simplify(raw, max = MAX_PTS) {
  // 紙の中に収めて、ほとんど同じ場所の点はまとめる
  let pts = [];
  for (const p of raw ?? []) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const q = [clamp(p[0]), clamp(p[1])];
    if (!pts.length || dist(pts[pts.length - 1], q) >= 0.6) pts.push(q);
  }
  if (!pts.length) return null;
  if (pts.length === 1) return { pts: [[r1(pts[0][0]), r1(pts[0][1])], [r1(pts[0][0] + (pts[0][0] <= PAPER - 1 ? 0.8 : -0.8)), r1(pts[0][1])]] }; // ちょんと打った点

  // 描き始めと描き終わりが近ければ、閉じた線（丸・輪）にする
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += dist(pts[i - 1], pts[i]);
  const closed = pts.length >= 8 && length > 40 && dist(pts[0], pts[pts.length - 1]) < 8;

  // 大事な点から順に残す: いまの線からいちばん離れている点を、1つずつ足していく
  const n = pts.length;
  let keep;
  if (closed) {
    // 閉じた線は、始まりの点と、そこからいちばん遠い点から始める
    let far = 0;
    for (let i = 1; i < n; i++) if (dist(pts[0], pts[i]) > dist(pts[0], pts[far])) far = i;
    keep = [0, far];
  } else keep = [0, n - 1];
  while (keep.length < max) {
    let best = -1;
    let bestD = 0.9; // これより近い点は、足さなくても形が変わらない
    const loop = closed ? keep.length : keep.length - 1;
    for (let k = 0; k < loop; k++) {
      const a = keep[k];
      const b = keep[(k + 1) % keep.length];
      const end = b > a ? b : n; // 閉じた線の最後の区間は、始まりの点まで
      for (let i = a + 1; i < end; i++) {
        const d = away(pts[i], pts[a], pts[b]);
        if (d > bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    if (best < 0) break;
    keep.push(best);
    keep.sort((x, y) => x - y);
  }
  const out = keep.map((i) => [r1(pts[i][0]), r1(pts[i][1])]);
  return closed && out.length >= 3 ? { pts: out, closed: true } : { pts: out };
}
