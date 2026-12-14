// 人の席（?seat=1）: 人が、AI と同じ出入口（/ws?ai=1&human=1&name=…）から入って、AI の子たちといっしょに遊ぶ画面。
// やりとりは AI と同じ（hello → manual → ready → ask に act を返す）。見えるのは、自分のお題と、みんなのヒントだけ。
// 見る用の画面（?watch=1）は、両方のお題が出るので、人の席の人は見ないこと。

import { HINT_MAX, SAY_MAX, GUESS_MAX, saysWord, cleanText } from "./rules/words.js";

const COLORS = ["var(--p0)", "var(--p1)", "var(--p2)", "var(--p3)"];
const KEY = "magire-seat-name";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const btn = (text, cls, on) => {
  const b = el("button", "btn " + (cls || ""), text);
  b.type = "button";
  if (on) b.onclick = on;
  return b;
};

export function startSeat(qs) {
  document.getElementById("home").hidden = true;
  const root = document.getElementById("play");
  root.hidden = false;
  let name = cleanText(qs.get("name") || sessionStorage.getItem(KEY) || "", 16);
  if (!name) return askName();
  join();

  function askName() {
    root.textContent = "";
    const inp = el("input");
    inp.maxLength = 16;
    inp.placeholder = "なまえ";
    const row = el("div", "hintin");
    const go = () => {
      name = cleanText(inp.value, 16);
      if (!name) return;
      sessionStorage.setItem(KEY, name);
      join();
    };
    inp.onkeydown = (e) => e.key === "Enter" && !e.isComposing && go();
    row.append(inp, btn("入る", "main", go));
    const card = el("div", "card");
    card.append(el("p", null, "AI の子たちと いっしょに遊ぶ席に入ります。なまえを決めてね（AI の子と同じ名前は使えません）。"), row);
    root.append(el("h2", null, "まぎれっ子さがし（人の席）"), card, el("p", "lead", "※ 配信の「見る用の画面」は、みんなのお題が見えるので、遊んでいる間は見ないでね。"));
    setTimeout(() => inp.focus(), 50);
  }

  function join() {
    const st = { seat: 0, seats: 0, players: [], mine: null, ng: [], hints: [], news: [], ask: null, sent: false, round: 0, result: null, hide: false };
    const q = new URLSearchParams({ ai: "1", human: "1", name });
    if (qs.get("practice") === "1") q.set("practice", "1");
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?${q}`);
    const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
    let tick = 0;

    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === "deny") {
        sessionStorage.removeItem(KEY);
        root.textContent = "";
        root.append(el("p", "big center", "入れませんでした"), el("p", "center", m.why), btn("なまえを変える", "wide", askName));
        return;
      }
      if (m.t === "hello") Object.assign(st, { seat: m.seat, seats: m.seats });
      if (m.t === "manual") send({ t: "ready", v: m.v });
      if (m.t === "event") {
        if (m.kind === "start") Object.assign(st, { round: m.round, players: m.players || st.players, mine: null, ng: [], hints: [], news: [], ask: null, sent: false, result: null });
        if (m.kind === "move" && m.game === "hint") st.hints.push({ who: m.who, hint: m.hint, lap: m.lap });
        if (m.kind === "result") Object.assign(st, { result: m, ask: m.me ? null : st.ask });
        if (m.kind === "end" && m.stopped) st.ask = null;
        st.news.push(m.text);
      }
      if (m.t === "hear") st.news.push(`${m.who}「${m.text}」`);
      if (m.t === "ask") {
        Object.assign(st, { ask: m, sent: false, mine: m.state.mine, ng: m.state.ng || st.ng, players: m.state.players || st.players, askAt: Date.now() });
        if (m.state.retry) st.hints = st.hints.filter((x) => !(x.who === name && x.lap === m.state.lap));
        // 先読みの ask の state.hints には、直前の子の（まだ声になっていない）ヒントが入っていないことがある。move で来た分と合わせる
        for (const h of m.state.hints || []) if (!st.hints.some((x) => x.who === h.who && x.lap === h.lap)) st.hints.push(h);
      }
      st.news = st.news.slice(-6);
      draw();
    };
    ws.onclose = () => {
      clearInterval(tick);
      root.textContent = "";
      root.append(el("p", "big center", "つながりが切れました"), btn("入り直す", "main wide", () => location.reload()));
    };

    function draw() {
      root.textContent = "";
      const top = el("div", "bar");
      top.append(el("span", null, `まぎれっ子さがし（人の席）${st.round ? `・第 ${st.round} 回` : ""}`), el("b", null, `${name}${st.seat ? `（席 ${st.seat}）` : ""}`));
      root.append(top);
      if (!st.round) return root.append(el("p", "big center", "みんながそろうのを待っています…"));
      // 自分のお題
      if (st.mine) {
        const c = el("div", "wordcard");
        c.append(el("div", "cap", "あなたのお題"), el("div", "w", st.hide ? "（かくしています）" : st.mine), el("div", "hint", st.seats === 2 ? "相手と同じかどうかは、わかりません" : "あなたが まぎれっ子かどうかは、わかりません"));
        c.querySelector(".w").style.fontSize = st.hide ? "22px" : `min(56px, calc((min(100vw, 580px) - 90px) / ${Math.max(3, [...st.mine].length)}))`;
        root.append(c, btn(st.hide ? "見る" : "かくす", "small", () => ((st.hide = !st.hide), draw())));
      } else root.append(el("p", "lead center", "お題は、最初の番が来たときに出ます。"));
      // 番
      const a = st.ask;
      if (a && !st.sent) root.append(turnPanel(a));
      else if (a && st.sent) root.append(el("p", "center lead", "送ったよ。ほかの人の番を待ってね"));
      // 結果
      if (st.result) {
        const r = st.result;
        const cls = r.me === "win" ? "majwin" : r.me === "lose" ? "wolfwin" : "";
        const b = el("div", "banner " + cls);
        b.append(el("div", "t2", r.me === "win" ? "勝ち！" : r.me === "lose" ? "負け…" : r.me === "draw" ? "引き分け" : "票が開いた"), el("div", "t1", r.text));
        root.append(b);
      }
      // ヒント
      root.append(el("h2", null, "みんなのヒント"));
      const t = el("table", "hints");
      for (const [i, who] of st.players.entries()) {
        const tr = el("tr", who === name ? "me" : "");
        const n = el("td", "nm"), hs = el("td", "hs");
        const nm = el("span", "pname");
        const d = el("span", "dot");
        d.style.background = COLORS[i];
        nm.append(d, who);
        n.append(nm);
        for (const h of st.hints.filter((x) => x.who === who)) {
          const c = el("span", "chip" + (h.hint === "……" ? " pass" : ""));
          c.append(el("small", null, String(h.lap)), h.hint);
          hs.append(c);
        }
        tr.append(n, hs);
        t.append(tr);
      }
      root.append(t);
      if (st.news.length) {
        root.append(el("h2", null, "できごと"));
        const ul = el("div", "plist");
        for (const x of st.news.slice().reverse()) ul.append(el("div", null, x));
        root.append(ul);
      }
    }

    function turnPanel(a) {
      const card = el("div", "card");
      const s = a.state;
      const timer = el("div", "count");
      clearInterval(tick);
      const until = st.askAt + a.until_ms;
      const upd = () => (timer.textContent = `のこり ${Math.max(0, Math.ceil((until - Date.now()) / 1000))} 秒`);
      upd();
      tick = setInterval(upd, 500);
      const err = el("div", "err");
      const ngWord = { word: s.ng?.[0] || s.mine || "", yomi: "", also: (s.ng || []).slice(1) };
      const textIn = (max, ph, onGo, check) => {
        const row = el("div", "hintin");
        const inp = el("input");
        inp.maxLength = max;
        inp.placeholder = ph;
        inp.autocomplete = "off";
        const go = () => {
          const v = cleanText(inp.value, max);
          if (!v) return (err.textContent = "書いてね");
          if (check && saysWord(v, ngWord)) return (err.textContent = "お題のことばが入っています。ちがう言い方にしてね");
          onGo(v);
        };
        inp.onkeydown = (e) => e.key === "Enter" && !e.isComposing && go();
        row.append(inp, btn("出す", "main", go));
        setTimeout(() => inp.focus({ preventScroll: true }), 50);
        return row;
      };
      const act = (o, line) => {
        send({ t: "act", q: a.q, act: o, line });
        if (o.hint && !st.hints.some((x) => x.who === name && x.lap === s.lap)) st.hints.push({ who: name, hint: o.hint, lap: s.lap }); // 自分の手は move で来ない
        st.sent = true;
        clearInterval(tick);
        draw();
      };
      const head = el("p", "big center");
      if (a.game === "hint") {
        head.textContent = `あなたの番！ ヒント（${s.lap} 周目）`;
        card.append(head);
        if (s.retry) card.append(el("p", "err", "お題のことばが入っていたので、言い直し！"));
        card.append(textIn(HINT_MAX, "ヒントを 1 言", (v) => act({ hint: v }, v), true));
      } else if (a.game === "talk") {
        head.textContent = "話し合い: だれがあやしい？";
        card.append(head);
        if (s.retry) card.append(el("p", "err", "お題のことばが入っていたので、言い直し！"));
        const sel = el("select");
        sel.append(new Option("（あやしい人: えらばない）", ""));
        s.players.forEach((p, i) => p !== name && sel.append(new Option(`あやしい: ${p}`, String(i + 1))));
        sel.style.cssText = "font-size:16px;padding:6px;border:2px solid var(--ink);border-radius:10px;margin-top:8px";
        card.append(textIn(SAY_MAX, "ひとこと", (v) => act({ say: v, ...(sel.value ? { doubt: Number(sel.value) } : {}) }, v), true), sel);
      } else if (a.game === "vote") {
        head.textContent = s.runoff ? "決選の投票" : "投票: まぎれっ子だと思う人は？";
        card.append(head);
        const box = el("div", "choices");
        for (const c of s.choices) box.append(btn(c.name, "", () => act({ vote: c.seat }, "きめた！")));
        card.append(box);
      } else if (a.game === "guess") {
        head.textContent = "あなたが まぎれっ子！ なかまのお題を当てたら逆転";
        card.append(head, textIn(GUESS_MAX, "なかまのお題は？", (v) => act({ word: v }, `「${v}」！`), false));
      } else if (a.game === "judge") {
        head.textContent = `${s.rival}のお題は、あなたと…`;
        const two = el("div", "row2");
        const more = el("div");
        two.append(btn("おそろい", "ok wide", () => act({ same: true }, "きめた！")), btn("ちがう", "wolf wide", () => {
          more.textContent = "";
          more.append(el("p", null, "相手のお題も当てたら、もう 1 点（わからなければ「なし」）"), textIn(GUESS_MAX, "相手のお題は？", (v) => act({ same: false, ...(v === "なし" ? {} : { word: v }) }, "きめた！"), false));
        }));
        card.append(head, two, more);
      }
      card.append(timer, err);
      return card;
    }
  }
}
