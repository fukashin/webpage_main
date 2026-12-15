// 盤の絵（人が遊ぶ画面・見る用の画面・人の席の画面で同じ物を使う）。HTML の升目と CSS だけで描く。外の絵は使わない。
// 石には、色ごとに白い印（点・線・ハート・葉っぱ）を入れる。色が見分けにくい人にも、印で分かるように。

import { COLORS } from "./rules/board.js";

export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/** 色の印（SVG の中身。20×20 の枠）。 */
export const MARKS = {
  dot: '<circle cx="10" cy="10" r="4.2"/>',
  line: '<rect x="3.5" y="8.2" width="13" height="3.6" rx="1.8"/>',
  heart: '<path d="M10 16.2 4.3 10.6C2.6 8.9 3 6 5.4 5.3c1.7-.5 3.3.3 4.6 1.9 1.3-1.6 2.9-2.4 4.6-1.9C17 6 17.4 8.9 15.7 10.6Z"/>',
  leaf: '<path d="M4.5 15.5C4 9 8 4.3 15.6 4.4 15.8 11.8 11.2 16 4.5 15.5Zm0 0 6.3-6.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
};
export const markSvg = (k) => `<svg viewBox="0 0 20 20" aria-hidden="true">${MARKS[COLORS[k - 1].mark]}</svg>`;

/** 石を 1 つ作る（升目の外でも使う: 名前の横の印など）。 */
export function stoneEl(k, cls = "") {
  const s = el("span", "stone c" + k + (cls ? " " + cls : ""));
  s.innerHTML = markSvg(k);
  return s;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 1 手の動き: 置いた石が落ちて（DROP_WAIT）、近い石から順に返る。遠い石ほどおくらせるが、おくれは全部で SPREAD_MAX まで。
// どんなに多く返しても、全部で ANIM_MAX（0.6 秒）に収める（1 回に 80 手ほど打つので、長いと間がのびる）。サーバーの flipMs と合わせる。
export const FLIP_STEP = 90; // 1 升はなれるごとの、おくれ（遠くまで返すときは、もっと短くする）
export const FLIP_MS = 300; // 1 個が返る動き
export const DROP_WAIT = 100;
export const SPREAD_MAX = 160;
export const ANIM_MAX = DROP_WAIT + SPREAD_MAX + FLIP_MS + 40; // 600
/** 返した数の札（「+6 まい！」）。 */
export const gainText = (n) => `+${n} まい！`;

/**
 * 盤を作る。host の中に、n×n の升目と、ふちの文字（A〜・1〜）を置く。
 * onPick(idx) を渡すと、置ける所（hints）を押したときに呼ぶ。
 */
export function createBoard(host, n, { coords = true, onPick = null, onHover = null } = {}) {
  host.innerHTML = "";
  host.classList.add("bwrap");
  host.style.setProperty("--n", n);
  const grid = el("div", "grid");
  grid.style.setProperty("--n", n);
  const cells = [];
  for (let i = 0; i < n * n; i++) {
    const c = el(onPick ? "button" : "div", (Math.floor(i / n) + (i % n)) % 2 ? "cell alt" : "cell");
    c.dataset.i = i;
    if (onPick) {
      c.type = "button";
      c.tabIndex = -1;
      c.setAttribute("aria-label", String.fromCharCode(65 + (i % n)) + (Math.floor(i / n) + 1));
      c.addEventListener("click", () => c.classList.contains("hint") && onPick(i));
      if (onHover) {
        c.addEventListener("pointerenter", () => c.classList.contains("hint") && onHover(i));
        c.addEventListener("pointerleave", () => onHover(-1));
      }
    }
    cells.push(c);
    grid.append(c);
  }
  // 星（目印の点）: 盤を 4 つに分ける所
  if (n >= 8) {
    const q = n % 2 === 0 ? [n / 2 - 2, n / 2 + 2] : [Math.floor(n / 2) - 2, Math.floor(n / 2) + 3];
    for (const r of q) for (const c of q) {
      const d = el("i", "star");
      d.style.left = `calc(${(c / n) * 100}% - 3px)`;
      d.style.top = `calc(${(r / n) * 100}% - 3px)`;
      grid.append(d);
    }
  }
  if (coords) {
    const top = el("div", "coords top"), left = el("div", "coords left");
    for (let c = 0; c < n; c++) top.append(el("span", null, String.fromCharCode(65 + c)));
    for (let r = 0; r < n; r++) left.append(el("span", null, String(r + 1)));
    host.append(top, left);
  } else host.classList.add("nocoords");
  host.append(grid);
  const fx = el("div", "bfx"); // 盤の上に出す大きい文字（ごっそり！ など）
  host.append(fx);

  let shown = new Array(n * n).fill(0);
  const paint = (i, k) => {
    const c = cells[i];
    c.innerHTML = "";
    if (k) c.append(stoneEl(k));
    shown[i] = k;
  };

  const api = {
    n,
    cells,
    grid,
    fx,
    /** 盤をそのまま描く（動きなし）。 */
    set(arr) {
      for (let i = 0; i < n * n; i++) if (shown[i] !== arr[i]) paint(i, arr[i]);
    },
    /** 置ける所の印。list は場所の番号の並び。k は置く色。 */
    hints(list, k = 0) {
      for (const c of cells) c.classList.remove("hint", "hk1", "hk2", "hk3", "hk4");
      for (const i of list || []) cells[i].classList.add("hint", "hk" + k);
    },
    /** 置いたら返る石を、うすく示す（人が置く前の、おためし）。 */
    preview(list) {
      for (const c of cells) c.classList.remove("pv");
      for (const i of list || []) cells[i].classList.add("pv");
    },
    /** 最後に置いた所の印。 */
    mark(idx) {
      for (const c of cells) c.classList.remove("last");
      if (idx >= 0) cells[idx].classList.add("last");
    },
    /** 1 手を動きつきで見せる。置いた石が落ちて、近い石から順に返り、置いた所に「+N まい！」（gain が false なら出さない）。終わるまで待てる（ANIM_MAX まで）。 */
    async play(idx, k, flips, gain = true) {
      api.mark(-1);
      api.select(-1);
      paint(idx, k);
      const st = cells[idx].firstChild;
      st.classList.add("drop");
      cells[idx].classList.add("last");
      const r0 = Math.floor(idx / n), c0 = idx % n;
      const dist = (f) => Math.max(Math.abs(Math.floor(f / n) - r0), Math.abs((f % n) - c0));
      const maxD = flips.reduce((a, f) => Math.max(a, dist(f)), 1);
      const step = maxD > 1 ? Math.min(FLIP_STEP, SPREAD_MAX / (maxD - 1)) : 0;
      for (const f of flips) {
        const s = cells[f].firstChild;
        if (!s) {
          paint(f, k);
          continue;
        }
        setTimeout(() => {
          s.classList.add("flip");
          setTimeout(() => {
            s.className = "stone c" + k + " flip glow";
            s.innerHTML = markSvg(k);
            shown[f] = k;
          }, FLIP_MS / 2);
          setTimeout(() => s.classList.remove("flip"), FLIP_MS);
          setTimeout(() => s.classList.remove("glow"), FLIP_MS + 700);
        }, DROP_WAIT + (dist(f) - 1) * step);
      }
      if (flips.length && gain) {
        const b = el("div", "gain", gainText(flips.length));
        b.style.left = `${((Math.min(Math.max(c0 + 0.5, 1.1), n - 1.1)) / n) * 100}%`; // はしの列でも、盤からはみ出さない
        b.style.top = `${(r0 / n) * 100}%`;
        b.style.setProperty("--gc", COLORS[k - 1].dark);
        fx.append(b);
        setTimeout(() => b.remove(), 1400);
      }
      await sleep(DROP_WAIT + (maxD - 1) * step + FLIP_MS + 40);
    },
    /** 「おくまえに みる」で えらんだ所: そこに わくを出し、返る石を光らせる（-1 で消す）。 */
    select(idx, flips = []) {
      for (const c of cells) c.classList.remove("sel");
      if (idx >= 0) cells[idx].classList.add("sel");
      api.preview(idx >= 0 ? flips : []);
    },
    /** 盤の上に大きい文字を出す（ごっそり！・全部ひっくり返された！・パス など）。 */
    shout(text, cls = "", ms = 1600) {
      const b = el("div", "shout " + cls, text);
      fx.append(b);
      setTimeout(() => b.remove(), ms);
    },
  };
  return api;
}
