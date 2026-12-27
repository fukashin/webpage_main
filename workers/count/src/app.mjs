// アプリ（デスクトップ版）用の入口と、ブラウザーとつなぐ所。約束は docs/アプリの記録.md
// Origin のかわりに、見出し x-app-sig の署名を見る。secret の APP_KEYS と TICKET_KEY が無いあいだは、アプリの入口は 404（開いていない）
// アプリの番号（dev）とブラウザーの番号（id）は本人の証拠になるので、返事・ログに出さない
import { BOARDS, nameOf } from "./boards.mjs";
import { SUM_BOARDS, better, boardOf, empty, fromAllowedSite, games, isBid, jstDay, myPlace, nameNow, ownerOf, resum, tooMany, topOf, writeBest, writeSum } from "./lib.mjs";

const TICKET_SEC = 3 * 3600;     // 始めてから、勝ちを送れるまでの長さ（止めて休む人のため長め）
const WIN_SEC = 5;               // これより短い勝ちは断る
const SLACK_MS = 5000;           // 時間の確かめの、ゆるみ
const CODE_SEC = 600;
const CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";   // まぎらわしい字（0 1 I L O）をぬいた31文字
const enc = new TextEncoder();
const nowSec = () => Math.floor(Date.now() / 1000);

const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const no = (status, error) => reply({ error }, status);

const hmacKey = (text, use) => crypto.subtle.importKey("raw", enc.encode(text), { name: "HMAC", hash: "SHA-256" }, false, [use]);
const unhex = (s) => Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16));
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** 署名を確かめて { m: 本文, games: その鍵で送れる作品 } を返す。だめなら Response */
async function signed(req, env, path) {
  const text = await req.text();
  if (text.length > 600) return no(400, "bad-body");
  const h = /^v1 ([a-z0-9]{1,16}) ([0-9a-f]{64})$/.exec(req.headers.get("x-app-sig") || "");
  const keys = JSON.parse(env.APP_KEYS), k = h && Object.hasOwn(keys, h[1]) ? keys[h[1]] : null;
  if (!k || !(await crypto.subtle.verify("HMAC", await hmacKey(k.key, "verify"), unhex(h[2]), enc.encode(path + "\n" + text)))) return no(401, "bad-signature");
  let m;
  try { m = JSON.parse(text); } catch { m = null; }
  if (!m || typeof m !== "object" || !isBid(m.dev)) return no(400, "bad-body");
  if (m.g !== undefined && !k.g.includes(m.g)) return no(403, "other-game");
  return { m, games: k.g };
}

// ---------- 1回限りの番号（ticket） ----------
// 中身は作品・板・始めた時刻・でたらめな番号・seed。dev は中身に入れず、署名の材料にだけ使う（別の dev では合わない）
const ticketText = (body, dev) => enc.encode(body + "\n" + dev);
async function makeTicket(env, dev, t) {
  const body = b64(enc.encode(JSON.stringify(t)));
  return body + "." + b64(await crypto.subtle.sign("HMAC", await hmacKey(env.TICKET_KEY, "sign"), ticketText(body, dev)));
}
async function readTicket(env, dev, ticket) {
  if (typeof ticket !== "string" || !/^[\w-]{1,300}\.[\w-]{43}$/.test(ticket)) return null;
  const [body, sig] = ticket.split(".");
  let bytes;
  try { bytes = unb64(sig); } catch { return null; }
  if (!(await crypto.subtle.verify("HMAC", await hmacKey(env.TICKET_KEY, "verify"), bytes, ticketText(body, dev)))) return null;
  return JSON.parse(new TextDecoder().decode(unb64(body)));
}

/** 試合を始める。b は速さの板（rate のある板）か null */
async function start(env, { m }) {
  if (!Object.hasOwn(BOARDS, m.g) || typeof m.ver !== "string" || m.ver.length > 20) return no(400, "bad-body");
  if (m.b !== null && !(typeof m.b === "string" && boardOf(m.g, m.b)?.rate)) return no(400, "bad-board");
  if ((await ownerOf(env, m.dev)).off) return no(410, "dev-gone");
  const [seed] = crypto.getRandomValues(new Uint32Array(1)), x = b64(crypto.getRandomValues(new Uint8Array(12)));
  return reply({ ticket: await makeTicket(env, m.dev, { g: m.g, b: m.b, t: Date.now(), x, seed }), seed });
}

/** 勝った。足し算の板に1、速さの板に v。アプリからは合計を受け取らない */
async function score(env, { m, games: mine }) {
  const name = nameOf(m.n), t = await readTicket(env, m.dev, m.ticket);
  if (!name || !(m.v === null || Number.isInteger(m.v))) return no(400, "bad-body");
  if (!t) return no(400, "bad-ticket");
  if (!mine.includes(t.g)) return no(403, "other-game");
  const took = Date.now() - t.t, def = t.b && boardOf(t.g, t.b);
  if (took > TICKET_SEC * 1000) return no(400, "old-ticket");
  if (took < WIN_SEC * 1000) return no(400, "too-fast");
  if (m.v !== null) {
    if (!def?.rate) return no(400, "bad-board");
    if (m.v < def.min || m.v > def.max) return no(400, "out-of-range");
    if (m.v > took * def.rate + SLACK_MS) return no(400, "too-fast");
  }
  const who = await ownerOf(env, m.dev);
  if (who.off) return no(410, "dev-gone");
  const sums = SUM_BOARDS.filter((s) => s.g === t.g);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO used_tickets (nonce, until) VALUES (?1, ?2)").bind(t.x, Math.floor(t.t / 1000) + TICKET_SEC + 60),   // 2回目は、ここで batch ごと取り消しになる
      // つないだあとは、ブラウザーのあだ名を使う（アプリの n では上書きしない）
      env.DB.prepare("INSERT INTO players (bid, name) SELECT COALESCE((SELECT bid FROM links WHERE who = ?1), ?1), ?2 WHERE true ON CONFLICT (bid) DO UPDATE SET name = excluded.name WHERE NOT EXISTS (SELECT 1 FROM links WHERE who = ?1)").bind(m.dev, name),
      ...sums.flatMap((s) => [
        env.DB.prepare("INSERT INTO sums (who, g, b, v) VALUES (?1, ?2, ?3, 1) ON CONFLICT (who, g, b) DO UPDATE SET v = MIN(?4, v + 1)").bind(m.dev, s.g, s.b, s.max),
        writeSum(env, m.dev, s),
      ]),
      ...(m.v === null ? [] : [writeBest(env, m.dev, t.g, t.b, m.v)]),
    ]);
  } catch (e) {
    if (/UNIQUE constraint failed: used_tickets/.test(String(e.message) + String(e.cause?.message))) return no(409, "used-ticket");
    throw e;
  }
  const { bid } = await ownerOf(env, m.dev), main = m.v === null ? sums[0]?.b : t.b;
  const [now, wins, fast, first] = await Promise.all([
    nameNow(env, bid), sums[0] ? myPlace(env, t.g, sums[0].b, bid) : null, m.v === null ? null : myPlace(env, t.g, t.b, bid), main ? topOf(env, t.g, main, "7d", 1) : null,
  ]);
  return reply({ name: now, wins, fast, first: first?.top[0] || null });
}

// ---------- つなぐ・はずす・消す ----------
const newCode = () => { let s = ""; while (s.length < 8) for (const x of crypto.getRandomValues(new Uint8Array(16))) if (x < 248 && s.length < 8) s += CODE_LETTERS[x % 31]; return s; };
const cleanCode = (c) => (typeof c === "string" && c.length <= 20 ? c.toUpperCase().replace(/[^0-9A-Z]/g, "") : "");
const openCode = (env, code) => env.DB.prepare("SELECT dev, g, n FROM link_codes WHERE code = ?1 AND state = 'wait' AND until > ?2").bind(cleanCode(code), nowSec()).first();

async function linkStart(env, { m }) {
  if (!m.g || !nameOf(m.n)) return no(400, "bad-body");
  if ((await ownerOf(env, m.dev)).off) return no(410, "dev-gone");
  const code = newCode(), until = nowSec() + CODE_SEC;
  await env.DB.batch([   // 開いている番号は、1台に1つだけ
    env.DB.prepare("DELETE FROM link_codes WHERE dev = ?1").bind(m.dev),
    env.DB.prepare("INSERT INTO link_codes (code, dev, g, n, until, state) VALUES (?1, ?2, ?3, ?4, ?5, 'wait')").bind(code, m.dev, m.g, JSON.stringify(m.n), until),
  ]);
  return reply({ code, url: env.LINK_URL + "#" + code, until: until * 1000 });
}

async function linkState(env, { m }) {
  const c = await env.DB.prepare("SELECT state, until FROM link_codes WHERE code = ?1 AND dev = ?2").bind(cleanCode(m.code), m.dev).first();
  if (c?.state === "linked") return reply({ state: "linked", name: await nameNow(env, (await ownerOf(env, m.dev)).bid) });
  return reply({ state: c && c.until > nowSec() ? "wait" : "gone", name: null });
}

/** はずす。それまでの記録はブラウザー側に残す。この dev は使えなくなる（同じ勝ちを2回数えないため、アプリは新しい dev を作って0から） */
async function unlink(env, { m }) {
  const r = await env.DB.prepare("UPDATE links SET off = 1 WHERE who = ?1").bind(m.dev).run();
  return reply({ ok: r.meta.changes > 0 });
}

/** アプリの「記録を消す」。つないでいるときは、持ち主の記録のうち、この鍵の作品の分だけ消す（ほかのゲームの記録とあだ名には触らない） */
async function forgetApp(env, { m, games: mine }) {
  const { bid, off } = await ownerOf(env, m.dev), g = JSON.stringify(mine);
  if (off) return no(410, "dev-gone");   // はずしたあとは、持ち主の記録に触らせない
  await env.DB.batch([
    env.DB.prepare("DELETE FROM scores WHERE bid = ?1 AND g IN (SELECT value FROM json_each(?2))").bind(bid, g),
    env.DB.prepare("DELETE FROM sums WHERE g IN (SELECT value FROM json_each(?2)) AND (who = ?1 OR who IN (SELECT who FROM links WHERE bid = ?1))").bind(bid, g),
    env.DB.prepare("DELETE FROM links WHERE who = ?1").bind(m.dev),
    env.DB.prepare("DELETE FROM link_codes WHERE dev = ?1").bind(m.dev),
    env.DB.prepare("DELETE FROM players WHERE bid = ?1 AND NOT EXISTS (SELECT 1 FROM scores WHERE bid = ?1)").bind(bid),
  ]);
  return reply({ ok: true });
}

const LOW = JSON.stringify(Object.entries(BOARDS).flatMap(([g, bs]) => Object.keys(bs).filter((b) => better(bs[b]).fn === "MIN").map((b) => g + "/" + b)));
const SUMS = JSON.stringify(SUM_BOARDS.map((s) => s.g + "/" + s.b));
/** from（アプリか、前のブラウザー）の記録を、つながりごと to へ移す */
function merge(env, from, to, name) {
  // まだだれともつながっていないブラウザーは、これまで送ってきた合計を「元の数」にする
  const base = (bid) => env.DB.prepare("INSERT OR IGNORE INTO sums (who, g, b, v) SELECT bid, g, b, MAX(v) FROM scores WHERE bid = ?1 AND g || '/' || b IN (SELECT value FROM json_each(?2)) AND NOT EXISTS (SELECT 1 FROM links WHERE bid = ?1) GROUP BY g, b").bind(bid, SUMS);
  return [
    base(from), base(to),
    env.DB.prepare(`INSERT INTO scores (g, b, day, bid, v) SELECT g, b, day, ?2, v FROM scores WHERE bid = ?1 ON CONFLICT (g, b, day, bid) DO UPDATE SET
      v = CASE WHEN excluded.g || '/' || excluded.b IN (SELECT value FROM json_each(?3)) THEN MIN(scores.v, excluded.v) ELSE MAX(scores.v, excluded.v) END`).bind(from, to, LOW),
    env.DB.prepare("DELETE FROM scores WHERE bid = ?1").bind(from),
    env.DB.prepare("UPDATE links SET bid = ?2 WHERE bid = ?1").bind(from, to),
    env.DB.prepare("INSERT INTO links (who, bid, day, off) VALUES (?1, ?2, ?3, 0) ON CONFLICT (who) DO UPDATE SET bid = excluded.bid, day = excluded.day").bind(from, to, jstDay()),
    ...SUM_BOARDS.map((s) => resum(env, to, s)),
    env.DB.prepare("DELETE FROM players WHERE bid = ?1").bind(from),
    env.DB.prepare("INSERT OR IGNORE INTO players (bid, name) VALUES (?1, ?2)").bind(to, name),
  ];
}

/** サイトの /link/ から。look は聞くための名前を返すだけで、何も変えない */
async function fromPage(req, env, act) {
  if (!fromAllowedSite(req, env)) return empty(403);
  if (env.LINK_LIMIT && !(await env.LINK_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "-" })).success) return empty(429);
  const text = await req.text();
  let m;
  try { m = text.length <= 300 ? JSON.parse(text) : null; } catch { m = null; }
  const name = m && nameOf(m.n);
  if (!m || !isBid(m.id) || !name) return empty(400);
  const c = await openCode(env, m.code);
  if (!c) return withCors(no(404, "gone"));
  const app = await ownerOf(env, c.dev), me = await ownerOf(env, m.id), myName = (await nameNow(env, me.bid)) || name;
  if (act === "look") return withCors(reply({ game: c.g, appName: (await nameNow(env, app.bid)) || nameOf(JSON.parse(c.n)), myName, same: app.bid === me.bid }));
  // 番号は1回限り。先に取った方だけが進む
  const took = await env.DB.prepare("UPDATE link_codes SET state = 'linked' WHERE code = ?1 AND state = 'wait'").bind(cleanCode(m.code)).run();
  if (!took.meta.changes || app.off) return withCors(no(404, "gone"));
  if (app.bid !== me.bid) {
    try { await env.DB.batch(merge(env, app.bid, me.bid, name)); } catch (e) {
      await env.DB.prepare("UPDATE link_codes SET state = 'wait' WHERE code = ?1").bind(cleanCode(m.code)).run();
      throw e;
    }
  }
  return withCors(reply({ ok: true, name: myName }));
}
const withCors = (res) => { res.headers.set("access-control-allow-origin", "*"); return res; };

const APP = { "/v1/app/start": start, "/v1/app/score": score, "/v1/app/link/start": linkStart, "/v1/app/link/state": linkState, "/v1/app/unlink": unlink, "/v1/app/forget": forgetApp };
const COUNT = { "/v1/app/play": "play", "/v1/app/beat": "beat", "/v1/app/leave": "leave" };

/** この file の入口なら Response、ちがえば null。count(env, kind, g, id) は、遊ばれた回数を数える所（ブラウザー版と同じ物） */
export async function appRoute(req, env, path, count) {
  if (path === "/v1/link/look") return fromPage(req, env, "look");
  if (path === "/v1/link/accept") return fromPage(req, env, "accept");
  if (!APP[path] && !COUNT[path]) return null;
  if (!env.APP_KEYS || !env.TICKET_KEY) return empty(404);
  if (path !== "/v1/app/beat" && path !== "/v1/app/leave" && (await tooMany(req, env))) return empty(429);
  const s = await signed(req, env, path);
  if (s instanceof Response) return s;
  if (APP[path]) return APP[path](env, s);
  if (!games(env).includes(s.m.g)) return no(400, "bad-body");
  await count(env, COUNT[path], s.m.g, s.m.dev);
  return new Response(null, { status: 204 });
}

export const appCleanup = (env) => [
  env.DB.prepare("DELETE FROM used_tickets WHERE until < ?1").bind(nowSec()),
  env.DB.prepare("DELETE FROM link_codes WHERE until < ?1").bind(nowSec() - 3600),
];
