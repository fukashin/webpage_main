// アプリの記録の入口を、手元の wrangler dev（まっさらな D1）で試す: node test/app.test.mjs
// 時間のかかる確かめ（3時間・5分）は、見本の TICKET_KEY で始めた時刻をずらした番号を作って試す
import { spawn, execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), PORT = 8791, B = `http://127.0.0.1:${PORT}`;
const state = fs.mkdtempSync(path.join(os.tmpdir(), "count-test-"));
const wr = (...a) => execFileSync("npx", ["wrangler", ...a, "--persist-to", state], { cwd: ROOT, shell: true, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const sql = (q) => JSON.parse(wr("d1", "execute", "civildot-count", "--local", "--json", "--command", `"${q}"`))[0].results;
let bad = 0, good = 0;
const same = (what, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) good++; else { bad++; console.log("×", what, "\n   出た", x, "\n   正解", y); } };
const hex = () => randomBytes(8).toString("hex"), HOST = { origin: "https://civildot.dev" };
let ip = 1; const nextIp = () => `10.0.${ip >> 8}.${ip++ & 255}`;
async function post(p, body, headers = {}) {
  const r = await fetch(B + p, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "cf-connecting-ip": nextIp(), ...headers } });
  const t = await r.text(); return { s: r.status, ...(t ? JSON.parse(t) : {}) };
}
const sig = (p, body, key = "test-key-not-secret", kid = "vt1") => ({ "x-app-sig": `v1 ${kid} ${createHmac("sha256", key).update(p + "\n" + body).digest("hex")}` });
const app = (p, o, key, kid) => { const body = JSON.stringify(o); return post(p, body, sig(p, body, key, kid)); };
const web = (p, o) => post(p, o, HOST);
const G = "voice-tact", N1 = [0, 0, 42], N2 = [10, 7, 15], N3 = [1, 1, 11];
// 受け口と同じ形の番号を、好きな時刻で作る
const forge = (dev, b, agoSec, g = G) => { const body = Buffer.from(JSON.stringify({ g, b, t: Date.now() - agoSec * 1000, x: randomBytes(12).toString("base64url"), seed: 1 })).toString("base64url"); return body + "." + createHmac("sha256", "test-ticket-key-not-secret").update(body + "\n" + dev).digest("base64url"); };
const win = (dev, v = null, b = v === null ? null : "fast3", n = N1, ago = 400) => app("/v1/app/score", { ticket: forge(dev, b, ago), dev, v, n });
const mine = async (id) => { const r = await web("/v1/mine", { g: G, id, b: ["wins", "fast3"] }); return { name: r.name, wins: r.boards.wins && [r.boards.wins.v, r.boards.wins.rank, r.boards.wins.total], fast: r.boards.fast3 && [r.boards.fast3.v, r.boards.fast3.rank, r.boards.fast3.total] }; };
const link = async (dev, id, n = N2) => { const c = await app("/v1/app/link/start", { g: G, dev, n: N1 }); return web("/v1/link/accept", { code: c.code, id, n }); };
const score = (id, b, v, n = N2) => web("/v1/score", { g: G, b, v, id, n });

wr("d1", "execute", "civildot-count", "--local", "--file", "schema.sql");
const dev = spawn("npx", ["wrangler", "dev", "--local", "--port", PORT, "--env-file", "test.env", "--persist-to", state, "--test-scheduled"], { cwd: ROOT, shell: true, stdio: ["ignore", "pipe", "pipe"] });
let log = ""; dev.stdout.on("data", (d) => (log += d)); dev.stderr.on("data", (d) => (log += d));
try {
  for (let i = 0; ; i++) { try { if ((await fetch(B + "/")).ok) break; } catch {} if (i > 80) throw new Error("起動しない\n" + log); await new Promise((r) => setTimeout(r, 500)); }

  // ---- 1. 署名 ----
  const eg = '{"g":"voice-tact","dev":"0123456789abcdef","b":"fast3","ver":"0.1.0"}', eh = "5cfb9d6647b6bdd2eb81634c0b84290324b6180285218219353ab048e52cccb6";
  same("設計書の見本と同じ署名", createHmac("sha256", "test-key-not-secret").update("/v1/app/start\n" + eg).digest("hex"), eh);
  const s1 = await post("/v1/app/start", eg, { "x-app-sig": "v1 vt1 " + eh });
  same("見本の署名で始められる", [s1.s, s1.ticket.length <= 400, Number.isInteger(s1.seed) && s1.seed >= 0], [200, true, true]);
  same("番号に dev が入っていない", Buffer.from(s1.ticket.split(".")[0], "base64url").toString().includes("0123456789abcdef"), false);
  same("署名なし", (await post("/v1/app/start", eg)).error, "bad-signature");
  same("1文字ちがう本文", (await post("/v1/app/start", eg.replace("fast3", "fast4"), { "x-app-sig": "v1 vt1 " + eh })).s, 401);
  same("ちがうパスの署名", (await post("/v1/app/play", eg, { "x-app-sig": "v1 vt1 " + eh })).s, 401);
  same("知らない kid", (await post("/v1/app/start", eg, { "x-app-sig": "v1 vt9 " + eh })).s, 401);
  same("kid に constructor", (await post("/v1/app/start", eg, { "x-app-sig": "v1 constructor " + eh })).s, 401);
  same("ちがう作品の鍵", (await app("/v1/app/start", JSON.parse(eg), "other-test-key", "zz1")).error, "other-game");
  same("長すぎる本文", (await app("/v1/app/start", { ...JSON.parse(eg), pad: "x".repeat(600) })).s, 400);
  same("ブラウザー版の入口は、アプリの署名では開かない", (await post("/v1/score", eg, sig("/v1/score", eg))).s, 403);

  // ---- 2. 番号 ----
  const D = hex(), t1 = await app("/v1/app/start", { g: G, dev: D, b: "fast3", ver: "0.1.0" });
  same("短すぎる勝ち", (await app("/v1/app/score", { ticket: t1.ticket, dev: D, v: null, n: N1 })).error, "too-fast");
  for (const b of ["wins", "fast7", "constructor", 3, undefined]) same("始められない板 " + b, (await app("/v1/app/start", { g: G, dev: D, b, ver: "0.1.0" })).error, "bad-board");
  same("板なしで始める", (await app("/v1/app/start", { g: G, dev: D, b: null, ver: "0.1.0" })).s, 200);
  await new Promise((r) => setTimeout(r, 5200));
  same("本物の番号で勝つ", await app("/v1/app/score", { ticket: t1.ticket, dev: D, v: 7000, n: N1 }), { s: 200, linked: false, name: "あおいキツネ42", wins: { rank: 1, total: 1, v: 1 }, fast: { rank: 1, total: 1, v: 7000 }, first: { rank: 1, name: "あおいキツネ42", v: 7000 } });
  same("同じ番号の2回目", (await app("/v1/app/score", { ticket: t1.ticket, dev: D, v: 6000, n: N1 })).s, 409);
  same("2回目は何も変えない", await mine(D), { name: "あおいキツネ42", wins: [1, 1, 1], fast: [7000, 1, 1] });
  same("2つ同時に送っても1回", (await (async () => { const o = { ticket: forge(D, null, 60), dev: D, v: null, n: N1 }; return Promise.all([1, 2, 3].map(() => app("/v1/app/score", o))); })()).map((r) => r.s).sort(), [200, 409, 409]);
  same("別の dev", (await app("/v1/app/score", { ticket: forge(D, null, 60), dev: hex(), v: null, n: N1 })).error, "bad-ticket");
  same("書きかえた番号", (await app("/v1/app/score", { ticket: "A" + forge(D, null, 60).slice(1), dev: D, v: null, n: N1 })).error, "bad-ticket");
  same("期限切れ", (await app("/v1/app/score", { ticket: forge(D, null, 3 * 3600 + 5), dev: D, v: null, n: N1 })).error, "old-ticket");
  same("3時間の手前", (await app("/v1/app/score", { ticket: forge(D, null, 3 * 3600 - 30), dev: D, v: null, n: N1 })).s, 200);
  same("実際より長くかかった時間", (await win(D, 200000, "fast3", N1, 100)).error, "too-fast");
  same("とてもはやいで、ちょうどの時間", (await win(D, 101000, "fast3", N1, 100)).s, 200);
  same("下の外", (await win(D, 4999)).error, "out-of-range"); same("上の外", (await win(D, 420001, "fast3", N1, 9000)).error, "out-of-range");
  same("板なしの番号に時間", (await win(D, 9000, null)).error, "bad-board"); same("小数", (await win(D, 9000.5)).s, 400); same("文字", (await win(D, "9000")).s, 400);
  same("ほかの作品の鍵で、番号を使う", (await app("/v1/app/score", { ticket: forge(D, null, 60), dev: D, v: null, n: N1 }, "other-test-key", "zz1")).error, "other-game");
  same("勝ち数は、通った分だけ", (await mine(D)).wins, [4, 1, 1]);

  // ---- 遊ばれた回数 ----
  for (const p of ["play", "beat"]) same(p, (await app("/v1/app/" + p, { g: G, dev: D })).s, 204);
  same("回数に入る", [(await (await fetch(B + "/v1/totals")).json()).totals[G], (await (await fetch(B + "/v1/live?g=" + G)).json()).now], [1, 1]);
  same("leave", (await app("/v1/app/leave", { g: G, dev: D })).s, 204);
  same("いなくなる", (await (await fetch(B + "/v1/live?g=" + G)).json()).now, 0);

  // ---- 3. つなぐ ----
  const A = hex(); await score(A, "wins", 10); await score(A, "fast3", 6500); await web("/v1/score", { g: "kawamuki", b: "day", v: 50, id: A, n: N2 });
  const other = hex(); await score(other, "wins", 12, N3);
  same("つなぐ前は別の人", [await mine(A), await mine(D)], [{ name: "ねむいクマ15", wins: [10, 2, 3], fast: [6500, 1, 2] }, { name: "あおいキツネ42", wins: [4, 3, 3], fast: [7000, 2, 2] }]);
  const nameA = (await mine(A)).name, c = await app("/v1/app/link/start", { g: G, dev: D, n: N1 });
  same("番号の形", [/^[2-9A-HJKMNP-Z]{8}$/.test(c.code), c.url === "http://127.0.0.1:8804/link/#" + c.code, Math.abs(c.until - Date.now() - 600000) < 3000], [true, true, true]);
  same("待っている", await app("/v1/app/link/state", { dev: D, code: c.code }), { s: 200, state: "wait", name: null });
  same("ほかのアプリからは見えない", (await app("/v1/app/link/state", { dev: hex(), code: c.code })).state, "gone");
  const look = await web("/v1/link/look", { code: c.code.toLowerCase().replace(/(....)/, "$1-"), id: A, n: N2 });
  same("聞くための名前", look, { s: 200, game: G, appName: "あおいキツネ42", myName: nameA, same: false });
  same("見ただけでは変わらない", (await mine(A)).wins, [10, 2, 3]);
  same("よそのサイトからは断る", (await post("/v1/link/accept", { code: c.code, id: A, n: N2 }, { origin: "https://example.com" })).s, 403);
  same("ちがう番号", (await web("/v1/link/accept", { code: "22222222", id: A, n: N2 })).s, 404);
  same("はい", await web("/v1/link/accept", { code: c.code, id: A, n: N2 }), { s: 200, ok: true, name: nameA });
  same("2回目は使えない", (await web("/v1/link/accept", { code: c.code, id: other, n: N3 })).s, 404);
  same("アプリに伝わる", await app("/v1/app/link/state", { dev: D, code: c.code }), { s: 200, state: "linked", name: nameA });
  same("足し算とよい方・人数が1人へる", await mine(A), { name: nameA, wins: [14, 1, 2], fast: [6500, 1, 1] });
  same("ほかのゲームの記録はそのまま", (await web("/v1/mine", { g: "kawamuki", id: A })).boards.day.v, 50);
  const w2 = await win(D, 6000); same("つないだあとの勝ち（アプリ）", [w2.linked, w2.name, w2.wins.v, w2.fast.v], [true, nameA, 15, 6000]);
  const b2 = await score(A, "wins", 11, N3); same("つないだあとの勝ち（ブラウザー。あだ名は変わらない）", [b2.name, b2.me.v], [nameA, 16]);
  same("少ない合計が来ても減らない", (await score(A, "wins", 3)).me.v, 16);
  same("もう一度つないでも同じ", [(await link(D, A)).ok, (await mine(A)).wins[0]], [true, 16]);
  same("もうつながっていると分かる", (await web("/v1/link/look", { code: (await app("/v1/app/link/start", { g: G, dev: D, n: N1 })).code, id: A, n: N2 })).same, true);

  // ---- つなぎ直し・2台目のブラウザー ----
  const P = hex(); await score(P, "wins", 5, N3); const nameP = (await mine(P)).name;
  same("別のブラウザーへつなぐ", (await link(D, P, N3)).name, nameP);
  same("前のブラウザーの分もまとまる（アプリ5＋前11＋今5）", [await mine(P), await mine(A)], [{ name: nameP, wins: [21, 1, 2], fast: [6000, 1, 1] }, { name: nameP, wins: [21, 1, 2], fast: [6000, 1, 1] }]);
  same("前のブラウザーで勝っても、2重に数えない", (await score(A, "wins", 12)).me.v, 22);
  same("今のブラウザーで勝つ", (await score(P, "wins", 6, N3)).me.v, 23);
  const D2 = hex(); await win(D2); await win(D2); await link(D2, A);
  same("2つ目のアプリを、前のブラウザーからつなぐ", (await mine(P)).wins, [25, 1, 2]);
  same("あだ名の引き直しは、どちらからでも", [(await web("/v1/name", { id: A, n: [2, 2, 22] })).name, (await mine(P)).name], ["きいろいペンギン22", "きいろいペンギン22"]);

  // ---- はずす ----
  same("はずす", (await app("/v1/app/unlink", { dev: D2 })).ok, true);
  same("記録はブラウザー側に残る", (await mine(P)).wins[0], 25);
  same("はずした番号は使えない", [(await win(D2)).s, (await app("/v1/app/start", { g: G, dev: D2, b: null, ver: "1" })).s, (await app("/v1/app/link/start", { g: G, dev: D2, n: N1 })).s, (await app("/v1/app/forget", { dev: D2 })).s], [410, 410, 410, 410]);
  same("はずしたあとも、足し算は合う", (await score(P, "wins", 7, N3)).me.v, 26);
  same("つないでいないアプリをはずす", (await app("/v1/app/unlink", { dev: hex() })).ok, false);

  // ---- 消す ----
  const f = await app("/v1/app/forget", { dev: D }); same("つないだアプリからは消せない", [f.s, f.error], [409, "linked"]);
  same("何も消えていない", [(await mine(P)).wins[0], (await web("/v1/mine", { g: "kawamuki", id: P })).boards.day.v], [26, 50]);
  const Q = hex(), D3 = hex(); await score(Q, "wins", 3); await win(D3); await link(D3, Q);
  same("サイトから消す", (await web("/v1/forget", { id: Q })).ok, true);
  same("消えたあとのアプリは、つながっていない・0から", await (async () => { const r = await win(D3); await app("/v1/app/forget", { dev: D3 }); return [r.linked, r.wins.v]; })(), [false, 1]);
  same("アプリの分も、つながりも消える", [await mine(Q), await mine(D3), sql(`SELECT COUNT(*) AS n FROM links WHERE bid='${Q}' OR who='${D3}'`)[0].n, sql(`SELECT COUNT(*) AS n FROM sums WHERE who IN ('${Q}','${D3}')`)[0].n], [{ name: null, wins: null, fast: null }, { name: null, wins: null, fast: null }, 0, 0]);
  const D4 = hex(); await win(D4); await app("/v1/app/forget", { dev: D4 }); same("つながない人が消す", await mine(D4), { name: null, wins: null, fast: null });

  // ---- 同じ番号を2台が使う ----
  const T2 = hex(), two = await Promise.all([forge(T2, null, 60), forge(T2, null, 90)].map((ticket) => app("/v1/app/score", { ticket, dev: T2, v: null, n: N1 })));
  same("2台が同時に勝っても、両方数える", [two.map((r) => r.s), (await mine(T2)).wins[0]], [[200, 200], 2]);
  await Promise.all([1, 2].map(() => app("/v1/app/beat", { g: G, dev: T2 }))); same("いま◯人は1人", (await (await fetch(B + "/v1/live?g=" + G)).json()).now, 1);
  const k1 = await app("/v1/app/link/start", { g: G, dev: T2, n: N1 }), k2 = await app("/v1/app/link/start", { g: G, dev: T2, n: N1 });
  same("つなぐ番号は、あとから出した方だけ使える", [(await app("/v1/app/link/state", { dev: T2, code: k1.code })).state, (await app("/v1/app/link/state", { dev: T2, code: k2.code })).state], ["gone", "wait"]);

  // ---- 期限・掃除・送りすぎ ----
  const D5 = hex(), old = await app("/v1/app/link/start", { g: G, dev: D5, n: N1 }); sql(`UPDATE link_codes SET until = 1 WHERE code='${old.code}'`); sql("UPDATE used_tickets SET until = 1");
  same("期限切れのつなぐ番号", [(await web("/v1/link/look", { code: old.code, id: Q, n: N2 })).s, (await app("/v1/app/link/state", { dev: D5, code: old.code })).state], [404, "gone"]);
  await fetch(B + "/__scheduled?cron=5+*+*+*+*"); await new Promise((r) => setTimeout(r, 1000));
  same("掃除", [sql("SELECT COUNT(*) AS n FROM used_tickets")[0].n, sql(`SELECT COUNT(*) AS n FROM link_codes WHERE code='${old.code}'`)[0].n], [0, 0]);
  const many = []; for (let i = 0; i < 13; i++) many.push((await post("/v1/link/look", { code: "33333333", id: Q, n: N2 }, { ...HOST, "cf-connecting-ip": "10.9.9.9" })).s);
  same("つなぐ番号の当てずっぽうは、10回で止まる", [many[0], many.at(-1)], [404, 429]);
  const all = JSON.stringify([await (await fetch(B + "/v1/scores?g=" + G)).json(), await (await fetch(B + "/v1/records")).json()]);
  same("だれでも読める答えに、番号が無い", /[0-9a-f]{16}/.test(all), false);
  same("受け口の失敗（503）が無い", /Error|✘/.test(log) ? log.match(/.*(Error|✘).*/)[0] : "", "");
} catch (e) { bad++; console.log("× 途中で止まった", e, log.slice(-1500)); }
finally { try { execFileSync("taskkill", ["/pid", String(dev.pid), "/T", "/F"], { stdio: "ignore" }); } catch { dev.kill(); } await new Promise((r) => setTimeout(r, 800)); try { fs.rmSync(state, { recursive: true, force: true }); } catch {} }
console.log(bad ? `× ${bad} こ失敗` : "○ 全部通った", `（${good}/${good + bad}）`); process.exit(bad ? 1 : 0);
