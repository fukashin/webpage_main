// サーバーの卓に、人として入る（?play=1）。やりとりは AI と同じ（hello → manual → ready → ask → act）。
// 手札は自分の分だけが届く。AI の席・コンピュータの席と、まぜて遊べる。
import { createPlayUI } from "./play-ui.js";
import { sound } from "./sound.js";

export function joinTable(root, { name, onStatus } = {}) {
  const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?play=1&name=${encodeURIComponent(name)}`;
  const ws = new WebSocket(url);
  let room = null, ask = null, seenFx = 0, me = -1;
  const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  const ui = createPlayUI(root, {
    sound,
    onPick: (no, call) => {
      if (!ask) return;
      send({ t: "act", q: ask.q, act: { no, call }, line: "" });
      ask = null;
    },
  });
  const render = () => {
    if (!room || !room.view) {
      onStatus?.(room ? `席 ${me + 1}/${room.seats.length}。みんながそろうのを待っています（${room.seats.filter((s) => s.on).length}/${room.seats.length}）` : "つないでいます…");
      return;
    }
    onStatus?.("");
    const open = room.cur && room.cur.seat === me && !room.cur.waiting;
    ui.update({
      seats: room.seats.map((s) => ({ name: s.name || "（空き）", kind: s.kind, count: s.count, hand: s.hand })),
      me,
      view: room.view,
      options: open && ask ? ask.state.options : null,
      waitText: room.phase === "over" ? "" : room.cur ? `${room.seats[room.cur.seat].name}の番` : "",
    });
  };
  ws.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    if (m.t === "deny") return onStatus?.(`入れなかった: ${m.why}`);
    if (m.t === "hello") me = m.seat - 1;
    if (m.t === "manual") send({ t: "ready", v: m.v });
    if (m.t === "ask") {
      ask = m; // 人の席の options には、札の id（play・give・color・draw）も付いている
      render();
    }
    if (m.t === "room") {
      const fresh = (m.fx || []).filter((f) => f.id > seenFx);
      if (m.n !== room?.n) seenFx = 0;
      room = m;
      render();
      if (fresh.length) {
        seenFx = fresh[fresh.length - 1].id;
        ui.fx(fresh);
        const last = fresh[fresh.length - 1];
        if (last.type === "win") sound(last.seat === me ? "win" : "lose");
        else sound({ skip: "skip", draw2: "draw2", rev: "rev", again: "again", color: "color", give: "give", forgot: "forgot", call: "call", draw: "draw" }[last.type] || "play");
      }
      if (m.saying && m.saying.seat !== me) ui.say(m.saying.seat, m.saying.text);
      if (m.phase === "over" && m.result) onStatus?.(`${m.result.winner === me ? "あなた" : m.seats[m.result.winner].name}の勝ち！（あなたは ${m.result.rank[me]} 位）つぎの回は もうすぐ`);
    }
  };
  ws.onclose = () => onStatus?.("サーバーと切れました。開き直してください");
  return { close: () => ws.close() };
}
