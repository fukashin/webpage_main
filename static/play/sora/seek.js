// 「あの子を探せ」。町の人の姿と動きは seek_plan.mjs（番号と時刻だけで決まる）。ここは、画面・当てる所・結果
import * as T from "three"; import { makeSeek, SEC, MISS, HINT } from "./seek_plan.js?v=42d8e4e1"; import { makeCrowd } from "./crowd.js?v=42d8e4e1"; import { randomLook } from "./toon.js?v=42d8e4e1"; import { Pile, MAT, rbox, cyl, ball, canvas, pic, text, plate, bake, cone, tor, mesh, Y, O } from "./kit.js?v=42d8e4e1";
const REACH = 5, AT = [6.2, 7.4, -0.5];
/** 広場の看板。押すか、近くで E を押すと始まる */
export function makeBoard({ set }) {
  const [x, z, ry] = AT, P = new Pile(), G = new T.Group(), g = set.zones[0].g; G.position.set(x, 0, z); G.rotation.y = ry; g.add(G); P.at(x, 0, z, ry); for (const s of [-1, 1]) P.put(cyl(0.08, 0.1, 2.9, 10), "#a87850", [s * 1.35, 1.45, -0.05]); P.put(rbox(3, 1.9, 0.14, 0.08), "#a87850", [0, 2, 0]); P.put(cyl(0.2, 0.2, 3.1, 10), O, [0, 3, 0], [0, 0, Math.PI / 2]);
  const m = pic(canvas(720, 440, (q, w, h) => { plate(q, 0, 0, w, h, 26, "#fff8e8"); text(q, "あの子を探せ", w / 2, 78, 88, w - 50); text(q, "90秒で 5人", w / 2, 392, 56, w - 60, { c: "#a5391b" }); ["#56b6ea", "#ffc53d", "#f58bb3", "#6fcf97", "#a58bf5"].forEach((c, i) => { const X = 104 + i * 128, k = i === 2; q.fillStyle = k ? "#1b2030" : c; q.beginPath(); q.arc(X, 226, 48, 0, 7); q.fill(); q.beginPath(); q.ellipse(X, 312, 40, 34, 0, Math.PI, 0); q.fill(); if (k) text(q, "?", X, 230, 72, 90, { c: "#ffc53d" }); else for (const s of [-1, 1]) { q.fillStyle = "#1b2030"; q.beginPath(); q.ellipse(X + s * 16, 222, 5, 9, 0, 0, 7); q.fill(); } }); }), 2.8, 1.71, {}); m.position.set(0, 2, 0.08); G.add(m); P.done(g, MAT.solid); set.block(null, x, z, 1.3);
  return [{ kind: "seek", act: "seek", go: "はじめる", title: "あの子を探せ", tagline: "町のどこかにいる子を、手がかりから見つけます。90秒で5人。走っても、登っても、飛んでもかまいません。", x, y: 0, z, ry, r: 4.2, away: 3, h: 2, w: 1.8, color: O }];
}
const KEY = "dotpia.world.seek", KIND = { photo: "この子は、どこ？", word: "こんな子を探して", back: "うしろ姿だけ" };
export function seekUI({ W, $, el, touch, where, hold, live, talk }) {
  const { g, me, folk, plan, cam, S } = W, X = { on: null, i: 0, got: [], miss: 0, pick: null, best: null }, near = (x, z) => W.set.near(plan.isleOf(x, z)), now = () => (hold ? g.t : performance.now() / 1000), e = touch ? "" : "（E）"; try { X.best = JSON.parse(localStorage.getItem(KEY)); } catch {}
  // ---- 当てようとしている子の、上の矢印と足もとの輪 ----
  const mark = new T.Group(), mm = new T.MeshBasicMaterial({ color: Y, depthTest: false, transparent: true, fog: false }), arrow = new T.Mesh(cone(0.15, 0.28, 4), mm), ring = new T.Mesh(tor(0.52, 0.045, 6.2832, 32), new T.MeshBasicMaterial({ color: Y, fog: false })); arrow.rotation.x = Math.PI; arrow.renderOrder = 6; ring.rotation.x = Math.PI / 2; ring.position.y = 0.07; mark.add(arrow, ring); mark.visible = false; S.add(mark);
  const left = () => Math.max(0, SEC - MISS * X.miss - (now() - X.t0)), say = (f, s, sec = 2.4) => talk.bubble(f, s, sec);
  const place = (q) => (q.shop.slug === "town" ? "夜の町の入口" : `「${q.shop.title}」のお店`);
  const draw = () => {
    const q = X.P.Q[X.i], dt = now() - X.q0, lv = HINT.filter((h) => dt >= h).length, key = [X.i, lv, X.got.length].join(); if (key === X.key) return; X.key = key;
    $("skd").replaceChildren(...X.P.Q.map((_, i) => el("i", { className: i < X.i ? "ok" : i === X.i ? "now" : "" }))); $("skh").textContent = KIND[q.kind]; $("ski").hidden = q.kind === "word"; if (q.kind !== "word") $("ski").src = W.thumb("look", X.P.looks[q.i], q.kind); $("skw").replaceChildren(...(q.words ?? []).map((s) => el("li", { textContent: s })));
    $("skn").textContent = lv > 1 ? `${q.isle.label}の島の、${place(q)}の近くにいます` : lv ? `${q.isle.label}の島にいます` : "もうすこしで、手がかりが出ます";
  };
  const show = (k) => { document.body.classList.toggle("seek", !!k); $("seek").hidden = k !== "play"; $("skc").hidden = k !== "load" && k !== "count"; if (!k) $("pick").hidden = true; };
  const tidy = () => { X.on = null; g.seek = false; folk.unstage(); mark.visible = false; X.pick = null; show(null); };
  /** はじめる。seed を渡すと、同じ町になる */
  const start = async (seed) => {
    if (X.on || live || g.kind !== "play") return; X.on = "load"; g.seek = true; talk.cur && talk.shut(); show("load"); $("skc").textContent = "町の人が、入れかわっています…"; const no = (X.no = (X.no ?? 0) + 1), ok = () => X.no === no && X.on;
    await window.crowdReady; await new Promise((f) => setTimeout(f, 30)); if (!ok()) return; const P = (X.P = makeSeek(seed ?? 1 + Math.floor(Math.random() * 9999), { plan, near, randomLook })), c = await makeCrowd(P.looks, { q: touch ? 0.42 : 0.5, face: touch ? 64 : undefined, slice: 60, stop: () => !ok() }); if (!c) return; if (!ok()) return c.dispose();
    X.L = P.looks.map((_, i) => ({ i, who: i, n: i, x: 0, y: 0, z: 0, yaw: 0, w: 0, v: 2, size: 0.82, sp: 8, ph: i * 1.7, of: i * 0.7, wave: 0, on: false, late: 0, wait: 9, hold: false, path: [[0, 0]] })); X.T = 0; folk.stage({ crowd: c, P: X.L, drive: (f) => { P.at(X.T, f.i, f); f.wave += ((f.hi > now() ? 1 : 0) - f.wave) * 0.15; } });
    me.sit && W.sit(null); W.sky.end(); Object.assign(me, { x: 0, y: 0, z: 13, yaw: Math.PI, v: 0, vy: 0, air: 0, path: [], fly: null }); g.yaw = 0; g.pitch = 0.2; g.want = null; W.cut(); Object.assign(X, { on: "count", c0: now(), i: 0, got: [], miss: 0, key: "", said: 9 }); show("count");
  };
  const quit = () => { if (!X.on) return; X.no++; tidy(); };
  const end = (all) => {
    const l = all ? left() : 0, n = X.got.length, P = X.P, best = !X.best || n > X.best.n || (n === X.best.n && l > X.best.l); if (best && n) { X.best = { n, l: +l.toFixed(1) }; try { localStorage.setItem(KEY, JSON.stringify(X.best)); } catch {} } tidy(); g.keys = [0, 0];
    $("srt").textContent = all ? "全員みつけた！" : `${n}人みつけた`; $("srs").textContent = [all ? `のこり ${l.toFixed(1)}秒` : "時間ぎれ", X.miss ? `まちがい ${X.miss}回` : "まちがいなし", best && n ? "自己ベスト" : X.best ? `自己ベスト ${X.best.n}人${X.best.n === P.Q.length ? `・のこり ${X.best.l}秒` : ""}` : ""].filter(Boolean).join("　");
    $("srl").replaceChildren(...P.Q.map((q, i) => el("li", { className: i < n ? "ok" : "" }, el("img", { src: W.thumb("look", P.looks[q.i], "photo"), alt: "" }), el("span", {}, el("b", { textContent: i < n ? `みつけた（${X.got[i].toFixed(1)}秒）` : "まだ町にいます" }), el("small", { textContent: `${q.isle.label}の島・${place(q)}の近く` })), el("a", { className: "b", href: q.shop.play, target: "_blank", rel: "noopener", textContent: q.shop.slug === "town" ? "町へ" : "遊ぶ", ariaLabel: `${q.shop.title}を開く` })))); $("sre").textContent = `町の番号 ${P.seed}。おなじ番号なら、だれが遊んでもおなじ町になります。`; $("sres").showModal();
  };
  /** この子だ、と当てる */
  const choose = (f = X.pick) => {
    if (X.on !== "play" || !f) return false; const q = X.P.Q[X.i]; if (f.i === q.i) { X.got.push(now() - X.q0); f.hi = now() + 3; say(f, "みつかっちゃった！"); where("みつけた！", `${place(q)}の近くにいました`, "#2f9e63"); X.i++; X.q0 = now(); X.pick = null; if (X.i >= X.P.Q.length) end(true); else draw(); }
    else { X.miss++; f.hi = 0; say(f, q.like.includes(f.i) ? "おしい！ よく似てるけど、ちがうよ" : "ちがうよ"); $("skt").classList.remove("ng"); void $("skt").offsetWidth; $("skt").classList.add("ng"); where("ちがう子でした", `のこり時間が ${MISS}秒 へりました`, "#c23a1c"); } return true;
  };
  const fw = new T.Vector3(); g.more.push((dt) => {
    if (!X.on || X.on === "load") return; if (X.on === "count") { const c = 3 - Math.floor(now() - X.c0); if (c !== X.said) { X.said = c; $("skc").textContent = c > 0 ? String(c) : ""; } if (c <= 0) { X.on = "play"; X.t0 = X.q0 = now(); show("play"); draw(); } return; }
    X.T = now() - X.t0; const l = left(); $("skt").textContent = Math.ceil(l); $("skt").classList.toggle("low", l < 15); if (l <= 0) return end(false); draw();
    cam.getWorldDirection(fw); const a0 = Math.atan2(fw.x, fw.z); let b = null, m = 1e9; for (const f of X.L) { const d = Math.hypot(f.x - me.x, f.z - me.z); if (d > REACH || Math.abs(f.y - me.y) > 3 || X.P.Q.some((q, i) => i < X.i && q.i === f.i)) continue; const a = Math.atan2(f.x - cam.position.x, f.z - cam.position.z) - a0, s = d + Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 3 - (f === X.pick ? 0.5 : 0); if (s < m) { m = s; b = f; } } if (me.fly) b = null; if (b !== X.pick) { X.pick = b; $("pick").hidden = !b; } $("pick").hidden = !b; mark.visible = !!b; if (b) { mark.position.set(b.x, b.y, b.z); arrow.position.y = folk.crowd.h[b.i] + 0.5 + Math.sin(g.t * 6) * 0.08; }
  });
  $("pick").textContent = `この子だ！${e}`; $("pick").onclick = () => { $("pick").blur(); choose(); }; $("skq").onclick = quit; $("sra").onclick = () => { $("sres").close(); start(); }; $("srb").onclick = () => { $("sres").close(); start(X.P.seed); }; $("srx").onclick = () => $("sres").close();
  return Object.assign(X, { start, quit, choose, left, /** 画面で押した子。近ければ当てる、遠ければそばへ行く */ tap(f) { if (X.on !== "play") return; Math.hypot(f.x - me.x, f.z - me.z) < REACH + 2 && Math.abs(f.y - me.y) < 4 ? choose(f) : me.free || Math.hypot(f.x - me.x, f.z - me.z) > 16 ? W.fly(f.x, f.z + 1.6) : (me.path = [[f.x, f.z]]); } });
}
