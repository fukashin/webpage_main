// count.civildot.dev — 各ゲーム共通の「遊ばれた回数」と「いま◯人」の受け口（決まりは docs/集計のしかた.md）
// 記録するのは「日付・作品名・回数」と「作品名・タブの使い捨て番号・最後の合図の時刻」、
// ゲームの記録（スコア）が出たときの「作品名・板・値・日付・ブラウザの番号・自動のあだ名」だけ。IP・名前・Cookie は残さない。
import CLIENT from "./client/c.js";
import { BOARDS, nameOf } from "./boards.mjs";

const LIVE_SEC = 120;          // この秒数、合図がなければ「いま◯人」から外す
const PERIODS = [              // ランキングの期間（日本時間の昨日までの◯日）。▲▼ は、同じ長さだけ前の順位とくらべる（7d なら1週間前）
  { key: "1d", days: 1 },
  { key: "7d", days: 7 },         // サイトに出すのはこれ（2026-12-24 ユーザー「1週間ごとにしよう」）
  { key: "30d", days: 30 },
];

const SITE = "site";          // サイトそのもの（ドットピアの訪問者）。順位には入れない

const cors = { "access-control-allow-origin": "*" };

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...cors, ...extra },
  });
}
const empty = (status = 204) => new Response(null, { status, headers: cors });

function games(env) { return (env.GAMES || "").split(",").map((s) => s.trim()).filter(Boolean); }

// 日本時間の日付（YYYY-MM-DD）。offsetDays で前後にずらす
function jstDay(ms = Date.now(), offsetDays = 0) {
  return new Date(ms + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);
}
function addDays(day, n) {
  return new Date(Date.parse(day + "T00:00:00Z") + n * 86400e3).toISOString().slice(0, 10);
}

// 合図はゲームのページ（civildot.dev や aitrpglorenest.uk とそのサブドメイン）からだけ受ける
function fromAllowedSite(req, env) {
  const src = req.headers.get("origin") || req.headers.get("referer") || "";
  let host;
  try { host = new URL(src).hostname; } catch { return false; }
  return (env.ALLOW_HOSTS || "").split(",").map((s) => s.trim()).filter(Boolean)
    .some((d) => host === d || host.endsWith("." + d));
}

async function readSignal(req, env) {
  const text = await req.text();
  if (text.length > 200) return null;
  let b;
  try { b = JSON.parse(text); } catch { return null; }
  if (!b || typeof b.g !== "string" || typeof b.id !== "string") return null;
  if ((b.g !== SITE && !games(env).includes(b.g)) || !/^[0-9a-f]{16}$/.test(b.id)) return null;
  return b;
}

const upsertLive = (env, g, id, now) =>
  env.DB.prepare("INSERT INTO live (g, id, t) VALUES (?1, ?2, ?3) ON CONFLICT (g, id) DO UPDATE SET t = ?3").bind(g, id, now);

// 短い間に送りすぎる所を止める（IP は Cloudflare の中で数えるのに使うだけで、残さない）
async function tooMany(req, env) {
  if (!env.LIMIT) return false;
  const { success } = await env.LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "-" });
  return !success;
}

async function signal(req, env, kind) {
  if (!fromAllowedSite(req, env)) return empty(403);
  if (kind === "play" && (await tooMany(req, env))) return empty(429);
  const b = await readSignal(req, env);
  if (!b) return empty(400);
  const now = Math.floor(Date.now() / 1000);
  if (kind === "play") {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO plays (day, g, n) VALUES (?1, ?2, 1) ON CONFLICT (day, g) DO UPDATE SET n = n + 1").bind(jstDay(), b.g),
      env.DB.prepare("INSERT INTO totals (g, n) VALUES (?1, 1) ON CONFLICT (g) DO UPDATE SET n = n + 1").bind(b.g),
      upsertLive(env, b.g, b.id, now),
    ]);
  } else if (kind === "beat") {
    await upsertLive(env, b.g, b.id, now).run();
  } else {
    await env.DB.prepare("DELETE FROM live WHERE g = ?1 AND id = ?2").bind(b.g, b.id).run();
  }
  return empty();
}

async function live(url, env) {
  const since = Math.floor(Date.now() / 1000) - LIVE_SEC;
  const { results } = await env.DB.prepare("SELECT g, COUNT(*) AS n FROM live WHERE t > ?1 GROUP BY g").bind(since).all();
  const now = Object.fromEntries(games(env).map((g) => [g, 0]));
  for (const r of results) if (r.g in now) now[r.g] = r.n;
  const g = url.searchParams.get("g");
  const head = { "cache-control": "public, max-age=20" };
  if (g) return games(env).includes(g) ? json({ g, now: now[g] }, 200, head) : json({ error: "unknown game" }, 404);
  return json({ now }, 200, head);
}

/** 作品ごとの、数え始めてからの累計（0 回の作品は入れない） */
async function totals(env) {
  const { results } = await env.DB.prepare("SELECT g, n FROM totals").all();
  const list = games(env);
  return json({ totals: Object.fromEntries(results.filter((r) => list.includes(r.g) && r.n > 0).map((r) => [r.g, r.n])) }, 200, { "cache-control": "public, max-age=60" });
}

// 町のにぎわい: いまサイトを開いているタブの数と、きょう（日本時間）来たブラウザの数（同じブラウザは1日1回）と、その累計
async function visitors(env) {
  const since = Math.floor(Date.now() / 1000) - LIVE_SEC;
  const [now, today, total] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM live WHERE g = ?1 AND t > ?2").bind(SITE, since).first(),
    env.DB.prepare("SELECT n FROM plays WHERE day = ?1 AND g = ?2").bind(jstDay(), SITE).first(),
    env.DB.prepare("SELECT n FROM totals WHERE g = ?1").bind(SITE).first(),
  ]);
  return json({ now: now ? now.n : 0, today: today ? today.n : 0, total: total ? total.n : 0 }, 200, { "cache-control": "public, max-age=30" });
}

// 生配信: YouTube のチャンネルがいま配信中か、次の予約はいつか。
// 最近の動画の番号を RSS（キー不要）とアップロード一覧（1点）で集め、videos.list（1点）で状態を見る。
// 結果は ONAIR_SEC 秒だけ取っておくので、YouTube へ問い合わせるのはその間に1回まで（1日 3,000 点弱。無料枠は 10,000 点）。
const ONAIR_SEC = 60;
const YT = "https://www.googleapis.com/youtube/v3";

async function recentVideoIds(env) {
  const ch = env.YT_CHANNEL;
  const ids = new Set();
  const [rss, list] = await Promise.allSettled([
    fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + ch).then((r) => (r.ok ? r.text() : "")),
    fetch(`${YT}/playlistItems?part=contentDetails&maxResults=15&playlistId=UU${ch.slice(2)}&key=${env.YT_API_KEY}`).then((r) => (r.ok ? r.json() : null)),
  ]);
  if (rss.status === "fulfilled") for (const m of rss.value.matchAll(/<yt:videoId>([\w-]{11})<\/yt:videoId>/g)) ids.add(m[1]);
  if (list.status === "fulfilled" && list.value) for (const it of list.value.items || []) ids.add(it.contentDetails.videoId);
  return [...ids].slice(0, 50);
}

async function checkOnair(env) {
  const ids = await recentVideoIds(env);
  const out = { live: null, next: null, checked: new Date().toISOString() };
  if (!ids.length) return out;
  const r = await fetch(`${YT}/videos?part=snippet,liveStreamingDetails&id=${ids.join(",")}&key=${env.YT_API_KEY}`);
  if (!r.ok) throw new Error("youtube " + r.status);
  const { items = [] } = await r.json();
  const now = Date.now();
  for (const v of items) {
    const s = v.snippet || {}, d = v.liveStreamingDetails || {};
    if (s.liveBroadcastContent === "live" && !out.live) {
      out.live = { video: v.id, title: s.title, since: d.actualStartTime || null };
    } else if (s.liveBroadcastContent === "upcoming" && d.scheduledStartTime) {
      const t = Date.parse(d.scheduledStartTime);
      // 予定の時刻を半日過ぎても始まらない予約は数えない
      if (t > now - 12 * 3600e3 && (!out.next || t < Date.parse(out.next.start))) out.next = { video: v.id, title: s.title, start: d.scheduledStartTime };
    }
  }
  return out;
}

async function onair(env, ctx) {
  if (!env.YT_CHANNEL || !env.YT_API_KEY) return json({ live: null, next: null }, 200, { "cache-control": "public, max-age=300" });
  const cache = caches.default;
  const key = new Request("https://count.civildot.dev/cache/onair");
  // 取っておいた答えは、中の時刻（until）で古さを見る。返すときの cache-control はここで付け直す
  // （キャッシュから出した物には、ゾーンの設定で max-age=14400 が付いてしまうため。ブラウザに4時間残ると切り替わらない）
  const head = { "cache-control": "public, max-age=30" };
  const hit = await cache.match(key);
  if (hit) {
    const text = await hit.text();
    try { if (JSON.parse(text).until > Date.now()) return new Response(text, { headers: { "content-type": "application/json; charset=utf-8", ...cors, ...head } }); } catch {}
  }
  let data, sec = ONAIR_SEC;
  try {
    data = await checkOnair(env);
  } catch (e) {
    console.error(e);
    data = { live: null, next: null, error: true };
    sec = 300; // 失敗が続くときは問い合わせを控える
  }
  data.until = Date.now() + sec * 1000;
  ctx.waitUntil(cache.put(key, json(data, 200, { "cache-control": `public, max-age=${sec}` })));
  return json(data, 200, head);
}

// ---------- 人の記録（スコア） ----------
const SCORE_PERIODS = { "7d": 7, "30d": 30, all: 0 }; // きょうをふくむ直近◯日。all は歴代
const sinceDay = (p) => (SCORE_PERIODS[p] ? jstDay(Date.now(), -(SCORE_PERIODS[p] - 1)) : "0000-00-00");
const isBid = (x) => typeof x === "string" && /^[0-9a-f]{16}$/.test(x);
const better = (def) => (def.order === "low" ? { fn: "MIN", dir: "ASC", op: "<" } : { fn: "MAX", dir: "DESC", op: ">" });
const boardOf = (g, b) => (Object.hasOwn(BOARDS, g) && Object.hasOwn(BOARDS[g], b) ? BOARDS[g][b] : null);

async function readBody(req) {
  const text = await req.text();
  if (text.length > 300) return null;
  try { const b = JSON.parse(text); return b && typeof b === "object" && isBid(b.id) ? b : null; } catch { return null; }
}

/** 直近7日の、その板での自分の順位（同じ値は同じ順位）。記録が無ければ null */
async function myPlace(env, g, b, bid) {
  const { fn, op } = better(boardOf(g, b));
  const r = await env.DB.prepare(
    `WITH t AS (SELECT bid, ${fn}(v) AS v FROM scores WHERE g = ?1 AND b = ?2 AND day >= ?3 GROUP BY bid), m AS (SELECT v FROM t WHERE bid = ?4)
     SELECT (SELECT v FROM m) AS v, (SELECT COUNT(*) FROM t) AS total, 1 + (SELECT COUNT(*) FROM t WHERE v ${op} (SELECT v FROM m)) AS rank`,
  ).bind(g, b, sinceDay("7d"), bid).first();
  return r && r.v != null ? { rank: r.rank, total: r.total, v: r.v } : null;
}

async function topOf(env, g, b, period, limit) {
  const { fn, dir } = better(boardOf(g, b));
  const { results } = await env.DB.prepare(
    `SELECT p.name AS name, ${fn}(s.v) AS v, COUNT(*) OVER () AS total FROM scores s JOIN players p ON p.bid = s.bid
     WHERE s.g = ?1 AND s.b = ?2 AND s.day >= ?3 GROUP BY s.bid ORDER BY v ${dir}, MIN(s.day), s.bid LIMIT ?4`,
  ).bind(g, b, sinceDay(period), limit).all();
  const top = [];
  results.forEach((r, i) => top.push({ rank: i && top[i - 1].v === r.v ? top[i - 1].rank : i + 1, name: r.name, v: r.v }));
  return { total: results.length ? results[0].total : 0, top };
}

const savePlayer = (env, bid, name) =>
  env.DB.prepare("INSERT INTO players (bid, name) VALUES (?1, ?2) ON CONFLICT (bid) DO UPDATE SET name = ?2 WHERE name <> ?2").bind(bid, name);

async function score(req, env) {
  if (!fromAllowedSite(req, env)) return empty(403);
  const m = await readBody(req);
  const def = m && typeof m.g === "string" && typeof m.b === "string" ? boardOf(m.g, m.b) : null;
  const name = m && nameOf(m.n);
  if (!def || !name || !Number.isInteger(m.v) || m.v < def.min || m.v > def.max) return empty(400);
  if (await tooMany(req, env)) return empty(429);
  await env.DB.batch([
    savePlayer(env, m.id, name),
    env.DB.prepare(`INSERT INTO scores (g, b, day, bid, v) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (g, b, day, bid) DO UPDATE SET v = ?5 WHERE ?5 ${better(def).op} v`)
      .bind(m.g, m.b, jstDay(), m.id, m.v),
  ]);
  const [me, t] = await Promise.all([myPlace(env, m.g, m.b, m.id), topOf(env, m.g, m.b, "7d", 1)]);
  const { label, kind, unit } = def;
  return json({ name, board: { label, kind, unit }, me, first: t.top[0] || null }, 200, { "cache-control": "no-store" });
}

/** 自分の記録（作品ページの「あなた」）。番号はアドレスに乗せないため、POST で受ける */
async function mine(req, env) {
  if (!fromAllowedSite(req, env)) return empty(403);
  const m = await readBody(req);
  if (!m || !Object.hasOwn(BOARDS, m.g)) return empty(400);
  if (await tooMany(req, env)) return empty(429);
  // b（板の名前の配列）があれば、その板だけ数える
  const ids = Object.keys(BOARDS[m.g]).filter((b) => !Array.isArray(m.b) || m.b.includes(b));
  const [p, ...places] = await Promise.all([
    env.DB.prepare("SELECT name FROM players WHERE bid = ?1").bind(m.id).first(),
    ...ids.map((b) => myPlace(env, m.g, b, m.id)),
  ]);
  return json({ name: p ? p.name : null, boards: Object.fromEntries(ids.map((b, i) => [b, places[i]])) }, 200, { "cache-control": "no-store" });
}

/** あだ名の引き直し（記録のある人だけ） */
async function rename(req, env) {
  if (!fromAllowedSite(req, env)) return empty(403);
  const m = await readBody(req);
  const name = m && nameOf(m.n);
  if (!name) return empty(400);
  if (await tooMany(req, env)) return empty(429);
  await env.DB.prepare("UPDATE players SET name = ?2 WHERE bid = ?1").bind(m.id, name).run();
  return json({ name }, 200, { "cache-control": "no-store" });
}

/** このブラウザの記録とあだ名を、全部消す */
async function forget(req, env) {
  if (!fromAllowedSite(req, env)) return empty(403);
  const m = await readBody(req);
  if (!m) return empty(400);
  if (await tooMany(req, env)) return empty(429);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM scores WHERE bid = ?1").bind(m.id),
    env.DB.prepare("DELETE FROM players WHERE bid = ?1").bind(m.id),
  ]);
  return json({ ok: true }, 200, { "cache-control": "no-store" });
}

const publicBoard = (id, d) => ({ id, label: d.label, kind: d.kind, order: d.order, unit: d.unit, ...(d.group ? { group: d.group, pick: d.pick } : {}) });

async function scores(url, env) {
  const g = url.searchParams.get("g"), p = url.searchParams.get("p") || "7d";
  if (!Object.hasOwn(BOARDS, g) || !Object.hasOwn(SCORE_PERIODS, p)) return json({ error: "unknown game or period" }, 404);
  const boards = await Promise.all(Object.entries(BOARDS[g]).map(async ([b, d]) => ({ ...publicBoard(b, d), ...(await topOf(env, g, b, p, 10)) })));
  return json({ g, period: p, boards }, 200, { "cache-control": "public, max-age=60" });
}

/** トップの「みんなの記録」: 作品ごとに、記録のあるいちばん上の板の3位まで（直近7日） */
async function records(env) {
  const { results } = await env.DB.prepare("SELECT DISTINCT g, b FROM scores WHERE day >= ?1").bind(sinceDay("7d")).all();
  const list = Object.entries(BOARDS).map(([g, bs]) => [g, Object.keys(bs).find((b) => results.some((r) => r.g === g && r.b === b))]).filter(([, b]) => b);
  const out = await Promise.all(list.map(async ([g, b]) => ({ g, board: publicBoard(b, BOARDS[g][b]), ...(await topOf(env, g, b, "7d", 3)) })));
  return json({ period: "7d", games: out }, 200, { "cache-control": "public, max-age=60" });
}

/** だれが読んでも同じ答えを、sec 秒だけ取っておく（トップを見る人が増えても、D1 を読む回数を増やさない） */
async function kept(ctx, name, sec, make) {
  const key = new Request("https://count.civildot.dev/cache/" + name);
  const hit = await caches.default.match(key);
  if (hit) {
    const { until, status, body } = await hit.json();
    if (until > Date.now()) return json(body, status, { "cache-control": "public, max-age=" + sec });
  }
  const res = await make();
  if (res.status === 200) {
    const body = await res.clone().json();
    ctx.waitUntil(caches.default.put(key, json({ until: Date.now() + sec * 1000, status: 200, body }, 200, { "cache-control": "public, max-age=" + sec })));
  }
  return res;
}

// 公開するのは、順位・前の順位・その期間に遊ばれた回数（2026-12-24 から回数も出す。ユーザー「どれくらい遊ばれているか…サイトとして表記」）
async function ranking(env) {
  const top = await env.DB.prepare("SELECT MAX(day) AS day FROM ranks").first();
  if (!top || !top.day) return json({ updated: null, periods: [] }, 200, { "cache-control": "public, max-age=300" });
  const { results } = await env.DB.prepare("SELECT period, g, rank, prev FROM ranks WHERE day = ?1 ORDER BY rank").bind(top.day).all();
  const sums = await Promise.all(PERIODS.map((p) =>
    env.DB.prepare("SELECT g, SUM(n) AS n FROM plays WHERE day BETWEEN ?1 AND ?2 GROUP BY g").bind(addDays(top.day, -(p.days - 1)), top.day).all()));
  const periods = PERIODS.map((p, i) => ({
    key: p.key,
    days: p.days,
    from: addDays(top.day, -(p.days - 1)),
    items: results.filter((r) => r.period === p.key).map((r) => {
      const s = sums[i].results.find((x) => x.g === r.g);
      return { slug: r.g, rank: r.rank, prev: r.prev, n: s ? s.n : 0 };
    }),
  }));
  return json({ updated: top.day, periods }, 200, { "cache-control": "public, max-age=300" });
}

// 鍵つき: 日ごと・作品ごとの回数（READ_TOKEN を入れたときだけ使える）
async function daily(req, url, env) {
  const tok = env.READ_TOKEN;
  if (!tok) return json({ error: "not found" }, 404);
  if ((req.headers.get("authorization") || "") !== "Bearer " + tok) return json({ error: "unauthorized" }, 401);
  const to = url.searchParams.get("to") || jstDay(Date.now(), -1);
  const from = url.searchParams.get("from") || addDays(to, -29);
  const { results } = await env.DB.prepare("SELECT day, g, n FROM plays WHERE day BETWEEN ?1 AND ?2 ORDER BY day, g").bind(from, to).all();
  return json({ from, to, days: results }, 200, { "cache-control": "no-store" });
}

// 毎日: 日本時間の昨日までで順位を付けて ranks に残す（前の日の順位と比べるため）
async function buildRanking(env, day = jstDay(Date.now(), -1)) {
  const list = games(env);
  const rowsOf = async (d) => (await env.DB.prepare("SELECT period, g, rank FROM ranks WHERE day = ?1").bind(d).all()).results;
  const lastRows = await rowsOf(addDays(day, -1));
  const stmts = [env.DB.prepare("DELETE FROM ranks WHERE day = ?1").bind(day)];
  for (const p of PERIODS) {
    const from = addDays(day, -(p.days - 1));
    const { results } = await env.DB.prepare("SELECT g, SUM(n) AS n FROM plays WHERE day BETWEEN ?1 AND ?2 GROUP BY g").bind(from, day).all();
    const find = (rows, g) => { const r = rows.find((x) => x.period === p.key && x.g === g); return r ? r.rank : null; };
    const beforeRows = p.days === 1 ? lastRows : await rowsOf(addDays(day, -p.days));
    const prevOf = (g) => find(beforeRows, g);      // ▲▼ 用: 1つ前の期間
    const lastOf = (g) => find(lastRows, g) || 999; // 同点のとき: きのう上だった方
    const rows = results.filter((r) => list.includes(r.g) && r.n > 0);
    // 回数が同じときは、きのう上だった方、次に GAMES の順
    rows.sort((a, b) => b.n - a.n || lastOf(a.g) - lastOf(b.g) || list.indexOf(a.g) - list.indexOf(b.g));
    rows.forEach((r, i) => {
      stmts.push(env.DB.prepare("INSERT INTO ranks (day, period, g, rank, prev) VALUES (?1, ?2, ?3, ?4, ?5)")
        .bind(day, p.key, r.g, i + 1, prevOf(r.g)));
    });
  }
  await env.DB.batch(stmts);
}

async function cleanup(env) {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM live WHERE t < ?1").bind(now - 600),
    env.DB.prepare("DELETE FROM plays WHERE day < ?1").bind(jstDay(Date.now(), -400)),
    env.DB.prepare("DELETE FROM ranks WHERE day < ?1").bind(jstDay(Date.now(), -60)),
  ]);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (req.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type, authorization", "access-control-max-age": "86400" } });
      }
      if (req.method === "POST") {
        if (path === "/v1/play") return await signal(req, env, "play");
        if (path === "/v1/beat") return await signal(req, env, "beat");
        if (path === "/v1/leave") return await signal(req, env, "leave");
        if (path === "/v1/score") return await score(req, env);
        if (path === "/v1/mine") return await mine(req, env);
        if (path === "/v1/name") return await rename(req, env);
        if (path === "/v1/forget") return await forget(req, env);
        return empty(404);
      }
      if (req.method === "GET" || req.method === "HEAD") {
        if (path === "/v1/c.js") {
          return new Response(CLIENT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=3600", ...cors } });
        }
        if (path === "/v1/live") return await live(url, env);
        if (path === "/v1/ranking") return await ranking(env);
        if (path === "/v1/visitors") return await visitors(env);
        if (path === "/v1/totals") return await kept(ctx, "totals", 60, () => totals(env));
        if (path === "/v1/records") return await kept(ctx, "records", 60, () => records(env));
        if (path === "/v1/scores") return await scores(url, env);
        if (path === "/v1/daily") return await daily(req, url, env);
        if (path === "/v1/onair") return await onair(env, ctx);
        if (path === "/") {
          return new Response("civildot count v1 — https://civildot.dev/\n遊ばれた回数（1日1回）と、いま遊んでいる人数、サイトの訪問者の数、ゲームの記録（自動のあだ名つき）を受ける所です。名前・IPアドレス・Cookie は記録しません。\n", { headers: { "content-type": "text/plain; charset=utf-8", ...cors } });
        }
      }
      return empty(404);
    } catch (e) {
      console.error(e);
      return empty(503); // 失敗はゲーム側で黙って捨てられる
    }
  },

  async scheduled(event, env, ctx) {
    await cleanup(env);
    // 毎日 0:05（日本時間）の回で順位を作る。ほかの回は掃除だけ
    if (new Date(event.scheduledTime).getUTCHours() === 15) await buildRanking(env, jstDay(event.scheduledTime, -1));
  },
};
