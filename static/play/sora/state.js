// サイトの状況。公開されている数字とおしらせを読むだけ（こちらからは何も送らない）。mode が real 以外のときは、見本の数字
const API = "https://count.civildot.dev/v1/", get = async (u) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 6000); try { const r = await fetch(u, { signal: c.signal, credentials: "omit" }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); } };
export function makeState(data) {
  const S = { mode: "real", ok: false, news: data.news, totals: {}, week: [], now: {}, records: [], visitors: null, live: null, on: new Set() }, G = new Map(data.games.map((g) => [g.slug, g])), day = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const tell = () => S.on.forEach((f) => f(S));
  S.load = async () => { const [n, t, r, w, rec, v, o] = await Promise.all([get("https://civildot.dev/news.json"), ...["totals", "ranking", "live", "records", "visitors", "onair"].map((k) => get(API + k))]); S.ok = !!(t || n); if (n?.items) S.news = n.items; if (t) S.totals = t.totals; if (r) S.week = (r.periods.find((p) => p.key === "7d")?.items ?? []).filter((x) => G.has(x.slug)); if (w) S.now = w.now; if (rec) S.records = rec.games.filter((x) => G.has(x.g) && x.top[0]); if (v) S.visitors = v; if (o) S.live = o.live; tell(); };
  S.set = (m) => { S.mode = m; tell(); };
  /** 7日の回数の順（見本のときは、そのぶんを足す） */
  S.rank = () => { const L = S.week.map((x) => ({ slug: x.slug, n: x.n })); if (S.mode === "hit") { L.unshift({ slug: "wanawana-run", n: 1284 }, { slug: "tokyo-rift", n: 862 }); const s = new Set(); return L.filter((x) => !s.has(x.slug) && s.add(x.slug)); } return L; };
  S.plays = (slug) => S.rank().find((x) => x.slug === slug)?.n ?? 0; S.total = (slug) => (S.totals[slug] ?? 0) + (S.mode === "hit" ? S.plays(slug) : 0); S.nowOf = (slug) => (S.now[slug] ?? 0) + (S.mode === "hit" && slug === "wanawana-run" ? 37 : 0);
  S.people = () => { const v = S.visitors ?? { now: 0, today: 0, total: 0 }; return S.mode === "crowd" ? { now: 24, today: 412, total: v.total + 412 } : v; };
  S.newest = () => S.news.find((n) => n.kind === "new" && G.has(n.game)); S.fresh = () => S.mode === "new" || S.newest()?.date === day(); S.isLive = () => S.mode === "live" || !!S.live; S.game = (s) => G.get(s);
  /** 記録の数字を、読める形に */
  S.fmt = (v, b) => { if (b.kind !== "time") return `${Number(v).toLocaleString()}${b.unit ?? ""}`; const s = v / 1000; return s >= 60 ? `${Math.floor(s / 60)}分${(s % 60).toFixed(1)}秒` : `${s.toFixed(1)}秒`; };
  S.best = (slug) => { const r = S.records.find((x) => x.g === slug); return r ? { v: S.fmt(r.top[0].v, r.board), name: r.top[0].name, label: r.board.label } : null; };
  /** そのゲームの、これまでの記録ぜんぶ（近づいたときだけ読む） */
  const kept = new Map(); S.scores = async (slug) => { if (!G.get(slug)?.boards) return []; if (!kept.has(slug)) { const r = await get(`${API}scores?g=${slug}&p=all`); if (!r) return []; kept.set(slug, r.boards.filter((b) => b.top[0]).map((b) => ({ label: b.label, v: S.fmt(b.top[0].v, b), name: b.top[0].name }))); setTimeout(() => kept.delete(slug), 60000); } return kept.get(slug); };
  return S;
}
