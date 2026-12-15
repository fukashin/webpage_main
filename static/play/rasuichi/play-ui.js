// 人が遊ぶ画面（1 人で遊ぶ・サーバーの卓に入る、の両方で使う）。
// 見せる物（model）を受けて描き、人が選んだ手を onPick(no, call) で返す。決まりの計算はしない（options は外から来る）。

import { COLOR_INFO, KIND_INFO, colorName, cardName } from "./rules/cards.js";
import { cardEl, effectHtml, makeChain } from "./card.js";

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const KIND_TAG = { ai: "AI", human: "人", cpu: "CPU" };

/**
 * root に画面を作る。
 * opts: { onPick(no, call), sound, labels: { me: "あなた" } }
 * 返り値: { update(model), fx(list), say(seat, text), note(text) }
 *   model: { seats:[{name, kind, count, hand?}], me, view:{top,color,dir,turn,again,deck,turnNo,maxTurns,phase,winner,rank}, options|null, waitText }
 */
export function createPlayUI(root, { onPick, sound } = {}) {
  root.innerHTML = `
    <div class="opps" aria-label="相手"></div>
    <div class="center">
      <div class="deckbox"><button class="deck" type="button" aria-label="山（1 枚ひく）"></button><span class="deckn"></span></div>
      <div class="pilebox"><div class="pile"></div></div>
      <div class="colorbox"><span class="cdot"></span><span class="cname"></span><span class="dir" title="まわる向き"></span></div>
      <div class="banner" aria-live="polite"></div>
    </div>
    <p class="status" aria-live="polite"></p>
    <ol class="evlog"></ol>
    <div class="mine">
      <div class="myband" hidden>ラスイチ！ あと 1 まい</div>
      <div class="minehead"><span class="mylabel">あなたの手札</span><span class="turnno"></span></div>
      <div class="hand" role="list"></div>
      <div class="actions">
        <button class="call" type="button" aria-pressed="false">ラスイチ！</button>
        <button class="draw" type="button">1 枚ひく</button>
      </div>
    </div>
    <div class="chooser" hidden></div>`;
  const el = {
    opps: $(".opps", root), deck: $(".deck", root), deckn: $(".deckn", root), pile: $(".pile", root), cdot: $(".cdot", root), cname: $(".cname", root), dir: $(".dir", root),
    banner: $(".banner", root), status: $(".status", root), log: $(".evlog", root), hand: $(".hand", root), call: $(".call", root), draw: $(".draw", root), chooser: $(".chooser", root), turnno: $(".turnno", root),
  };
  el.deck.appendChild(cardEl(null, { back: true, size: "m" }));
  let model = null;
  let called = false;
  let lastTop = null;
  let counts = null; // 前に描いたときの、席ごとの枚数（1 枚になった瞬間・1 枚でなくなった瞬間を見つける）
  const chain = makeChain(); // れんぞく（てん → てん → せん など）

  el.call.onclick = () => {
    called = !called;
    el.call.setAttribute("aria-pressed", String(called));
    if (called) sound?.("call");
  };
  const pickDraw = () => {
    const o = model?.options?.find((x) => x.draw);
    if (o) finish(o.no);
  };
  el.draw.onclick = pickDraw;
  el.deck.onclick = pickDraw;

  function finish(no) {
    const c = called;
    called = false;
    el.call.setAttribute("aria-pressed", "false");
    closeChooser();
    model = { ...model, options: null };
    render();
    onPick?.(no, c);
  }
  function closeChooser() {
    el.chooser.hidden = true;
    el.chooser.innerHTML = "";
  }

  /** 札を押したとき。その札の手が 1 つならすぐ出す。いろかえ（色）・せん（わたす札）は、えらぶ窓を出す。 */
  function onCard(card) {
    const list = (model?.options || []).filter((o) => o.play === card.id);
    if (!list.length) {
      sound?.("no");
      const node = el.hand.querySelector(`[data-id="${card.id}"]`);
      node?.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 220 });
      note(`${cardName(card)} は、いまは出せない（場は ${colorName(model.view.color)}・${cardName(model.view.top)}）`);
      return;
    }
    if (list.length === 1) return finish(list[0].no);
    const hand = model.seats[model.me].hand;
    el.chooser.hidden = false;
    if (card.kind === "wild") {
      el.chooser.innerHTML = `<p>つぎの色を えらぶ</p><div class="row">${list.map((o) => `<button type="button" class="cbtn c-${o.color}" data-no="${o.no}"><b>${COLOR_INFO[o.color].mark}</b>${COLOR_INFO[o.color].name}</button>`).join("")}</div><button type="button" class="cancel">やめる</button>`;
    } else {
      el.chooser.innerHTML = `<p>${esc(model.seats[nextOf(model)].name)}に わたす札を えらぶ</p><div class="row cards"></div><button type="button" class="cancel">やめる</button>`;
      const row = $(".row", el.chooser);
      for (const o of list) {
        const g = hand.find((c) => c.id === o.give);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "gbtn";
        b.dataset.no = o.no;
        b.appendChild(cardEl(g, { size: "m" }));
        row.appendChild(b);
      }
    }
    el.chooser.querySelectorAll("[data-no]").forEach((b) => (b.onclick = () => finish(Number(b.dataset.no))));
    $(".cancel", el.chooser).onclick = closeChooser;
    el.chooser.querySelector("button")?.focus();
  }

  const nextOf = (m) => {
    const n = m.seats.length;
    return (((m.me + m.view.dir) % n) + n) % n;
  };

  function render() {
    if (!model || !model.view) return;
    const { seats, me, view } = model;
    const n = seats.length;
    // 相手（自分のつぎから、席の順）
    el.opps.innerHTML = "";
    for (let k = 1; k < n; k++) {
      const i = (me + k) % n;
      const s = seats[i];
      const d = document.createElement("div");
      d.className = "opp" + (view.turn === i && view.phase === "play" ? " turn" : "") + (s.count === 1 ? " last" : "") + (view.winner === i ? " win" : "");
      d.dataset.seat = i;
      const fan = Math.min(s.count, 6);
      d.innerHTML = `${s.count === 1 && view.phase === "play" ? '<div class="oband">ラスイチ！</div>' : ""}<div class="oname"><span>${esc(s.name)}</span>${s.kind && s.kind !== "human" ? `<em class="tag">${KIND_TAG[s.kind]}</em>` : ""}</div><div class="fan"></div><div class="ocount"><b>${s.count}</b> 枚${s.count === 1 ? ' <span class="rasu">ラスイチ</span>' : ""}</div><div class="bubble" hidden></div>`;
      const fanEl = $(".fan", d);
      for (let c = 0; c < fan; c++) fanEl.appendChild(cardEl(null, { back: true, size: "s" }));
      el.opps.appendChild(d);
    }
    // 場
    el.deckn.textContent = `山 ${view.deck}`;
    const t = view.top;
    if (!lastTop || lastTop !== t.id + view.color) {
      el.pile.innerHTML = "";
      const c = cardEl(t, { size: "l", color: t.kind === "wild" ? view.color : null });
      if (lastTop) c.classList.add("land");
      el.pile.appendChild(c);
      lastTop = t.id + view.color;
    }
    el.cdot.className = "cdot c-" + view.color;
    el.cdot.textContent = COLOR_INFO[view.color].mark;
    el.cname.textContent = COLOR_INFO[view.color].name;
    el.dir.textContent = view.dir === 1 ? "↻" : "↺";
    el.dir.className = "dir " + (view.dir === 1 ? "cw" : "ccw");
    el.turnno.textContent = `${view.phase === "play" ? Math.min(view.turnNo + 1, view.maxTurns) : view.turnNo} / ${view.maxTurns} 番`;
    // 手札
    const opts = model.options;
    const myTurn = !!opts && view.phase === "play";
    const playable = new Set((opts || []).filter((o) => o.play).map((o) => o.play));
    el.hand.innerHTML = "";
    for (const c of seats[me].hand || []) {
      const node = cardEl(c, { size: "m", on: myTurn && playable.has(c.id), off: myTurn && !playable.has(c.id) });
      node.setAttribute("role", "listitem");
      node.tabIndex = myTurn ? 0 : -1;
      node.onclick = () => myTurn && onCard(c);
      node.onkeydown = (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), myTurn && onCard(c));
      el.hand.appendChild(node);
    }
    root.classList.toggle("myturn", myTurn);
    // ラスイチ: 残り 1 枚の間は帯を出したまま。なった瞬間に短い音
    const mine = root.querySelector(".mine");
    const meLast = view.phase === "play" && seats[me].count === 1;
    mine.classList.toggle("last", meLast);
    root.querySelector(".myband").hidden = !meLast;
    const now = seats.map((s) => s.count);
    if (counts && view.phase === "play" && counts.length === now.length) {
      // ラスイチでなくなった（+2・言いわすれ など）: 帯が はがれて落ちる
      now.forEach((c, i) => {
        if (counts[i] !== 1 || c <= 1) return;
        if (i === me) {
          const b = root.querySelector(".myband");
          const p = b.cloneNode(true);
          p.hidden = false;
          p.classList.add("peel");
          b.after(p);
          setTimeout(() => p.remove(), 900);
        } else {
          const o = el.opps.querySelector(`[data-seat="${i}"]`);
          if (!o) return;
          const p = document.createElement("div");
          p.className = "oband peel";
          p.textContent = "ラスイチ！";
          o.appendChild(p);
        }
      });
      const hit = now.map((c, i) => c === 1 && counts[i] !== 1 && counts[i] != null);
      if (hit.some(Boolean)) {
        setTimeout(() => sound?.("last"), 140);
        hit.forEach((h, i) => {
          if (!h) return;
          const node = i === me ? mine : el.opps.querySelector(`[data-seat="${i}"]`);
          if (!node) return;
          node.classList.remove("lastpop");
          void node.offsetWidth;
          node.classList.add("lastpop");
          node.addEventListener("animationend", () => node.classList.remove("lastpop"), { once: true });
        });
      }
    }
    counts = view.phase === "play" ? now : null;
    const canDraw = myTurn && opts.some((o) => o.draw);
    el.draw.disabled = !canDraw;
    el.deck.disabled = !canDraw;
    el.deck.classList.toggle("on", canDraw);
    const needCall = myTurn && opts.some((o) => o.left === 1 && !o.draw);
    el.call.hidden = !needCall && !called;
    el.call.classList.toggle("pulse", needCall && !called);
    // ことば
    if (view.phase !== "play") el.status.textContent = "";
    else if (myTurn) el.status.textContent = view.again ? "もう 1 回、あなたの番！" : canDraw ? "出せる札が無い。山から 1 枚ひこう" : needCall ? "あなたの番！ 残り 1 枚になるなら「ラスイチ！」を押してから出す" : "あなたの番！ 光っている札を出せる";
    else el.status.textContent = model.waitText || `${seats[view.turn].name}の番`;
  }

  function note(text) {
    el.status.textContent = text;
  }

  /** 起きたことを見せる（帯・ログ・吹き出し）。list は { type, text, seat, target } の並び。 */
  function fx(list) {
    for (const f of list) {
      const ch = chain.feed(f);
      if (ch) {
        const name = (c) => (c.kind === "num" ? String(c.n) : c.kind === "wild" ? "いろかえ" : KIND_INFO[c.kind].name);
        banner(null, `${ch.cards.map(name).join(" → ")}　${ch.cards.length} れんぞく！`, "chain");
      }
      if (f.type === "play" && f.auto) banner(null, "ひいて、そのまま出せた！", "auto");
      if (!f.text) continue;
      const li = document.createElement("li");
      li.textContent = f.text;
      el.log.prepend(li);
      while (el.log.children.length > 4) el.log.lastChild.remove();
      const big = { skip: "とばされた！", draw2: "+2！", rev: "ぎゃく！", again: "てん！ もう 1 回", color: "いろかえ！", give: "せん！ わたす", forgot: "言いわすれ！", call: "ラスイチ！", win: "あがり！", timeup: "番の上限！" }[f.type];
      if (big) {
        const pic = effectHtml(f.type, { to: f.type === "give" && model ? (f.to === model.me ? "あなた" : model.seats[f.to]?.name) : null });
        banner(pic, f.type === "color" ? `いろかえ → ${colorName(model?.view?.color)}` : big, f.type);
        const who = f.type === "skip" || f.type === "draw2" ? f.target : f.type === "give" ? f.to : f.seat;
        const o = el.opps.querySelector(`[data-seat="${who}"]`);
        if (o) {
          o.classList.remove("hit");
          void o.offsetWidth;
          o.classList.add("hit");
        }
      }
    }
  }

  // 1 手で帯が 2 つ以上出るとき（せん → ラスイチ など）は、順に見せる
  const bq = [];
  let bOn = false;
  function banner(html, text, type) {
    bq.push({ html, text, type });
    if (bq.length > 3) bq.shift(); // たまりすぎたら古い帯を捨てる
    if (!bOn) nextBanner();
  }
  function nextBanner() {
    const it = bq.shift();
    if (!it) {
      bOn = false;
      el.banner.className = "banner";
      return;
    }
    bOn = true;
    if (it.html) el.banner.innerHTML = it.html;
    else el.banner.textContent = it.text;
    el.banner.className = "banner";
    void el.banner.offsetWidth;
    el.banner.className = "banner show t-" + it.type;
    clearTimeout(el.banner._t);
    el.banner._t = setTimeout(nextBanner, bq.length ? 900 : 1500);
  }

  /** 相手の吹き出し。 */
  function say(seat, text) {
    const b = el.opps.querySelector(`[data-seat="${seat}"] .bubble`);
    if (!b) return;
    b.textContent = text;
    b.hidden = !text;
    clearTimeout(b._t);
    b._t = setTimeout(() => (b.hidden = true), 3500);
  }

  return {
    update(m) {
      if (!m || m.options !== model?.options) closeChooser();
      model = m;
      render();
    },
    fx,
    say,
    note,
  };
}
