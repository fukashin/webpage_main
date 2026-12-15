// 配信で見る画面（?watch=1）。操作は無い。サーバーの卓を、全員の手札まで見せる。
//   ?watch=1&sound=0 … 効果音を出さない
//   ?watch=1&safeR=10&safeB=14 … 右と下を、枠の幅・高さの % だけ空ける（配信の字幕・コメント・立ち絵が重なるため。0 で枠いっぱい）
// 舞台は 1600×900（幅÷高さ = 16:9）。枠がちがう比でも、中に収まるように縮む。
import { COLOR_INFO, KIND_INFO, colorName, cardName } from "./rules/cards.js";
import { cardEl, effectHtml, makeChain } from "./card.js";
import { sound, muteNow } from "./sound.js";

const W = 1600, H = 900;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const KIND_TAG = { ai: "AI", human: "人", cpu: "CPU" };
const SEAT_COLOR = ["#f0a500", "#4f8fe6", "#ec5f9e", "#1fb59b"]; // 席ごとの帯の色（1 席目から）
const BIG = { skip: "とばされた！", draw2: "+2！", rev: "ぎゃく回り！", again: "てん！ もう 1 回", give: "せん！ 1 枚わたす", forgot: "言いわすれ！ +2", call: "ラスイチ！", win: "あがり！", timeup: "番の上限！", sub: "代わりに出した" };

export function startWatch(root, params) {
  const safeR = clampPct(params.get("safeR"), 10);
  const safeB = clampPct(params.get("safeB"), 14);
  document.body.classList.add("watching");
  if (params.get("sound") === "0") muteNow(); // 効果音を出さない（配信の音に入れないとき）
  root.innerHTML = `
    <div class="stage" style="width:${W}px;height:${H}px">
      <div class="safe" style="right:${safeR}%;bottom:${safeB}%">
        <header class="whead"><b class="wtitle">いろかずラスイチ</b><span class="wround"></span><span class="wturn"></span><span class="wprac" hidden>練習</span></header>
        <div class="wtable">
          <div class="wcenter">
            <div class="wdeck"><div class="wdeckcard"></div><span class="wdeckn"></span></div>
            <div class="wpile"></div>
            <div class="wcolor"><span class="cdot"></span><span class="cname"></span><span class="wdir"><b>↻</b><small></small></span></div>
          </div>
          <div class="wchain"></div>
          <div class="wmove"></div>
          <div class="wlog"></div>
        </div>
        <div class="wseats"></div>
        <div class="wbanner"></div>
        <div class="wwait" hidden></div>
        <div class="wresult" hidden></div>
      </div>
    </div>`;
  const stage = root.querySelector(".stage");
  const q = (s) => root.querySelector(s);
  q(".wdeckcard").appendChild(cardEl(null, { back: true, size: "l" }));
  const fit = () => {
    const k = Math.min(innerWidth / W, innerHeight / H);
    stage.style.transform = `translate(${(innerWidth - W * k) / 2}px,${(innerHeight - H * k) / 2}px) scale(${k})`;
  };
  addEventListener("resize", fit);
  fit();
  const w0 = q(".wwait");
  w0.hidden = false;
  w0.innerHTML = "<b>サーバーにつないでいます…</b>"; // つながったら、席の様子に変わる

  let room = null, seenFx = 0, lastTop = "", round = -1, tick = null;
  let counts = null; // 前に描いたときの席ごとの枚数（1 枚になった瞬間・1 枚でなくなった瞬間を見つける）
  const chain = makeChain(); // れんぞく（てん → てん → せん など）
  const panels = [];

  function layout(n) {
    // 席の置き場（safe の中の %）。席の順＝まわる順（時計回り）
    const P = {
      2: [{ l: 0, t: 28, w: 32 }, { r: 0, t: 28, w: 32 }],
      3: [{ l: 0, t: 6, w: 33 }, { r: 0, t: 6, w: 33 }, { l: 33.5, b: 0, w: 33 }],
      4: [{ l: 0, t: 6, w: 33 }, { r: 0, t: 6, w: 33 }, { r: 0, b: 0, w: 33 }, { l: 0, b: 0, w: 33 }],
    }[n];
    const box = q(".wseats");
    box.innerHTML = "";
    panels.length = 0;
    P.forEach((p, i) => {
      const d = document.createElement("div");
      d.className = "wseat";
      d.style.cssText = `${p.l != null ? `left:${p.l}%;` : ""}${p.r != null ? `right:${p.r}%;` : ""}${p.t != null ? `top:${p.t}%;` : ""}${p.b != null ? `bottom:${p.b}%;` : ""}width:${p.w}%;--sc:${SEAT_COLOR[i]}`;
      d.innerHTML = `<div class="wrib">ラスイチ！ あと 1 まい</div><div class="wname"><span class="nm"></span><em class="tag"></em><span class="state"></span><span class="cnt"></span></div><div class="whand"></div><div class="wbar"><i></i></div><div class="wstamp"></div><div class="wbubble" hidden></div>`;
      box.appendChild(d);
      panels.push(d);
    });
  }

  function render() {
    if (!room) return;
    const n = room.seats.length;
    if (panels.length !== n) layout(n);
    const v = room.view;
    q(".wround").textContent = room.n ? `${room.n} 回目` : "";
    q(".wturn").textContent = v ? `${v.phase === "play" ? Math.min(v.turnNo + 1, v.maxTurns) : v.turnNo} / ${v.maxTurns} 番` : "";
    q(".wprac").hidden = !room.practice;
    // 待つ画面
    const wait = q(".wwait");
    if (!v) {
      wait.hidden = false;
      wait.innerHTML = `<b>席がそろうのを待っています</b><ol>${room.seats.map((s, i) => `<li style="--sc:${SEAT_COLOR[i]}">${s.name ? `${esc(s.name)} <em>${KIND_TAG[s.kind] || ""}</em> ${s.on ? "✓" : "…"}` : "（空き）"}</li>`).join("")}</ol>`;
    } else wait.hidden = true;
    // 場
    if (v) {
      const key = v.top.id + v.color;
      if (key !== lastTop) {
        const pile = q(".wpile");
        const c = cardEl(v.top, { size: "xl", color: v.top.kind === "wild" ? v.color : null });
        if (lastTop) c.classList.add("land");
        c.style.setProperty("--rot", `${((v.turnNo * 37) % 17) - 8}deg`);
        pile.appendChild(c);
        while (pile.children.length > 4) pile.firstChild.remove();
        lastTop = key;
      }
      const cd = q(".wcolor .cdot");
      cd.className = "cdot c-" + v.color;
      cd.textContent = COLOR_INFO[v.color].mark;
      q(".wcolor .cname").textContent = COLOR_INFO[v.color].name;
      q(".wdeckn").textContent = `山 ${v.deck}`;
      const wd = q(".wdir");
      wd.className = "wdir " + (v.dir === 1 ? "cw" : "ccw");
      wd.querySelector("b").textContent = v.dir === 1 ? "↻" : "↺";
      wd.querySelector("small").textContent = v.dir === 1 ? "時計回り" : "反時計回り";
    }
    // 席
    room.seats.forEach((s, i) => {
      const d = panels[i];
      const turn = v && v.phase === "play" && room.cur && !room.cur.waiting && room.cur.seat === i;
      const speak = v && room.speak === i;
      d.classList.toggle("turn", !!(turn || speak));
      d.querySelector(".state").textContent = speak ? "話し中" : turn ? (s.kind === "cpu" ? "考え中…" : "考え中…") : "";
      d.classList.toggle("empty", !s.name);
      d.classList.toggle("last", !!v && v.phase === "play" && s.count === 1);
      d.classList.toggle("winner", !!v && v.winner === i);
      d.querySelector(".nm").textContent = s.name || "（空き）";
      d.querySelector(".tag").textContent = KIND_TAG[s.kind] || "";
      d.querySelector(".cnt").innerHTML = v ? `<b>${s.count}</b> 枚${s.count === 1 ? ' <span class="rasu">ラスイチ</span>' : ""}` : "";
      const hand = d.querySelector(".whand");
      const ids = (s.hand || []).map((c) => c.id).join(",");
      if (hand.dataset.ids !== ids) {
        hand.dataset.ids = ids;
        hand.innerHTML = "";
        for (const c of s.hand || []) hand.appendChild(cardEl(c, { size: "m" }));
        // 多いときは重ねる（パネルの幅に入るように）
        const max = Math.floor(((W * (1 - safeR / 100)) * 0.33 - 30) / 1);
        const cw = 76 + 4; // 札の幅（index.html の .wseat .card.size-m）＋すきま
        const need = (s.hand || []).length * cw;
        hand.style.setProperty("--ov", need > max ? `${-Math.ceil((need - max) / Math.max(1, (s.hand || []).length - 1))}px` : "4px");
      }
    });
    // ラスイチに なった瞬間: 短い音と、席がはねる（帯は .last の間ずっと出ている）
    const now = v && v.phase === "play" ? room.seats.map((s) => s.count) : null;
    if (now && counts && counts.length === now.length) {
      now.forEach((c, i) => {
        if (counts[i] === 1 && c > 1) {
          // ラスイチでなくなった（+2・言いわすれ など）: 帯が はがれて落ちる
          const d = panels[i];
          const p = d.querySelector(".wrib").cloneNode(true);
          p.classList.add("peel");
          p.style.display = "block";
          d.appendChild(p);
          setTimeout(() => p.remove(), 1000);
          return;
        }
        if (c !== 1 || counts[i] === 1) return;
        setTimeout(() => sound("last"), 160);
        const d = panels[i];
        d.classList.remove("lastpop");
        void d.offsetWidth;
        d.classList.add("lastpop");
      });
    }
    counts = now;
    // 結果
    const res = q(".wresult");
    if (room.phase === "over" && room.result) {
      const r = room.result;
      const order = room.seats.map((s, i) => ({ i, s, rank: r.rank[i], c: r.cards[i] })).sort((a, b) => a.rank - b.rank);
      res.hidden = false;
      res.innerHTML = `<b class="crown">👑</b><h2>${esc(room.seats[r.winner].name)}の勝ち！</h2><p>${r.end === "timeup" ? `番の上限（${r.turns} 番）。手札がいちばん少ない人の勝ち` : `${r.turns} 番で あがり`}</p><ol>${order.map((o) => `<li style="--sc:${SEAT_COLOR[o.i]}"><span>${o.rank} 位</span> ${esc(o.s.name)} <em>残り ${o.c} 枚</em></li>`).join("")}</ol>`;
    } else res.hidden = true;
    // 考え中の残り時間
    clearInterval(tick);
    if (room.cur && !room.cur.waiting && room.cur.ask_ms) {
      const start = Date.now(), left0 = room.cur.left_ms, total = room.cur.ask_ms, d = panels[room.cur.seat];
      const bar = d.querySelector(".wbar i");
      const upd = () => (bar.style.width = `${Math.max(0, (left0 - (Date.now() - start)) / total) * 100}%`);
      upd();
      tick = setInterval(upd, 200);
    }
  }

  function fly(fromSeat, card) {
    const d = panels[fromSeat];
    if (!d || !card) return;
    const sr = stage.getBoundingClientRect(), k = sr.width / W;
    const a = d.getBoundingClientRect(), b = q(".wpile").getBoundingClientRect();
    const c = cardEl(card, { size: "l" });
    c.classList.add("flying");
    const x0 = (a.left + a.width / 2 - sr.left) / k - 52, y0 = (a.top + a.height / 2 - sr.top) / k - 78;
    const x1 = (b.left + b.width / 2 - sr.left) / k - 52, y1 = (b.top + b.height / 2 - sr.top) / k - 78;
    c.style.left = x0 + "px";
    c.style.top = y0 + "px";
    stage.appendChild(c);
    c.animate([{ transform: "translate(0,0) rotate(-12deg) scale(.7)" }, { transform: `translate(${x1 - x0}px,${y1 - y0}px) rotate(6deg) scale(1.15)` }], { duration: 480, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => c.remove();
  }

  /** だれかが札を わたしたとき: 裏向きの札が、席から席へ飛ぶ。 */
  function flyGive(fromSeat, toSeat) {
    const a0 = panels[fromSeat], b0 = panels[toSeat];
    if (!a0 || !b0) return;
    const sr = stage.getBoundingClientRect(), k = sr.width / W;
    const a = a0.getBoundingClientRect(), b = b0.getBoundingClientRect();
    const c = cardEl(null, { back: true, size: "l" });
    c.classList.add("flying");
    const x0 = (a.left + a.width / 2 - sr.left) / k - 52, y0 = (a.top + a.height / 2 - sr.top) / k - 78;
    const x1 = (b.left + b.width / 2 - sr.left) / k - 52, y1 = (b.top + b.height / 2 - sr.top) / k - 78;
    c.style.left = x0 + "px";
    c.style.top = y0 + "px";
    stage.appendChild(c);
    c.animate([{ transform: "translate(0,0) scale(.8)" }, { transform: `translate(${(x1 - x0) / 2}px,${(y1 - y0) / 2 - 60}px) scale(1.1) rotate(180deg)` }, { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(.8) rotate(360deg)` }], { duration: 760, delay: 350, easing: "ease-in-out", fill: "backwards" }).onfinish = () => c.remove();
  }

  /** 直前の一手を、まん中に大きな 1 行で。前の一手は、下に小さく 1 行。 */
  function moveLine(f) {
    const nm = (i) => esc(room?.seats?.[i]?.name ?? "");
    const col = (c) => `<span class="mc-${c}">${esc(colorName(c))}</span>`;
    const what = (card) => (card.kind === "num" ? `${card.n}` : KIND_INFO[card.kind].name);
    switch (f.type) {
      case "play":
        if (f.card.kind === "wild") return `${nm(f.seat)}が いろかえ！ → ${col(f.color)}`;
        return `${nm(f.seat)}が ${f.auto ? "ひいて そのまま " : ""}${col(f.card.color)}の ${esc(what(f.card))}！`;
      case "give":
        return `${nm(f.seat)}が ${nm(f.to)}に 1 まい わたした！`;
      case "draw":
        return f.n ? `${nm(f.seat)}は 出せなくて 1 まい ひいた` : `${nm(f.seat)}は 出せない（山も空っぽ）`;
      case "forgot":
        return `${nm(f.seat)}は 言いわすれて ${f.n} まい ひいた！`;
      case "win":
        return `${nm(f.seat)}が あがり！`;
      case "sub":
        return `${nm(f.seat)}の代わりに、ゲームが出した`;
    }
    return null;
  }
  /** れんぞく: 出した札を矢印でつないで、まん中の上に（「3 れんぞく！」）。 */
  function showChain(ch) {
    const box = q(".wchain");
    box.innerHTML = "";
    const shown = ch.cards.slice(-5); // 長すぎるときは、うしろの 5 枚
    shown.forEach((c, k) => {
      if (k) box.appendChild(Object.assign(document.createElement("span"), { className: "carw", textContent: "→" }));
      box.appendChild(cardEl(c, { size: "s" }));
    });
    box.appendChild(Object.assign(document.createElement("b"), { textContent: `${ch.cards.length} れんぞく！` }));
    box.classList.remove("show");
    void box.offsetWidth;
    box.classList.add("show");
    clearTimeout(box._t);
    box._t = setTimeout(() => box.classList.remove("show"), 4200);
  }
  function setMove(html) {
    const box = q(".wmove");
    const prev = box.dataset.text || "";
    if (prev) {
      const log = q(".wlog");
      log.innerHTML = `<p>${prev}</p>`;
    }
    box.dataset.text = html;
    const len = html.replace(/<[^>]+>/g, "").length;
    box.style.fontSize = (len > 20 ? 30 : len > 15 ? 36 : 44) + "px";
    box.innerHTML = html;
    box.classList.remove("new");
    void box.offsetWidth;
    box.classList.add("new");
  }

  function showFx(list) {
    for (const f of list) {
      const line = moveLine(f);
      if (line) setMove(line);
      else if (f.type === "start") (q(".wmove").dataset.text = ""), (q(".wmove").innerHTML = ""), (q(".wlog").innerHTML = `<p>${esc(f.text)}</p>`);
      if (f.type === "give") flyGive(f.seat, f.to);
      const ch = chain.feed(f);
      if (ch) showChain(ch);
      if (f.type === "play" && f.auto) banner("ひいて、そのまま出せた！", "auto");
      if (f.type === "play") fly(f.seat, f.card), sound("play");
      if (f.type === "draw") sound("draw");
      if (f.type === "start") banner(f.text, "start");
      const big = BIG[f.type];
      if (!big) continue;
      if (f.type !== "call") sound(f.type === "win" ? "win" : f.type); // ラスイチの音は、1 枚になった瞬間に render() が鳴らす
      const pic = effectHtml(f.type, { to: f.type === "give" ? room?.seats?.[f.to]?.name : null });
      banner(f.type === "color" ? `いろかえ → ${colorName(f.color)}` : big, f.type, pic);
      const who = f.type === "skip" || f.type === "draw2" ? f.target : f.type === "give" ? f.to : f.seat;
      const d = panels[who];
      if (d) {
        const st = d.querySelector(".wstamp");
        st.textContent = { skip: "とばされた！", draw2: "+2 ひいた！", give: "1 枚もらった", forgot: "言いわすれ！", call: "ラスイチ！", again: "もう 1 回！", rev: "ぎゃく！", win: "あがり！", timeup: "勝ち！", sub: "代わり" }[f.type] || big;
        st.className = "wstamp show t-" + f.type;
        clearTimeout(st._t);
        st._t = setTimeout(() => (st.className = "wstamp"), 1800);
        d.classList.remove("hit");
        void d.offsetWidth;
        d.classList.add("hit");
      }
    }
  }
  // 1 手で帯が 2 つ以上出るとき（せん → ラスイチ など）は、順に見せる（あとの帯で消さない）
  const bq = [];
  let bOn = false;
  function banner(text, type, html = null) {
    bq.push({ text, type, html });
    if (bq.length > 3) bq.shift(); // たまりすぎたら古い帯を捨てる
    if (!bOn) nextBanner();
  }
  function nextBanner() {
    const b = q(".wbanner");
    const it = bq.shift();
    if (!it) {
      bOn = false;
      b.className = "wbanner";
      return;
    }
    bOn = true;
    if (it.html) b.innerHTML = it.html;
    else b.textContent = it.text;
    b.className = "wbanner";
    void b.offsetWidth;
    b.className = "wbanner show t-" + it.type;
    clearTimeout(b._t);
    b._t = setTimeout(nextBanner, bq.length ? 1000 : 1700);
  }
  function bubble(saying, chat) {
    for (const [s, cls] of [[saying, "say"], [chat, "chat"]]) {
      if (!s || s.seat == null || !panels[s.seat]) continue;
      if (Date.now() - (s.at || 0) > 8000) continue;
      const b = panels[s.seat].querySelector(".wbubble");
      if (b._at === s.at && b._text === s.text) continue;
      b._at = s.at;
      b._text = s.text;
      b.textContent = s.text;
      b.className = "wbubble " + cls;
      b.hidden = false;
      clearTimeout(b._t);
      b._t = setTimeout(() => (b.hidden = true), Math.min(7000, 2500 + s.text.length * 120));
    }
  }

  let ws = null;
  const connect = () => {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    ws.onmessage = (e) => onRoom(JSON.parse(e.data));
    ws.onclose = () => {
      room = room ? { ...room, cur: null } : null;
      setTimeout(connect, 2000);
    };
  };
  function onRoom(m) {
      if (m.t !== "room") return;
      if (m.n !== round) {
        round = m.n;
        seenFx = 0;
        lastTop = "";
        counts = null;
        chain.reset();
        q(".wpile").innerHTML = "";
      }
      const fresh = (m.fx || []).filter((f) => f.id > seenFx);
      room = m;
      if (fresh.length) seenFx = fresh[fresh.length - 1].id;
      render();
      showFx(fresh);
      bubble(m.saying, m.chat);
  }
  if (params.get("demo") == null) connect();
  return {
    /** 試し用: サーバーなしで、形を流しこむ。 */
    feed: onRoom,
  };
}

function clampPct(v, d) {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? Math.max(0, Math.min(40, n)) : d;
}
