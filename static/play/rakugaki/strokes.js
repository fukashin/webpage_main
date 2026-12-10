// 筆の線の決まり。サーバーとブラウザの両方が、この同じファイルを使う。
//
//   紙      … 100×100。x は右が大きく、y は下が大きい（左上が 0,0）
//   線      … 12 本まで。1本は 2〜12 個の点。点を通る、なめらかな線にして描く
//   閉じた線 … closed: true。最後の点から最初の点へ、なめらかにつなぐ（丸・輪など）
//   塗りつぶしと文字は、なし
//
// AI の返事はそのまま信じない。fixStrokes が確かめて、直せる分は直し、直せなければ「だめ」と返す。

export const PAPER = 100;
export const MAX_STROKES = 12;
export const MIN_PTS = 2;
export const MAX_PTS = 12;

const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v) => Math.max(0, Math.min(PAPER, v));

/** 点を [x, y] の形で読む。[x,y] でも {x,y} でもよい。数字でなければ null。 */
function readPoint(p) {
  let x;
  let y;
  if (Array.isArray(p)) [x, y] = p;
  else if (p && typeof p === "object") ({ x, y } = p);
  else return null;
  if (typeof x === "string" && x.trim() !== "") x = Number(x);
  if (typeof y === "string" && y.trim() !== "") y = Number(y);
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return [x, y];
}

/**
 * AI が返した線の一覧を確かめて、決まりに合う形に直す。
 * 返り値: { ok, strokes, notes }
 *   ok      … 1本でも描ける線が残ったか（false なら、代わりの絵にする）
 *   strokes … 直したあとの線 [{pts:[[x,y],…], closed?:true}, …]
 *   notes   … 直した所の説明（人が読む短い文。直した所が無ければ空）
 */
export function fixStrokes(input) {
  let list = input;
  if (list && !Array.isArray(list) && Array.isArray(list.strokes)) list = list.strokes;
  if (!Array.isArray(list)) return { ok: false, strokes: [], notes: ["線の一覧が、配列ではなかった"] };

  const notes = [];
  let out = [];
  let moved = 0; // 紙の外にあったので、紙のはしに寄せた点
  let badPts = 0; // 数字ではなかったので、捨てた点
  let dropped = 0; // 線として読めなかったので、捨てた線
  let thinned = 0; // 点が多すぎたので、間引いた線
  let dots = 0; // 点が1個だけだったので、小さな点にした線

  for (const s of list) {
    const raw = Array.isArray(s) ? s : s && Array.isArray(s.pts) ? s.pts : s && Array.isArray(s.points) ? s.points : null;
    if (!raw) {
      dropped++;
      continue;
    }
    let pts = [];
    for (const p of raw) {
      const q = readPoint(p);
      if (!q) {
        badPts++;
        continue;
      }
      const x = clamp(q[0]);
      const y = clamp(q[1]);
      if (x !== q[0] || y !== q[1]) moved++;
      pts.push([r1(x), r1(y)]);
    }
    // 同じ点が続く所は、1つにまとめる
    pts = pts.filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    if (pts.length === 0) {
      dropped++;
      continue;
    }
    if (pts.length === 1) {
      // 点が1個だけ: 目のような「小さな点」のつもりだと考えて、ごく短い線にする
      const [x, y] = pts[0];
      pts = [[x, y], [r1(x + (x <= PAPER - 1 ? 0.8 : -0.8)), y]];
      if (raw.length < MIN_PTS) dots++;
    }
    if (pts.length > MAX_PTS) {
      // 点が多すぎる: 最初と最後を残して、同じ間隔で 12 個にする
      const n = pts.length;
      pts = Array.from({ length: MAX_PTS }, (_, i) => pts[Math.round((i * (n - 1)) / (MAX_PTS - 1))]);
      thinned++;
    }
    const closed = !Array.isArray(s) && s.closed === true && pts.length >= 3;
    out.push(closed ? { pts, closed: true } : { pts });
  }

  if (moved) notes.push(`紙の外にあった点を ${moved} 個、紙のはしに寄せた`);
  if (badPts) notes.push(`数字ではない点を ${badPts} 個、捨てた`);
  if (dropped) notes.push(`線として読めない物を ${dropped} 本、捨てた`);
  if (thinned) notes.push(`点が ${MAX_PTS} 個より多い線を ${thinned} 本、${MAX_PTS} 個に間引いた`);
  if (dots) notes.push(`点が1個だけの線を ${dots} 本、小さな点にした`);
  if (out.length > MAX_STROKES) {
    notes.push(`線が ${out.length} 本あったので、最初の ${MAX_STROKES} 本だけ使った`);
    out = out.slice(0, MAX_STROKES);
  }
  if (out.length === 0) notes.push("描ける線が1本も無かった");
  return { ok: out.length > 0, strokes: out, notes };
}

/**
 * 点を通るなめらかな線を、曲線の区切り（始点・手がかり2つ・終点）の並びにする。
 * 点が 2 個なら、まっすぐな線。
 */
export function segments(stroke) {
  const P = stroke.pts;
  const n = P.length;
  const closed = !!stroke.closed && n >= 3;
  const at = (i) => (closed ? P[((i % n) + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  const count = closed ? n : n - 1;
  const segs = [];
  for (let i = 0; i < count; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    segs.push([p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2]);
  }
  return segs;
}

/** SVG の path の d にする。 */
export function pathD(stroke) {
  const segs = segments(stroke);
  if (!segs.length) return "";
  const f = (v) => r1(v);
  let d = `M${f(segs[0][0][0])} ${f(segs[0][0][1])}`;
  for (const [, c1, c2, p] of segs) d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p[0])} ${f(p[1])}`;
  return d;
}

/** 線の長さ（紙の目盛りで）。描く時間を決めるのに使う。 */
export function strokeLength(stroke) {
  let len = 0;
  for (const [a, c1, c2, b] of segments(stroke)) {
    let px = a[0];
    let py = a[1];
    for (let k = 1; k <= 10; k++) {
      const t = k / 10;
      const u = 1 - t;
      const x = u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0];
      const y = u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1];
      len += Math.hypot(x - px, y - py);
      px = x;
      py = y;
    }
  }
  return len;
}

/**
 * 描く時間の割りふり。線を1本ずつ、短い線は min、長い線は max の時間をかけて描く。
 * 返り値: { steps: [{at, ms}], total } … at = 描き始める時刻、ms = その線にかける時間（どちらもミリ秒）
 */
export function planDraw(strokes, { strokeMs = [2000, 3000], gapMs = 500 } = {}) {
  const [min, max] = strokeMs;
  const steps = [];
  let at = 0;
  for (const s of strokes) {
    const ms = Math.round(min + (max - min) * Math.min(1, strokeLength(s) / 150));
    steps.push({ at, ms });
    at += ms + gapMs;
  }
  return { steps, total: Math.max(0, at - gapMs) };
}
