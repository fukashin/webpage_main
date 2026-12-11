// ルームのつなぎ（手元のサーバーの /ws?room=…）。画面は game.js が作る。ここは、つなぐ・つなぎ直す・送るだけ。
// サイトに置いた写し（サーバーの無い所）では、hasRooms() が false になり、ルームのボタンは出ない。
// サイト（この PC・家の中の網でないアドレス）では、サーバーにたずねることもしない。

import { isLocalHost } from "./rules/host.js";

const KEEP = "banzuke-room"; // このタブの中だけに残す（合言葉と、もどるための鍵）

/** このページを配っているサーバーに、ルームがあるか。 */
export async function hasRooms() {
  if (!isLocalHost(location.hostname)) return false;
  try {
    const r = await fetch(new URL("/room/ping", location.href), { cache: "no-store" });
    return r.ok && (await r.json()).rooms === true;
  } catch {
    return false;
  }
}

export function savedRoom() {
  try {
    return JSON.parse(sessionStorage.getItem(KEEP));
  } catch {
    return null;
  }
}
const keep = (o) => {
  try {
    o ? sessionStorage.setItem(KEEP, JSON.stringify(o)) : sessionStorage.removeItem(KEEP);
  } catch {}
};

/**
 * 部屋につなぐ。code は "new"（作る）か、4 けたの合言葉。
 * onState(部屋の様子)・onDeny(理由)・onLost()（切れた。自動でつなぎ直す）
 */
export function connectRoom({ code, key, onState, onDeny, onLost }) {
  let ws = null, stopped = false, tries = 0, got = false;
  const open = () => {
    const q = new URLSearchParams({ room: code });
    if (key) q.set("key", key);
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?${q}`);
    ws.onmessage = (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.t === "deny") {
        stopped = true;
        keep(null);
        onDeny?.(m.why);
      } else if (m.t === "room") {
        got = true;
        tries = 0;
        code = m.code; // 作ったときは、ここで合言葉が決まる
        key = m.key;
        keep({ code, key });
        onState?.(m);
      }
    };
    ws.onclose = () => {
      if (stopped) return;
      if (!got && tries >= 2) {
        stopped = true;
        return onDeny?.("サーバーに つながりません");
      }
      onLost?.();
      setTimeout(open, Math.min(4000, 600 * ++tries));
    };
  };
  open();
  return {
    send: (o) => ws && ws.readyState === 1 && ws.send(JSON.stringify(o)),
    leave() {
      stopped = true;
      keep(null);
      try {
        ws.close();
      } catch {}
    },
  };
}
