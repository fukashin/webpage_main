// オンライン対戦の線（ブラウザー側）。切れたら、同じ席につなぎ直す。席の札（token）は、この画面の中だけにおぼえる
import { SITE, NET_URL, NETV } from "./site.js?v=d6dbbd23";
const KEY = "voice-tact.seat";
// つなぐ先。サイト版は対戦のサーバー、手元はこのサーバー。?net=ws://127.0.0.1:… は、この PC での試し用
const HERE = /^(127\.0\.0\.1|localhost)$/.test(location.hostname), T = HERE && new URLSearchParams(location.search).get("net");
const BASE = T && /^ws:\/\/(127\.0\.0\.1|localhost):\d+$/.test(T) ? T : SITE ? NET_URL : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`;
const seat = { get: () => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { return null; } }, set: (v) => { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch {} } };

/** got(m): 届いた物。state("open"|"retry"|"lost") */
export function makeNet({ got, state }) {
  let ws = null, on = false, tries = 0, n = 0, timer = 0; const asks = new Map();
  const send = (m) => { if (ws?.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; };
  function open(first) {
    clearTimeout(timer); const w = (ws = new WebSocket(`${BASE}/ws?v=${NETV}&${first.t === "create" ? "make" : `no=${first.no}`}`));
    w.onopen = () => { if (w === ws) send(first); };
    w.onmessage = (e) => {
      if (w !== ws) return; const m = JSON.parse(e.data); if (m.t === "p") { send({ t: "p" }); return; }
      if (m.t === "in") { tries = 0; seat.set({ no: m.no, token: m.token }); state("open"); }
      if (m.t === "heard") { asks.get(m.n)?.(m); return; }
      if (m.t === "err" || m.t === "bye") close(m.t === "err" && m.gone);
      got(m);
    };
    w.onclose = () => { if (w !== ws || !on) return; const s = seat.get(); if (!s || ++tries > 20) { close(); state("lost"); return; } state("retry"); timer = setTimeout(() => open({ t: "join", no: s.no, token: s.token }), 1000); };
  }
  function close(forget = true) { on = false; clearTimeout(timer); const w = ws; ws = null; w?.close(); if (forget) seat.set(null); for (const f of asks.values()) f({ kind: null }); asks.clear(); }
  addEventListener("pagehide", () => ws?.close()); // 去るときは、すぐ知らせる（知らせないと、相手が気づくのが何秒かおくれる）
  return {
    get on() { return on; }, send, seat: seat.get,
    create() { on = true; tries = 0; open({ t: "create" }); },
    join(no) { const s = seat.get(); on = true; tries = 0; open({ t: "join", no, ...(s?.no === no && { token: s.token }) }); },
    leave() { send({ t: "leave" }); close(); },
    /** 言葉を送って、読めたかの返事を待つ（4 秒で、あきらめる） */
    ask(text, secret) { const id = ++n; return new Promise((ok) => { const t = setTimeout(() => done({ kind: "late" }), 4000), done = (m) => { clearTimeout(t); asks.delete(id); ok(m); }; asks.set(id, done); if (!send({ t: "say", n: id, text, secret })) done({ kind: "late" }); }); },
  };
}
