// 自動の戦い。歌の時計で進む。運は使わない: 同じ歌・同じ相手なら、いつも同じ結果
import { EL } from "./words.js?v=6d0d4f3a"; import { build } from "./power.js?v=6d0d4f3a"; import { craft, amount, CHARGE, ONE, MESSY, TAME, rhymePower } from "./craft.js?v=6d0d4f3a"; import { fusion } from "./fusion.js?v=6d0d4f3a"; import { MISHEAR } from "./foes.js?v=6d0d4f3a";
export const LIMIT = [30, 40, 45];                               // 戦いの長さの上限（秒）。歌はくり返して流れる
const R = (v) => Math.round(v);

/** 1 つの歌（10 秒）で、いつ何が出るか。beats 拍の一撃、cri 声を張った所、chase 拍のすきまの追い打ち、words ことば技 */
export function chart(v, stats) {
  const m = v.m, N = m.notes, inside = (t) => m.phrases.some((p) => t >= p.s - 0.08 && t <= p.e), loudAt = (t) => m.loud[Math.min(m.loud.length - 1, Math.max(0, Math.round(t * 10)))] ?? 0;
  let beats = []; const grid = m.beat > 0 && m.axes.rhythm > -0.2;
  if (grid) for (let t = m.phase; t < m.sec - 0.1; t += m.beat) if (inside(t)) beats.push(t);
  if (beats.length < 4) { beats = []; for (const n of N) if (!beats.length || n.t - beats[beats.length - 1] >= 0.38) beats.push(n.t); }
  if (!beats.length) beats = [1, 3, 5, 7];
  const nc = Math.max(1, Math.min(beats.length, R(stats.cri / 8))), cri = [...beats].sort((a, b) => loudAt(b) - loudAt(a)).slice(0, nc).sort((a, b) => a - b);
  const gap = grid ? m.beat / 2 : 0.19, ns = Math.max(1, R(stats.spd / 5)), chase = Array.from({ length: Math.min(ns, beats.length) }, (_, i) => beats[Math.floor((i + 0.5) * beats.length / Math.min(ns, beats.length))] + gap);
  const cr = craft(v), words = cr.words; if (!words.length) for (const p of m.phrases.slice(0, 3)) words.push({ text: "♪", base: "♪", el: "koe", t: p.s + 0.15, at: -1, len: 0, n: 1, fresh: 1, charge: 0, since: 0 });
  const sum = words.reduce((s, w) => s + w.fresh, 0), all = amount(sum) * (cr.messy ? MESSY : 1); for (const w of words) { w.base0 = all * w.fresh / sum; w.share = w.base0 * (1 + CHARGE * w.charge) * (cr.one === w.el ? ONE : 1); }   // base0 = 効き目の量、share = 傷の量
  const after = beats.filter((t) => { const p = m.phrases.find((q) => t >= q.s - 0.08 && t <= q.e); return p && t - p.s < 0.6; });
  return { beats, cri, chase, words, craft: cr, rhymes: cr.rhymes.map((r) => ({ ...r, share: rhymePower(cr.pts) * r.eff / cr.pts })), grid, after, longs: N.filter((n) => n.e - n.t >= 0.7).map((n) => n.t) };
}

/** verses: [{ m, judge, link }], foe → { events, win, ... }。events の t は、戦いの頭からの秒 */
export function fight(verses, foe) {
  const st = build(verses), K = verses.length, C = verses.map((v) => chart(v, st)), D = verses.map((v) => v.m.sec), song = D.reduce((a, b) => a + b, 0), limit = LIMIT[K - 1], ev = [], skills = verses.map((v) => v.judge.skill.id), has = (id) => skills.filter((s) => s === id).length;
  const max = R(500 + 6 * st.hp), me = { hp: max, shield: 0 }, en = { hp: foe.hp, shield: 0 }; let half = 0, burn = [], weak = 0, blind = 0, delay = 0, hush = false, stood = 0, wished = 0, asked = 0, crisDone = 0;
  const cut = 90 / (90 + st.def) * (1 - 0.12 * Math.min(2, has("kimi"))), low = () => 1 - me.hp / max, dealt = {}, count = {};
  // 出る順の表を作る
  const plan = []; for (let t0 = 0, i = 0; t0 < limit; t0 += D[i % K], i++) { const k = i % K, c = C[k], add = (t, kind, o = {}) => { if (t0 + t < limit) plan.push({ t: t0 + t, kind, k, loop: Math.floor(i / K), ...o }); };
    const nb = c.beats.length; for (const t of c.beats) add(t, "beat", { crit: c.cri.includes(t), after: c.after.includes(t), share: 1 / nb }); for (const t of c.chase) add(t, "chase", { share: 1 / c.chase.length });
    for (const w of c.words) add(w.t, "word", { w, share: w.share }); for (const r of c.rhymes) add(r.t, "rhyme", { r, share: r.share }); if (skills[k] === "nobiru") for (const t of c.longs.slice(0, 3)) add(t, "long");
    if (k > 0) add(0.05, "fuse", { f: fusion(verses[k - 1].judge.el, verses[k].judge.el), link: verses[k].link?.score ?? 0 }); const form = verses[k].link?.form; if (k === 2 && i === 2 && form?.pts) add(D[k] - 1.3, "finale", { form }); }
  for (let t = foe.every + 0.6; t < limit; t += foe.every) plan.push({ t, kind: "foe" }); for (let t = foe.trick.every * 0.75; t < limit; t += foe.trick.every) plan.push({ t, kind: "trick" });
  plan.sort((a, b) => a.t - b.t);
  const styleOK = verses.map((v) => v.m.axes[foe.style[0]] * foe.style[1] >= 0.25), sm = (k) => (styleOK[k] ? 1.25 : 1), em = (el) => (foe.weak.includes(el) ? 1.6 : foe.hard === el ? 0.6 : 1);
  // 大サビがまだなら、相手は倒れずにこらえて待つ（とどめは大サビで）。待っている間は攻めてこない
  let last = plan.some((p) => p.kind === "finale"), beg = false;
  const push = (o) => ev.push({ ...o, me: Math.max(0, R(me.hp)), shield: R(me.shield), en: Math.max(0, R(en.hp)) });
  const hurt = (t, k, dmg, o) => { let d = dmg * sm(k) * (t < half && !o.pierce ? 0.5 : 1) * (has("namida") ? 1 + 0.5 * low() : 1) * (has("ikari") && t < 10 ? 1.35 : 1); d = Math.max(1, R(d)); en.hp -= d; const hold = last && o.kind !== "finale" && en.hp < 1; if (hold) en.hp = 1; const key = o.key ?? o.kind; dealt[key] = (dealt[key] ?? 0) + d; count[key] = (count[key] ?? 0) + 1; push({ t, k, dmg: d, style: styleOK[k], ...o }); if (hold && !beg) { beg = true; push({ t: t + 0.02, kind: "beg", text: "サビを……聞かせろ！" }); } return d; };
  const heal = (n) => { const h = Math.min(max - me.hp, n); me.hp += h; return R(h); };
  // 1 つの歌（10 秒）で出る強さの合計を、出る回数で分ける。だから、音の数が多くても少なくても合計は同じ
  const B = 60 + 6 * st.atk, W = 150 + 1.6 * (st.hp + st.atk + st.def + st.spd + st.cri), X = 6 * st.cri, S = 5.5 * st.spd * (has("hayakuchi") ? 1.6 : 1); let end = null;
  for (const p of plan) {
    while (burn.length && burn[0].t <= p.t) { const b = burn.shift(); hurt(b.t, b.k, b.d, { kind: "burn", key: "hi", el: "hi" }); if (en.hp <= 0) { end = b.t; break; } } if (end != null) break; const { t, k } = p;
    if (p.kind === "beat") { const c = C[k]; let d = B * p.share * (skills[k] === "dondon" ? 1.3 : 1) * (p.after && skills[k] === "shizuka" ? 2 : 1); if (p.crit) d += X / c.cri.length; hurt(t, k, d, { kind: p.crit ? "crit" : "beat" }); if (skills[k] === "gokigen") heal((50 + st.hp) / c.beats.length); }
    else if (p.kind === "chase") hurt(t, k, S * p.share, { kind: "chase" });
    else if (p.kind === "long") { me.shield = Math.min(200, me.shield + 24 + st.def * 0.6); push({ t, k, kind: "guard", text: "のびる声" }); }
    else if (p.kind === "fuse") { const best = Math.max(em(p.f.els[0]), em(p.f.els[1])); hurt(t, k, (70 + 1.5 * p.link) * (1 + 0.25 * k) * best, { kind: "fuse", text: p.f.name, els: p.f.els, eff: best }); }
    else if (p.kind === "word") {
      const w = p.w, e = w.el, hushed = hush; hush = false; const d = W * p.share * em(e) * (hushed ? 0.5 : 1), o = { kind: "word", key: e, el: e, text: hushed && foe.id === "soramimi" ? MISHEAR[e] : w.text, from: w.text, at: w.at, len: w.len, eff: em(e), charge: w.charge, since: w.since, still: w.still, n: w.n, hushed, pierce: w.charge >= TAME };
      const f = w.base0 / 0.55; // 効き目も、言葉の数で分ける
      if (e === "hi") { hurt(t, k, d * 0.75, o); for (let i = 1; i <= 3; i++) burn.push({ t: t + i * 0.7, k, d: d * 0.17 }); burn.sort((a, b) => a.t - b.t); }
      else if (e === "kaze") { hurt(t, k, d * 0.65, o); if (en.hp > 0) hurt(t + 0.12, k, d * 0.65, { ...o, second: true }); }
      else if (e === "koe") hurt(t, k, d * 1.4, o);
      else { hurt(t, k, d * (e === "meshi" ? 0.8 : 0.9), o); const L = ev[ev.length - 1]; if (e === "mizu") L.heal = heal(34 * f); if (e === "meshi") L.heal = heal(52 * f); if (e === "mori") me.shield = Math.min(200, me.shield + 42 * f); if (e === "hikari") blind = Math.min(1, blind + 0.7 * f); if (e === "yoru") delay = Math.min(1.2, delay + 0.7 * f); if (e === "koi") weak = Math.max(weak, t + 5 * Math.min(1.4, f)); L.me = R(me.hp); L.shield = R(me.shield); }
    }
    else if (p.kind === "rhyme") hurt(t, k, W * p.share, { kind: "rhyme", text: p.r.b, pair: p.r.a, tail: p.r.tail, len: p.r.len });
    else if (p.kind === "finale") { last = false; hurt(t, k, 160 + 6.5 * p.form.pts, { kind: "finale", text: p.form.name, pierce: true, els: verses.map((v) => v.judge.el) }); }
    else if (p.kind === "wish") hurt(t, k, 150 + 1.2 * (st.atk + st.cri + st.spd), { kind: "wish", text: "ねがいごと" });
    else if (beg && last && (p.kind === "trick" || p.kind === "foe")) continue;
    else if (p.kind === "trick") { if (foe.id === "gorobe") half = t + 3; else hush = true; push({ t, kind: "trick", text: foe.trick.name }); }
    else if (p.kind === "foe") {
      if (has("toikake") && ++asked % 3 === 0) { push({ t, kind: "miss", text: "……はて？", why: "といかけ" }); continue; }
      if (blind >= 1) { blind = 0; push({ t, kind: "miss", text: "まぶしい！", why: "光" }); continue; }
      let d = foe.hit * cut * (t < weak ? 0.63 : 1) * (1 - 0.5 * Math.min(1, delay)); const slow = delay > 0.3; delay = 0; if (t > limit * 0.75) d *= 1.25; const g = Math.min(me.shield, d); me.shield -= g; d -= g; me.hp -= d; const back = me.hp <= 0 && has("funbari") > stood;
      if (back) { stood++; me.hp = max * 0.22; } push({ t, kind: "foe", dmg: R(d), block: R(g), weak: t < weak, slow }); if (back) push({ t: t + 0.05, kind: "stand", text: "ふんばり！" });
      if (me.hp > 0 && has("negai") > wished && me.hp < max / 2) { wished++; let i = plan.indexOf(p) + 1; while (i < plan.length && plan[i].t <= t + 0.3) i++; plan.splice(i, 0, { t: t + 0.3, kind: "wish", k: 0 }); }   // 少しあとに出る。順番の表に入れて、間の一撃と前後しないようにする
    }
    if (en.hp <= 0 || me.hp <= 0) { end = ev[ev.length - 1].t; break; }
  }
  const time = end ?? limit, win = en.hp <= 0 || (me.hp > 0 && me.hp / max > en.hp / foe.hp), by = en.hp <= 0 ? "ko" : me.hp <= 0 ? "down" : "time"; ev.push({ t: time + 0.01, kind: "end", win, by, me: Math.max(0, R(me.hp)), en: Math.max(0, R(en.hp)), shield: 0 });
  return { events: ev, win, by, time, max, foeMax: foe.hp, stats: st, song, charts: C, dealt, count, styleOK, left: Math.max(0, me.hp) / max, foeLeft: Math.max(0, en.hp) / foe.hp };
}
