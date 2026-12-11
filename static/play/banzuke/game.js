// 人が遊ぶ画面。
//   1 人で … お題をえらんで番付をつける → ドットちゃんの番付と一致度をくらべる（表のあるお題だけ）。絵にして保存できる。
//             サーバーにはつながない（静的なファイルだけで動く）。
//   みんなで … ルーム（合言葉）に入って、同じお題を並べて、いっせいに開く。手元のサーバーがあるときだけ、ボタンが出る。
// アドレスに ?topic=ramen と書くと、そのお題をすぐ始める。?room=1234 と書くと、その部屋に入る。
// 第 1 版にあった「当てて点を出す」遊びは、やめた（点が運に近かった）。git の印 v1-ateru に残してある。

import { compareTables, matchWord, hasTable, packBoard, unpackBoard, packPlace, unpackPlace } from "./rules/tiers.js";
import { recordMine, totals, topicRecord } from "./rules/record.js";
import { el, makeCard, buildRows, tierColor } from "./card.js";
import { createArranger } from "./arrange.js";
import { loadSave, keepSave, soundOn, setSound } from "./store.js";
import { sendScore } from "./score.js";
import { sfx, setOn } from "./sound.js";
import { drawTable } from "./draw.js";
import { hasRooms, connectRoom, savedRoom } from "./room.js";

const $ = (id) => document.getElementById(id);

export function startGame({ index, loadTopic, qs }) {
  const save = loadSave();
  const genreName = Object.fromEntries(index.genres.map((g) => [g.id, g.name]));
  let genre = "all", rGenre = "all";
  let cur = null; // いま並べているお題 { kind: "solo" か "room", topic, arr, phase, … }
  let room = null; // ルームにいる間 { conn, state }

  const home = $("home"), lobby = $("lobby"), play = $("play"), join = $("join"), shot = $("shot");
  const boardA = $("boardA"), boardB = $("boardB"), boards = $("boards");
  const tray = $("tray"), actions = $("actions"), result = $("result");
  const show = (name) => {
    home.hidden = name !== "home";
    lobby.hidden = name !== "lobby";
    play.hidden = name !== "play";
    window.scrollTo(0, 0);
  };

  // ---- 音 ----
  const sndBtn = $("sndBtn");
  const showSound = () => (sndBtn.textContent = soundOn() ? "音 あり" : "音 なし");
  setOn(soundOn());
  showSound();
  sndBtn.onclick = () => {
    setSound(!soundOn());
    setOn(soundOn());
    showSound();
    sfx.pick();
  };

  // ---- 吹き出し・小さな部品 ----
  function talk(...parts) {
    const b = $("talk");
    b.textContent = "";
    const box = el("div");
    for (const p of parts) box.append(p);
    b.append(box);
  }
  const chip = (t) => {
    const c = el("span", "tierword", t);
    c.style.background = tierColor(t);
    return c;
  };
  const dot = (color) => {
    const d = el("span", "dot");
    d.style.background = color;
    return d;
  };
  function button(label, cls, fn, { disabled = false, id } = {}) {
    const b = el("button", "btn " + cls, label);
    b.type = "button";
    b.disabled = disabled;
    if (id) b.id = id;
    b.onclick = fn;
    return b;
  }

  // ---- お題の一覧（はじめの画面と、ルームの待合で使う） ----
  function renderTabs(box, current, onPick) {
    box.textContent = "";
    for (const g of [{ id: "all", name: "すべて", icon: "" }, ...index.genres]) {
      const b = el("button", "tab" + (g.id === current ? " on" : ""));
      b.type = "button";
      b.dataset.genre = g.id;
      if (g.icon) b.append(el("span", "ico", g.icon));
      b.append(g.name);
      b.onclick = () => onPick(g.id);
      box.append(b);
    }
  }
  const rowsOf = (g) => index.topics.filter((t) => g === "all" || t.genre === g);
  function renderGrid(box, g, onPick) {
    box.textContent = "";
    for (const t of rowsOf(g)) {
      const b = el("button", "topic");
      b.type = "button";
      b.dataset.topic = t.id;
      const nm = el("div", "nm");
      if (t.icon) nm.append(el("span", "ico", t.icon));
      nm.append(t.title);
      const st = el("div", "st");
      st.append(`${t.n} 個`);
      if (g === "all") st.append(`・${genreName[t.genre] || ""}`);
      if (topicRecord(save, t.id).mine) st.append(el("span", "tag done", "✓ つけた"));
      if (t.table) st.append(el("span", "tag dc", "ドットちゃんも"));
      b.append(nm, st);
      b.onclick = () => onPick(t.id);
      box.append(b);
    }
  }
  /** おまかせ: まだつけていないお題を先に。 */
  function randomTopic(g) {
    const rows = rowsOf(g);
    const fresh = rows.filter((t) => !topicRecord(save, t.id).mine);
    const from = fresh.length ? fresh : rows;
    return from[Math.floor(Math.random() * from.length)]?.id;
  }

  function renderHome() {
    $("stN").textContent = totals(save).topics;
    $("stAll").textContent = index.topics.length;
    renderTabs($("tabs"), genre, (g) => ((genre = g), renderHome()));
    renderGrid($("topics"), genre, openSolo);
  }
  function showHome() {
    cur?.arr?.destroy();
    cur = null;
    renderHome();
    show("home");
  }
  $("rndBtn").onclick = () => openSolo(randomTopic(genre));

  // ---- 並べる画面（1 人でも、ルームでも） ----
  function startPlay(ctx) {
    cur?.arr?.destroy();
    cur = ctx;
    const { topic } = ctx;
    show("play");
    result.hidden = true;
    boardB.hidden = true;
    boards.classList.remove("two");
    play.classList.remove("locked");
    tray.hidden = false;
    $("rStrip").hidden = ctx.kind !== "room";
    $("backBtn").textContent = ctx.kind === "room" ? "◀ 部屋を出る" : "◀ お題";
    $("pIcon").textContent = topic.icon || "";
    $("pTitle").textContent = topic.title;
    $("pMode").textContent = ctx.kind === "room" ? `みんなで・${ctx.round} 回目` : genreName[topic.genre] || "";
    const old = ctx.kind === "room" ? unpackPlace(topic, ctx.mine) : unpackBoard(topic, topicRecord(save, topic.id).mine);
    ctx.phase = "arrange";
    ctx.arr = createArranger({
      topic, board: boardA, tray, trayCards: $("trayCards"), trayCount: $("trayN"), caption: "わたしの番付",
      place: old || {}, order: old ? topic.items.map((it) => it.id) : [], sfx,
      onChange: afterChange,
      onSelect: (id) => (id ? talk(`「${ctx.arr.itemOf(id).name}」を、どの段に置く？ 段を押してね。`) : hint()),
      onTap: showInfo,
    });
    hint();
    renderActions();
  }
  $("backBtn").onclick = () => (cur?.kind === "room" ? leaveRoom() : showHome());

  function hint() {
    if (!cur || cur.phase !== "arrange") return;
    const done = cur.arr.isComplete();
    if (cur.kind === "room") talk(done ? "できたら「できた！」を押して、みんなに出そう。" : `「${cur.topic.title}」を、あなたの好みで 並べてね。あとで みんなと くらべるよ。`);
    else if (done) talk(hasTable(cur.topic) ? "できた！ わたしの番付と、どのくらい 同じか 見てみる？" : "できた！ このお題は、わたしも これから 並べるね。絵にして のこせるよ。");
    else talk(`${cur.topic.lead ? cur.topic.lead + " " : ""}あなたの好みで、札を段に 並べてね。`);
  }

  function afterChange() {
    if (cur.kind === "solo" && cur.arr.isComplete()) keepMine();
    renderActions();
    if (!cur.arr.selected) hint();
  }
  /** つけた番付を、このブラウザに残す（「どの物をどの段に置いたか」の 1 つのデータ）。 */
  function keepMine() {
    const t = recordMine(save, cur.topic.id, packBoard(cur.topic, cur.arr.place, "mine"));
    keepSave(save);
    sendScore("topics", t.topics);
  }

  function renderActions() {
    actions.textContent = "";
    if (!cur) return;
    const done = cur.arr.isComplete(), any = Object.keys(cur.arr.place).length > 0;
    if (cur.kind === "solo" && cur.phase === "arrange") {
      actions.append(button("やりなおす", "small", () => (sfx.back(), cur.arr.reset()), { disabled: !any, id: "resetBtn" }), button("絵にして保存", "sub", () => saveImage(), { disabled: !done, id: "imgBtn" }));
      if (hasTable(cur.topic)) actions.append(button("ドットちゃんと くらべる", "main", startCompare, { disabled: !done, id: "goBtn" }));
    } else if (cur.kind === "room" && cur.phase === "arrange") {
      actions.append(button("やりなおす", "small", () => (sfx.back(), cur.arr.reset()), { disabled: !any, id: "resetBtn" }), button("できた！ みんなに出す", "room", submitRoom, { disabled: !done, id: "goBtn" }));
      revealButton();
    } else if (cur.kind === "room" && cur.phase === "wait") {
      actions.append(button("ならべなおす", "small", () => room.conn.send({ t: "edit" }), { id: "editBtn" }));
      revealButton();
    }
  }

  // ---- 1 人で: ドットちゃんと くらべる ----
  function startCompare() {
    const { topic, arr } = cur;
    if (!arr.isComplete() || !hasTable(topic)) return;
    cur.phase = "compare";
    arr.setLocked(true);
    play.classList.add("locked");
    tray.hidden = true;
    const hers = topic.dotchan.place;
    const cmp = compareTables(topic, arr.place, hers);
    boards.classList.add("two");
    boardB.hidden = false;
    const slotsB = buildRows(boardB, { left: "ドットちゃんの番付" });
    const cls = Object.fromEntries(cmp.rows.map((r) => [r.id, r.pts === 2 ? "same" : r.pts === 1 ? "near" : ""]));
    topic.items.forEach((it, index) => {
      const c = makeCard(it, { index });
      if (cls[it.id]) c.classList.add(cls[it.id]);
      c.onclick = () => showInfo(it.id);
      slotsB[hers[it.id]].append(c);
    });
    for (const [id, c] of arr.cards) if (cls[id]) c.classList.add(cls[id]);
    renderActions();
    result.textContent = "";
    const big = el("div", "big");
    big.append(String(cmp.pct), el("small", null, " %"));
    const btns = el("div", "btns");
    btns.append(button("絵にして保存", "sub", () => saveImage(), { id: "imgBtn" }), button("ほかのお題", "main", showHome, { id: "homeBtn" }), button("ならべなおす", "small", () => openSolo(topic.id), { id: "againBtn" }));
    result.append(
      el("div", "cap2", "ドットちゃんとの 一致度"), big, el("div", "grade", matchWord(cmp.pct)),
      el("div", "break", `同じ段 ${cmp.same}　1 段ちがい ${cmp.near}　はなれた ${cmp.far}`),
      el("div", "note", "緑のわくが 同じ段、点線が 1 段ちがい。札を押すと、ドットちゃんの理由が読めるよ。"), btns,
    );
    result.hidden = false;
    talk(topic.dotchan.last || "これが、わたしの番付だよ！");
    sfx.done();
  }

  /** 動かせない間に、札を押した。 */
  function showInfo(id) {
    if (!cur) return;
    const it = cur.arr.itemOf(id);
    if (cur.kind === "solo" && cur.phase === "compare") {
      const d = cur.topic.dotchan;
      talk(chip(d.place[id]), `「${it.name}」… ${d.why[id]}`);
    } else if (cur.kind === "room" && cur.phase === "result") {
      const v = cur.views, st = room.state;
      const parts = [el("b", null, `「${it.name}」 `)];
      for (const m of st.members) {
        const p = v.places.get(m.id);
        if (!p) continue;
        const w = el("span", "who");
        w.append(dot(m.color), m.id === st.you ? "あなた" : m.name, chip(p[id]));
        parts.push(w);
      }
      if (v.dot) {
        const w = el("span", "who");
        w.append("ドットちゃん", chip(v.dot[id]), v.why?.[id] || "");
        parts.push(w);
      }
      talk(...parts);
    }
  }

  // ---- 表を 1 枚の絵にする ----
  function saveImage(title = "わたしの番付", place = cur.arr.place, order = cur.arr.order) {
    const cv = drawTable(cur.topic, place, { title, order });
    const url = cv.toDataURL("image/png");
    $("shotImg").src = url;
    const a = $("shotSave");
    a.href = url;
    a.download = `banzuke-${cur.topic.id}.png`;
    shot.hidden = false;
  }
  $("shotClose").onclick = () => (shot.hidden = true);
  shot.onclick = (e) => e.target === shot && (shot.hidden = true);

  async function openSolo(id) {
    if (!id) return;
    try {
      startPlay({ kind: "solo", topic: await loadTopic(id) });
    } catch (e) {
      console.error(e);
      $("homeTalk").textContent = "そのお題が 読みこめなかったよ。もういちど ためしてね。";
    }
  }

  // ======== みんなで（ルーム） ========
  const codeIn = $("codeIn");
  codeIn.oninput = () => (codeIn.value = codeIn.value.replace(/\D/g, "").slice(0, 4));
  codeIn.onkeydown = (e) => e.key === "Enter" && $("goRoom").click();
  $("roomBtn").onclick = () => {
    $("joinErr").textContent = "";
    join.hidden = false;
  };
  $("joinClose").onclick = () => (join.hidden = true);
  join.onclick = (e) => e.target === join && (join.hidden = true);
  $("mkRoom").onclick = () => enterRoom("new");
  $("goRoom").onclick = () => (/^\d{4}$/.test(codeIn.value) ? enterRoom(codeIn.value) : ($("joinErr").textContent = "合言葉は、4 けたの数字だよ"));
  $("leaveBtn").onclick = () => leaveRoom();

  function enterRoom(code, key) {
    room?.conn?.leave();
    const mine = (room = { state: null, conn: null });
    mine.conn = connectRoom({
      code, key,
      onState: (st) => room === mine && onRoom(st),
      onDeny(why) {
        if (room !== mine) return;
        room = null;
        showHome();
        $("joinErr").textContent = why;
        join.hidden = false;
      },
      onLost: () => room === mine && cur?.kind === "room" && talk("つながりが 切れた。つなぎ直しているよ…"),
    });
  }
  function leaveRoom() {
    room?.conn?.leave();
    room = null;
    showHome();
  }

  const memberChip = (m, st, { done = false } = {}) => {
    const c = el("span", "member" + (m.id === st.you ? " me" : "") + (m.here ? "" : " gone"));
    c.dataset.member = String(m.id);
    c.append(dot(m.color), m.name);
    if (m.id === st.you) c.append(el("small", null, "あなた"));
    if (m.id === st.host) c.append(el("small", null, "ホスト"));
    if (done && m.done) c.append(el("span", "ok", "✓"));
    return c;
  };

  function onRoom(st) {
    room.state = st;
    join.hidden = true;
    const isHost = st.host === st.you;
    if (st.phase === "lobby") {
      if (cur) cur.arr.destroy(), (cur = null);
      $("rCode").textContent = st.code;
      $("lobbySub").textContent = `${st.members.filter((m) => m.here).length} 人`;
      $("rHow").textContent = "いっしょに遊ぶ人は、同じページの「みんなで あそぶ」で、この数字を入れる";
      const box = $("rMembers");
      box.textContent = "";
      for (const m of st.members) box.append(memberChip(m, st));
      $("rHost").hidden = !isHost;
      $("rWait").hidden = isHost;
      if (isHost) {
        const pick = (id) => id && room.conn.send({ t: "pick", topic: id });
        renderTabs($("rTabs"), rGenre, (g) => ((rGenre = g), onRoom(room.state)));
        renderGrid($("rTopics"), rGenre, pick);
        $("rRndBtn").onclick = () => pick(randomTopic(rGenre));
      }
      if (lobby.hidden) show("lobby");
      return;
    }
    // 並べている間・開いたあと
    if (!cur || cur.kind !== "room" || cur.round !== st.round) startPlay({ kind: "room", topic: st.topic, round: st.round, mine: st.mine });
    const strip = $("rStrip");
    strip.textContent = "";
    strip.append(`ルーム ${st.code}`);
    for (const m of st.members) strip.append(memberChip(m, st, { done: st.phase === "arrange" }));
    if (st.phase === "arrange") {
      const sent = !!st.mine;
      if (sent && cur.phase !== "wait") {
        cur.phase = "wait";
        cur.arr.setLocked(true);
        play.classList.add("locked");
        tray.hidden = true;
      } else if (!sent && cur.phase !== "arrange") {
        cur.phase = "arrange";
        cur.arr.setLocked(false);
        play.classList.remove("locked");
        tray.hidden = false;
        result.hidden = true;
      }
      if (cur.phase === "wait") {
        const here = st.members.filter((m) => m.here);
        talk(here.length < 2 ? "いまは 1 人。ほかの人を 待つか、「いま開く」で 1 人で 開けるよ。" : `みんなを 待っているよ（${here.filter((m) => m.done).length} / ${here.length} 人 できた）`);
      } else if (!cur.arr.selected) hint();
      renderActions();
    } else if (st.phase === "result") {
      if (cur.phase !== "result") renderRoomResult(st);
      else renderRoomButtons(st);
    }
  }

  function submitRoom() {
    const s = packPlace(cur.topic, cur.arr.place);
    if (!s) return;
    keepMine();
    sfx.place();
    room.conn.send({ t: "submit", place: s });
  }
  /** ホストだけ: 全員を待たずに開くボタン（1 人でも出していれば押せる）。 */
  function revealButton() {
    const st = room?.state;
    if (!st || st.host !== st.you) return;
    const n = st.members.filter((m) => m.done).length;
    if (n > 0) actions.append(button(`いま開く（${n} 人ぶん）`, "sub", () => room.conn.send({ t: "reveal" }), { id: "revealBtn" }));
  }

  function renderRoomResult(st) {
    const { topic, arr } = cur;
    const R = st.result, S = R.stats;
    cur.phase = "result";
    arr.setLocked(true);
    play.classList.add("locked");
    tray.hidden = true;
    actions.textContent = "";
    const places = new Map(R.entries.map((e) => [e.id, unpackPlace(topic, e.place)]));
    const mine = places.get(st.you) || null;
    const dotPlace = R.dotchan ? unpackPlace(topic, R.dotchan.place) : null;
    cur.views = { places, dot: dotPlace, why: R.dotchan?.why, avg: S.avg, stats: S };
    const nameOf = (id) => (id === st.you ? "あなた" : st.members.find((m) => m.id === id)?.name || "？");
    const names = (ids) => ids.map((id) => topic.items.find((it) => it.id === id)?.name).join("・");

    result.textContent = "";
    const big = el("div", "big");
    if (S.overall != null) big.append(String(S.overall), el("small", null, " %"));
    else big.append(el("small", null, "1 人で 開いたよ"));
    result.append(el("div", "cap2", `みんなの 一致度（${S.n} 人）`), big);
    if (S.overall != null) result.append(el("div", "grade", matchWord(S.overall)));
    const facts = el("div", "facts");
    const fact = (label, text) => {
      const d = el("div");
      d.append(el("b", null, label + " "), text);
      facts.append(d);
    };
    if (S.pairs.length >= 3) {
      const top = S.pairs[0], low = S.pairs[S.pairs.length - 1];
      fact("いちばん 気が合う", `${nameOf(top.a)} × ${nameOf(top.b)}（${top.pct}%）`);
      if (low.pct < top.pct) fact("いちばん ちがう", `${nameOf(low.a)} × ${nameOf(low.b)}（${low.pct}%）`);
    }
    if (S.agree.length) fact("みんな 同じ段", names(S.agree));
    if (S.split.length) fact("意見が 割れた", names(S.split));
    if (mine && dotPlace) fact("あなたと ドットちゃん", `${compareTables(topic, mine, dotPlace).pct}%`);
    if (facts.children.length) result.append(facts);

    // だれの番付を見るか
    const views = el("div", "views");
    const view = (key, label, color, sub) => {
      const b = el("button", "view");
      b.type = "button";
      b.dataset.view = key;
      const row = el("span", "nmrow");
      if (color) row.append(dot(color));
      row.append(label);
      b.append(row, el("small", null, sub || " "));
      b.onclick = () => setView(key);
      views.append(b);
    };
    if (S.n >= 2) view("avg", "みんなの平均", null, "まとめ");
    for (const m of st.members) {
      const p = places.get(m.id);
      if (!p) continue;
      view("m" + m.id, m.id === st.you ? "あなた" : m.name, m.color, m.id === st.you ? m.name : mine ? `あなたと ${compareTables(topic, mine, p).pct}%` : "");
    }
    if (dotPlace) view("dot", "ドットちゃん", "#ffe3cf", mine ? `あなたと ${compareTables(topic, mine, dotPlace).pct}%` : "");
    result.append(el("div", "note", "だれの番付を 見る？ 札を押すと、だれが どの段に置いたかが 出るよ。"), views, el("div", "btns"));
    result.hidden = false;
    renderRoomButtons(st);
    setView(S.n >= 2 ? "avg" : "m" + R.entries[0].id);
    talk(R.dotchan?.last ? `（わたしの まとめ）${R.dotchan.last}` : S.overall == null ? "ほかの人も 入ると、一致度が 出るよ。" : "みんなの番付、開いたよ！");
    sfx.done();
  }

  function renderRoomButtons(st) {
    const btns = result.querySelector(".btns");
    if (!btns) return;
    btns.textContent = "";
    btns.append(button("絵にして保存", "sub", () => saveView(), { id: "imgBtn" }));
    if (st.host === st.you) btns.append(button("次のお題へ", "room", () => room.conn.send({ t: "next" }), { id: "nextBtn" }));
    else btns.append(el("div", "note", "ホストが、次のお題を えらぶよ。"));
  }

  function viewData(key) {
    const v = cur.views, st = room.state;
    if (key === "avg") return { place: v.avg, title: "みんなの番付" };
    if (key === "dot") return { place: v.dot, title: "ドットちゃんの番付" };
    const id = Number(key.slice(1));
    return { place: v.places.get(id), title: id === st.you ? "わたしの番付" : `${st.members.find((m) => m.id === id)?.name || ""}の番付` };
  }
  function setView(key) {
    const v = cur.views, st = room.state;
    const d = viewData(key);
    if (!d.place) return;
    cur.view = key;
    cur.arr.show(d.place);
    boardA.querySelector(".cap span").textContent = d.title;
    for (const b of result.querySelectorAll(".view")) b.classList.toggle("on", b.dataset.view === key);
    const mine = v.places.get(st.you);
    for (const [id, c] of cur.arr.cards) {
      c.classList.remove("same", "near", "split");
      if (key === "avg") {
        if (v.stats.agree.includes(id)) c.classList.add("same");
        else if (v.stats.split.includes(id)) c.classList.add("split");
      } else if (mine && key !== "m" + st.you) {
        const gap = Math.abs("SABCD".indexOf(mine[id]) - "SABCD".indexOf(d.place[id]));
        if (gap === 0) c.classList.add("same");
        else if (gap === 1) c.classList.add("near");
      }
    }
  }
  function saveView() {
    const d = viewData(cur.view);
    saveImage(d.title, d.place, cur.topic.items.map((it) => it.id));
  }

  // ---- 始める ----
  renderHome();
  hasRooms().then((ok) => {
    if (!ok) return;
    $("roomBtn").hidden = false;
    const want = qs.get("room");
    const kept = savedRoom();
    if (/^\d{4}$/.test(want || "")) enterRoom(want, kept?.code === want ? kept.key : undefined);
    else if (kept?.code && kept?.key) enterRoom(kept.code, kept.key); // 読みこみ直しても、同じ人として部屋にもどる
  });
  if (qs.get("topic") && index.topics.some((t) => t.id === qs.get("topic"))) openSolo(qs.get("topic"));
}
