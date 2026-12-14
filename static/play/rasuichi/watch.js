// 配信で見る画面（?watch=1）。操作は無い。サーバーの卓を、全員の手札まで見せる。
//   ?watch=1&sound=0 … 効果音を出さない
//   ?watch=1&safeR=10&safeB=14 … 右と下を、枠の幅・高さの % だけ空ける（配信の字幕・コメント・立ち絵が重なるため。0 で枠いっぱい）
// 舞台は 1600×900（幅÷高さ = 16:9）。枠がちがう比でも、中に収まるように縮む。
import { COLOR_INFO, colorName, cardName } from "./rules/cards.js";
import { cardEl } from "./card.js";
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
      d.innerHTML = `<div class="wname"><span class="nm"></span><em class="tag"></em><span class="state"></span><span class="cnt"></span></div><div class="whand"></div><div class="wbar"><i></i></div><div class="wstamp"></div><div class="wbubble" hidden></div>`;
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
      d.classList.toggle("last", !!v && s.count === 1);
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

  function showFx(list) {
    for (const f of list) {
      if (f.text) {
        const log = q(".wlog");
        const p = document.createElement("p");
        p.textContent = f.text;
        log.prepend(p);
        while (log.children.length > 2) log.lastChild.remove();
      }
      if (f.type === "play") fly(f.seat, f.card), sound("play");
      if (f.type === "draw") sound("draw");
      if (f.type === "start") banner(f.text, "start");
      const big = BIG[f.type];
      if (!big) continue;
      sound(f.type === "win" ? "win" : f.type);
      banner(f.type === "color" ? `いろかえ → ${colorName(f.color)}` : big, f.type);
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
  function banner(text, type) {
    const b = q(".wbanner");
    b.textContent = text;
    b.className = "wbanner show t-" + type;
    clearTimeout(b._t);
    b._t = setTimeout(() => (b.className = "wbanner"), 1700);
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
