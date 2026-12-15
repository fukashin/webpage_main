// よついろ ぬりかえ の決まり（盤・置ける所・ひっくり返す・パス・おしまい・順位）。
// ブラウザ（web/）とサーバー（server/）とテストが、同じこの 1 つを使う。外へは何も通信しない。
//
// 決まり:
//   - 2〜4 人。番は 1 番目 → 2 番目 → … の順にまわる。
//   - 自分の石で、ほかの色の石を「まっすぐ（たて・よこ・ななめ）はさむ」所にだけ置ける。
//     はさんだ石は、色が何色でも、全部自分の色になる（1 本の線に 2 色まじっていてもよい。あいだに空きがあってはだめ）。
//   - 置ける所が無い人はパス。全員が続けて置けなくなったら、おしまい。
//   - 石の数で順位。同じ数なら同じ順位。

/** 色（席の順）。id は 1 から。letter は AI に渡す盤の文字。 */
export const COLORS = [
  { id: 1, key: "yellow", name: "きいろ", letter: "Y", hex: "#f4b400", dark: "#a86f00", mark: "dot" },
  { id: 2, key: "blue", name: "あお", letter: "B", hex: "#3f7fe0", dark: "#1f4f9e", mark: "line" },
  { id: 3, key: "pink", name: "ピンク", letter: "P", hex: "#ef6aa6", dark: "#b23a72", mark: "heart" },
  { id: 4, key: "green", name: "みどり", letter: "G", hex: "#2fb383", dark: "#16755a", mark: "leaf" },
];
export const colorOf = (id) => COLORS[id - 1];

/**
 * 人数ごとの盤の大きさと、はじめの石。rows は、盤の (at, at) から書いた色の文字（Y・B・P・G。"." は空き）。
 * 形を決めたわけは README の「盤とはじめの石」。tools/layouts.mjs で、ほかの形とくらべた。
 *   2 人: 8×8。まんなかに 2 個ずつ、たすき（ふつうの形）
 *   3 人: 9×9。まんなかの 3×3 に 3 個ずつ。たて・よこに同じ色が並ばない
 *   4 人: 10×10。4 個ずつ。まんなかに 4×3 のかたまり ＋ はなれた 4 個。
 *         CPU どうしで、どの席（番の順）も 1 位になる割合が 25% 近くになるように えらんだ（2026-12-15 に作り直し）。
 *         前の形（90 度まわすと同じ形）は、あとの席ほど有利だった（ふつう どうしで 19・20・27・34%）。
 */
export const LAYOUTS = {
  2: { size: 8, at: 3, rows: ["BY", "YB"] },
  3: { size: 9, at: 3, rows: ["YBP", "BPY", "PYB"] },
  4: { size: 10, at: 2, rows: ["......", ".GBYP.", ".BGPY.", ".BGPY.", "...YB.", "PG...."] },
};

/** 形（rows）を [行, 列, 色] の並びにする。 */
export function layoutStones(layout) {
  if (layout.stones) return layout.stones;
  const out = [];
  layout.rows.forEach((row, r) => [...row].forEach((ch, c) => {
    const k = COLORS.findIndex((x) => x.letter === ch) + 1;
    if (k) out.push([layout.at + r, layout.at + c, k]);
  }));
  return out;
}

const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

/** 新しい勝負。players は 2〜4。 */
export function newGame(players = 4, layout = LAYOUTS[players]) {
  if (!layout) throw new Error(`人数は 2〜4: ${players}`);
  const n = layout.size;
  const cells = new Array(n * n).fill(0);
  for (const [r, c, k] of layoutStones(layout)) cells[r * n + c] = k;
  return { n, players, cells, turn: 1, moveNo: 0, passes: 0, over: false, history: [] };
}

export const clone = (g) => ({ ...g, cells: g.cells.slice(), history: g.history.slice() });

/** 場所の名前（"E5" = 左から 5 列目・上から 5 行目）。列は A から、行は 1 から。 */
export const posName = (n, idx) => String.fromCharCode(65 + (idx % n)) + (Math.floor(idx / n) + 1);

/** "E5"・"e5"・"E 5" → 場所の番号。盤の外・形がちがえば -1。 */
export function parsePos(n, s) {
  const m = String(s ?? "").trim().toUpperCase().replace(/\s+/g, "").match(/^([A-Z])(\d{1,2})$/);
  if (!m) return -1;
  const c = m[1].charCodeAt(0) - 65, r = Number(m[2]) - 1;
  return c >= 0 && c < n && r >= 0 && r < n ? r * n + c : -1;
}

/** そこに color が置いたら、ひっくり返る石の場所の並び（置けなければ空）。 */
export function flipsAt(g, color, idx) {
  const { n, cells } = g;
  if (cells[idx] !== 0) return [];
  const r0 = Math.floor(idx / n), c0 = idx % n;
  const out = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < n && c >= 0 && c < n) {
      const v = cells[r * n + c];
      if (v === 0) break;
      if (v === color) {
        if (line.length) out.push(...line);
        break;
      }
      line.push(r * n + c);
      r += dr;
      c += dc;
    }
  }
  return out;
}

/** color が置ける所の並び [{idx, flips: [場所…]}]。場所の番号の小さい順。 */
export function legalMoves(g, color) {
  const out = [];
  for (let i = 0; i < g.cells.length; i++) {
    if (g.cells[i] !== 0) continue;
    const f = flipsAt(g, color, i);
    if (f.length) out.push({ idx: i, flips: f });
  }
  return out;
}

export const canMove = (g, color) => {
  for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === 0 && flipsAt(g, color, i).length) return true;
  return false;
};

/** 色ごとの石の数 [0, きいろ, あお, …]（0 番は空き）。 */
export function counts(g) {
  const out = new Array(g.players + 1).fill(0);
  for (const v of g.cells) out[v]++;
  return out;
}

const nextColor = (g, k) => (k % g.players) + 1;

/**
 * いまの番の色が idx に置く。ひっくり返った石と、その前の色を返す。そのあと、番を次の「置ける人」へ進める
 * （置けない人はパス。passed に入る）。だれも置けなければ over。置けない所なら null（盤は変えない）。
 */
export function play(g, idx) {
  if (g.over) return null;
  const color = g.turn;
  const flips = flipsAt(g, color, idx);
  if (!flips.length) return null;
  const from = {};
  for (const f of flips) from[g.cells[f]] = (from[g.cells[f]] || 0) + 1;
  g.cells[idx] = color;
  for (const f of flips) g.cells[f] = color;
  g.moveNo++;
  const rec = { no: g.moveNo, color, idx, flips, from };
  g.history.push(rec);
  const adv = advance(g);
  rec.passed = adv.passed; // 記録にも残す（AI の「前の自分の番から」の一覧で使う）
  if (g.over) rec.over = true;
  return { ...rec, passed: adv.passed, over: g.over };
}

/** 番を次へ。置けない人は飛ばす（passed に色を入れる）。全員置けなければ over にする。 */
export function advance(g) {
  const passed = [];
  let k = g.turn;
  for (let i = 0; i < g.players; i++) {
    k = nextColor(g, k);
    if (canMove(g, k)) {
      g.turn = k;
      return { passed };
    }
    passed.push(k);
  }
  g.over = true;
  return { passed };
}

/** はじめの番の人が置けないとき（ふつうは起きない）に使う。置けなければ advance と同じ。 */
export function ensureTurn(g) {
  if (g.over || canMove(g, g.turn)) return { passed: [] };
  const first = g.turn;
  const r = advance(g);
  return { passed: [first, ...r.passed.filter((k) => k !== first)] };
}

/** 順位 [{color, stones, rank}]。石の多い順。同じ数は同じ順位。 */
export function ranking(g) {
  const c = counts(g);
  const list = [];
  for (let k = 1; k <= g.players; k++) list.push({ color: k, stones: c[k] });
  list.sort((a, b) => b.stones - a.stones || a.color - b.color);
  let rank = 0, prev = -1;
  list.forEach((x, i) => {
    if (x.stones !== prev) rank = i + 1;
    prev = x.stones;
    x.rank = rank;
  });
  return list;
}

// ---- 場所の種類（AI に渡す・CPU が使う） ----

export const isCorner = (n, idx) => {
  const r = Math.floor(idx / n), c = idx % n;
  return (r === 0 || r === n - 1) && (c === 0 || c === n - 1);
};
export const isEdge = (n, idx) => {
  const r = Math.floor(idx / n), c = idx % n;
  return r === 0 || r === n - 1 || c === 0 || c === n - 1;
};
/** かどの となり（ななめ・たて・よこ）で、そのかどがまだ空いている所。置くと、かどを取られやすい。 */
export function nearOpenCorner(g, idx) {
  const n = g.n, r = Math.floor(idx / n), c = idx % n;
  for (const [cr, cc] of [[0, 0], [0, n - 1], [n - 1, 0], [n - 1, n - 1]]) {
    if (Math.abs(cr - r) <= 1 && Math.abs(cc - c) <= 1 && !(cr === r && cc === c) && g.cells[cr * n + cc] === 0) return true;
  }
  return false;
}
/** 場所の種類の名前: かど / かどのそば / へり / なか */
export function spotOf(g, idx) {
  if (isCorner(g.n, idx)) return "かど";
  if (nearOpenCorner(g, idx)) return "かどのそば";
  if (isEdge(g.n, idx)) return "へり";
  return "なか";
}

/** 盤を、AI が読む文字の図にする。上に列の文字、左に行の数。空きは「.」。 */
export function boardText(g) {
  const n = g.n;
  const head = "   " + Array.from({ length: n }, (_, c) => String.fromCharCode(65 + c)).join(" ");
  const rows = [head];
  for (let r = 0; r < n; r++) {
    let s = String(r + 1).padStart(2, " ") + " ";
    for (let c = 0; c < n; c++) {
      const v = g.cells[r * n + c];
      s += (v ? colorOf(v).letter : ".") + (c < n - 1 ? " " : "");
    }
    rows.push(s);
  }
  return rows;
}

/** 自分の色と、ほかの色が、置いたあとに「かど」を新しく取れるようになるか（置いた手が、かどをゆずるか）。 */
export function givesCorner(g, color, idx) {
  const n = g.n;
  const corners = [0, n - 1, n * (n - 1), n * n - 1].filter((i) => g.cells[i] === 0);
  if (!corners.length) return false;
  const before = new Set();
  for (let k = 1; k <= g.players; k++) if (k !== color) for (const ci of corners) if (flipsAt(g, k, ci).length) before.add(k * 1000 + ci);
  const h = clone(g);
  const f = flipsAt(h, color, idx);
  h.cells[idx] = color;
  for (const x of f) h.cells[x] = color;
  for (let k = 1; k <= g.players; k++) if (k !== color) for (const ci of corners) if (h.cells[ci] === 0 && flipsAt(h, k, ci).length && !before.has(k * 1000 + ci)) return true;
  return false;
}
