// 町に並べるゲームの一覧。手元は games.json（tools/world_games.py が写す）。公開版は、サイトの一覧を先に読み、読めないときだけ、書き出したときの写しを使う
import { PUB } from "./pub.js?v=42d8e4e1";
const SITE = "https://civildot.dev/games.json", far = new Map(), str = (s) => typeof s === "string" && s.length > 0, web = (u) => { try { return new URL(u).protocol === "https:"; } catch { return false; } };
/** ゲームの絵。写しを持っていないゲームは、サイトの絵をそのまま使う */
export const picOf = (f) => far.get(f) ?? `./img/${f}`;
/** 絵のまん中を、はみ出さないように切りとって描く */
export const cover = (q, im, x, y, w, h) => { const k = Math.min(im.naturalWidth / w, im.naturalHeight / h), a = w * k, b = h * k; q.drawImage(im, (im.naturalWidth - a) / 2, (im.naturalHeight - b) * 0.35, a, b, x, y, w, h); };
const ok = (g, keys) => g && g.slug !== "sora" /* 町そのもの */ && /^[a-z0-9-]+$/.test(g.slug) && str(g.title) && str(g.tagline) && keys.has(g.genre) && web(g.play) && (!g.about || web(g.about));
export async function loadGames() {
  const own = await (await fetch("./games.json", { cache: "no-cache" })).json(); if (!PUB) return own; own.homes = false;
  try {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 3000), r = await fetch(SITE, { signal: c.signal, credentials: "omit" }); if (!r.ok) throw new Error(r.status); const d = await r.json(); clearTimeout(t);
    const genres = d.genres.filter((g) => /^[a-z0-9-]+$/.test(g.key) && str(g.label) && str(g.en) && str(g.note)), keys = new Set(genres.map((g) => g.key)), games = d.games.filter((g) => ok(g, keys)); if (games.length < 3) throw new Error("一覧が短すぎます");
    const mine = new Set(own.games.map((g) => g.slug)); for (const g of games) if (!mine.has(g.slug) && web(g.image)) far.set(`${g.slug}.jpg`, g.image);
    return { ...own, genres, games, news: Array.isArray(d.news) && d.news.length ? d.news : own.news, live: web(d.live) ? d.live : own.live, from: "site" };
  } catch (e) { console.info("サイトの一覧を読めないので、写しを使います:", e.message); return own; }
}
