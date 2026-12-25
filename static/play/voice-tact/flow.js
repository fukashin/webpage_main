// 押したまま続けて話しても、1 つ言い終わるごとに動かす。
// 途中の文（あとで変わることがある）から、言い終わったと言える命令だけを、1 回ずつ出す: 次の命令が始まっていて 2 回続けて同じか、STILL 秒 変わらないか、文が決まった（sure）なら「言い終わった」
import { parse } from "./speech.js?v=2e7bed93";
const STILL = 350, GUN = 700; // ミリ秒。大砲は取り消せないので、長めに待つ
const sig = (c) => [c.kind, c.act, c.cell ?? "", c.dir ?? "", c.foe ?? "", c.n ?? ""].join(":");
export function makeFlow({ fire, read = (t) => t }) {
  let out = new Map(), cmds = [], last = "", since = 0, gun = false, before = [];
  const count = (i) => cmds.slice(0, i + 1).filter((c) => sig(c) === sig(cmds[i])).length;
  function give(i) { const s = sig(cmds[i]); if (count(i) <= (out.get(s) ?? 0) || (cmds[i].act === "gun" && gun)) return; out.set(s, (out.get(s) ?? 0) + 1); if (cmds[i].act === "gun") gun = true; fire(cmds[i]); }
  return {
    get fired() { return out.size > 0; },
    reset() { out = new Map(); cmds = []; last = ""; gun = false; before = []; },
    /** 途中の文が来た */
    feed(text, now, sure = false) { cmds = parse(read(text)).cmds; const s = cmds.map(sig).join("|") + "#" + text.replace(/[\s、。]/g, "").length; if (s !== last) { last = s; since = now; } for (let i = 0; i < cmds.length; i++) if (sure || (i < cmds.length - 1 && cmds[i].act !== "gun" && before.includes(sig(cmds[i])))) give(i); before = cmds.map(sig); },
    /** ときどき呼ぶ: 変わらないまま時間がたったら、最後の命令も出す */
    tick(now) { for (let i = 0; i < cmds.length; i++) if (now - since >= (cmds[i].act === "gun" ? GUN : STILL)) give(i); },
    /** 言い終わり: 残りを全部。返り値: 命令が 1 つでもあったか */
    end(text) { cmds = parse(read(text)).cmds; for (let i = 0; i < cmds.length; i++) give(i); return out.size > 0; },
  };
}
