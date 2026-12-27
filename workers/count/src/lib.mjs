// 受け口の、どの入口からも使う小さな部品（ブラウザー版 index.js と、アプリ用 app.mjs）
import { BOARDS } from "./boards.mjs";

export const cors = { "access-control-allow-origin": "*" };

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...cors, ...extra },
  });
}
export const empty = (status = 204) => new Response(null, { status, headers: cors });

export function games(env) { return (env.GAMES || "").split(",").map((s) => s.trim()).filter(Boolean); }

// 日本時間の日付（YYYY-MM-DD）。offsetDays で前後にずらす
export function jstDay(ms = Date.now(), offsetDays = 0) {
  return new Date(ms + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);
}
export function addDays(day, n) {
  return new Date(Date.parse(day + "T00:00:00Z") + n * 86400e3).toISOString().slice(0, 10);
}

// 合図はゲームのページ（civildot.dev や aitrpglorenest.uk とそのサブドメイン）からだけ受ける
export function fromAllowedSite(req, env) {
  const src = req.headers.get("origin") || req.headers.get("referer") || "";
  let host;
  try { host = new URL(src).hostname; } catch { return false; }
  return (env.ALLOW_HOSTS || "").split(",").map((s) => s.trim()).filter(Boolean)
    .some((d) => host === d || host.endsWith("." + d));
}

// 短い間に送りすぎる所を止める（IP は Cloudflare の中で数えるのに使うだけで、残さない）
export async function tooMany(req, env) {
  if (!env.LIMIT) return false;
  const { success } = await env.LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "-" });
  return !success;
}

// ---------- 人の記録 ----------
export const SCORE_PERIODS = { "7d": 7, "30d": 30, all: 0 }; // きょうをふくむ直近◯日。all は歴代
export const sinceDay = (p) => (SCORE_PERIODS[p] ? jstDay(Date.now(), -(SCORE_PERIODS[p] - 1)) : "0000-00-00");
export const isBid = (x) => typeof x === "string" && /^[0-9a-f]{16}$/.test(x);
export const better = (def) => (def.order === "low" ? { fn: "MIN", dir: "ASC", op: "<" } : { fn: "MAX", dir: "DESC", op: ">" });
export const boardOf = (g, b) => (Object.hasOwn(BOARDS, g) && Object.hasOwn(BOARDS[g], b) ? BOARDS[g][b] : null);

/** 直近7日の、その板での自分の順位（同じ値は同じ順位）。記録が無ければ null */
export async function myPlace(env, g, b, bid) {
  const { fn, op } = better(boardOf(g, b));
  const r = await env.DB.prepare(
    `WITH t AS (SELECT bid, ${fn}(v) AS v FROM scores WHERE g = ?1 AND b = ?2 AND day >= ?3 GROUP BY bid), m AS (SELECT v FROM t WHERE bid = ?4)
     SELECT (SELECT v FROM m) AS v, (SELECT COUNT(*) FROM t) AS total, 1 + (SELECT COUNT(*) FROM t WHERE v ${op} (SELECT v FROM m)) AS rank`,
  ).bind(g, b, sinceDay("7d"), bid).first();
  return r && r.v != null ? { rank: r.rank, total: r.total, v: r.v } : null;
}

export async function topOf(env, g, b, period, limit) {
  const { fn, dir } = better(boardOf(g, b));
  const { results } = await env.DB.prepare(
    `SELECT p.name AS name, ${fn}(s.v) AS v, COUNT(*) OVER () AS total FROM scores s JOIN players p ON p.bid = s.bid
     WHERE s.g = ?1 AND s.b = ?2 AND s.day >= ?3 GROUP BY s.bid ORDER BY v ${dir}, MIN(s.day), s.bid LIMIT ?4`,
  ).bind(g, b, sinceDay(period), limit).all();
  const top = [];
  results.forEach((r, i) => top.push({ rank: i && top[i - 1].v === r.v ? top[i - 1].rank : i + 1, name: r.name, v: r.v }));
  return { total: results.length ? results[0].total : 0, top };
}

export const savePlayer = (env, bid, name) =>
  env.DB.prepare("INSERT INTO players (bid, name) VALUES (?1, ?2) ON CONFLICT (bid) DO UPDATE SET name = ?2 WHERE name <> ?2").bind(bid, name);

// ---------- つながり（links）: アプリの番号・前に使っていたブラウザーの番号 → いまの持ち主のブラウザーの番号 ----------
/** その番号の記録が、だれの物として並ぶか。つないでいなければ自分。linked = だれかとつながっている。off = はずしたアプリの番号（もう使えない） */
export async function ownerOf(env, who) {
  const r = await env.DB.prepare("SELECT (SELECT bid FROM links WHERE who = ?1) AS up, (SELECT off FROM links WHERE who = ?1) AS off, EXISTS (SELECT 1 FROM links WHERE bid = ?1) AS down").bind(who).first();
  return { bid: r.up || who, linked: !!(r.up || r.down), off: !!r.off };
}
export const nameNow = async (env, bid) => { const p = await env.DB.prepare("SELECT name FROM players WHERE bid = ?1").bind(bid).first(); return p ? p.name : null; };

// 足し算の板（boards.mjs の sum）。sums に1台ずつの元の数、scores に全部を足した数を置く
export const SUM_BOARDS = Object.entries(BOARDS).flatMap(([g, bs]) => Object.entries(bs).filter(([, d]) => d.sum).map(([b, d]) => ({ g, b, max: d.max })));
const OWNER = "COALESCE((SELECT bid FROM links WHERE who = ?1), ?1)";
const GROUP_SUM = (g, b, bid) => `(SELECT COALESCE(SUM(v), 0) FROM sums WHERE g = ${g} AND b = ${b} AND (who = ${bid} OR who IN (SELECT who FROM links WHERE bid = ${bid})))`;
/** who の持ち主の、きょうの記録を「全部を足した数」にする。sums を書いた後に、同じ batch で呼ぶ */
export const writeSum = (env, who, { g, b, max }) => env.DB.prepare(
  `INSERT INTO scores (g, b, day, bid, v) SELECT ?2, ?3, ?4, o.bid, MIN(?5, ${GROUP_SUM("?2", "?3", "o.bid")}) FROM (SELECT ${OWNER} AS bid) o WHERE true
   ON CONFLICT (g, b, day, bid) DO UPDATE SET v = excluded.v`).bind(who, g, b, jstDay(), max);
/** 値の板に、who の持ち主の記録として書く（同じ日は、よい方だけ） */
export const writeBest = (env, who, g, b, v) => env.DB.prepare(
  `INSERT INTO scores (g, b, day, bid, v) SELECT ?2, ?3, ?4, ${OWNER}, ?5 WHERE true ON CONFLICT (g, b, day, bid) DO UPDATE SET v = excluded.v WHERE excluded.v ${better(boardOf(g, b)).op} scores.v`).bind(who, g, b, jstDay(), v);
/** 足し算の板の、いちばん新しい日の記録を足し直す（つないだ・消したあと。遊んでいない日に記録を作らない） */
export const resum = (env, bid, { g, b, max }) => env.DB.prepare(
  `UPDATE scores SET v = MIN(?4, ${GROUP_SUM("?2", "?3", "?1")}) WHERE g = ?2 AND b = ?3 AND bid = ?1 AND day = (SELECT MAX(day) FROM scores WHERE g = ?2 AND b = ?3 AND bid = ?1)`).bind(bid, g, b, max);
