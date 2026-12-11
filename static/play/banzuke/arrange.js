// 札を段に並べる部品（1 人で遊ぶときも、ルームでも、同じ物を使う）。
// 札を押してから段を押す・札を引っぱる・キーボード（S A B C D）の 3 通りで置ける。

import { TIERS, isComplete } from "./rules/tiers.js";
import { makeCard, buildRows, flip } from "./card.js";

/**
 * opt: topic（items を持つ）・board・tray・trayCards・trayCount（残りの数を出す所）・caption（表の上の帯の文）
 *      place / order（はじめの置き方）・sfx・onChange()・onSelect(id か null)・onTap(id)（動かせない間に札を押したとき）
 */
export function createArranger({ topic, board, tray, trayCards, trayCount, caption, place = {}, order = [], sfx, onChange, onSelect, onTap }) {
  const state = { place: { ...place }, order: [...order] };
  const cards = new Map();
  let selected = null, locked = false, dead = false;
  const slots = buildRows(board, caption ? { left: caption } : null);
  const itemOf = (id) => topic.items.find((it) => it.id === id);

  for (const row of board.querySelectorAll(".row")) row.onclick = () => !locked && selected && put(selected, row.dataset.tier);
  tray.onclick = () => !locked && selected && state.place[selected] && put(selected, null);
  trayCards.textContent = "";
  topic.items.forEach((it, index) => {
    const c = makeCard(it, { index });
    c.tabIndex = 0;
    c.setAttribute("role", "button");
    c.addEventListener("pointerdown", (e) => onDown(e, it.id));
    c.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), tap(it.id)));
    cards.set(it.id, c);
    (state.place[it.id] ? slots[state.place[it.id]] : trayCards).append(c);
  });
  refresh();

  function refresh() {
    const n = topic.items.length, placed = Object.keys(state.place).length;
    if (trayCount) trayCount.textContent = `のこり ${n - placed}`;
    tray.classList.toggle("empty", placed === n);
  }
  function select(id) {
    selected = id;
    for (const [k, c] of cards) c.classList.toggle("sel", k === id);
    board.classList.toggle("pick", !!id);
    onSelect?.(id);
  }
  function put(id, tier) {
    const card = cards.get(id);
    const dest = tier ? slots[tier] : trayCards;
    if (card.parentNode === dest) return;
    const had = document.activeElement === card; // キーボードで置いたときは、札にいた印（フォーカス）を残す
    flip(card, () => dest.append(card), { duration: 280 });
    if (had) card.focus({ preventScroll: true });
    state.order = state.order.filter((x) => x !== id);
    if (tier) {
      state.place[id] = tier;
      state.order.push(id);
      sfx?.place();
    } else {
      delete state.place[id];
      sfx?.back();
    }
    select(null);
    refresh();
    onChange?.();
  }
  function tap(id) {
    if (locked) return onTap?.(id);
    sfx?.pick();
    select(selected === id ? null : id);
  }

  function onDown(e, id) {
    if (dead || (e.button != null && e.button > 0)) return;
    if (locked) return tap(id);
    const card = cards.get(id);
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    let ghost = null, over = null, raf = 0, py = sy;
    try {
      card.setPointerCapture(e.pointerId);
    } catch {}
    const target = (x, y) => {
      const t = document.elementFromPoint(x, y)?.closest(".row, .tray");
      return t && (t === tray || board.contains(t)) ? t : null;
    };
    const edge = () => {
      // 画面の上下のはしに来たら、ページを少しずつ送る（スマホで、上の段が画面の外にあるとき）
      if (py < 70) window.scrollBy(0, -10);
      else if (py > window.innerHeight - 70) window.scrollBy(0, 10);
      raf = requestAnimationFrame(edge);
    };
    // 動き・はなした知らせは window で聞く（ポインターの取りこみが効かない端末でも、札が指に付いてくるように）
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      py = ev.clientY;
      if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
        const r = card.getBoundingClientRect();
        ghost = card.cloneNode(true);
        ghost.classList.add("ghost");
        ghost.classList.remove("sel");
        ghost.style.width = r.width + "px";
        ghost.style.height = r.height + "px";
        document.body.append(ghost);
        card.classList.add("lift");
        select(null);
        raf = requestAnimationFrame(edge);
      }
      if (ghost) {
        ghost.style.left = ev.clientX - ghost.offsetWidth / 2 + "px";
        ghost.style.top = ev.clientY - ghost.offsetHeight * 0.7 + "px";
        const t = target(ev.clientX, ev.clientY);
        if (t !== over) {
          over?.classList.remove("over");
          over = t;
          over?.classList.add("over");
        }
      }
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      cancelAnimationFrame(raf);
      over?.classList.remove("over");
      card.classList.remove("lift");
      if (ghost) {
        ghost.remove();
        const t = ev.type === "pointerup" && !locked ? target(ev.clientX, ev.clientY) : null;
        if (t) put(id, t === tray ? null : t.dataset.tier);
      } else if (ev.type === "pointerup") tap(id);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  // キーボード: 札をえらんでから S・A・B・C・D で置く。Esc でやめる。Backspace で下にもどす
  const onKey = (e) => {
    if (locked || !selected || e.target?.tagName === "INPUT") return;
    const k = e.key.toUpperCase();
    if (TIERS.includes(k)) put(selected, k);
    else if (e.key === "Escape") select(null);
    else if (e.key === "Backspace" && state.place[selected]) put(selected, null);
  };
  document.addEventListener("keydown", onKey);

  return {
    cards,
    slots,
    itemOf,
    get place() {
      return state.place;
    },
    get order() {
      return state.order;
    },
    get selected() {
      return selected;
    },
    isComplete: () => isComplete(topic, state.place),
    /** 動かせなくする・また動かせるようにする。 */
    setLocked(v) {
      locked = !!v;
      if (locked) select(null);
    },
    /** 全部、下の枠にもどす。 */
    reset() {
      for (const it of topic.items) trayCards.append(cards.get(it.id));
      state.place = {};
      state.order = [];
      select(null);
      refresh();
      onChange?.();
    },
    /** 置き方を入れかえる（前に作った番付・出し直しのとき）。 */
    load(p) {
      state.place = { ...p };
      state.order = topic.items.map((it) => it.id).filter((id) => p[id]);
      for (const it of topic.items) (p[it.id] ? slots[p[it.id]] : trayCards).append(cards.get(it.id));
      select(null);
      refresh();
    },
    /** ほかの人の番付を見せる（自分の置き方は変えない）。札が、その番付の段へ動く。 */
    show(p) {
      for (const t of TIERS)
        for (const it of topic.items) {
          if (p[it.id] !== t) continue;
          const card = cards.get(it.id);
          if (card.parentNode === slots[t]) slots[t].append(card);
          else flip(card, () => slots[t].append(card), { duration: 360 });
        }
    },
    destroy() {
      dead = true;
      document.removeEventListener("keydown", onKey);
    },
  };
}
