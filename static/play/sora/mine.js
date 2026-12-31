// わたしの持ち物: 記録からトロフィーとコインを出す・買う・着る・置く。デモなので、記録もコインも見本（お金もサイトの記録も使わない）
import { TROPHIES, TIER, tierOf, WEARS, FURNS, THEMES_H, PEOPLE } from "./goods.js?v=42d8e4e1"; import { PUB } from "./pub.js?v=42d8e4e1";
const K = "dotpia.world.mine", copy = (o) => JSON.parse(JSON.stringify(o)), T_ = Object.fromEntries(TROPHIES.map((t) => [t.slug, t]));
const fresh = (who) => { const p = PEOPLE[who]; return { rec: copy(p.rec), own: copy(p.own), wear: copy(p.wear), put: copy(p.put), spent: 0, theme: "lawn", themes: ["lawn"], big: false }; };
/** 公開版: 記録ともコインともつながないので、もらう物・買う物は出さない。着る物は、はじめから全部着られる */
const free = () => { const KW = "dotpia.world.wear", on = new Set(), no = () => false; let w = {}; try { w = JSON.parse(localStorage.getItem(KW)) ?? {}; } catch {} w = Object.fromEntries(Object.entries(w).filter(([at, id]) => WEARS[id]?.at === at && !WEARS[id].from)); const M = { on, who: "new", p: { rec: {}, own: {}, wear: w, put: [], spent: 0, theme: "lawn", themes: ["lawn"], big: false }, save(...a) { try { localStorage.setItem(KW, JSON.stringify(M.p.wear)); } catch {} on.forEach((f) => f(a)); }, swap() {}, reset() {}, tier: () => 0, medals: () => [0, 0, 0, 0], coins: 0, gift: no, count: (id) => (WEARS[id] && !WEARS[id].from ? 1 : 0), left: () => 0, buy: no, buyTheme: no, setTheme() {}, setBig() {}, wear(at, id) { if (id && !M.count(id)) return; id ? (M.p.wear[at] = id) : delete M.p.wear[at]; M.save("wear"); }, shown: () => [], grow: () => null }; return M; };
export function makeMine() {
  if (PUB) return free();
  let d; try { d = JSON.parse(localStorage.getItem(K)); } catch {} if (!d?.by || !PEOPLE[d.who] || PEOPLE[d.who].guest) d = { who: "fan", by: {} };
  const on = new Set(), M = {
    on, get who() { return d.who; }, get p() { return (d.by[d.who] ??= fresh(d.who)); },
    /** what: 何が変わったか（rec 記録・own 持ち物・wear 着る物・put 飾り・isle 島） */
    save(...what) { try { localStorage.setItem(K, JSON.stringify(d)); } catch {} on.forEach((f) => f(what)); },
    swap(who) { d.who = who; M.save("rec", "own", "wear", "put", "isle"); }, reset() { delete d.by[d.who]; M.save("rec", "own", "wear", "put", "isle"); },
    tier: (slug) => tierOf(T_[slug], M.p.rec[slug]), medals: () => TROPHIES.reduce((a, t) => (a[M.tier(t.slug)]++, a), [0, 0, 0, 0]),
    /** コインは「記録でもらった分 − 使った分」。数字だけを足し引きして増やすことはできない */
    get coins() { return TROPHIES.reduce((a, t) => a + TIER[M.tier(t.slug)][2], 0) - M.p.spent; },
    gift: (def) => !!def.from && M.tier(def.from[0]) >= def.from[1],
    count: (id) => { const f = WEARS[id] ?? FURNS[id]; return f.from ? (M.gift(f) ? 1 : 0) : M.p.own[id] ?? 0; }, left: (id) => M.count(id) - M.p.put.filter((x) => x.id === id).length,
    buy(id) { const f = WEARS[id] ?? FURNS[id]; if (!f || f.from || f.price > M.coins || (WEARS[id] && M.count(id))) return false; M.p.spent += f.price; M.p.own[id] = (M.p.own[id] ?? 0) + 1; M.save("own"); return true; },
    buyTheme(id) { const f = THEMES_H[id]; if (!M.p.big || M.p.themes.includes(id) || f.price > M.coins) return false; M.p.spent += f.price; M.p.themes.push(id); M.p.theme = id; M.save("own", "isle"); return true; },
    setTheme(id) { if (!M.p.themes.includes(id) || !M.p.big) return; M.p.theme = id; M.save("isle"); }, setBig(v) { M.p.big = v; M.save("isle", "put"); },
    wear(at, id) { if (id && !M.count(id)) return; id ? (M.p.wear[at] = id) : delete M.p.wear[at]; M.save("wear"); },
    /** いまの島に出す飾り（せまい島では、広い島だけの物と、はみ出す物は出さない。なくなりはしない） */
    shown: (R) => M.p.put.filter((x) => FURNS[x.id] && M.count(x.id) && (M.p.big || !FURNS[x.id].big) && Math.hypot(x.x, x.z) + FURNS[x.id].s <= R - 0.6),
    /** 見本: つぎの目標まで記録がのびたことにする */
    grow(slug) { const L = TROPHIES.filter((t) => M.tier(t.slug) < 3), t = slug ? T_[slug] : L.sort((a, b) => M.tier(a.slug) - M.tier(b.slug) || 0)[0]; if (!t || M.tier(t.slug) > 2) return null; const k = M.tier(t.slug), c = M.coins; M.p.rec[t.slug] = t.need[k]; const gifts = [...Object.values(WEARS), ...Object.values(FURNS)].filter((f) => f.from?.[0] === t.slug && f.from[1] === k + 1); M.save("rec", "own"); return { t, tier: k + 1, coins: M.coins - c, gifts }; },
  }; return M;
}
