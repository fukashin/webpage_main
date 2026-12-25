// 画面と進み方: ステージと編成 → 作戦会議（30 秒・相手に聞こえない）→ 試合（リアルタイム・全部聞こえる）→ 結果
import { dist, KIAI, kiaiWait, isGiant, inside, canPlace, newGame, tick, alive, byId, KINDS, GUN, TOWER, gunWait, W, H, at, X, Y, COLS, cellName, sight, canSee, guardCells, TERRAIN } from "./rules.js?v=2e7bed93";
import { STAGES, stageOf, ruleOf } from "./stages.js?v=2e7bed93";
import { PERSONAS, VOICES, personaOf } from "./personas.js?v=2e7bed93";
import { tidy, parse, partsOf, canon, key } from "./speech.js?v=2e7bed93";
import { makeDict, askFix, logHeard, cut, guess, aimed } from "./dict.js?v=2e7bed93";
import { targets, canDo } from "./orders.js?v=2e7bed93";
import { Buddy } from "./buddy.js?v=2e7bed93";
import { LEVELS } from "./rival.js?v=2e7bed93";
import { makeRival } from "./oni.js?v=2e7bed93";
import { makeNet } from "./net.js?v=2e7bed93";
import { makeMemory } from "./memory.js?v=2e7bed93";
import { makeAvatar, still } from "./avatar.js?v=2e7bed93";
import { SITE } from "./site.js?v=2e7bed93";
import { makeEar, makeHold, makeMouth, canListen } from "./voice.js?v=2e7bed93";
import { makeScribe } from "./scribe.js?v=2e7bed93";
import { makeFlow } from "./flow.js?v=2e7bed93";
import { makeLevel } from "./level.js?v=2e7bed93";
import { makeLesson } from "./lesson.js?v=2e7bed93";
import { myRank, PAGE } from "./rank.js?v=2e7bed93";

const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search);
const MEET = Number(Q.get("meet")) || 30, RADIO = 2, RADIO_TAIL = 1500;
const mem = makeMemory(), mouth = makeMouth({ muted: Q.has("mute"), state: (s) => note(s) }), dict = makeDict();
// 選んだ物（この PC のブラウザーの中だけ）
const SET = { stage: 1, lineup: {}, place: {}, persona: "genki", voice: "", hold: true, scribe: true, cloud: true, ai: true, level: "", how: "natural", code: false }; // code: 上級ルール（合言葉と作戦会議）
try { Object.assign(SET, JSON.parse(localStorage.getItem("dotchan-duel.set") ?? "{}")); } catch {}
const keepSet = () => { try { localStorage.setItem("dotchan-duel.set", JSON.stringify(SET)); } catch {} };
let can = { ai: false, voice: false, usage: {}, max: {} };
const TMARK = { forest: "森", water: "川", hill: "丘" }, seenAt = new Map(); // seenAt: 相手の駒を最後に見た所（霧の中では、うすく残す）
const demo = { on: false }; // トップの後ろの試合
const duel = { on: false, flip: false, stage: 3, room: null, waits: 0 }; // オンライン対戦。flip: 赤の席なので、盤を 180 度まわして見せる（マスの名前は、2 人とも同じ）
let G = null, B = null, R = null, phase = "title", meetEnd = 0, radio = { left: RADIO, on: false, until: 0 }, last = 0, acc = 0, els = new Map(), cells = [];

// ---------- 字幕 ----------
const WHO = { me: "あなた", buddy: "相棒", rh: "相手の人", ra: "相手のAI", sys: "" };
function line(who, text, { tag = "", lock = false } = {}) {
  const p = document.createElement("p"); p.className = who + (lock ? " lock" : "");
  if (WHO[who]) { const w = document.createElement("span"); w.className = "who"; w.textContent = WHO[who]; p.append(w); }
  p.append(text); if (tag) { const t = document.createElement("span"); t.className = "tag"; t.textContent = tag; p.append(t); }
  $("log").append(p); $("log").scrollTop = 1e9; return p;
}
const face = makeAvatar($("buddy-face"), SET.persona, () => mouth.talking === "buddy"), overFace = makeAvatar($("over-face"), SET.persona, () => mouth.talking === "buddy");
const buddySay = (text, o = {}) => { $("buddy-line").textContent = text; if (o.urgent) face.feel("あせる", 2);  const lock = phase === "meeting" || radio.on || performance.now() < radio.until; line("buddy", text, { lock }); if ((!duel.on || loud()) && (!hold.open || o.urgent)) /* 話している間は、急ぎの声だけ（マイクに入るため） */ mouth.say("buddy", text, phase === "battle" ? { ttl: o.urgent ? 2.5 : o.short ? 1.5 : 3.5, urgent: !!o.urgent, speed: 1.15 } : { ttl: 20 }); };
const note = (text) => line("sys", text);

// ---------- 盤 ----------
function buildBoard() {
  $("cols").replaceChildren(...(duel.flip ? [...COLS.slice(0, W)].reverse() : [...COLS.slice(0, W)]).map((c) => Object.assign(document.createElement("div"), { textContent: c })));
  $("rows").replaceChildren(...Array.from({ length: H }, (_, i) => Object.assign(document.createElement("div"), { textContent: duel.flip ? i + 1 : H - i })));
  document.documentElement.style.setProperty("--w", W); document.documentElement.style.setProperty("--h", H);
  const b = $("board"); b.classList.toggle("night", G.night); b.querySelectorAll(".cell,.pc,.sidemark,.shell,.boom").forEach((e) => e.remove()); els.clear(); cells = [];
  for (let y = H - 1; y >= 0; y--) for (let x = 0; x < W; x++) { const c = document.createElement("div"), i = duel.flip ? at(W - 1 - x, H - 1 - y) : at(x, y); const t = G.terrain[i], base = G.bases.find((q) => q.at === i); c.className = `cell ${t}` + (base ? ` base b${base.team}` : ""); c.innerHTML = `<span class="nm">${cellName(i)}</span>${TMARK[t] ? `<span class="tm">${TMARK[t]}</span>` : ""}${base ? `<span class="bn">${base.team ? "赤" : "青"}の基地</span><span class="bhp"><i></i></span>` : ""}${G.tower?.at === i ? `<span class="yagura"><i></i></span>` : ""}<span class="fog"></span>`; c.title = `${cellName(i)}: ${base ? "基地" : G.tower?.at === i ? "やぐら" : TERRAIN[t].name}`; b.append(c); cells[i] = c; }
  seenAt.clear();
  G.pieces.forEach(putPiece); draw();
}
function putPiece(p) { const b = $("board"), e = document.createElement("div"); e.className = `pc t${p.team} ${p.kind}`; e.innerHTML = `<span class="nm2">${KINDS[p.kind].name}</span><span class="hp"><i></i></span><span class="walk"></span><span class="dir"></span>`; e.title = `${p.team ? "赤" : "青"}の${KINDS[p.kind].name}`; b.append(e); els.set(p.id, e); }
const pos = (c) => (duel.flip ? { x: (W - 1 - X(c)) * 100 / W, y: Y(c) * 100 / H } : { x: X(c) * 100 / W, y: (H - 1 - Y(c)) * 100 / H });
function draw() {
  // 霧: 青に見えるマスだけ明るく。相手の駒は見えている間だけ出し、見えなくなったら最後に見た所にうすく残す（試合が終わったら全部見せる）
  const S = sight(G, 0), all = phase === "over" || demo.on; // トップの後ろの試合は、霧なしで見せる
  cells.forEach((c, i) => c.classList.toggle("dark", !all && !S.has(i)));
  for (const b of G.bases) cells[b.at].querySelector(".bhp i").style.width = (b.hp / b.max) * 100 + "%";
  if (G.tower) { const e = cells[G.tower.at], T = G.tower; e.classList.toggle("y0", T.team === 0); e.classList.toggle("y1", T.team === 1); e.style.setProperty("--take", T.by == null ? 0 : Math.min(1, T.t / TOWER.take)); e.style.setProperty("--by", T.by ? "var(--red)" : "var(--blue)"); }
  // 盾がおさえている前 3 マス（相手の盾は、見えている間だけ）
  const guard = [0, 1].map((t) => new Set(alive(G).filter((p) => p.team === t && p.kind === "tate" && (t === 0 || all || canSee(G, 0, p, S))).flatMap(guardCells)));
  cells.forEach((c, i) => { c.classList.toggle("g0", guard[0].has(i)); c.classList.toggle("g1", guard[1].has(i)); });
  for (const p of G.pieces) {
    const e = els.get(p.id); let c = p.at, ghost = false;
    if (p.team === 1 && p.hp > 0 && !all) { if (canSee(G, 0, p, S)) seenAt.set(p.id, p.at); else { ghost = true; c = seenAt.get(p.id) ?? null; } }
    e.classList.toggle("ghost", ghost); e.classList.toggle("held", !ghost && p.hp > 0 && guard[1 - p.team].has(p.at)); e.hidden = c == null; if (c == null) continue;
    if (!ghost) { let a = e.angle ?? p.dir * 45; a += ((p.dir * 45 - a) % 360 + 540) % 360 - 180; e.angle = a; e.style.setProperty("--dir", a + (duel.flip ? 180 : 0) + "deg"); e.classList.toggle("turning", p.hp > 0 && p.turn > 0.3); } // 向き（見えない間は、最後に見た向きのまま。近い方へ回す）
    const { x, y } = pos(c); e.style.left = x + "%"; e.style.top = y + "%"; e.classList.toggle("down", p.hp <= 0);
    const r = p.hp / (p.max ?? KINDS[p.kind].hp), shown = p.team === 0 ? r : Math.ceil(r * 4) / 4, bar = e.querySelector(".hp i"); bar.style.width = shown * 100 + "%"; bar.className = shown <= 0.34 ? "low" : shown <= 0.6 ? "mid" : "";
    const k = KINDS[p.kind], moving = p.team === 0 && p.order && ["move", "chase", "base"].includes(p.order.type); e.querySelector(".walk").style.width = moving && p.hp > 0 ? Math.min(70, (p.walk / k.step) * 70) + "%" : "0";
  }
  for (const p of G.pieces) { const e = els.get(p.id); e.classList.toggle("giant", p.hp > 0 && isGiant(G, p)); e.classList.toggle("stun", p.hp > 0 && (p.stun ?? 0) > G.time); }
  if (G.kiai) { const w = kiaiWait(G, 0), k = $("kiai"); k.classList.toggle("ok", w <= 0); k.querySelector("i").style.width = Math.max(0, 1 - w / KIAI.every) * 100 + "%"; k.querySelector("em").textContent = w > 0 ? `あと ${Math.ceil(w)} 秒` : "使える！"; }
  drawGun();
  // こちらの駒の命令だけ線で出す（相手の命令は見えない）
  const s = $("lines"), mid = (c) => { const { x, y } = pos(c); return [x + 50 / W, y + 50 / H]; };
  s.setAttribute("viewBox", "0 0 100 100"); s.setAttribute("preserveAspectRatio", "none");
  s.innerHTML = alive(G).filter((p) => p.team === 0 && p.order && !["hold", "face"].includes(p.order.type)).map((p) => {
    const o = p.order, to = o.type === "move" ? o.to : o.type === "attack" ? o.at : o.type === "base" ? G.bases[1].at : byId(G, o.id)?.at; if (to == null || to < 0) return "";
    const [a, b] = mid(p.at), [c, d] = mid(to), col = o.type === "move" ? "#6fe3ff" : "#ff8fb0";
    return `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${col}" stroke-width="0.6" stroke-dasharray="${o.type === "move" ? "1.5 1.2" : ""}" opacity="0.85"/><circle cx="${c}" cy="${d}" r="1.4" fill="none" stroke="${col}" stroke-width="0.5"/>`;
  }).join("");
}
function effects(ev) {
  for (const e of ev) {
    if (e.type === "boom") boom(e); if (e.type === "wave") wave(e);
    if (e.type === "down") face.feel(+e.id[0] ? "うれしい" : "しょんぼり", 3); if (e.type === "hitBase" && e.team === 0) face.feel("あせる", 2);
    const seen = (id) => { const p = byId(G, id); return !!p && (duel.on || p.team === 0 || canSee(G, 0, p)); }; // 霧の中の動きは、線も出さない
    if (e.type === "hit") { const t = els.get(e.target); t?.classList.remove("hit"); void t?.offsetWidth; t?.classList.add("hit"); gunLine(e, seen); if (e.side && e.side !== "front" && e.dmg > 0 && (seen(e.id) || seen(e.target))) sideMark(e); hurt(e.target, e.dmg); }
    if (e.type === "hitBase") { flash(e.at); gunLine(e, seen); }
    if (e.type === "miss" && seen(e.id) && byId(G, e.id).at >= 0) { shot(byId(G, e.id).at, e.at, e.id, true); flash(e.at); sideMark(e, "はずれ"); }
  }
}
/** 弓・鉄砲の弾の線（少しの間 残す）。こちらは黄色、相手は赤。霧の中から来た弾は、飛んできた向きだけ見せる */
function wave(e) { const m = document.createElement("div"), { x, y } = pos(e.at), n = e.r * 2 + 1; m.className = "wave"; Object.assign(m.style, { left: x - e.r * 100 / W + "%", top: y - e.r * 100 / H + "%", width: n * 100 / W + "%", height: n * 100 / H + "%" }); $("board").append(m); setTimeout(() => m.remove(), 800); const b = $("board-wrap"); b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); note(`衝撃波！ 強さ ${e.power}${e.hits.length ? `。${e.hits.length} 体がふっとんだ` : "。だれにも当たらなかった"}`); }
const gunLine = (e, seen) => { const p = byId(G, e.id); if (p && e.from != null && e.from >= 0 && KINDS[p.kind].range[1] > 1) shot(e.from, e.at, e.id, seen(e.id), e.target); }; // 友だちとの対戦では、まだ見ていない敵のことは届かない
/** 傷の数字を、駒につけて出す（弓の 1 はめもりがほとんど動かず、盾に防がれた 0 は何も起きないので、外れたように見えていた） */
function hurt(id, d) { const t = els.get(id); if (!t || d == null) return; const m = document.createElement("span"); m.className = "dmg" + (d ? "" : " zero"); m.textContent = d ? "−" + +d.toFixed(1) : "盾で 0"; t.append(m); setTimeout(() => m.remove(), 1100); }
function shot(a, b, id, seen, target) {
  const mid = (c) => [pos(c).x + 50 / W, pos(c).y + 50 / H], [x2, y2] = mid(b); let [x1, y1] = mid(a); if (!seen) { const k = Math.min(1, 1.3 / dist(a, b)); x1 = x2 + (x1 - x2) * k; y1 = y2 + (y1 - y2) * k; }
  const s = $("shots"), l = document.createElementNS("http://www.w3.org/2000/svg", "line"), gun = byId(G, id).kind === "teppo"; Object.entries({ x1, y1, x2, y2, class: `t${id[0]}${seen ? "" : " far"}`, "stroke-width": gun ? 1.3 : 0.7 }).forEach(([k, v]) => l.setAttribute(k, v)); s.append(l); setTimeout(() => l.remove(), 900);
  const t = target && els.get(target), B = $("board"); if (t) { const f = () => { if (!l.isConnected) return; const r = t.getBoundingClientRect(), o = B.getBoundingClientRect(); if (r.width) { l.setAttribute("x2", (r.left + r.width / 2 - o.left - B.clientLeft) / B.clientWidth * 100); l.setAttribute("y2", (r.top + r.height / 2 - o.top - B.clientTop) / B.clientHeight * 100); } requestAnimationFrame(f); }; f(); } // 線の先は、動いている駒の絵を追う
}
/** 大砲: 落ちる所のしるし（のこり秒）と、撃てるまでのめもり */
function drawGun() {
  if (!G.guns) return; const w = gunWait(G, 0), g = $("gun"); g.classList.toggle("ok", w <= 0); g.querySelector("i").style.width = (1 - w / GUN.every) * 100 + "%"; g.querySelector("em").textContent = w > 0 ? `あと ${Math.ceil(w)} 秒` : "撃てる！";
  const M = $("board").querySelectorAll(".shell"), L = phase === "over" ? [] : G.shells; M.forEach((m) => { if (!L.some((s) => m.dataset.k === s.team + ":" + s.land)) m.remove(); });
  for (const s of L) { const k = s.team + ":" + s.land; let m = [...M].find((m) => m.dataset.k === k); if (!m) { m = document.createElement("div"); m.className = `shell t${s.team}`; m.dataset.k = k; const { x, y } = pos(s.at); m.style.left = x - 100 / W + "%"; m.style.top = y - 100 / H + "%"; m.innerHTML = "<i></i><b></b>"; $("board").append(m); } m.querySelector("b").textContent = Math.max(0, Math.ceil(s.land - G.time)); m.style.setProperty("--t", Math.max(0, (s.land - G.time) / GUN.fly)); }
}
function boom(e) { const { x, y } = pos(e.at), m = document.createElement("div"); m.className = "boom"; m.style.left = x - 100 / W + "%"; m.style.top = y - 100 / H + "%"; $("board").append(m); setTimeout(() => m.remove(), 900); const b = $("board-wrap"); b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); for (const h of e.hits) { const t = els.get(h.id); t?.classList.remove("hit"); void t?.offsetWidth; t?.classList.add("hit"); hurt(h.id, h.dmg); } }
/** 横・うしろから入った一撃を、字で出す */
function sideMark(e, text) { const { x, y } = pos(e.at), m = document.createElement("span"); m.className = `sidemark ${text ? "none" : e.side} t${e.id ? e.id[0] : 1 - e.target[0]}`; m.textContent = text ?? (e.side === "back" ? "うしろ！" : "横！"); m.style.left = x + 50 / W + "%"; m.style.top = y + "%"; $("board").append(m); setTimeout(() => m.remove(), 1100); }
function flash(c) { const e = cells[c]; e?.classList.remove("flash"); void e?.offsetWidth; e?.classList.add("flash"); }

// ---------- 合言葉の欄・息の合い ----------
function panels() {
  const my = B.words.map((w) => `<li><b>${esc(w.word)}</b> → ${esc(w.say)}${R?.decoded.has(w.word) ? '<span class="got">相手に見破られた</span>' : ""}</li>`);
  $("my-words").innerHTML = my.join("") || '<li class="none">まだありません（じかに命令もできます）</li>';
  const th = [...B.known].map(([w, k]) => `<li><b>${esc(w)}</b> → ${esc(k)}</li>`);
  $("their-words").innerHTML = th.join("") || '<li class="none">まだありません</li>';
  document.querySelector("header .meter").hidden = !SET.code && !duel.on; // 帯を 1 段におさめる（合言葉なしの 1 人用では、ほとんど見ないため）
  $("trust").textContent = Math.round(B.trust); $("trust-bar").firstElementChild.style.width = B.trust + "%";
  $("radio-n").textContent = radio.left; $("radio").disabled = phase !== "battle" || (!radio.left && !radio.on);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------- 聞く ----------
let heardLog = [], lastAI = null; // lastAI: AI が直したばかりの文（「ちがう」で、おぼえた物ごと取り消す）
const tag = (t) => Object.assign(document.createElement("span"), { className: "tag", textContent: t });
const playing = () => phase === "meeting" || phase === "battle";
/** 読めたら動かす。返り値: 読めたか */
async function take(text, p, secret, how = "") {
  if (duel.on) return takeNet(text, p, secret, how);
  if (phase === "meeting") { const r = B.meeting(text); if (r.took) buddySay(r.reply); panels(); return r.took ? "meeting" : null; }
  if (how !== "typed" && quietShout(parse(text).cmds)) { p.append(tag("もっと大きな声で！")); return "talk"; } G.loud = level.power || 1;
  const h = B.hear(text); if (!h.took) return null;
  if (h.kind === "code") p.append(tag(`合言葉『${h.word}』${secret ? "" : "（相手には言葉だけ聞こえた）"}`));
  if (h.kind === "code" || h.kind === "direct") { $("eg").hidden = ++eased > 3; lesson.pass(); }
  if (h.kind === "direct") { p.append(tag(`${canon(h.cmds) === tidy(text) ? "" : canon(h.cmds)}${secret ? "（無線。相手に聞こえない）" : "（相手にも聞こえた）"}`)); if (!how) { const L = dict.passed(h.cmds); if (L) note(`辞書に足しました: 「${L.text}」→「${L.m}」`); } }
  if (!secret) R.heardUs({ word: h.word, cmds: h.cmds });
  return h.kind;
}
/** オンライン: 読むのはサーバーの相棒。返事を待つ */
async function takeNet(text, p, secret, how) {
  const r = await net.ask(text, secret); if (r.radio != null) { radio.left = r.radio; panels(); }
  if (r.kind === "noradio") { p.append(tag("無線はもう使えません。動かしませんでした")); return "talk"; }
  if (r.kind === "late") { p.append(tag("届きませんでした")); return "talk"; }
  if (r.kind === "direct") { $("eg").hidden = ++eased > 3; p.append(tag(`${canon(r.cmds) === text ? "" : canon(r.cmds)}${secret ? "（無線。相手に聞こえない）" : "（相手にも聞こえた）"}`)); if (!how) { const L = dict.passed(r.cmds); if (L) note(`辞書に足しました: 「${L.text}」→「${L.m}」`); } }
  return r.kind;
}
async function heard(raw, { secret = false, hold = false, quiet = false } = {}) { // quiet: 記録しない（続けて話した文の一部。文は、言い終わりにまとめて記録する）
  if (!playing()) return;
  const p = line("me", tidy(raw), { lock: phase === "meeting" || secret }), game = G;
  if (/^(ちがう|違う|ちがいます|違います|取り消し|取消|とりけし|キャンセル)/.test(raw) && phase === "battle") { if (duel.on) net.send({ t: "undo" }); else B.undo(); if (lastAI) { for (const [t, h] of lastAI) dict.remove(t, h); note("いまの直し方は、辞書から消しました"); lastAI = null; } return; }
  // 1. そのまま読む → 2. 辞書で直して読む → 3. AI（Haiku）に直してもらう
  const text = B.peek(raw) ? raw : dict.fix(raw); if (text !== raw) p.append(tag(`辞書 → ${text}`));
  let kind = await take(text, p, secret), fixed = text !== raw ? text : ""; if (game !== G) return;
  if (!kind && phase === "battle" && cut(raw)) kind = await askWhere(raw, p, secret); // 「盾 F の」で切れた
  if (!kind && SET.ai && can.ai && Q.get("ai") !== "0" && worthAsking(raw, hold)) {
    const wait = p.appendChild(tag("AI が読み直し中…"));
    try {
      const r = await askFix(raw, context()); wait.remove(); if (game !== G || !playing()) return;
      kind = await useFix(raw, r, p, secret); if (["command", "codeword"].includes(r.kind) && kind) fixed = r.text;
    } catch (e) { wait.textContent = `AI は使えませんでした（${e.message}）`; if (/上限|ありません/.test(e.message)) can.ai = false; }
    if (game !== G) return;
  }
  if (kind && !fixed) lastAI = null; // ふつうに読めた命令のあとの「ちがう」では、辞書は消さない
  if (!quiet) { heardLog.push({ t: raw, kind: kind ?? "なし" }); logHeard(raw, kind ?? "なし", fixed, { by: by() }); }
  if (lesson.on) lesson.said(`「${tidy(raw)}」と聞こえました。もう一度、ためしてみよう。`);
  if (!kind) { dict.missed(raw); p.append(tag(hold ? "命令として読めなかった" : "相棒: 自分あてじゃないと判断")); }
}
/** いつも聞く形では雑談も入るので、命令らしい所がある文だけ AI に送る */
function worthAsking(t, hold) { if (key(t).length < 2) return false; const p = partsOf(t); return hold || p.kinds.length + p.cells.length > 0 || /[0-9a-zA-Z]|攻|撃|下が|進|前|行|守|基地|バディ|相棒|どう/.test(t); }
function context() {
  const mine = alive(G).filter((p) => p.team === 0);
  return { phase, board: `A〜${COLS[W - 1]} と 1〜${H}`, mine: mine.map((p) => `${KINDS[p.kind].name} ${cellName(p.at)}`), words: B.words.map((w) => w.word), last_piece: B.last ? KINDS[B.last.kind]?.name ?? null : null, known: phase === "battle" ? B.ears.known(12).map((e) => `${cellName(e.at)} に敵${e.kind ? "の" + KINDS[e.kind].name : ""}`) : [], style: B.persona.style };
}
/** AI の答えを、決まった読み方でもう一度たしかめてから使う。聞きまちがいは辞書に足す（次からは AI を呼ばずに読める） */
function askWhere(raw, p, secret) { const k = partsOf(raw).kinds.at(-1); return k ? take(KINDS[k]?.name ?? "大砲", p, secret, "ai") : null; } // 駒だけ伝えて「どこ？」と聞いてもらう
async function useFix(raw, r, p, secret) {
  if (r.kind === "ask" && phase === "battle") { // 直した言葉を当てはめるだけで読めるなら、聞き返さずに動かす
    let t = raw; for (const a of r.heard_as ?? []) if (a.heard) t = t.replaceAll(a.heard, ` ${a.means} `); const c = parse(t).cmds; if (t !== raw && c.length) r = { ...r, kind: "command", text: canon(c) };
  }
  if (r.kind === "ask" || r.kind === "talk") { if (r.reply) buddySay(r.reply.slice(0, 60)); return r.reply ? "talk" : null; }
  if (r.kind !== "command" && r.kind !== "codeword") return null;
  if (aimed(raw) && guess(raw, r.text)) return askWhere(raw, p, secret); // 言ったマスが読めないのに、AI がマスを決めてしまったとき: 動かさない
  const cmds = parse(r.text).cmds; if (r.kind === "command" && (phase !== "battle" || !cmds.length || !cmds.every((c) => canDo(G, 0, c)))) return null;
  p.append(tag(`AI → ${r.text}`)); const kind = await take(r.text, p, secret, "ai"); if (!kind) return null;
  const L = []; for (const a of r.heard_as ?? []) if (raw.includes(a.heard) && dict.learnWord(a.heard, a.means, "ai")) L.push(["words", Object.keys(dict.data.words).at(-1), a.heard, a.means]);
  if (phase === "battle" && r.heard_as?.length && dict.fix(raw) === raw && dict.learnPhrase(raw, r.text, "ai")) L.push(["phrases", key(raw), raw, r.text]);
  lastAI = L; if (L.length) note(`辞書に足しました: ${L.map((x) => `「${x[2]}」→「${x[3]}」`).join("、")}（ちがったら「ちがう」と言ってください）`); panels(); return kind;
}
let eased = 0; // 通った命令の数（言い方の例は、慣れたら消す）
/** 話している途中の文を、盤に出す（どの駒を・どこへ、と読めているか） */
function preview(t) {
  $("half").textContent = t ? "… " + tidy(t) : ""; $("eg").hidden = !!t || eased > 3; cells.forEach((c) => c.classList.remove("aim")); els.forEach((e) => e.classList.remove("aim")); if (!t || !playing()) { $("read").textContent = ""; return; }
  const text = B.peek(t) ? t : dict.fix(t), cmds = parse(text).cmds, p = partsOf(text);
  for (const c of p.cells) cells[c]?.classList.add("aim");
  const kinds = cmds.length ? cmds.flatMap((c) => targets(G, 0, c).map((x) => x.kind)) : p.kinds; for (const k of kinds) els.get("0" + k)?.classList.add("aim");
  $("read").textContent = B.peek(t)?.startsWith("code:") ? "合言葉『" + B.peek(t).slice(5) + "』" : canon(cmds) || [...p.kinds.map((k) => KINDS[k].name), ...p.cells.map(cellName)].join(" ");
}
const best = (L) => L.find((t) => B?.peek(t)) ?? L.find((t) => B?.peek(dict.fix(t))) ?? L[0]; // 候補の中に、命令・合言葉として読める物があれば、それを使う

// 押して話す（既定）: 押したらバディは黙る。押したまま続けて話しても、1 つ言い終わるごとに動く（flow.mjs）。残りは、はなしたときに読む
/** はじめての試合だけ、話し方を 1 回やってもらう（住所に ?first で、いつでも見られる） */
const lesson = makeLesson({ talk: $("talk"), onEnd: () => { mem.data.taught = true; mem.save(); last = performance.now(); acc = 0; } });
const needLesson = () => SET.hold && !SET.code && Q.get("mic") !== "0" && (Q.has("first") || (!mem.data.taught && !mem.data.games));
const flow = makeFlow({ read: (t) => (B?.peek(t) ? t : dict.fix(t)), fire: (c) => !quietShout([c]) && heard(canon([c]), { secret: flow.secret, hold: true, quiet: true }) });
let talked = false; // 1 回でも声で話したか（文字だけで遊ぶ人に、マイクの許可を聞かない）
const level = makeLevel({ show: (v, p) => { $("loud").classList.toggle("on", hold.open); $("loud").dataset.p = p; $("loud").firstElementChild.style.width = v * 100 + "%"; } });
/** 「わー」と読めても、小さい声なら、わざにしない（ひとりごとで出ないように）。大きさを測れないときは、出す */
const quietShout = (cmds) => cmds.length > 0 && cmds.every((c) => c.shout) && level.power === 1;
const talkUI = {
  ready: () => { $("talk").classList.add("live"); $("talk").textContent = "どうぞ（続けて話せます）"; },
  half: (t, sure) => { preview(t); if (phase === "battle" && !SET.code) flow.feed(t, performance.now(), sure); },
  done: (t, m) => {
    preview(""); talkOff(); const some = phase === "battle" && !SET.code && (t ? flow.end(t) : flow.fired); flow.reset(); if (some && t) { heardLog.push({ t, kind: "direct" }); logHeard(t, "direct", "", { by: by() }); }
    shadow.said = t ? canon(parse(t).cmds) : "";
    if (!some && phase === "battle" && !duel.on && !SET.code && kiaiWait(G, 0) <= 0 && !partsOf(t).kinds.length && !partsOf(t).cells.length && level.power >= (t ? 3 : 2)) return void heard("衝撃波！", { secret: m.secret, hold: true }); // さけび声は、文字にならないことがある
    if (!some) { if (t) heard(t, { secret: m.secret, hold: true }); else if (playing()) { note("聞き取れませんでした。もう一度、押しながらどうぞ"); lesson.said("声が聞き取れませんでした。押したまま話して、言い終わってからはなしてください。", true); } }
  },
};
setInterval(() => { if (phase === "battle" && hold.open && !SET.code) flow.tick(performance.now()); }, 60);
const webHold = makeHold({ ...talkUI, pick: best, state: (s) => { note(s); lesson.said(s); } });
let scribeDown = ""; // ElevenLabs が使えなかったわけ（この試合の間は、ブラウザーの音声認識を使う）
const scribe = makeScribe({ ...talkUI, state: (s) => note(s), token: async () => { const r = await fetch("/api/stt-token", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j.token; },
  used: (sec) => { can.usage.stt = (can.usage.stt ?? 0) + sec; fetch("/api/stt-used", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sec }) }).catch(() => {}); },
  down: (why) => { scribeDown = why; note(`声の読み取りを、ブラウザーの音声認識に切り替えます（${why}）`); } });
// マイクと線は、試合の間だけ用意しておく（押すたびに開くと、出だしが切れる）
setInterval(() => { const want = ["meeting", "ready", "battle"].includes(phase) && !demo.on && SET.hold && Q.get("mic") !== "0" && useScribe(); if (want && !scribe.on) scribe.start(); else if (!want && scribe.on) scribe.stop(); const lv = talked && ["ready", "battle"].includes(phase) && !demo.on && !duel.on && SET.hold && Q.get("mic") !== "0" && !matchMedia("(pointer: coarse)").matches; if (lv && !level.on) level.start(); else if (!lv && level.on) level.stop(); }, 500);
/** 比べるため、同じ声をブラウザーの音声認識にも聞かせる（動かすのには使わない。手元の版だけ） */
const shadow = makeHold({ done: (t) => { if (!t) return; logHeard(t, "くらべ", "", { by: "web" }); if (canon(parse(t).cmds) !== shadow.said) note(`（ブラウザーの聞き取りだと: ${t}）`); } });
const useScribe = () => SET.scribe && can.voice && !SITE && !scribeDown, by = () => (useScribe() ? "scribe" : "web");
const hold = { get open() { return webHold.open || scribe.open; }, press: (m) => { talked = true; flow.reset(); level.press(); flow.secret = !!m.secret; if (!useScribe()) return webHold.press(m); if (canListen()) shadow.press(); return scribe.press(m); }, release: () => { level.release(); shadow.release(); webHold.release(); scribe.release(); }, cancel: () => { flow.reset(); shadow.cancel(); webHold.cancel(); scribe.cancel(); } };
const TALK = "押して話す（スペース）";
const talkOff = () => { $("talk").classList.remove("on", "live"); $("talk").textContent = TALK; };
const covered = () => paused || !$("quit").hidden || !$("rules").hidden; // 上に窓が出ている間は、話すキーを使わない
const press = (secret = false) => { if (!SET.hold || !playing() || Q.get("mic") === "0") return; mouth.hush(); if (hold.press({ secret })) { $("talk").classList.add("on"); $("talk").textContent = "…"; } };
const release = () => hold.release();

// いつも聞く: 話しかけられたら AI はすぐ黙る。途中の文が 0.4 秒変わらなければ先に動かし、言い終わった文が同じなら二度は動かさない
let utt = { sig: null, since: 0, fired: null };
const secretNow = (began) => radio.on || performance.now() < radio.until || (began && radio.until > 0 && began < radio.until);
const ear = makeEar({
  on: (t, began) => { const s = B?.peek(t), done = utt.fired && s === utt.fired; utt = { sig: null, since: 0, fired: null }; preview(""); if (!done) heard(t, { secret: secretNow(began) }); },
  half: (t) => {
    if (!playing()) return; preview(t); if (mouth.busy) mouth.hush(); if (phase !== "battle") return;
    const s = B.peek(t), now = performance.now(); utt.text = t; if (s !== utt.sig) utt = { ...utt, sig: s, since: now };
  },
  state: (s) => note(s), skip: (t, final) => mouth.mine(t, { loose: !final }), pick: best,
});
setInterval(() => { if (phase === "battle" && utt.sig && utt.fired !== utt.sig && performance.now() - utt.since > 400) { utt.fired = utt.sig; heard(utt.text, { secret: secretNow(utt.since) }); } }, 100);

// ---------- 画面の切り替え ----------
const FX = Q.get("fx") !== "0" && !!document.startViewTransition && !/^Apple/.test(navigator.vendor); /* Safari と iPhone のブラウザーは、ページが画面より縦に長いとき、この動きでページごと落ちる（tools/webkit.mjs で確かめる） */ let moving = false, trans = null;
/** 画面を動かして切り替える。dir: "next"（右から来る）| "back"（左から来る）| "battle"（戦場へ寄る）| "leave"（戦場からはなれる）。動いている途中に次を押したら、前の動きは飛ばす */
function move(dir, fn) {
  if (moving) return; trans?.skipTransition(); if (!FX || matchMedia("(prefers-reduced-motion: reduce)").matches) { fn(); return; }
  moving = true; document.documentElement.dataset.go = dir; const t = (trans = document.startViewTransition(() => { try { fn(); } finally { moving = false; } }));
  t.ready.catch(() => {}); t.updateCallbackDone.catch((e) => console.error(e)); t.finished.catch(() => {}).then(() => { if (trans === t) { trans = null; delete document.documentElement.dataset.go; } });
}

// ---------- 進み方 ----------
function setup() {
  const S = stageOf(SET.stage);
  G = newGame({ seed: Number(Q.get("seed")) || Date.now(), stage: S.id, lineup: lineupOf(S), place: SET.place?.[S.id] });
  B = new Buddy({ G, mem, say: buddySay, note, persona: SET.persona, code: SET.code });
  R = makeRival({ G, level: SET.level || S.level, code: SET.code, talk: (l) => { line(l.who, l.text); if (!hold.open) mouth.say(l.who, l.text, { ttl: 2, speed: 1.1 }); B.rivalSaid(l); } });
  voiceUse(); $("gun").hidden = !G.guns; $("kiai").hidden = !G.kiai; radio = { left: RADIO, on: false, until: 0 }; heardLog = []; lastAI = null; $("log").replaceChildren(); buildBoard(); panels();
}
const PACK = SITE || Q.has("pack"); // サイト版（と ?pack）は、先に作った声のファイルを使う
const voiceUse = () => mouth.use(PACK ? { pack: SET.persona } : SET.cloud && can.voice ? { voice: SET.voice || personaOf(SET.persona).voice, speed: personaOf(SET.persona).speed, how: SET.how } : null, personaOf(SET.persona).tone);
function startMeeting() {
  mouth.hush(); // 前の試合の声は、ここで全部止める
  demoStop(); setup(); $("top").hidden = $("title").hidden = true; $("over").hidden = true; $("words").hidden = !SET.code; phase = SET.code ? "meeting" : "ready"; $("stage-name").textContent = `${G.stage}. ${stageOf(G.stage).name}`; meetEnd = performance.now() + MEET * 1000;
  $("phase").textContent = SET.code ? "作戦会議（ひみつ）" : "はじまる前"; $("clock").textContent = "--";
  const bar = document.createElement("div"); bar.id = "meeting-bar"; const rule = ruleOf(stageOf(G.stage)); bar.innerHTML = `<span>${SET.code ? "作戦会議: 合言葉を決めよう<br><small>「りんごは、弓で C4」「みかんって言ったら、槍で攻撃」</small>" : `声で駒を動かそう<br><small>「槍、${cellName(at(W >> 1, H >> 1))}」「弓で攻撃」「みんな攻撃」${G.guns ? "「大砲、" + cellName(at(W >> 1, H - 3)) + "」" : ""}<br><b>はじめの場所は、駒をドラッグして変えられます</b>（光っているマス）${rule ? `<br><b>${rule}</b>` : ""}</small>`}<br>${SET.code ? "" : `<button id="place-reset" type="button">いつもの並び</button> `}<button id="go-battle" type="button">${SET.code ? "試合をはじめる" : "試合をはじめる（スペース）"}</button></span>`; $("board").append(bar); bar.classList.toggle("ready", !SET.code); $("go-battle").onclick = startBattle; if (!SET.code) { $("place-reset").onclick = () => { delete (SET.place ??= {})[G.stage]; keepSet(); const D = newGame({ stage: G.stage, lineup: lineupOf(stageOf(G.stage)) }); for (const p of G.pieces) if (p.team === 0) p.at = D.pieces.find((q) => q.id === p.id).at; pickUp(null); draw(); }; } zone();
  note(`相手: 練習のペア（${LEVELS[SET.level || stageOf(G.stage).level].name}）。${SET.code && !R.plain ? "相手も、聞こえない所で作戦会議をしています。" : ""}`);
  face.id = overFace.id = SET.persona; $("buddy-name").textContent = `相棒（${personaOf(SET.persona).name}）`; $("buddy").style.setProperty("--c", personaOf(SET.persona).color); if (ruleOf(stageOf(G.stage))) note(`特別な決まり — ${ruleOf(stageOf(G.stage))}`); buddySay(B.greet()); micMode();
  if (!mouth.muted) mouth.warm([...B.P.code, ...B.P.direct, SET.code && B.words.length ? B.P.start : B.P.startNone, B.P.win, B.P.lose]); // よく使う短い返事は、先に作っておく（一度作れば、次からは字数を使わない）
}
// ---------- はじめの場所を変える（試合が始まる前だけ）: ドラッグするか、駒 → マスの順に押す。ほかの駒の上に置くと、入れかわる ----------
let picked = null, drag = null;
const zone = () => cells.forEach((c, i) => c.classList.toggle("zone", phase === "ready" && canPlace(G, 0, i)));
function pickUp(p) { picked = p; els.forEach((e, id) => e.classList.toggle("picked", id === p?.id)); }
const cellAt = (e) => { const b = $("board").getBoundingClientRect(), x = Math.floor((e.clientX - b.left) / b.width * W), y = H - 1 - Math.floor((e.clientY - b.top) / b.height * H); return inside(x, y) ? at(x, y) : null; };
function putAt(p, c) { if (c == null || !canPlace(G, 0, c) || c === p.at) return false; const q = G.pieces.find((o) => o.team === 0 && o.at === c); if (q) q.at = p.at; p.at = c; (SET.place ??= {})[G.stage] = Object.fromEntries(G.pieces.filter((o) => o.team === 0).map((o) => [o.kind, o.at])); keepSet(); draw(); return true; }
$("board").addEventListener("pointerdown", (e) => { if (phase !== "ready" || duel.on || e.target.closest("button")) return; const c = cellAt(e), p = G.pieces.find((o) => o.team === 0 && o.at === c); if (picked && picked !== p) { putAt(picked, c); pickUp(null); return; } if (!p) return; const was = picked === p; pickUp(p); drag = { p, was, x: e.clientX, y: e.clientY, moved: false }; try { $("board").setPointerCapture(e.pointerId); } catch {} e.preventDefault(); });
$("board").addEventListener("pointermove", (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 6) drag.moved = true; if (drag.moved) { const el = els.get(drag.p.id); el.style.translate = `${dx}px ${dy}px`; el.classList.add("drag"); } });
const drop = (e) => { if (!drag) return; const d = drag, el = els.get(d.p.id); drag = null; if (d.moved && e.type === "pointerup" && phase === "ready") putAt(d.p, cellAt(e)); el.style.translate = ""; void el.offsetWidth; el.classList.remove("drag"); /* 動く演出を切ったまま、新しい場所に決めてから、もとにもどす（もとの場所から歩いて見えないように） */ if (d.moved || d.was) pickUp(null); };
$("board").addEventListener("pointerup", drop); $("board").addEventListener("pointercancel", drop);
function startBattle() {
  if (phase !== "meeting" && phase !== "ready") return; document.getElementById("meeting-bar")?.remove(); mouth.hush(); /* 作戦会議の声は、試合に持ちこまない */ pickUp(null); phase = "battle"; zone(); $("phase").textContent = "試合中"; last = performance.now(); acc = 0;
  note("試合開始！ あなたの声は、相手にも聞こえます。"); buddySay(B.words.length ? B.P.start : B.P.startNone); panels(); if (needLesson()) lesson.start(canListen() || useScribe());
}
/** サイトの記録（みんなのスコア）へ、ひとりで勝った回数と、その面に勝つまでの時間（板は fast1〜fast15）だけを送る。送るのはサイトの c.js（手元では無いので、何も起きない）。友だちとの対戦と、トップの後ろの試合は、ここを通らない */
/** この試合の速さを、順位に入れるか。守りの戦は長くもちこたえる面なので入れない。相手をステージどおりより弱くしたときも入れない */
const timed = () => { const S = stageOf(G.stage), L = Object.keys(LEVELS); return S.goal !== "hold" && L.indexOf(SET.level || S.level) >= L.indexOf(S.level); };
function sendScore(speed) { try { const s = window.civildotCount?.score; if (!s) return; s("wins", mem.data.wins); if (speed) s("fast" + G.stage, Math.round(G.time * 1000)); } catch {} }
/** 勝った窓の、クリアタイムと今週の順位。順位は、サイトに置いた版だけ（手元では送らないので、無い） */
const secs = (ms) => { const t = Math.floor(ms / 100), m = Math.floor(t / 600); return `${m ? `${m} 分 ` : ""}${Math.floor((t % 600) / 10)}.${t % 10} 秒`; };
async function showTime(won, ms, old, speed) {
  const box = $("over-time"), ranks = $("over-rank"), game = G; box.hidden = !won; ranks.hidden = true; if (!won) return;
  const hold = stageOf(G.stage).goal === "hold"; $("over-ms").textContent = secs(ms); // 守りの戦は、長くもちこたえる面なので、速さをくらべない
  $("over-best").textContent = hold ? "" : !old ? "はじめてのクリア！" : ms < old ? `自己ベスト更新！（これまで ${secs(old)}）` : `自己ベスト ${secs(old)}`; $("over-best").classList.toggle("new", !hold && (!old || ms < old));
  if (!window.civildotCount?.score) return; const stage = G.stage; ranks.hidden = false; ranks.textContent = "今週の順位を調べています…";
  const r = await myRank({ wins: mem.data.wins, fast: speed ? { id: "fast" + stage, v: ms } : null }); if (game !== G || phase !== "over") return;
  if (!r?.wins && !r?.fast) { ranks.hidden = true; return; }
  const row = (n, v, b) => `<tr><th>${n}</th><td>${v}</td><td><b>今週 ${b.rank} 位</b>（${b.total} 人中）</td></tr>`;
  ranks.innerHTML = `<table>${r.fast ? row(`ステージ ${stage} の速さ`, secs(r.fast.v), r.fast) : ""}${r.wins ? row("勝った回数", `${r.wins.v} 回`, r.wins) : ""}</table>${!speed && !hold ? "<p>相手をやさしくした試合は、速さの順位には入りません。</p>" : ""}<p>${r.name ? `あなたのあだ名: ${esc(r.name)}　` : ""}<a href="${PAGE}" target="_blank" rel="noopener">みんなの順位を見る</a></p>`;
}
function end() {
  mouth.hush(); /* 試合中の声を止めてから、結果を言う */ hold.cancel(); talkOff(); preview(""); phase = "over"; const won = G.winner === 0;
  const ms = Math.round(G.time * 1000), old = mem.data.best?.[G.stage] ?? (mem.data.cleared?.[G.stage] ?? 0) * 1000; if (won) { const c = (mem.data.cleared ??= {}); c[G.stage] = Math.min(c[G.stage] ?? 1e9, Math.round(G.time)); (mem.data.best ??= {})[G.stage] = old ? Math.min(old, ms) : ms; } B.save(won, [...R.decoded.keys()]); const speed = won && timed(); if (won) sendScore(speed); showTime(won, ms, old, speed);
  $("over-title").textContent = (G.winner === 0 ? "勝ち！" : G.winner === 1 ? "負け…" : "引き分け") + `（${G.why}）`;
  const used = B.used, dec = [...R.decoded.keys()];
  $("over-text").innerHTML = `${won ? "" : `${Math.round(G.time)} 秒。`}${SET.code ? `合言葉で ${used.code} 回、じかに ${used.direct} 回` : `${used.direct} 回`} 命令しました。<br>` + (dec.length ? `相手に見破られた合言葉: ${dec.map((w) => `『${esc(w)}』`).join("")}。次は変えてみよう。<br>` : "") + (B.known.size ? `相棒が見破った相手の合言葉: ${[...B.known.keys()].map((w) => `『${esc(w)}』`).join("")}<br>` : "") + `息の合い: ${Math.round(B.trust)}（次の試合へ持ちこします）<br>` + (!SET.code || R.plain ? "" : `<br><small>相手の合言葉の答え: ${Object.entries(R.codes).map(([k, w]) => `${w}＝${{ rush: "突撃", snipe: "弓・鉄砲の攻め", guard: "守り", push: "総がかり", back: "下がる", raid: "基地へ" }[k]}`).join("、")}</small>`);
  face.feel(won ? "うれしい" : "しょんぼり", 600); overFace.feel(won ? "うれしい" : "しょんぼり", 600);
  buddySay(won ? B.P.win : G.winner === 1 ? B.P.lose : B.P.draw); unread(); $("next").hidden = !(won && G.stage < STAGES.length); $("regroup").hidden = false; $("again").textContent = "もう一回"; $("home").textContent = "ステージ選択へ"; $("over").hidden = false; $("phase").textContent = "おわり"; draw(); // 霧を晴らして、相手の駒も見せる
}
/** 試合を sec 秒すすめる（0.1 秒ずつ）。返り値: 終わったか */
function step(sec) {
  for (let n = Math.round(sec * 10); n > 0 && phase === "battle"; n--) { B.tick(); R.tick(); const ev = tick(G, 0.1); B.events(ev); R.events(ev); effects(ev); if (G.over) { draw(); panels(); end(); return true; } }
  return false;
}
const clock = () => { const t = Math.max(0, G.limit - G.time); $("clock").textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`; };
function loop(now) {
  requestAnimationFrame(loop); if (lesson.on && phase !== "battle") lesson.hide();
  if (paused) { last = now; lesson.tick(false, false); return; }
  if (demo.on) return demoStep(now);
  if (phase === "meeting") { const left = Math.max(0, (meetEnd - now) / 1000); $("clock").textContent = Math.ceil(left) + "秒"; if (left <= 0) startBattle(); return; }
  if (phase !== "battle") return;
  if (duel.on) { if (now - (loop.p ?? 0) > 120) { loop.p = now; clock(); draw(); panels(); } return; } // 進めるのはサーバー
  if (lesson.on) { last = now; lesson.tick(hold.open, $("rules").hidden); return; } // 命令が 1 つ通るまで、試合は止めておく
  acc += Math.min(0.25, (now - last) / 1000); last = now;
  if (step(acc - (acc % 0.1))) return; acc %= 0.1;
  clock(); if (now - (loop.p ?? 0) > 120) { loop.p = now; draw(); panels(); }
}

/** 読めなかった文に、正しい言い方を教える */
function unread() {
  const L = [...new Set(heardLog.filter((h) => h.kind === "なし").map((h) => h.t))].slice(-12); $("unread").hidden = !L.length; $("unread-n").textContent = L.length;
  $("unread-list").replaceChildren(...L.map((t) => { const f = document.createElement("form"); f.innerHTML = `<span>「${esc(t)}」は</span><input placeholder="弓 C4 / 槍 攻撃 など" aria-label="正しい言い方"><button type="submit">おぼえる</button>`; f.onsubmit = (e) => { e.preventDefault(); const m = f.querySelector("input").value.trim(), c = parse(m).cmds; if (!c.length) { f.querySelector("input").setCustomValidity("駒とマス、または動きを入れてください"); f.reportValidity(); return; } dict.learnPhrase(t, canon(c), "hand"); f.innerHTML = `<span>「${esc(t)}」→「${esc(canon(c))}」をおぼえました</span>`; panels(); }; f.oninput = () => f.querySelector("input").setCustomValidity(""); return f; }));
}

// ---------- ステージ・編成・相棒の画面 ----------
const lineupOf = (S) => { const L = (SET.lineup[S.id] ?? S.roster).filter((k) => S.roster.includes(k)).slice(0, S.limit - 1); return L.length ? L : S.roster.slice(0, S.limit - 1); };
const mini = (s) => `<span class="mini" style="grid-template-columns:repeat(${s.map[0].length},1fr)">${s.map.map((r) => [...r].map((c) => `<i class="${{ "#": "rock", f: "forest", "~": "water", "^": "hill", B: "b0", R: "b1", T: "yg" }[c] ?? ""}"></i>`).join("")).join("")}</span>`;
function pane(name) { const t = name === "team"; $("pane-team").hidden = $("to-stage").hidden = !t;  $("pane-stage").hidden = t; $("to-top").hidden = t || duel.on; $("title-h").textContent = t ? `出陣のしたく — ${stageNow()}. ${stageOf(stageNow()).name}` : "ステージをえらぶ"; $("title").scrollTop = 0; }
const stageNow = () => (duel.on ? duel.stage : SET.stage);
function home() {
  roomBar(); const S = stageOf(stageNow()), pick = lineupOf(S), P = personaOf(SET.persona), done = mem.data.cleared ?? {};
  $("stages").replaceChildren(...STAGES.map((s) => { const b = document.createElement("button"); b.type = "button"; b.className = "stage" + (s.solo ? " hard" : ""); b.setAttribute("aria-pressed", s.id === S.id); b.innerHTML = `${mini(s)}<b>${s.id}. ${s.name}</b><small>${s.map[0].length}×${s.map.length}・出撃 ${s.limit}${s.gun ? ` <span class="mark gun">大砲</span>` : ""}${s.night ? ` <span class="mark">夜</span>` : ""}${s.goal ? ` <span class="mark">${s.goal === "hold" ? "守り" : "攻め"}</span>` : ""}${s.relief ? ` <span class="mark">援軍</span>` : ""}${s.level === "oni" ? ` <span class="mark oni">鬼</span>` : ""}${done[s.id] ? ` <em>クリア ${done[s.id]} 秒</em>` : ""}</small>`; if (duel.on) { b.disabled = !!s.goal || !!s.solo || !duel.room?.host; b.onclick = () => net.send({ t: "set", stage: s.id }); } else b.onclick = () => { SET.stage = s.id; keepSet(); home(); }; return b; }));
  $("brief-map").innerHTML = mini(S); $("brief-name").textContent = `${S.id}. ${S.name}`;
  $("stage-tip").textContent = `${ruleOf(S) ? `【${ruleOf(S)}】 ` : ""}${S.tip} ${duel.on ? "相手: 友だちと、その相棒" : `相手: ${S.foe.map((k) => KINDS[k].name).join("・")}（${LEVELS[S.level].name}）`}`;
  $("pick-n").textContent = `大将 ＋ ${pick.length} / ${S.limit - 1}`;
  $("roster").replaceChildren(...["sho", ...S.roster].map((k) => { const K = KINDS[k], b = document.createElement("button"), on = k === "sho" || pick.includes(k); b.type = "button"; b.className = "unit"; b.disabled = k === "sho"; b.setAttribute("aria-pressed", on); const bar = (n, v) => `<span>${n}<i style="--v:${Math.round(v * 100)}%"></i></span>`; b.innerHTML = `<b>${K.name}</b><div class="stat">${bar("体力", K.hp / 12)}${bar("攻撃", K.dmg / K.cool / 0.72)}${bar("足", 1.4 / K.step)}${bar("射程", K.range[1] / 4)}</div><small>${K.trait}</small>`; b.onclick = () => { let L = pick.slice(); if (on) { if (L.length > 1) L = L.filter((x) => x !== k); } else { if (L.length >= S.limit - 1) L.shift(); L.push(k); } SET.lineup[S.id] = S.roster.filter((x) => L.includes(x)); keepSet(); unready(); home(); }; return b; }));
  $("personas").replaceChildren(...Object.entries(PERSONAS).map(([id, p]) => { const b = document.createElement("button"); b.type = "button"; b.className = "persona"; b.style.setProperty("--c", p.color); b.setAttribute("aria-pressed", id === SET.persona); b.innerHTML = `<b>${p.name}</b><small>${p.note}</small>`; b.append(still(id)); b.onclick = () => { SET.persona = id; SET.voice = ""; keepSet(); unready(); home(); }; return b; }));
  $("voice").replaceChildren(...Object.entries(VOICES).map(([id, v]) => Object.assign(document.createElement("option"), { value: id, textContent: v.name + (id === P.voice ? "（おすすめ）" : ""), selected: id === (SET.voice || P.voice) })));
  $("level").value = SET.level; $("how").value = SET.how; $("use-cloud").checked = SET.cloud && can.voice; $("use-cloud").disabled = !can.voice; $("use-ai").checked = SET.ai && can.ai; $("use-ai").disabled = !can.ai; $("use-hold").checked = SET.hold; $("use-scribe").checked = SET.scribe && can.voice; $("use-scribe").disabled = !can.voice; $("use-code").checked = SET.code; $("start").textContent = duel.on ? (duel.room?.me?.ready ? "準備を取り消す" : "準備 OK") : SET.code ? "作戦会議をはじめる" : "出陣"; $("level-box").hidden = $("code-box").hidden = duel.on;
  $("cost").textContent = `きょう: AI ${can.usage.ai ?? 0} / ${can.max.ai ?? "-"} 回（約 ${(can.usage.usd ?? 0).toFixed(4)} ドル）、相棒の声 ${can.usage.chars ?? 0} / ${can.max.chars ?? "-"} 字、聞き取り ${Math.round(can.usage.stt ?? 0)} / ${can.max.stt ?? "-"} 秒（約 ${((can.usage.stt ?? 0) / 3600 * 0.27).toFixed(3)} ドル）`;
  $("dict-list").replaceChildren(...["words", "phrases"].flatMap((t) => Object.entries(dict.data[t]).map(([h, e]) => { const li = document.createElement("li"), x = document.createElement("button"); li.append(`「${h}」→「${e.m}」`, tag({ ai: "AI", hand: "手で", again: "言い直しから" }[e.by] ?? "")); x.type = "button"; x.className = "link"; x.textContent = "消す"; x.onclick = async () => { await dict.remove(t, h); home(); }; li.append(" ", x); return li; }))); $("dict-size").textContent = dict.size;
}
async function refresh() { if (SITE) { home(); panels(); return; } try { can = await (await fetch("/api/state")).json(); dict.data = can.dict; } catch { can = { ai: false, voice: false, usage: {}, max: {} }; } home(); panels(); }
/** トップの後ろで流す試合（本物の試合を、プログラムどうしで動かす。声なし・記録なし）。左の吹き出しの命令で、駒が動く */
const pop = (id, t) => { const e = $(id); e.textContent = `「${t}」`; e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); };
function demoStart() {
  demo.on = true; document.body.classList.add("demo"); phase = "title"; demo.n = ((demo.n ?? Math.floor(Math.random() * 3)) + 1) % 3; demo.next = 0.6; demo.over = 0; demo.acc = 0; demo.last = 0;
  G = newGame({ seed: Date.now(), stage: [5, 10, 4][demo.n] }); const quiet = { data: { trust: 90 }, save() {} };
  B = new Buddy({ G, mem: quiet, say: () => {}, note: () => {}, code: false }); R = makeRival({ G, level: "normal", code: false, talk: (l) => l.who === "rh" && l.text.length < 16 && pop("them-say", l.text) });
  $("us-say").textContent = $("them-say").textContent = "…"; buildBoard();
}
function demoStop() { demo.on = false; document.body.classList.remove("demo"); }
function demoSay() { // 1 つの駒をえらんで、敵が見えれば攻める・見えなければ前へ
  const mine = alive(G).filter((p) => p.team === 0 && p.kind !== "sho"), foes = alive(G).filter((e) => e.team === 1 && canSee(G, 0, e)); if (!mine.length) return;
  const p = mine[Math.floor(Math.random() * mine.length)], e = foes.sort((a, b) => Math.hypot(X(a.at) - X(p.at), Y(a.at) - Y(p.at)) - Math.hypot(X(b.at) - X(p.at), Y(b.at) - Y(p.at)))[0], y = Math.min(H - 2, Y(p.at) + 2);
  let c = e?.at ?? at(X(p.at), y); if (!e && G.rocks.has(c)) c = at(Math.min(W - 1, X(p.at) + 1), y);
  const all = foes.length > 1 && Math.random() < 0.25, text = all ? "みんな攻撃" : `${KINDS[p.kind].name}、${cellName(c)}${e ? " 攻撃" : ""}`, h = B.hear(text); R.heardUs({ cmds: h.cmds }); pop("us-say", text + "！");
  els.forEach((x) => x.classList.remove("aim")); cells.forEach((x) => x.classList.remove("aim")); if (!all) { els.get(p.id)?.classList.add("aim"); cells[c]?.classList.add("aim"); }
}
function demoStep(now) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches && demo.last) return; // 動きをへらす設定なら、止まった絵のまま
  demo.acc += Math.min(0.25, (now - (demo.last || now)) / 1000) * 1.4; demo.last = now;
  while (demo.acc >= 0.1) { demo.acc -= 0.1; if (G.over) { if ((demo.over += 0.1) > 3) return demoStart(); continue; } if (G.time >= demo.next) { demo.next = G.time + 2.6; demoSay(); } B.tick(); R.tick(); const ev = tick(G, 0.1); B.events(ev); R.events(ev); effects(ev); }
  if (now - (loop.p ?? 0) > 120) { loop.p = now; draw(); }
}
$("us-faces").append(still("genki", { mouth: 2 }), still("gunshi")); $("them-faces").append(still("foe"), still("foe2"));
const goTop = () => { netOff(); mouth.hush(); phase = "title"; $("over").hidden = $("title").hidden = true; $("top").hidden = false; demoStart(); };
$("go").onclick = () => move("next", goHome); $("to-top").onclick = () => move("back", goTop); $("to-team").onclick = () => move("next", () => pane("team")); $("to-stage").onclick = () => move("back", () => pane("stage")); $("back-site").hidden = !SITE; for (const e of document.querySelectorAll(".local")) e.hidden = SITE;
if (!canListen()) { $("need").classList.add("warn"); $("need").textContent = "このブラウザーでは声が使えません。文字を打って遊べます。声で遊ぶには、PC の Chrome か Edge で開いてください。"; }
const goHome = (to = "stage") => { if (duel.on && to !== "team") netOff(); $("net").hidden = $("net-wait").hidden = true; demoStop(); quit(false, true); hold.cancel(); talkOff(); if (ear.on) ear.stop(); document.getElementById("meeting-bar")?.remove(); pane(to === "team" ? "team" : "stage"); $("top").hidden = true; mouth.hush(); phase = "title"; $("over").hidden = true; $("title").hidden = false; $("phase").textContent = "はじまる前"; $("clock").textContent = "--"; refresh(); };
$("sample").onclick = () => { const P = personaOf(SET.persona); mouth.hush(); voiceUse(); mouth.say("buddy", P.sample, { ttl: 20 }); };
$("voice").onchange = () => { SET.voice = $("voice").value; keepSet(); $("sample").click(); };
$("level").onchange = () => { SET.level = $("level").value; keepSet(); };
$("how").onchange = () => { SET.how = $("how").value; keepSet(); $("sample").click(); };
$("use-scribe").onchange = () => { SET.scribe = $("use-scribe").checked; scribeDown = ""; keepSet(); }; $("use-cloud").onchange = () => { SET.cloud = $("use-cloud").checked; keepSet(); }; $("use-code").onchange = () => { SET.code = $("use-code").checked; keepSet(); home(); }; $("use-ai").onchange = () => { SET.ai = $("use-ai").checked; keepSet(); }; $("use-hold").onchange = () => { SET.hold = $("use-hold").checked; keepSet(); micMode(); };

// ---------- 遊び方（開いている間、試合は止まる） ----------
let paused = false, back = null;
$("units").innerHTML = `<tr><th>駒</th><th class="n">体力</th><th class="n">攻撃</th><th class="n">攻める間かく</th><th class="n">1 マス歩く</th><th class="n">射程</th><th class="n">向きを変える</th><th>特徴</th></tr>` + Object.values(KINDS).map((k) => `<tr><td>${k.name}</td><td class="n">${k.hp}</td><td class="n">${k.dmg}</td><td class="n">${k.cool} 秒</td><td class="n">${k.step} 秒</td><td class="n">${k.range[0] === k.range[1] ? k.range[0] : k.range.join("〜")}</td><td class="n">${k.turn} 秒</td><td>${k.trait}</td></tr>`).join("");
$("lands").innerHTML = [["森", "中の駒は、となりからしか見えない。歩くのが遅い"], ["川", "歩くのがとても遅い"], ["丘", "1 マス遠くまで見える。弓・鉄砲が 1 マス遠くまで届く"], ["岩", "通れない。弓・鉄砲の弾も止まるので、かげにかくれられる（大砲は上から落ちるので、ふせげない）"]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("");
$("side-fig").innerHTML = ["fff", "sps", "bbb"].map((r) => [...r].map((c) => `<i class="${c}">${{ f: "1倍", s: "<b>1.5倍</b>", b: "<b>2倍</b>", p: '<span class="pc t0 fig"><span class="nm2">槍</span><span class="dir"></span></span>' }[c]}</i>`).join("")).join("");
$("shield-fig").innerHTML = ["..e..", ".ggg.", "..t..", "..k.."].map((r) => [...r].map((c) => `<i class="${c === "g" ? "g" : ""}">${{ e: '<b class="t1">槍</b>', t: "<b>盾</b>", k: "<b>大</b>" }[c] ?? ""}</i>`).join("")).join("");
function rules(open) {
  if (open === !$("rules").hidden || !$("quit").hidden) return;
  $("rules").hidden = !open; if (open) { back = document.activeElement; paused = playing() && !duel.on; back2 = performance.now(); if (paused) { mouth.hush(); hold.cancel(); talkOff(); if (ear.on) ear.stop(); } $("rules").scrollTop = 0; $("rules").querySelector(".close").focus(); }
  else { if (paused) { meetEnd += performance.now() - back2; paused = false; micMode(); } back?.focus?.(); }
}
/** 試合を止めて、やめるかを聞く。gone: もう試合からはなれるとき（つづきの用意をしない） */
function quit(open, gone = false) {
  if (open === !$("quit").hidden || (open && (!$("rules").hidden || paused))) return;
  if (open && !playing() && !(duel.on && phase === "count")) { if (phase === "ready") move("leave", goHome); return; }
  $("quit").hidden = !open; paused = open && !duel.on; if (open) { $("quit-h").textContent = duel.on ? "試合をやめますか？" : "試合を止めています"; $("quit-text").textContent = duel.on ? "オンラインでは、この間も試合は進んでいます。やめると、相手の勝ちになります。" : "やめると、この試合は記録に残りません。"; $("quit-again").hidden = duel.on; $("quit-yes").textContent = duel.on ? "やめる" : "ステージ選択へ"; back2 = performance.now(); mouth.hush(); hold.cancel(); talkOff(); if (radio.on) radioOff(); if (ear.on) ear.stop(); $("quit-no").focus(); } else if (!gone) { meetEnd += performance.now() - back2; micMode(); document.activeElement?.blur?.(); }
}
$("leave").onclick = () => quit(true); $("quit-no").onclick = () => quit(false); $("quit-yes").onclick = () => move("leave", duel.on ? goTop : goHome); $("quit-again").onclick = () => move("battle", () => { quit(false, true); startMeeting(); });
let back2 = 0; // 止めた時刻（作戦会議の残りを、あとで足す）
$("help").onclick = $("go-rules").onclick = () => rules(true); for (const b of $("rules").querySelectorAll(".close")) b.onclick = () => rules(false);
addEventListener("keydown", (e) => { if (e.key !== "Escape" || moving) return; if (!$("rules").hidden) { e.preventDefault(); rules(false); } else if (!$("quit").hidden || playing() || phase === "ready" || phase === "count") { e.preventDefault(); quit($("quit").hidden); } });

// ---------- ボタン ----------
/** 押して話す ↔ いつも聞く */
function micMode() {
  $("talk").hidden = !SET.hold; $("mic").textContent = SET.hold ? "押して話す" : "いつも聞く"; talkOff();
  if (SET.hold) { if (ear.on) ear.stop(); } else { hold.cancel(); if (playing() && canListen() && !ear.on && Q.get("mic") !== "0") ear.start(); }
  $("mic").classList.toggle("on", !SET.hold && ear.on);
}
$("mic").onclick = () => { SET.hold = !SET.hold; keepSet(); micMode(); $("use-hold").checked = SET.hold; };
$("mute").onclick = () => { mouth.muted = !mouth.muted; $("mute").textContent = mouth.muted ? "声: なし" : "声: あり"; }; if (PACK) $("go").addEventListener("click", () => mouth.warm([]));
$("mute").textContent = mouth.muted ? "声: なし" : "声: あり";
$("start").onclick = () => (duel.on ? sendReady() : move("battle", startMeeting)); $("again").onclick = () => (duel.on ? move("leave", () => goHome("team")) : move("battle", startMeeting)); $("home").onclick = () => move("leave", duel.on ? goTop : goHome); $("regroup").onclick = () => move("leave", () => goHome("team"));
$("next").onclick = () => { SET.stage = Math.min(STAGES.length, G.stage + 1); keepSet(); move("next", () => goHome("team")); };
$("forget").onclick = () => { mem.clear(); $("mem-note").textContent = "消しました"; home(); };
$("mem-note").textContent = mem.data.games ? `（${mem.data.games} 試合ぶん、おぼえています）` : "";
$("say").onsubmit = (e) => { e.preventDefault(); const t = $("say-text").value.trim(); if (!t) return; $("say-text").value = ""; const r = $("say-radio"); let secret = false; if (r.checked && phase === "battle") { if (radio.left) { radio.left--; secret = true; note(`秘密の無線（のこり ${radio.left} 回）`); } else note("無線はもう使えません"); r.checked = false; } heard(t, { secret, hold: true }); panels(); };
// 押して話す: スペースか、画面のボタン。秘密の無線: R か、画面のボタン（1 試合 2 回。相手に聞こえない）
const radioOn = () => { if (phase !== "battle" || radio.on || !radio.left) return; radio.on = true; radio.left--; $("radio").classList.add("on"); note(`秘密の無線（のこり ${radio.left} 回）: いまは相手に聞こえません`); panels(); press(true); };
const radioOff = () => { if (!radio.on) return; radio.on = false; radio.until = SET.hold ? 0 : performance.now() + RADIO_TAIL; $("radio").classList.remove("on"); panels(); if (SET.hold) release(); };
const bind = (el, on, off) => { el.onpointerdown = (e) => { el.setPointerCapture?.(e.pointerId); on(); }; el.onpointerup = off; el.onpointercancel = off; el.oncontextmenu = (e) => e.preventDefault(); };
bind($("talk"), () => press(), release); bind($("radio"), radioOn, radioOff);
const typing = () => /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "");
addEventListener("keydown", (e) => { if (moving) return; if (phase === "ready" && !paused && !typing() && e.code === "Space") { e.preventDefault(); if (!e.repeat) startBattle(); return; }
  if (typing() || covered() || !playing() || !["Space", "KeyR"].includes(e.code) || e.ctrlKey || e.metaKey) return; e.preventDefault(); if (e.repeat) return; e.code === "Space" ? press() : radioOn(); });
addEventListener("keyup", (e) => { if (e.code === "Space") { if (playing() && !typing()) e.preventDefault(); if (!radio.on) release(); } if (e.code === "KeyR") radioOff(); });
addEventListener("blur", () => { release(); radioOff(); });
// ---------- オンライン対戦（試合はサーバーの部屋 online/room.mjs が進める。ここは、届いた様子を見せて、言葉を送るだけ） ----------
const net = makeNet({ got: netGot, state: (s) => { if (s === "retry") waiting("線が切れました。つなぎ直しています…"); if (s === "open") waiting(""); if (s === "lost") netEntry("対戦のサーバーにつながりませんでした。少し待ってから、もう一度ためしてください。"); } });
const waiting = (t) => { $("net-wait").hidden = !t; $("net-wait").textContent = t; };
const loud = () => document.hasFocus(); // 1 台で画面を 2 つ開くと声が重なるので、いま使っている画面だけ声を出す
function netOff() { if (net.on) net.leave(); duel.on = duel.flip = false; duel.room = null; waiting(""); }
/** 部屋を作る・入る画面 */
function netEntry(msg = "") { netOff(); mouth.hush(); hold.cancel(); talkOff(); if (ear.on) ear.stop(); $("quit").hidden = $("rules").hidden = $("over").hidden = $("title").hidden = $("top").hidden = true; document.getElementById("meeting-bar")?.remove(); phase = "title"; $("net").hidden = false; $("net-msg").textContent = msg; if (!demo.on) demoStart(); }
function roomBar() {
  $("room-bar").hidden = !duel.on; const r = duel.room; if (!r) return; const st = (p) => (!p ? "まだ来ていません" : !p.on ? "線が切れています" : p.ready ? "準備 OK" : "準備中");
  $("room-no").textContent = r.no; $("room-me").textContent = `あなた: ${st(r.me)}`; $("room-foe").textContent = `相手: ${st(r.foe)}${r.host ? "" : "（面を選ぶのは、部屋を作った人）"}`; $("room-link").href = `?room=${r.no}`; $("room-link").hidden = SITE || !!r.foe; $("room-copy").hidden = !!r.foe; $("room-foe").classList.toggle("ok", !!r.foe?.ready);
}
const sendReady = () => net.send({ t: "ready", on: !duel.room?.me?.ready, lineup: lineupOf(stageOf(duel.stage)), persona: SET.persona });
const unready = () => { if (duel.on && duel.room?.me?.ready) net.send({ t: "ready", on: false }); };
function netGot(m) {
  if (m.t === "in") { duel.on = true; duel.waits = 0; return; }
  if (m.t === "err" || m.t === "bye") return netEntry(m.text);
  if (!duel.on) return;
  if (m.t === "room") { const first = !duel.room; duel.room = m; duel.stage = m.stage; if (first && m.phase === "lobby") move("next", goRoom); else { if (!$("pane-team").hidden) pane("team"); home(); } }
  else if (m.t === "start") { if (m.resume && phase === "battle") { duelStart(m); } else move("battle", () => duelStart(m)); }
  else if (!G || !B || !["count", "battle"].includes(phase)) return;
  else if (m.t === "count") counter(m.left);
  else if (m.t === "go") duelGo();
  else if (m.t === "s") see(m.view);
  else if (m.t === "ev") effects(m.L);
  else if (m.t === "buddy") buddySay(m.text, m.o);
  else if (m.t === "note") note(m.text);
  else if (m.t === "rival") { line("rh", m.text); if (loud() && !hold.open) mouth.say("rh", m.text, { ttl: 2, speed: 1.1 }); }
  else if (m.t === "wait") waiting(m.left ? `相手の線が切れました。もどるのを待っています（のこり ${m.left} 秒）` : "");
  else if (m.t === "over") duelOver(m);
}
const goRoom = () => { $("net").hidden = true; goHome("team"); pane(duel.room?.host ? "stage" : "team"); };
/** 届いた様子を、盤に写す。見えない敵は at が -1（体力と向きは、最後に見たまま） */
function see(v) {
  G.time = v.time; G.guns = v.guns; G.shells = v.shells; B.trust = v.trust; v.bases.forEach((b, i) => Object.assign(G.bases[i], b));
  for (const q of v.pieces) { let p = byId(G, q.id); if (!p) { p = { ...q }; G.pieces.push(p); putPiece(p); } if (q.at < 0) { p.at = -1; p.turn = 0; } else Object.assign(p, q); }
}
function duelStart(m) {
  mouth.hush(); demoStop(); duel.flip = m.flip; const S = stageOf(m.stage);
  G = newGame({ seed: 1, stage: S.id }); G.pieces = []; G.duel = true; G.bases[0] = { ...m.view.bases[0] }; G.bases[1] = { ...m.view.bases[1] };
  B = new Buddy({ G, mem: { data: {}, save() {} }, say: () => {}, note: () => {}, persona: m.persona, code: false }); R = null; // B は、言葉が命令として読めるかを見るだけ（動かすのはサーバーの相棒）
  voiceUse(); radio = { left: m.radio, on: false, until: 0 }; heardLog = []; lastAI = null; if (!m.resume) $("log").replaceChildren(); $("gun").hidden = !G.guns;
  $("net").hidden = $("top").hidden = $("title").hidden = $("over").hidden = $("words").hidden = $("quit").hidden = $("rules").hidden = true; $("stage-name").textContent = `対戦: ${S.name}`; face.id = overFace.id = m.persona; $("buddy-name").textContent = `相棒（${personaOf(m.persona).name}）`; $("buddy").style.setProperty("--c", personaOf(m.persona).color);
  document.getElementById("meeting-bar")?.remove(); phase = "count"; see(m.view); buildBoard(); clock(); panels(); $("phase").textContent = "まもなく";
  if (m.battle) duelGo(true); else { counter(m.left); note(`相手: 友だちと、その相棒。マスの名前は、2 人とも同じです（あなたの基地は ${cellName(G.bases[0].at)}）。`); if (loud() && !mouth.muted) mouth.warm([]); }
}
function counter(n) { let b = document.getElementById("meeting-bar"); if (!b) { b = document.createElement("div"); b.id = "meeting-bar"; b.innerHTML = '<span class="count"><small>まもなく はじまります</small><b></b></span>'; $("board").append(b); } b.querySelector("b").textContent = n; }
function duelGo(resume = false) { document.getElementById("meeting-bar")?.remove(); phase = "battle"; $("phase").textContent = "試合中"; if (resume) note("つなぎ直しました"); else note("試合開始！ あなたの声は、相手にも文字で届きます。"); micMode(); panels(); }
function duelOver(m) {
  mouth.hush(); hold.cancel(); talkOff(); preview(""); waiting(""); if (ear.on) ear.stop(); see(m.view); phase = "over"; for (const e of document.querySelectorAll("#quit, #rules")) e.hidden = true; const won = m.winner === 0, lost = m.winner === 1, P = personaOf(face.id).lines;
  $("over-title").textContent = (won ? "勝ち！" : lost ? "負け…" : "引き分け") + `（${m.why}）`; $("over-time").hidden = $("over-rank").hidden = true; $("over-text").textContent = `${Math.round(G.time)} 秒。${m.used} 回 命令しました。`;
  face.feel(won ? "うれしい" : "しょんぼり", 600); overFace.feel(won ? "うれしい" : "しょんぼり", 600); buddySay(won ? P.win : lost ? P.lose : P.draw); unread(); $("next").hidden = $("regroup").hidden = true; $("again").textContent = "部屋にもどる"; $("home").textContent = "部屋を出る"; $("over").hidden = false; $("phase").textContent = "おわり"; draw();
}
$("go-net").onclick = () => move("next", () => netEntry());
$("room-copy").onclick = async () => { const u = `${location.origin}${location.pathname}?room=${duel.room.no}`; let ok = true; try { await navigator.clipboard.writeText(u); } catch { ok = false; } $("room-copy").textContent = ok ? "コピーしました。友だちに送ってください" : u; setTimeout(() => { $("room-copy").textContent = "招待のアドレスをコピー"; }, ok ? 3000 : 20000); };
$("net-back").onclick = () => move("back", () => { $("net").hidden = true; goTop(); }); $("room-out").onclick = () => move("back", () => netEntry()); $("net-make").onclick = () => { $("net-msg").textContent = "部屋を作っています…"; net.create(); };
$("net-join").onsubmit = (e) => { e.preventDefault(); const no = $("net-no").value.normalize("NFKC").trim(); if (!/^\d{6}$/.test(no)) { $("net-msg").textContent = "6 けたの番号を入れてください"; return; } $("net-msg").textContent = "入っています…"; net.join(no); };

G = newGame({ seed: 1, stage: SET.stage }); B = new Buddy({ G, mem, say: () => {}, note: () => {} }); buildBoard(); panels(); micMode(); refresh(); demoStart();
{ const no = Q.get("room") ?? net.seat()?.no; if (/^\d{6}$/.test(no ?? "")) { netEntry("部屋に入っています…"); net.join(no); } } // 番号つきの住所・読み直したとき
requestAnimationFrame(loop);
window.__duel = { scribe, get G() { return G; }, get B() { return B; }, get R() { return R; }, get can() { return can; }, dict, heard, preview, step, mouth, SET, duel, net, get phase() { return phase; }, lesson };
