// オンライン対戦の線。部屋を作る・番号で入る・だれとでも
import { NETV } from "./lock.js?v=43923195";
// 公開版のつなぎ先。空のあいだは、オンラインのボタンを出さない（手元では、この PC のサーバーへ）
const FAR = "", here = ["127.0.0.1", "localhost"].includes(location.hostname);
export const netUrl = () => (here ? `ws://${location.host}/ws` : FAR);
/** how = "make" | "any" | "123456"。on(知らせ) が呼ばれる。切れたら { t: "bye" } */
export function connect(how, on) {
  const q = how === "make" || how === "any" ? how : `no=${how}`, ws = new WebSocket(`${netUrl()}?v=${NETV}&${q}`), rtt = []; let open = true, timer = 0;
  const send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, end = (text) => { if (!open) return; open = false; clearInterval(timer); on({ t: "bye", text }); };
  const ping = () => send({ t: "p", at: Math.round(performance.now()) });
  ws.onopen = () => { ping(); timer = setInterval(ping, 2000); };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === "p") { rtt.push(performance.now() - m.at); if (rtt.length > 9) rtt.shift(); return; } if (m.t === "bye") { end(m.text); ws.close(); return; } on(m); };
  ws.onclose = () => end("線が切れました"); ws.onerror = () => end("対戦のサーバーにつながりません");
  return { send, lag: () => Math.round([...rtt].sort((a, b) => a - b)[rtt.length >> 1] ?? 60), close() { open = false; clearInterval(timer); send({ t: "leave" }); ws.close(); } };
}
