// 機械の判定。Claude は呼ばない。計算だけなので、サーバーでもブラウザでも同じ答えになる。
//
// やっていること:
//   1. 絵の大きさと位置をそろえる（絵の外わくを、決まった大きさの目の上に、まん中で合わせる）
//   2. 線の通り道を、目（20×20）と線の向き（4 つ: 横・ななめ・縦・ななめ）ごとに数える
//   3. 見本（お題ごとに何枚か。rules/refs.json）と、どのくらい重なるかを 0〜100 で出す
//
// 出てくる物:
//   seen  … いちばん近い見本のお題（＝ 機械には、何に見えたか）
//   hit   … それが、描いたお題と同じか
//   near  … 描いたお題の見本との近さ（0〜100。そのお題の見本のうち、いちばん近い物と比べる）
//   score … near を引きのばした点数（0〜100）
//
// 測っているのは「見本に似ているか」で、「上手か」ではない。見本とちがう構図で描くと、上手でも点は下がる。

import { segments } from "./strokes.js";

export const GRID = 20;
const DIRS = 4;
const STEPS = 16;

/** 線の上の点を、細かく取る。 */
function trace(stroke) {
  const out = [];
  for (const [a, c1, c2, b] of segments(stroke)) {
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS;
      const u = 1 - t;
      out.push([u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]);
    }
  }
  return out;
}

/** 絵を、比べるための数の並びにする（長さ 1 にそろえてある）。線が無ければ null。 */
export function featureOf(strokes, opt = {}) {
  const paths = (strokes ?? []).map(trace).filter((p) => p.length >= 2);
  if (!paths.length) return null;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of paths) {
    for (const [x, y] of p) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const N = opt.grid ?? GRID;
  const spread = opt.spread ?? 2.4;
  const sc = (N - 4) / Math.max(x1 - x0, y1 - y0, 1);
  const ox = (N - (x1 - x0) * sc) / 2;
  const oy = (N - (y1 - y0) * sc) / 2;
  const v = new Float64Array(N * N * DIRS);
  for (const P of paths) {
    for (let i = 0; i < P.length - 1; i++) {
      const x = (P[i][0] - x0) * sc + ox;
      const y = (P[i][1] - y0) * sc + oy;
      let ang = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]);
      if (ang < 0) ang += Math.PI; // 線の向き（どちらから引いても同じ）
      const d = Math.floor((ang / Math.PI) * DIRS + 0.5) % DIRS;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const gx = Math.floor(x) + dx;
          const gy = Math.floor(y) + dy;
          if (gx < 0 || gy < 0 || gx >= N || gy >= N) continue;
          v[(gy * N + gx) * DIRS + d] += Math.exp(-((gx + 0.5 - x) ** 2 + (gy + 0.5 - y) ** 2) / spread);
        }
      }
    }
  }
  let norm = 0;
  for (let i = 0; i < v.length; i++) {
    v[i] = Math.sqrt(v[i]); // 何度も通った所が、強くなりすぎないように
    norm += v[i] * v[i];
  }
  norm = Math.sqrt(norm);
  if (!(norm > 0)) return null;
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}

/** 左右をひっくり返した絵の数の並び（右向きの動物と、左向きの動物を、同じ物として比べるため）。 */
export function mirror(v) {
  const N = Math.round(Math.sqrt(v.length / DIRS));
  const out = new Float64Array(v.length);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const a = (y * N + x) * DIRS;
      const b = (y * N + (N - 1 - x)) * DIRS;
      out[b] = v[a]; // 横の線は横のまま
      out[b + 2] = v[a + 2]; // 縦の線は縦のまま
      out[b + 1] = v[a + 3]; // ななめの線は、向きが入れかわる
      out[b + 3] = v[a + 1];
    }
  }
  return out;
}

/** 2 枚の絵の近さ（0〜1）。 */
export function similarity(a, b) {
  if (!a || !b) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return Math.max(0, Math.min(1, s));
}

// 点数の目盛り。「近さ」（0〜100）は、関係のない絵どうしでも 55〜70 になり、同じお題のよく似た絵で 90 台になる。
// そのままでは点の幅がせまいので、LOW を 0 点、HIGH を 100 点として引きのばす。
export const SCORE_LOW = 55;
export const SCORE_HIGH = 97;
export function toScore(near) {
  return Math.max(0, Math.min(100, Math.round(((near - SCORE_LOW) / (SCORE_HIGH - SCORE_LOW)) * 100)));
}

/**
 * 見本を持った「判定する人」を作る。
 * @param {{id?: string, theme: string, strokes: object[]}[]} refs 見本
 * @param {{mirror?: boolean, grid?: number, spread?: number}} opt mirror … 左右をひっくり返した形とも比べる（ふだんは比べる）
 */
export function makeJudge(refs, opt = {}) {
  const useMirror = opt.mirror !== false;
  const items = refs.map((r, i) => ({ id: r.id ?? String(i), theme: r.theme, f: featureOf(r.strokes, opt) })).filter((r) => r.f);
  const themes = [...new Set(items.map((r) => r.theme))];
  return {
    themes,
    count: items.length,
    /**
     * 絵を判定する。
     * @param {object[]} strokes 線の一覧
     * @param {string} theme 描いたお題
     * @returns {{known: boolean, seen: string|null, hit: boolean, score: number|null, near: number|null, top: {theme: string, near: number}[]}}
     *   known … 描いたお題の見本があるか（無ければ、score は null で、当たり外れは付かない）
     *   seen  … いちばん近い見本のお題（機械には、何に見えたか）
     *   hit   … seen が、描いたお題と同じか
     *   near  … 描いたお題の見本との近さ（0〜100。そのお題の見本のうち、いちばん近い物）
     *   score … near を引きのばした点数（0〜100）
     *   top   … 近かったお題を、近い順に 3 つ
     *   ref   … 描いたお題の見本のうち、いちばん近かった物の id
     */
    judge(strokes, theme) {
      const f = featureOf(strokes, opt);
      const fm = f && useMirror ? mirror(f) : null;
      const best = new Map();
      let ref = null; // 描いたお題の見本のうち、いちばん近かった物の id
      if (f) {
        for (const r of items) {
          const s = Math.max(similarity(f, r.f), fm ? similarity(fm, r.f) : 0);
          if (!(best.get(r.theme) >= s)) {
            best.set(r.theme, s);
            if (r.theme === theme) ref = r.id;
          }
        }
      }
      const top = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([t, s]) => ({ theme: t, near: Math.round(s * 100) }));
      const known = best.has(theme);
      const near = known ? Math.round(best.get(theme) * 100) : null;
      const seen = top.length ? top[0].theme : null;
      return { known, seen, hit: known && seen === theme, score: known ? toScore(near) : null, near, top: top.slice(0, 3), ref };
    },
  };
}
