// 見る用の画面（?watch=1）。配信の枠（幅÷高さ = 1.42）に入れる表示。操作は無く、何も送らない。
// 手元のサーバー（8795）の部屋につないで、AI（ドットちゃん）が札を 1 つずつ置く様子と、理由を出す。
//   ?watch=1&names=0 … 札の名前・題・右の列を出さない（サムネの絵を撮るとき用）
//   ?watch=1&safeR=10&safeB=14 … 右と下に取る空き（枠の幅・高さに対する %）。配信で、右のドットちゃんと下の字幕に隠れない所だけを使う。
//                                書かなければ 右 10%・下 14%（配信調整が、配信の画面に重ねて確かめた値）。0 にすると、枠いっぱいに使う

import { TIERS } from "./rules/tiers.js";
import { isLocalHost } from "./rules/host.js";
import { el, makeCard, buildRows, flip, FACE_SVG, tierColor } from "./card.js";

const W = 1420, H = 1000;

export function startWatch(qs) {
  document.getElementById("watch").hidden = false;
  if (qs.get("names") === "0") document.documentElement.classList.add("nonames");
  const stage = document.getElementById("stage");
  // 右と下の空き（%）を、台の大きさ（1420×1000）の長さに直して渡す。大きすぎる値は、札が入らなくなるので止める
  const pct = (k, max) => (qs.get(k) != null && qs.get(k) !== "" && Number.isFinite(Number(qs.get(k))) ? Math.max(0, Math.min(max, Number(qs.get(k)))) : null);
  const safeR = pct("safeR", 20), safeB = pct("safeB", 25);
  if (safeR != null) stage.style.setProperty("--sr", Math.max(28, (W * safeR) / 100) + "px");
  if (safeB != null) stage.style.setProperty("--sb", Math.max(18, (H * safeB) / 100) + "px");

  // ---- 台を組む ----
  const head = el("div", "whead");
  const topicName = el("div", "topic-name");
  const prac = el("div", "prac", "れんしゅう");
  const prog = el("div", "prog", "");
  head.append(el("div", "game", "かってに番付"), topicName, prac, prog);
  const board = el("div", "board");
  let slots = buildRows(board);
  const side = el("div", "side");
  const who = el("div", "who");
  const face = el("div", "face");
  face.innerHTML = FACE_SVG;
  const whoName = el("div", "nm", "ドットちゃん"), whoState = el("div", "state", "");
  const whoText = el("div");
  whoText.append(whoName, whoState);
  who.append(face, whoText);
  const bubble = el("div", "wbubble quiet");
  const timer = el("div", "timer");
  const bar = el("i");
  timer.append(bar);
  const lastBox = el("div", "wlast");
  side.append(who, bubble, timer, lastBox);
  const tray = el("div", "wtray");
  const trayCap = el("div", "tcap", "まだ置いていない物");
  const trayCards = el("div", "cards");
  tray.append(trayCap, trayCards);
  const wait = el("div", "wwait");
  stage.append(head, board, side, tray, wait);

  const fit = () => {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    stage.style.transform = `scale(${s})`;
  };
  window.addEventListener("resize", fit);
  fit();

  // ---- 部屋の様子を映す ----
  let key = null; // いま出しているお題（回の番号つき）
  let cards = new Map(), placed = new Set(), items = new Map();
  let lastTimerKey = null;

  const setBubble = (headParts, text, quiet) => {
    bubble.className = "wbubble" + (quiet ? " quiet" : "");
    bubble.textContent = "";
    if (headParts) {
      const h = el("div", "head");
      for (const p of headParts) h.append(p);
      bubble.append(h);
    }
    bubble.append(el("div", null, text));
  };
  const tw = (t) => {
    const c = el("span", "tw", t);
    c.style.background = tierColor(t);
    return c;
  };
  const squeeze = () => {
    for (const t of TIERS) {
      const n = slots[t].children.length, row = slots[t].parentNode;
      row.classList.toggle("squeeze", n > 6 && n <= 8);
      row.classList.toggle("squeeze2", n > 8);
    }
  };

  function rebuild(m) {
    key = `${m.n}:${m.topic.id}`;
    slots = buildRows(board);
    trayCards.textContent = "";
    cards = new Map();
    placed = new Set();
    items = new Map(m.topic.items.map((it) => [it.id, it]));
    for (const it of m.topic.items) {
      const c = makeCard(it, { no: it.no, index: it.no - 1 });
      cards.set(it.id, c);
      trayCards.append(c);
    }
    topicName.textContent = "";
    topicName.append(el("span", "ico", m.topic.icon), m.topic.title);
  }

  function apply(m, first) {
    wait.hidden = !!(m.topic && m.ai);
    if (!wait.hidden) {
      wait.textContent = "";
      const f = el("div", "face");
      f.style.cssText = "width:120px;height:120px";
      f.innerHTML = FACE_SVG;
      wait.append(f, el("div", null, m.topic ? "ドットちゃんが もどるのを 待っています" : "ドットちゃんを 待っています"));
    }
    prac.hidden = !m.practice;
    if (!m.topic) return;
    if (key !== `${m.n}:${m.topic.id}`) rebuild(m);
    whoName.textContent = m.ai?.name || "ドットちゃん";
    // 置かれた札を動かす
    for (const id of m.order) {
      if (placed.has(id)) continue;
      placed.add(id);
      const c = cards.get(id), slot = slots[m.place[id]];
      if (!c || !slot) continue;
      c.classList.toggle("sub", (m.subs || []).includes(id));
      if (first) slot.append(c);
      else {
        flip(c, () => (slot.append(c), squeeze()), { duration: 760 });
        const row = slot.parentNode;
        row.classList.remove("flash");
        void row.offsetWidth;
        row.classList.add("flash");
      }
    }
    squeeze();
    const total = m.topic.items.length, n = m.order.length;
    prog.textContent = `${n} / ${total}`;
    const done = m.phase === "done";
    tray.classList.toggle("done", done);
    trayCap.hidden = done;
    trayCards.hidden = done;
    let banner = tray.querySelector(".banner");
    if (done && !banner) tray.append((banner = el("div", "banner", "番付、できあがり！")));
    if (!done && banner) banner.remove();

    // 吹き出し
    const L = m.last && items.get(m.last.id);
    if (m.phase === "intro") setBubble([el("span", null, "お題")], `「${m.topic.title}」を 番付するよ！`);
    else if (m.phase === "think") setBubble(null, n ? "つぎは どれを どこに 置こうかな…" : "さいしょは どれに しようかな…", true);
    else if (m.phase === "speak") setBubble(m.saying?.item ? [el("span", null, `${m.saying.item.no}番「${m.saying.item.name}」は…`)] : null, m.saying?.text || "…");
    else if ((m.phase === "move" || m.phase === "rest") && L)
      setBubble([el("span", null, `${m.last.no}番「${L.name}」`), tw(m.last.tier)], m.last.sub ? `（時間切れ。ゲームが まんなかの ${m.last.tier} に置いた）` : m.last.why || "…", m.last.sub);
    else if (m.phase === "wrap") setBubble(null, "できた表を ながめて、まとめを 考え中…", true);
    else if (done) setBubble([el("span", null, "まとめ")], m.wrap || "番付、できあがり！");
    if (m.chat?.text && (m.phase === "think" || m.phase === "wrap")) setBubble([el("span", null, "おしゃべり")], m.chat.text);
    whoState.textContent = { intro: "お題を 見ている", think: "考え中", speak: "話している", move: "置いた", rest: "置いた", wrap: "まとめ中", done: "できあがり", wait: "" }[m.phase] || "";

    // 考える時間の帯
    const thinking = (m.phase === "think" || m.phase === "wrap") && m.left_ms > 0 && m.ask_ms > 0;
    const tk = thinking ? `${m.q}` : null;
    if (tk !== lastTimerKey) {
      lastTimerKey = tk;
      bar.style.transition = "none";
      bar.style.width = thinking ? `${(100 * m.left_ms) / m.ask_ms}%` : "0";
      if (thinking) {
        void bar.offsetWidth;
        bar.style.transition = `width ${m.left_ms}ms linear`;
        bar.style.width = "0";
      }
    }
    timer.style.visibility = thinking ? "visible" : "hidden";

    // これまでの理由（新しい順に 3 つ。いま吹き出しに出ている物はのぞく）
    lastBox.textContent = "";
    const showing = m.phase === "move" || m.phase === "rest" ? m.last?.id : null;
    const hist = [...m.order].reverse().filter((id) => id !== showing).slice(0, 3);
    if (!hist.length) lastBox.append(el("div", null, "置いた理由が、ここに たまっていくよ"));
    for (const id of hist) {
      const it = items.get(id), row = el("div");
      const b = el("b", null, `${m.place[id]} `);
      b.style.color = tierColor(m.place[id]);
      row.append(b, `${it.name}：${m.why?.[id] || "（ゲームが置いた）"}`);
      lastBox.append(row);
    }
  }

  // ---- つなぐ ----
  if (!isLocalHost(location.hostname)) {
    wait.hidden = false;
    wait.textContent = "見る用の画面は、配信する PC の中でだけ 動きます";
    return;
  }
  let first = true;
  const connect = () => {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?watch=1`);
    first = true;
    ws.onmessage = (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.t !== "room") return;
      apply(m, first);
      first = false;
      window.__room = m; // 撮影の道具が、進み具合を見るのに使う
    };
    ws.onclose = () => {
      wait.hidden = false;
      wait.textContent = "サーバーを 待っています…";
      key = null;
      setTimeout(connect, 2000);
    };
  };
  connect();
}
