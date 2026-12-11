// 札と表の部品（人が遊ぶ画面と、見る用の画面の両方で使う）。

import { TIERS } from "./rules/tiers.js";

export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/** ドットちゃんの顔（仮の絵。形と色だけでコードで描いた物。あとで本物の絵に差し替える）。 */
export const FACE_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="9" r="6" fill="#d9482b" stroke="#3a2a1c" stroke-width="2.5"/><rect x="6" y="13" width="52" height="46" rx="19" fill="#ffe3cf" stroke="#3a2a1c" stroke-width="3"/><circle cx="23" cy="35" r="4.2" fill="#3a2a1c"/><circle cx="41" cy="35" r="4.2" fill="#3a2a1c"/><circle cx="15" cy="43" r="4" fill="#f6a58d" opacity=".7"/><circle cx="49" cy="43" r="4" fill="#f6a58d" opacity=".7"/><path d="M26 45q6 5 12 0" fill="none" stroke="#3a2a1c" stroke-width="3" stroke-linecap="round"/></svg>`;

export function fillFaces(root = document) {
  for (const f of root.querySelectorAll("[data-face]")) f.innerHTML = FACE_SVG;
}

/** 文字だけの札の色（物の並び順で決まる。同じ物は、いつも同じ色）。 */
export const TILES = ["#ffe1d6", "#ffecc2", "#fff6b8", "#e2f3c4", "#cdeede", "#cfeaf7", "#d9defa", "#ecd9f7", "#fbd9ea", "#eee6da"];
/** 文字だけの札の、字の大きさ（札の幅に対する割合）。字数が多いほど小さくして、2 行に収める。 */
export function textK(name) {
  const n = [...name].length;
  return n <= 2 ? 0.36 : n === 3 ? 0.27 : n <= 5 ? 0.2 : n <= 8 ? 0.19 : 0.16;
}

/**
 * 物の札。item は {id, name} に、あれば emoji か mark・color。
 * 絵が無い物は、文字だけの札（色つき）になる。index は、お題の中の並び順（札の色に使う）。no があれば、左上に番号を出す。
 */
export function makeCard(item, { no, index = 0 } = {}) {
  const c = el("div", "card");
  c.dataset.id = item.id;
  const nm = el("div", "nm", item.name);
  if (item.emoji || item.mark) {
    const pic = el("div", "pic");
    if (item.emoji) pic.textContent = item.emoji;
    else {
      const mk = el("div", "mk", item.mark);
      mk.style.background = item.color;
      pic.append(mk);
    }
    if ([...item.name].length >= 5) nm.classList.add("long");
    c.append(pic, nm);
  } else {
    c.classList.add("txt");
    c.style.setProperty("--tile", TILES[index % TILES.length]);
    nm.style.setProperty("--k", String(textK(item.name)));
    c.append(nm);
  }
  if (no != null) c.append(el("div", "no", String(no)));
  c.setAttribute("aria-label", item.name);
  return c;
}

/** 段の行を 5 つ作って board に入れる。{S: slot の要素, …} を返す。 */
export function buildRows(board, caption) {
  board.textContent = "";
  if (caption) {
    const cap = el("div", "cap");
    cap.append(el("span", null, caption.left || ""), el("span", null, caption.right || ""));
    board.append(cap);
  }
  const slots = {};
  for (const t of TIERS) {
    const row = el("div", "row");
    row.dataset.tier = t;
    row.append(el("div", "lab", t));
    const slot = el("div", "slot");
    row.append(slot);
    board.append(row);
    slots[t] = slot;
  }
  return slots;
}

export const tierColor = (t) => getComputedStyle(document.documentElement).getPropertyValue("--" + t).trim() || "#888";

/** 要素を動かす前と後の場所の差を、すべるように見せる（FLIP）。mutate の中で、要素を新しい親に入れる。 */
export function flip(node, mutate, { duration = 420 } = {}) {
  const a = node.getBoundingClientRect();
  mutate();
  const b = node.getBoundingClientRect();
  const dx = a.left - b.left, dy = a.top - b.top, s = b.width ? a.width / b.width : 1;
  if (!node.animate || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return Promise.resolve();
  node.style.zIndex = "20";
  const an = node.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
      { transform: `translate(${dx * 0.1}px, ${dy * 0.1 - 14}px) scale(1.06)`, offset: 0.75 },
      { transform: "none" },
    ],
    { duration, easing: "cubic-bezier(.2,.7,.2,1)" },
  );
  return an.finished.catch(() => {}).then(() => (node.style.zIndex = ""));
}
