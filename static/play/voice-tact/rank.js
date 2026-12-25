// 勝った窓に出す、サイトの今週の順位。記録を送るのはサイトの c.js（game.mjs の sendScore）。ここは、そのあとで自分の順位を読むだけ
const API = "https://count.civildot.dev", GAME = "voice-tact", KEY = "civildot-player";
export const PAGE = "https://civildot.dev/works/voice-tact/#records";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** sent: いま送った { wins, fast: { id: 板の名前, v } か null }。返り値: { name, wins, fast }（それぞれ { rank, total, v }）か null。送った物が数えられるまで、少し待って読み直す */
export async function myRank(sent, { tries = [900, 1800, 3000] } = {}) {
  let last = null;
  for (const ms of tries) {
    await wait(ms); let id = ""; try { id = JSON.parse(localStorage.getItem(KEY))?.id ?? ""; } catch {} if (!/^[0-9a-f]{16}$/.test(id)) continue;
    try { const r = await fetch(API + "/v1/mine", { method: "POST", body: JSON.stringify({ g: GAME, id, b: ["wins", ...(sent.fast ? [sent.fast.id] : [])] }), credentials: "omit" }); if (!r.ok) continue; const d = await r.json(), b = d?.boards ?? {}; last = { name: d.name, wins: b.wins ?? null, fast: (sent.fast && b[sent.fast.id]) ?? null };
      if (last.wins?.v >= sent.wins && (!sent.fast || (last.fast && last.fast.v <= sent.fast.v))) return last; } catch {}
  }
  return last;
}
