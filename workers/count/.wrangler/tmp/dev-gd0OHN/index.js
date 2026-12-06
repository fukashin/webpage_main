var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.js
import CLIENT from "./61e3f5ee10a23fe4e8a3c2769ca228a32b6a64a7-c.js";
var LIVE_SEC = 120;
var PERIODS = [
  // ランキングの期間（日本時間の昨日までの◯日）
  { key: "1d", days: 1 },
  { key: "7d", days: 7 },
  { key: "30d", days: 30 }
];
var cors = { "access-control-allow-origin": "*" };
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...cors, ...extra }
  });
}
__name(json, "json");
var empty = /* @__PURE__ */ __name((status = 204) => new Response(null, { status, headers: cors }), "empty");
function games(env) {
  return (env.GAMES || "").split(",").map((s) => s.trim()).filter(Boolean);
}
__name(games, "games");
function jstDay(ms = Date.now(), offsetDays = 0) {
  return new Date(ms + 9 * 36e5 + offsetDays * 864e5).toISOString().slice(0, 10);
}
__name(jstDay, "jstDay");
function addDays(day, n) {
  return new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
}
__name(addDays, "addDays");
function fromAllowedSite(req, env) {
  const src = req.headers.get("origin") || req.headers.get("referer") || "";
  let host;
  try {
    host = new URL(src).hostname;
  } catch {
    return false;
  }
  return (env.ALLOW_HOSTS || "").split(",").map((s) => s.trim()).filter(Boolean).some((d) => host === d || host.endsWith("." + d));
}
__name(fromAllowedSite, "fromAllowedSite");
async function readSignal(req, env) {
  const text = await req.text();
  if (text.length > 200) return null;
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    return null;
  }
  if (!b || typeof b.g !== "string" || typeof b.id !== "string") return null;
  if (!games(env).includes(b.g) || !/^[0-9a-f]{16}$/.test(b.id)) return null;
  return b;
}
__name(readSignal, "readSignal");
var upsertLive = /* @__PURE__ */ __name((env, g, id, now) => env.DB.prepare("INSERT INTO live (g, id, t) VALUES (?1, ?2, ?3) ON CONFLICT (g, id) DO UPDATE SET t = ?3").bind(g, id, now), "upsertLive");
async function signal(req, env, kind) {
  if (!fromAllowedSite(req, env)) return empty(403);
  const b = await readSignal(req, env);
  if (!b) return empty(400);
  const now = Math.floor(Date.now() / 1e3);
  if (kind === "play") {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO plays (day, g, n) VALUES (?1, ?2, 1) ON CONFLICT (day, g) DO UPDATE SET n = n + 1").bind(jstDay(), b.g),
      upsertLive(env, b.g, b.id, now)
    ]);
  } else if (kind === "beat") {
    await upsertLive(env, b.g, b.id, now).run();
  } else {
    await env.DB.prepare("DELETE FROM live WHERE g = ?1 AND id = ?2").bind(b.g, b.id).run();
  }
  return empty();
}
__name(signal, "signal");
async function live(url, env) {
  const since = Math.floor(Date.now() / 1e3) - LIVE_SEC;
  const { results } = await env.DB.prepare("SELECT g, COUNT(*) AS n FROM live WHERE t > ?1 GROUP BY g").bind(since).all();
  const now = Object.fromEntries(games(env).map((g2) => [g2, 0]));
  for (const r of results) if (r.g in now) now[r.g] = r.n;
  const g = url.searchParams.get("g");
  const head = { "cache-control": "public, max-age=20" };
  if (g) return games(env).includes(g) ? json({ g, now: now[g] }, 200, head) : json({ error: "unknown game" }, 404);
  return json({ now }, 200, head);
}
__name(live, "live");
async function ranking(env) {
  const top = await env.DB.prepare("SELECT MAX(day) AS day FROM ranks").first();
  if (!top || !top.day) return json({ updated: null, periods: [] }, 200, { "cache-control": "public, max-age=300" });
  const { results } = await env.DB.prepare("SELECT period, g, rank, prev FROM ranks WHERE day = ?1 ORDER BY rank").bind(top.day).all();
  const periods = PERIODS.map((p) => ({
    key: p.key,
    days: p.days,
    items: results.filter((r) => r.period === p.key).map((r) => ({ slug: r.g, rank: r.rank, prev: r.prev }))
  }));
  return json({ updated: top.day, periods }, 200, { "cache-control": "public, max-age=300" });
}
__name(ranking, "ranking");
async function daily(req, url, env) {
  const tok = env.READ_TOKEN;
  if (!tok) return json({ error: "not found" }, 404);
  if ((req.headers.get("authorization") || "") !== "Bearer " + tok) return json({ error: "unauthorized" }, 401);
  const to = url.searchParams.get("to") || jstDay(Date.now(), -1);
  const from = url.searchParams.get("from") || addDays(to, -29);
  const { results } = await env.DB.prepare("SELECT day, g, n FROM plays WHERE day BETWEEN ?1 AND ?2 ORDER BY day, g").bind(from, to).all();
  return json({ from, to, days: results }, 200, { "cache-control": "no-store" });
}
__name(daily, "daily");
async function buildRanking(env, day = jstDay(Date.now(), -1)) {
  const list = games(env);
  const prevDay = addDays(day, -1);
  const prevRows = (await env.DB.prepare("SELECT period, g, rank FROM ranks WHERE day = ?1").bind(prevDay).all()).results;
  const stmts = [env.DB.prepare("DELETE FROM ranks WHERE day = ?1").bind(day)];
  for (const p of PERIODS) {
    const from = addDays(day, -(p.days - 1));
    const { results } = await env.DB.prepare("SELECT g, SUM(n) AS n FROM plays WHERE day BETWEEN ?1 AND ?2 GROUP BY g").bind(from, day).all();
    const prevOf = /* @__PURE__ */ __name((g) => {
      const r = prevRows.find((x) => x.period === p.key && x.g === g);
      return r ? r.rank : null;
    }, "prevOf");
    const rows = results.filter((r) => list.includes(r.g) && r.n > 0);
    rows.sort((a, b) => b.n - a.n || (prevOf(a.g) || 999) - (prevOf(b.g) || 999) || list.indexOf(a.g) - list.indexOf(b.g));
    rows.forEach((r, i) => {
      stmts.push(env.DB.prepare("INSERT INTO ranks (day, period, g, rank, prev) VALUES (?1, ?2, ?3, ?4, ?5)").bind(day, p.key, r.g, i + 1, prevOf(r.g)));
    });
  }
  await env.DB.batch(stmts);
}
__name(buildRanking, "buildRanking");
async function cleanup(env) {
  const now = Math.floor(Date.now() / 1e3);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM live WHERE t < ?1").bind(now - 600),
    env.DB.prepare("DELETE FROM plays WHERE day < ?1").bind(jstDay(Date.now(), -400)),
    env.DB.prepare("DELETE FROM ranks WHERE day < ?1").bind(jstDay(Date.now(), -60))
  ]);
}
__name(cleanup, "cleanup");
var src_default = {
  async fetch(req, env) {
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
        return empty(404);
      }
      if (req.method === "GET" || req.method === "HEAD") {
        if (path === "/v1/c.js") {
          return new Response(CLIENT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=3600", ...cors } });
        }
        if (path === "/v1/live") return await live(url, env);
        if (path === "/v1/ranking") return await ranking(env);
        if (path === "/v1/daily") return await daily(req, url, env);
        if (path === "/") {
          return new Response("civildot count v1 \u2014 https://civildot.dev/\n\u904A\u3070\u308C\u305F\u56DE\u6570\uFF081\u65E51\u56DE\uFF09\u3068\u3001\u3044\u307E\u904A\u3093\u3067\u3044\u308B\u4EBA\u6570\u3092\u6570\u3048\u308B\u53D7\u3051\u53E3\u3067\u3059\u3002\u540D\u524D\u30FBIP\u30A2\u30C9\u30EC\u30B9\u30FBCookie \u306F\u8A18\u9332\u3057\u307E\u305B\u3093\u3002\n", { headers: { "content-type": "text/plain; charset=utf-8", ...cors } });
        }
      }
      return empty(404);
    } catch (e) {
      console.error(e);
      return empty(503);
    }
  },
  async scheduled(event, env, ctx) {
    await cleanup(env);
    if (new Date(event.scheduledTime).getUTCHours() === 15) await buildRanking(env, jstDay(event.scheduledTime, -1));
  }
};

// C:/Users/sinfu/AppData/Roaming/npm/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// C:/Users/sinfu/AppData/Roaming/npm/node_modules/wrangler/templates/middleware/middleware-scheduled.ts
var scheduled = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  const url = new URL(request.url);
  if (url.pathname === "/__scheduled") {
    const cron = url.searchParams.get("cron") ?? "";
    await middlewareCtx.dispatch("scheduled", { cron });
    return new Response("Ran scheduled event");
  }
  const resp = await middlewareCtx.next(request, env);
  if (request.headers.get("referer")?.endsWith("/__scheduled") && url.pathname === "/favicon.ico" && resp.status === 500) {
    return new Response(null, { status: 404 });
  }
  return resp;
}, "scheduled");
var middleware_scheduled_default = scheduled;

// C:/Users/sinfu/AppData/Roaming/npm/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-uDhQHr/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_scheduled_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// C:/Users/sinfu/AppData/Roaming/npm/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-uDhQHr/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
