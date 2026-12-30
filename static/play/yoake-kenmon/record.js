// 遊んだ記録（この PC の data/night-logs/ にだけ残る）。指示・できごと・1 秒ごとの位置・おかしな速さの動き
const r1 = (v) => Math.round(v * 10) / 10;
export function makeRecord(head, off = false, to = "/log") {
  const id = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19).replace(/[T:]/g, "-"), R = { id, ...head, marks: [], orders: [], events: [], odd: [], slow: 0, track: [], over: null }; let last = new Map(), next = 0, sent = 0, busy = false;
  const pos = (a) => { const n = a.way?.[0] ?? a.next, k = Math.min(1, a.step), p = a.at; return n ? [p.x + (n.x - p.x) * k, p.y + (n.y - p.y) * k, p.z + (n.z - p.z) * k] : [p.x, p.y, p.z]; };
  const send = async () => { if (off || busy) return; busy = true; try { await fetch(to, { method: "POST", body: JSON.stringify(R) }); } catch {} busy = false; };
  return { R, order: (t, how, text, ok, say) => R.orders.push([r1(t), how, text, ok ? 1 : 0, say]), gate: (o) => R.events.push(o), mark: (G) => { R.marks.push({ t: r1(G.t), units: G.units.filter((u) => !u.dead).map((u) => [u.civ ? "避" : u.name, ...pos(u).map(r1)]) }); send(); }, slowFrame: () => R.slow++,
    event(e) { if (["shot", "kill", "club", "gasp", "free", "hit"].includes(e.k)) return; R.events.push({ t: r1(e.t), k: e.k, ...(e.u ? { u: e.u.civ ? "避" + e.u.no : e.u.name } : {}), ...(e.b ? { b: e.b.name, f: e.f } : {}), ...(e.how ? { how: e.how } : {}) }); },
    /** 1 刻みごと: 見た目の位置が、1 秒に 3 マスより速く動いたら書きとめる（ころんで落ちる・くずれるときは除く） */
    tick(G, dt) { const now = new Map(); for (const a of [...G.units, ...G.foes]) { if (a.dead) continue; const p = pos(a), q = last.get(a); now.set(a, p); if (!q) continue; const v = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / dt; if (v > 3 && R.odd.length < 200) R.odd.push({ t: r1(G.t), who: a.kind ?? (a.civ ? "避難民" : a.name), speed: r1(v), from: q.map(r1), to: p.map(r1) }); } last = now; if (G.t >= next) { next = G.t + 1; R.track.push([r1(G.t), G.ammo, G.foes.length, G.units.filter((u) => !u.civ).map((u) => (u.dead ? 0 : [...pos(u).map(r1), Math.ceil(u.hp)]))]); if (G.t - sent > 20) { sent = G.t; send(); } } },
    finish(over, extra) { R.over = over; Object.assign(R, extra); return send(); } };
}
