// 画面と進み方: ステージと編成 → 作戦会議（30 秒・相手に聞こえない）→ 試合（リアルタイム・全部聞こえる）→ 結果
import { newGame, tick, alive, byId, KINDS, W, H, at, X, Y, COLS, cellName, sight, canSee, guardCells, TERRAIN } from "./rules.js";
import { STAGES, stageOf, ruleOf } from "./stages.js";
import { PERSONAS, VOICES, personaOf } from "./personas.js";
import { parse, partsOf, canon, key } from "./speech.js";
import { makeDict, askFix, logHeard } from "./dict.js";
import { targets } from "./orders.js";
import { Buddy } from "./buddy.js";
import { Rival, LEVELS } from "./rival.js";
import { makeMemory } from "./memory.js";
import { makeAvatar, still } from "./avatar.js";
import { SITE } from "./site.js";
import { makeEar, makeHold, makeMouth, canListen } from "./voice.js";

const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search);
const MEET = Number(Q.get("meet")) || 30, RADIO = 2, RADIO_TAIL = 1500;
const mem = makeMemory(), mouth = makeMouth({ muted: Q.has("mute"), state: (s) => note(s) }), dict = makeDict();
// 選んだ物（この PC のブラウザーの中だけ）
const SET = { stage: 1, lineup: {}, persona: "genki", voice: "", hold: true, cloud: true, ai: true, level: "", how: "natural", code: false }; // code: 上級ルール（合言葉と作戦会議）
try { Object.assign(SET, JSON.parse(localStorage.getItem("dotchan-duel.set") ?? "{}")); } catch {}
const keepSet = () => { try { localStorage.setItem("dotchan-duel.set", JSON.stringify(SET)); } catch {} };
let can = { ai: false, voice: false, usage: {}, max: {} };
const TMARK = { forest: "森", water: "川", hill: "丘", rock: "岩" }, seenAt = new Map(); // seenAt: 相手の駒を最後に見た所（霧の中では、うすく残す）
const demo = { on: false }; // トップの後ろの試合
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
const buddySay = (text, o = {}) => { $("buddy-line").textContent = text; if (o.urgent) face.feel("あせる", 2);  const lock = phase === "meeting" || radio.on || performance.now() < radio.until; line("buddy", text, { lock }); mouth.say("buddy", text, phase === "battle" ? { ttl: o.urgent ? 2.5 : o.short ? 1.5 : 3.5, urgent: !!o.urgent, speed: 1.15 } : { ttl: 20 }); };
const note = (text) => line("sys", text);

// ---------- 盤 ----------
function buildBoard() {
  $("cols").replaceChildren(...[...COLS.slice(0, W)].map((c) => Object.assign(document.createElement("div"), { textContent: c })));
  $("rows").replaceChildren(...Array.from({ length: H }, (_, i) => Object.assign(document.createElement("div"), { textContent: H - i })));
  document.documentElement.style.setProperty("--w", W); document.documentElement.style.setProperty("--h", H);
  const b = $("board"); b.classList.toggle("night", G.night); b.querySelectorAll(".cell,.pc,.sidemark").forEach((e) => e.remove()); els.clear(); cells = [];
  for (let y = H - 1; y >= 0; y--) for (let x = 0; x < W; x++) { const c = document.createElement("div"), i = at(x, y); const t = G.terrain[i], base = G.bases.find((q) => q.at === i); c.className = `cell ${t}` + (base ? ` base b${base.team}` : ""); c.innerHTML = `<span class="nm">${cellName(i)}</span>${TMARK[t] ? `<span class="tm">${TMARK[t]}</span>` : ""}${base ? `<span class="bn">${base.team ? "赤" : "青"}の基地</span><span class="bhp"><i></i></span>` : ""}<span class="fog"></span>`; c.title = `${cellName(i)}: ${base ? "基地" : TERRAIN[t].name}`; b.append(c); cells[i] = c; }
  seenAt.clear();
  for (const p of G.pieces) { const e = document.createElement("div"); e.className = `pc t${p.team} ${p.kind}`; e.innerHTML = `<span class="nm2">${KINDS[p.kind].name}</span><span class="hp"><i></i></span><span class="walk"></span><span class="dir"></span>`; e.title = `${p.team ? "赤" : "青"}の${KINDS[p.kind].name}`; b.append(e); els.set(p.id, e); }
  draw();
}
const pos = (c) => ({ x: X(c) * 100 / W, y: (H - 1 - Y(c)) * 100 / H });
function draw() {
  // 霧: 青に見えるマスだけ明るく。相手の駒は見えている間だけ出し、見えなくなったら最後に見た所にうすく残す（試合が終わったら全部見せる）
  const S = sight(G, 0), all = phase === "over" || demo.on; // トップの後ろの試合は、霧なしで見せる
  cells.forEach((c, i) => c.classList.toggle("dark", !all && !S.has(i)));
  for (const b of G.bases) cells[b.at].querySelector(".bhp i").style.width = (b.hp / b.max) * 100 + "%";
  // 盾がおさえている前 3 マス（相手の盾は、見えている間だけ）
  const guard = [0, 1].map((t) => new Set(alive(G).filter((p) => p.team === t && p.kind === "tate" && (t === 0 || all || canSee(G, 0, p, S))).flatMap(guardCells)));
  cells.forEach((c, i) => { c.classList.toggle("g0", guard[0].has(i)); c.classList.toggle("g1", guard[1].has(i)); });
  for (const p of G.pieces) {
    const e = els.get(p.id); let c = p.at, ghost = false;
    if (p.team === 1 && p.hp > 0 && !all) { if (canSee(G, 0, p, S)) seenAt.set(p.id, p.at); else { ghost = true; c = seenAt.get(p.id) ?? null; } }
    e.classList.toggle("ghost", ghost); e.classList.toggle("held", !ghost && p.hp > 0 && guard[1 - p.team].has(p.at)); e.hidden = c == null; if (c == null) continue;
    if (!ghost) { let a = e.angle ?? p.dir * 45; a += ((p.dir * 45 - a) % 360 + 540) % 360 - 180; e.angle = a; e.style.setProperty("--dir", a + "deg"); e.classList.toggle("turning", p.hp > 0 && p.turn > 0.3); } // 向き（見えない間は、最後に見た向きのまま。近い方へ回す）
    const { x, y } = pos(c); e.style.left = x + "%"; e.style.top = y + "%"; e.classList.toggle("down", p.hp <= 0);
    const r = p.hp / KINDS[p.kind].hp, shown = p.team === 0 ? r : Math.ceil(r * 4) / 4, bar = e.querySelector(".hp i"); bar.style.width = shown * 100 + "%"; bar.className = shown <= 0.34 ? "low" : shown <= 0.6 ? "mid" : "";
    const k = KINDS[p.kind], moving = p.team === 0 && p.order && ["move", "chase", "base"].includes(p.order.type); e.querySelector(".walk").style.width = moving && p.hp > 0 ? Math.min(70, (p.walk / k.step) * 70) + "%" : "0";
  }
  // こちらの駒の命令だけ線で出す（相手の命令は見えない）
  const s = $("lines"), mid = (c) => { const { x, y } = pos(c); return [x + 50 / W, y + 50 / H]; };
  s.setAttribute("viewBox", "0 0 100 100"); s.setAttribute("preserveAspectRatio", "none");
  s.innerHTML = alive(G).filter((p) => p.team === 0 && p.order && !["hold", "face"].includes(p.order.type)).map((p) => {
    const o = p.order, to = o.type === "move" ? o.to : o.type === "attack" ? o.at : o.type === "base" ? G.bases[1].at : byId(G, o.id)?.at; if (to == null) return "";
    const [a, b] = mid(p.at), [c, d] = mid(to), col = o.type === "move" ? "#6fe3ff" : "#ff8fb0";
    return `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${col}" stroke-width="0.6" stroke-dasharray="${o.type === "move" ? "1.5 1.2" : ""}" opacity="0.85"/><circle cx="${c}" cy="${d}" r="1.4" fill="none" stroke="${col}" stroke-width="0.5"/>`;
  }).join("");
}
function effects(ev) {
  for (const e of ev) {
    if (e.type === "down") face.feel(byId(G, e.id).team ? "うれしい" : "しょんぼり", 3); if (e.type === "hitBase" && e.team === 0) face.feel("あせる", 2);
    const seen = (id) => byId(G, id).team === 0 || canSee(G, 0, byId(G, id)); // 霧の中の動きは、線も出さない
    if (e.type === "hit") { const t = els.get(e.target); t?.classList.remove("hit"); void t?.offsetWidth; t?.classList.add("hit"); if (KINDS[byId(G, e.id).kind].range[1] > 1 && seen(e.id)) shot(e.from, e.at, "#ffe27a"); if (e.side && e.side !== "front" && e.dmg > 0 && (seen(e.id) || seen(e.target))) sideMark(e); }
    if (e.type === "hitBase") { flash(e.at); if (KINDS[byId(G, e.id).kind].range[1] > 1 && seen(e.id)) shot(e.from, e.at, "#ffe27a"); }
    if (e.type === "miss" && seen(e.id)) { shot(byId(G, e.id).at, e.at, "#8a93b8"); flash(e.at); }
  }
}
function shot(a, b, col) { const s = $("lines"), [x1, y1] = [pos(a).x + 50 / W, pos(a).y + 50 / H], [x2, y2] = [pos(b).x + 50 / W, pos(b).y + 50 / H], l = document.createElementNS("http://www.w3.org/2000/svg", "line"); Object.entries({ x1, y1, x2, y2, stroke: col, "stroke-width": 0.9 }).forEach(([k, v]) => l.setAttribute(k, v)); s.append(l); }
/** 横・うしろから入った一撃を、字で出す */
function sideMark(e) { const { x, y } = pos(e.at), m = document.createElement("span"); m.className = `sidemark ${e.side} t${byId(G, e.id).team}`; m.textContent = e.side === "back" ? "うしろ！" : "横！"; m.style.left = x + 50 / W + "%"; m.style.top = y + "%"; $("board").append(m); setTimeout(() => m.remove(), 1100); }
function flash(c) { const e = cells[c]; e?.classList.remove("flash"); void e?.offsetWidth; e?.classList.add("flash"); }

// ---------- 合言葉の欄・息の合い ----------
function panels() {
  const my = B.words.map((w) => `<li><b>${esc(w.word)}</b> → ${esc(w.say)}${R?.decoded.has(w.word) ? '<span class="got">相手に見破られた</span>' : ""}</li>`);
  $("my-words").innerHTML = my.join("") || '<li class="none">まだありません（じかに命令もできます）</li>';
  const th = [...B.known].map(([w, k]) => `<li><b>${esc(w)}</b> → ${esc(k)}</li>`);
  $("their-words").innerHTML = th.join("") || '<li class="none">まだありません</li>';
  $("trust").textContent = Math.round(B.trust); $("trust-bar").firstElementChild.style.width = B.trust + "%";
  $("radio-n").textContent = radio.left; $("radio").disabled = phase !== "battle" || (!radio.left && !radio.on);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------- 聞く ----------
let heardLog = [], lastAI = null; // lastAI: AI が直したばかりの文（「ちがう」で、おぼえた物ごと取り消す）
const tag = (t) => Object.assign(document.createElement("span"), { className: "tag", textContent: t });
const playing = () => phase === "meeting" || phase === "battle";
/** 読めたら動かす。返り値: 読めたか */
function take(text, p, secret, how = "") {
  if (phase === "meeting") { const r = B.meeting(text); if (r.took) buddySay(r.reply); panels(); return r.took ? "meeting" : null; }
  const h = B.hear(text); if (!h.took) return null;
  if (h.kind === "code") p.append(tag(`合言葉『${h.word}』${secret ? "" : "（相手には言葉だけ聞こえた）"}`));
  if (h.kind === "code" || h.kind === "direct") $("eg").hidden = ++eased > 3;
  if (h.kind === "direct") { p.append(tag(`${canon(h.cmds)}${secret ? "（無線。相手に聞こえない）" : "（相手にも聞こえた）"}`)); if (!how) { const L = dict.passed(h.cmds); if (L) note(`辞書に足しました: 「${L.text}」→「${L.m}」`); } }
  if (!secret) R.heardUs({ word: h.word, cmds: h.cmds });
  return h.kind;
}
async function heard(raw, { secret = false, hold = false } = {}) {
  if (!playing()) return;
  const p = line("me", raw, { lock: phase === "meeting" || secret }), game = G;
  if (/^(ちがう|違う|ちがいます|違います|取り消し|取消|とりけし|キャンセル)/.test(raw) && phase === "battle") { B.undo(); if (lastAI) { for (const [t, h] of lastAI) dict.remove(t, h); note("いまの直し方は、辞書から消しました"); lastAI = null; } return; }
  // 1. そのまま読む → 2. 辞書で直して読む → 3. AI（Haiku）に直してもらう
  const text = B.peek(raw) ? raw : dict.fix(raw); if (text !== raw) p.append(tag(`辞書 → ${text}`));
  let kind = take(text, p, secret), fixed = text !== raw ? text : "";
  if (!kind && SET.ai && can.ai && Q.get("ai") !== "0" && worthAsking(raw, hold)) {
    const wait = p.appendChild(tag("AI が読み直し中…"));
    try {
      const r = await askFix(raw, context()); wait.remove(); if (game !== G || !playing()) return;
      kind = useFix(raw, r, p, secret); if (["command", "codeword"].includes(r.kind) && kind) fixed = r.text;
    } catch (e) { wait.textContent = `AI は使えませんでした（${e.message}）`; if (/上限|ありません/.test(e.message)) can.ai = false; }
    if (game !== G) return;
  }
  if (kind && !fixed) lastAI = null; // ふつうに読めた命令のあとの「ちがう」では、辞書は消さない
  heardLog.push({ t: raw, kind: kind ?? "なし" }); logHeard(raw, kind ?? "なし", fixed);
  if (!kind) { dict.missed(raw); p.append(tag(hold ? "命令として読めなかった" : "相棒: 自分あてじゃないと判断")); }
}
/** いつも聞く形では雑談も入るので、命令らしい所がある文だけ AI に送る */
function worthAsking(t, hold) { if (key(t).length < 2) return false; const p = partsOf(t); return hold || p.kinds.length + p.cells.length > 0 || /[0-9a-zA-Z]|攻|撃|下が|進|前|行|守|基地|バディ|相棒|どう/.test(t); }
function context() {
  const mine = alive(G).filter((p) => p.team === 0);
  return { phase, board: `A〜${COLS[W - 1]} と 1〜${H}`, mine: mine.map((p) => `${KINDS[p.kind].name} ${cellName(p.at)}`), words: B.words.map((w) => w.word), last_piece: B.last ? KINDS[B.last.kind]?.name ?? null : null, known: phase === "battle" ? B.ears.known(12).map((e) => `${cellName(e.at)} に敵${e.kind ? "の" + KINDS[e.kind].name : ""}`) : [], style: B.persona.style };
}
/** AI の答えを、決まった読み方でもう一度たしかめてから使う。聞きまちがいは辞書に足す（次からは AI を呼ばずに読める） */
function useFix(raw, r, p, secret) {
  if (r.kind === "ask" && phase === "battle") { // 直した言葉を当てはめるだけで読めるなら、聞き返さずに動かす
    let t = raw; for (const a of r.heard_as ?? []) if (a.heard) t = t.replaceAll(a.heard, ` ${a.means} `); const c = parse(t).cmds; if (t !== raw && c.length) r = { ...r, kind: "command", text: canon(c) };
  }
  if (r.kind === "ask" || r.kind === "talk") { if (r.reply) buddySay(r.reply.slice(0, 60)); return r.reply ? "talk" : null; }
  if (r.kind !== "command" && r.kind !== "codeword") return null;
  const cmds = parse(r.text).cmds; if (r.kind === "command" && (phase !== "battle" || !cmds.length || !cmds.every((c) => targets(G, 0, c).length))) return null;
  p.append(tag(`AI → ${r.text}`)); const kind = take(r.text, p, secret, "ai"); if (!kind) return null;
  const L = []; for (const a of r.heard_as ?? []) if (raw.includes(a.heard) && dict.learnWord(a.heard, a.means, "ai")) L.push(["words", Object.keys(dict.data.words).at(-1), a.heard, a.means]);
  if (phase === "battle" && r.heard_as?.length && dict.fix(raw) === raw && dict.learnPhrase(raw, r.text, "ai")) L.push(["phrases", key(raw), raw, r.text]);
  lastAI = L; if (L.length) note(`辞書に足しました: ${L.map((x) => `「${x[2]}」→「${x[3]}」`).join("、")}（ちがったら「ちがう」と言ってください）`); panels(); return kind;
}
let eased = 0; // 通った命令の数（言い方の例は、慣れたら消す）
/** 話している途中の文を、盤に出す（どの駒を・どこへ、と読めているか） */
function preview(t) {
  $("half").textContent = t ? "… " + t : ""; $("eg").hidden = !!t || eased > 3; cells.forEach((c) => c.classList.remove("aim")); els.forEach((e) => e.classList.remove("aim")); if (!t || !playing()) { $("read").textContent = ""; return; }
  const text = B.peek(t) ? t : dict.fix(t), cmds = parse(text).cmds, p = partsOf(text);
  for (const c of p.cells) cells[c]?.classList.add("aim");
  const kinds = cmds.length ? cmds.flatMap((c) => targets(G, 0, c).map((x) => x.kind)) : p.kinds; for (const k of kinds) els.get("0" + k)?.classList.add("aim");
  $("read").textContent = B.peek(t)?.startsWith("code:") ? "合言葉『" + B.peek(t).slice(5) + "』" : canon(cmds) || [...p.kinds.map((k) => KINDS[k].name), ...p.cells.map(cellName)].join(" ");
}
const best = (L) => L.find((t) => B?.peek(t)) ?? L.find((t) => B?.peek(dict.fix(t))) ?? L[0]; // 候補の中に、命令・合言葉として読める物があれば、それを使う

// 押して話す（既定）: 押したらバディは黙り、はなしたら、その文だけを読む
const hold = makeHold({
  ready: () => { $("talk").classList.add("live"); $("talk").textContent = "どうぞ（はなすと決まります）"; },
  half: preview, pick: best, state: (s) => note(s),
  done: (t, m) => { preview(""); talkOff(); if (t) heard(t, { secret: m.secret, hold: true }); else if (playing()) note("聞き取れませんでした。もう一度、押しながらどうぞ"); },
});
const TALK = "押して話す（スペース）";
const talkOff = () => { $("talk").classList.remove("on", "live"); $("talk").textContent = TALK; };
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

// ---------- 進み方 ----------
function setup() {
  const S = stageOf(SET.stage);
  G = newGame({ seed: Number(Q.get("seed")) || Date.now(), stage: S.id, lineup: lineupOf(S) });
  B = new Buddy({ G, mem, say: buddySay, note, persona: SET.persona, code: SET.code });
  R = new Rival({ G, level: SET.level || S.level, code: SET.code, talk: (l) => { line(l.who, l.text); mouth.say(l.who, l.text, { ttl: 2, speed: 1.1 }); B.rivalSaid(l); } });
  voiceUse(); radio = { left: RADIO, on: false, until: 0 }; heardLog = []; lastAI = null; $("log").replaceChildren(); buildBoard(); panels();
}
const PACK = SITE || Q.has("pack"); // サイト版（と ?pack）は、先に作った声のファイルを使う
const voiceUse = () => mouth.use(PACK ? { pack: SET.persona } : SET.cloud && can.voice ? { voice: SET.voice || personaOf(SET.persona).voice, speed: personaOf(SET.persona).speed, how: SET.how } : null, personaOf(SET.persona).tone);
function startMeeting() {
  mouth.hush(); // 前の試合の声は、ここで全部止める
  demoStop(); setup(); $("top").hidden = $("title").hidden = true; $("over").hidden = true; $("words").hidden = !SET.code; phase = SET.code ? "meeting" : "ready"; $("stage-name").textContent = `${G.stage}. ${stageOf(G.stage).name}`; meetEnd = performance.now() + MEET * 1000;
  $("phase").textContent = SET.code ? "作戦会議（ひみつ）" : "はじまる前"; $("clock").textContent = "--";
  const bar = document.createElement("div"); bar.id = "meeting-bar"; const rule = ruleOf(stageOf(G.stage)); bar.innerHTML = `<span>${SET.code ? "作戦会議: 合言葉を決めよう<br><small>「りんごは、弓で C4」「みかんって言ったら、槍で攻撃」</small>" : `声で駒を動かそう<br><small>「槍、${cellName(at(W >> 1, H >> 1))}」「弓で攻撃」「みんな攻撃」${rule ? `<br><b>${rule}</b>` : ""}</small>`}<br><button id="go-battle" type="button">${SET.code ? "試合をはじめる" : "試合をはじめる（スペース）"}</button></span>`; $("board").append(bar); bar.querySelector("button").style.pointerEvents = "auto"; bar.querySelector("button").onclick = startBattle;
  note(`相手: 練習のペア（${LEVELS[SET.level || stageOf(G.stage).level].name}）。${SET.code ? "相手も、聞こえない所で作戦会議をしています。" : ""}`);
  face.id = overFace.id = SET.persona; $("buddy-name").textContent = `相棒（${personaOf(SET.persona).name}）`; $("buddy").style.setProperty("--c", personaOf(SET.persona).color); if (ruleOf(stageOf(G.stage))) note(`特別な決まり — ${ruleOf(stageOf(G.stage))}`); buddySay(B.greet()); micMode();
  if (!mouth.muted) mouth.warm([...B.P.code, ...B.P.direct, SET.code && B.words.length ? B.P.start : B.P.startNone, B.P.win, B.P.lose]); // よく使う短い返事は、先に作っておく（一度作れば、次からは字数を使わない）
}
function startBattle() {
  if (phase !== "meeting" && phase !== "ready") return; document.getElementById("meeting-bar")?.remove(); mouth.hush(); /* 作戦会議の声は、試合に持ちこまない */ phase = "battle"; $("phase").textContent = "試合中"; last = performance.now(); acc = 0;
  note("試合開始！ あなたの声は、相手にも聞こえます。"); buddySay(B.words.length ? B.P.start : B.P.startNone); panels();
}
function end() {
  mouth.hush(); /* 試合中の声を止めてから、結果を言う */ hold.cancel(); talkOff(); preview(""); phase = "over"; const won = G.winner === 0;
  if (won) { const c = (mem.data.cleared ??= {}); c[G.stage] = Math.min(c[G.stage] ?? 1e9, Math.round(G.time)); } B.save(won, [...R.decoded.keys()]);
  $("over-title").textContent = (G.winner === 0 ? "勝ち！" : G.winner === 1 ? "負け…" : "引き分け") + `（${G.why}）`;
  const used = B.used, dec = [...R.decoded.keys()];
  $("over-text").innerHTML = `${Math.round(G.time)} 秒。${SET.code ? `合言葉で ${used.code} 回、じかに ${used.direct} 回` : `${used.direct} 回`} 命令しました。<br>` + (dec.length ? `相手に見破られた合言葉: ${dec.map((w) => `『${esc(w)}』`).join("")}。次は変えてみよう。<br>` : "") + (B.known.size ? `相棒が見破った相手の合言葉: ${[...B.known.keys()].map((w) => `『${esc(w)}』`).join("")}<br>` : "") + `息の合い: ${Math.round(B.trust)}（次の試合へ持ちこします）<br>` + (!SET.code ? "" : `<br><small>相手の合言葉の答え: ${Object.entries(R.codes).map(([k, w]) => `${w}＝${{ rush: "突撃", snipe: "弓・鉄砲の攻め", guard: "守り", push: "総がかり", back: "下がる", raid: "基地へ" }[k]}`).join("、")}</small>`);
  face.feel(won ? "うれしい" : "しょんぼり", 600); overFace.feel(won ? "うれしい" : "しょんぼり", 600);
  buddySay(won ? B.P.win : G.winner === 1 ? B.P.lose : B.P.draw); unread(); $("next").hidden = !(won && G.stage < STAGES.length); $("over").hidden = false; $("phase").textContent = "おわり"; draw(); // 霧を晴らして、相手の駒も見せる
}
/** 試合を sec 秒すすめる（0.1 秒ずつ）。返り値: 終わったか */
function step(sec) {
  for (let n = Math.round(sec * 10); n > 0 && phase === "battle"; n--) { B.tick(); R.tick(); const ev = tick(G, 0.1); B.events(ev); R.events(ev); effects(ev); if (G.over) { draw(); panels(); end(); return true; } }
  return false;
}
function loop(now) {
  requestAnimationFrame(loop);
  if (paused) { last = now; return; }
  if (demo.on) return demoStep(now);
  if (phase === "meeting") { const left = Math.max(0, (meetEnd - now) / 1000); $("clock").textContent = Math.ceil(left) + "秒"; if (left <= 0) startBattle(); return; }
  if (phase !== "battle") return;
  acc += Math.min(0.25, (now - last) / 1000); last = now;
  if (step(acc - (acc % 0.1))) return; acc %= 0.1;
  const t = Math.max(0, G.limit - G.time); $("clock").textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  if (now - (loop.p ?? 0) > 120) { loop.p = now; draw(); panels(); }
}

/** 読めなかった文に、正しい言い方を教える */
function unread() {
  const L = [...new Set(heardLog.filter((h) => h.kind === "なし").map((h) => h.t))].slice(-12); $("unread").hidden = !L.length; $("unread-n").textContent = L.length;
  $("unread-list").replaceChildren(...L.map((t) => { const f = document.createElement("form"); f.innerHTML = `<span>「${esc(t)}」は</span><input placeholder="弓 C4 / 槍 攻撃 など" aria-label="正しい言い方"><button type="submit">おぼえる</button>`; f.onsubmit = (e) => { e.preventDefault(); const m = f.querySelector("input").value.trim(), c = parse(m).cmds; if (!c.length) { f.querySelector("input").setCustomValidity("駒とマス、または動きを入れてください"); f.reportValidity(); return; } dict.learnPhrase(t, canon(c), "hand"); f.innerHTML = `<span>「${esc(t)}」→「${esc(canon(c))}」をおぼえました</span>`; panels(); }; f.oninput = () => f.querySelector("input").setCustomValidity(""); return f; }));
}

// ---------- ステージ・編成・相棒の画面 ----------
const lineupOf = (S) => { const L = (SET.lineup[S.id] ?? S.roster).filter((k) => S.roster.includes(k)).slice(0, S.limit - 1); return L.length ? L : S.roster.slice(0, S.limit - 1); };
function home() {
  const S = stageOf(SET.stage), pick = lineupOf(S), P = personaOf(SET.persona), done = mem.data.cleared ?? {};
  $("stages").replaceChildren(...STAGES.map((s) => { const b = document.createElement("button"); b.type = "button"; b.className = "stage"; b.setAttribute("aria-pressed", s.id === S.id); b.innerHTML = `<span class="mini" style="grid-template-columns:repeat(${s.map[0].length},1fr)">${s.map.map((r) => [...r].map((c) => `<i class="${{ "#": "rock", f: "forest", "~": "water", "^": "hill", B: "b0", R: "b1" }[c] ?? ""}"></i>`).join("")).join("")}</span><b>${s.id}. ${s.name}</b><small>${s.map[0].length}×${s.map.length}・出撃 ${s.limit}${s.night ? ` <span class="mark">夜</span>` : ""}${s.goal ? ` <span class="mark">${s.goal === "hold" ? "守り" : "攻め"}</span>` : ""}${done[s.id] ? ` <em>クリア ${done[s.id]} 秒</em>` : ""}</small>`; b.onclick = () => { SET.stage = s.id; keepSet(); home(); }; return b; }));
  $("stage-tip").textContent = `${ruleOf(S) ? `【${ruleOf(S)}】 ` : ""}${S.tip} 相手: ${S.foe.map((k) => KINDS[k].name).join("・")}（${LEVELS[S.level].name}）`;
  $("pick-n").textContent = `大将 ＋ ${pick.length} / ${S.limit - 1}`;
  $("roster").replaceChildren(...["sho", ...S.roster].map((k) => { const K = KINDS[k], b = document.createElement("button"), on = k === "sho" || pick.includes(k); b.type = "button"; b.className = "unit"; b.disabled = k === "sho"; b.setAttribute("aria-pressed", on); const bar = (n, v) => `<span>${n}<i style="--v:${Math.round(v * 100)}%"></i></span>`; b.innerHTML = `<b>${K.name}</b><div class="stat">${bar("体力", K.hp / 12)}${bar("攻撃", K.dmg / K.cool / 0.72)}${bar("足", 1.4 / K.step)}${bar("射程", K.range[1] / 4)}</div><small>${K.trait}</small>`; b.onclick = () => { let L = pick.slice(); if (on) { if (L.length > 1) L = L.filter((x) => x !== k); } else { if (L.length >= S.limit - 1) L.shift(); L.push(k); } SET.lineup[S.id] = S.roster.filter((x) => L.includes(x)); keepSet(); home(); }; return b; }));
  $("personas").replaceChildren(...Object.entries(PERSONAS).map(([id, p]) => { const b = document.createElement("button"); b.type = "button"; b.className = "persona"; b.style.setProperty("--c", p.color); b.setAttribute("aria-pressed", id === SET.persona); b.innerHTML = `<b>${p.name}</b><small>${p.note}</small>`; b.append(still(id)); b.onclick = () => { SET.persona = id; SET.voice = ""; keepSet(); home(); }; return b; }));
  $("voice").replaceChildren(...Object.entries(VOICES).map(([id, v]) => Object.assign(document.createElement("option"), { value: id, textContent: v.name + (id === P.voice ? "（おすすめ）" : ""), selected: id === (SET.voice || P.voice) })));
  $("level").value = SET.level; $("how").value = SET.how; $("use-cloud").checked = SET.cloud && can.voice; $("use-cloud").disabled = !can.voice; $("use-ai").checked = SET.ai && can.ai; $("use-ai").disabled = !can.ai; $("use-hold").checked = SET.hold; $("use-code").checked = SET.code; $("start").textContent = SET.code ? "作戦会議をはじめる" : "出陣";
  $("cost").textContent = `きょう: AI ${can.usage.ai ?? 0} / ${can.max.ai ?? "-"} 回（約 ${(can.usage.usd ?? 0).toFixed(4)} ドル）、声 ${can.usage.chars ?? 0} / ${can.max.chars ?? "-"} 字`;
  $("dict-list").replaceChildren(...["words", "phrases"].flatMap((t) => Object.entries(dict.data[t]).map(([h, e]) => { const li = document.createElement("li"), x = document.createElement("button"); li.append(`「${h}」→「${e.m}」`, tag({ ai: "AI", hand: "手で", again: "言い直しから" }[e.by] ?? "")); x.type = "button"; x.className = "link"; x.textContent = "消す"; x.onclick = async () => { await dict.remove(t, h); home(); }; li.append(" ", x); return li; }))); $("dict-size").textContent = dict.size;
}
async function refresh() { if (SITE) { home(); panels(); return; } try { can = await (await fetch("/api/state")).json(); dict.data = can.dict; } catch { can = { ai: false, voice: false, usage: {}, max: {} }; } home(); panels(); }
/** トップの後ろで流す試合（本物の試合を、プログラムどうしで動かす。声なし・記録なし）。左の吹き出しの命令で、駒が動く */
const pop = (id, t) => { const e = $(id); e.textContent = `「${t}」`; e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); };
function demoStart() {
  demo.on = true; document.body.classList.add("demo"); demo.n = ((demo.n ?? Math.floor(Math.random() * 3)) + 1) % 3; demo.next = 0.6; demo.over = 0; demo.acc = 0; demo.last = 0;
  G = newGame({ seed: Date.now(), stage: [5, 10, 4][demo.n] }); const quiet = { data: { trust: 90 }, save() {} };
  B = new Buddy({ G, mem: quiet, say: () => {}, note: () => {}, code: false }); R = new Rival({ G, level: "normal", code: false, talk: (l) => l.who === "rh" && l.text.length < 16 && pop("them-say", l.text) });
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
const goTop = () => { mouth.hush(); phase = "title"; $("over").hidden = $("title").hidden = true; $("top").hidden = false; demoStart(); };
$("go").onclick = () => goHome(); $("to-top").onclick = goTop; $("back-site").hidden = !SITE; for (const e of document.querySelectorAll(".local")) e.hidden = SITE;
if (!canListen()) { $("need").classList.add("warn"); $("need").textContent = "このブラウザーでは声が使えません。文字を打って遊べます。声で遊ぶには、PC の Chrome か Edge で開いてください。"; }
const goHome = () => { demoStop(); $("top").hidden = true; mouth.hush(); phase = "title"; $("over").hidden = true; $("title").hidden = false; $("phase").textContent = "はじまる前"; $("clock").textContent = "--"; refresh(); };
$("sample").onclick = () => { const P = personaOf(SET.persona); mouth.hush(); voiceUse(); mouth.say("buddy", P.sample, { ttl: 20 }); };
$("voice").onchange = () => { SET.voice = $("voice").value; keepSet(); $("sample").click(); };
$("level").onchange = () => { SET.level = $("level").value; keepSet(); };
$("how").onchange = () => { SET.how = $("how").value; keepSet(); $("sample").click(); };
$("use-cloud").onchange = () => { SET.cloud = $("use-cloud").checked; keepSet(); }; $("use-code").onchange = () => { SET.code = $("use-code").checked; keepSet(); home(); }; $("use-ai").onchange = () => { SET.ai = $("use-ai").checked; keepSet(); }; $("use-hold").onchange = () => { SET.hold = $("use-hold").checked; keepSet(); micMode(); };

// ---------- 遊び方（開いている間、試合は止まる） ----------
let paused = false, back = null;
$("units").innerHTML = `<tr><th>駒</th><th class="n">体力</th><th class="n">攻撃</th><th class="n">攻める間かく</th><th class="n">1 マス歩く</th><th class="n">射程</th><th class="n">向きを変える</th><th>特徴</th></tr>` + Object.values(KINDS).map((k) => `<tr><td>${k.name}</td><td class="n">${k.hp}</td><td class="n">${k.dmg}</td><td class="n">${k.cool} 秒</td><td class="n">${k.step} 秒</td><td class="n">${k.range[0] === k.range[1] ? k.range[0] : k.range.join("〜")}</td><td class="n">${k.turn} 秒</td><td>${k.trait}</td></tr>`).join("");
$("lands").innerHTML = [["森", "中の駒は、となりからしか見えない。歩くのが遅い"], ["川", "歩くのがとても遅い"], ["丘", "1 マス遠くまで見える。弓・鉄砲が 1 マス遠くまで届く"], ["岩", "通れない"]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("");
$("side-fig").innerHTML = ["fff", "sps", "bbb"].map((r) => [...r].map((c) => `<i class="${c}">${{ f: "1倍", s: "<b>1.5倍</b>", b: "<b>2倍</b>", p: '<span class="pc t0 fig"><span class="nm2">槍</span><span class="dir"></span></span>' }[c]}</i>`).join("")).join("");
$("shield-fig").innerHTML = ["..e..", ".ggg.", "..t..", "..k.."].map((r) => [...r].map((c) => `<i class="${c === "g" ? "g" : ""}">${{ e: '<b class="t1">槍</b>', t: "<b>盾</b>", k: "<b>大</b>" }[c] ?? ""}</i>`).join("")).join("");
function rules(open) {
  if (open === !$("rules").hidden) return;
  $("rules").hidden = !open; if (open) { back = document.activeElement; paused = playing(); back2 = performance.now(); if (paused) { mouth.hush(); hold.cancel(); talkOff(); if (ear.on) ear.stop(); } $("rules").scrollTop = 0; $("rules").querySelector(".close").focus(); }
  else { if (paused) { meetEnd += performance.now() - back2; paused = false; micMode(); } back?.focus?.(); }
}
let back2 = 0; // 止めた時刻（作戦会議の残りを、あとで足す）
$("help").onclick = $("go-rules").onclick = () => rules(true); for (const b of $("rules").querySelectorAll(".close")) b.onclick = () => rules(false);
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("rules").hidden) { e.preventDefault(); rules(false); } });

// ---------- ボタン ----------
/** 押して話す ↔ いつも聞く */
function micMode() {
  $("talk").hidden = !SET.hold; $("mic").textContent = SET.hold ? "聞き方: 押して話す" : "聞き方: いつも聞く"; talkOff();
  if (SET.hold) { if (ear.on) ear.stop(); } else { hold.cancel(); if (playing() && canListen() && !ear.on && Q.get("mic") !== "0") ear.start(); }
  $("mic").classList.toggle("on", !SET.hold && ear.on);
}
$("mic").onclick = () => { SET.hold = !SET.hold; keepSet(); micMode(); $("use-hold").checked = SET.hold; };
$("mute").onclick = () => { mouth.muted = !mouth.muted; $("mute").textContent = mouth.muted ? "声: なし" : "声: あり"; }; if (PACK) $("go").addEventListener("click", () => mouth.warm([]));
$("mute").textContent = mouth.muted ? "声: なし" : "声: あり";
$("start").onclick = startMeeting; $("again").onclick = startMeeting; $("home").onclick = goHome;
$("next").onclick = () => { SET.stage = Math.min(STAGES.length, G.stage + 1); keepSet(); goHome(); };
$("forget").onclick = () => { mem.clear(); $("mem-note").textContent = "消しました"; home(); };
$("mem-note").textContent = mem.data.games ? `（${mem.data.games} 試合ぶん、おぼえています）` : "";
$("say").onsubmit = (e) => { e.preventDefault(); const t = $("say-text").value.trim(); if (!t) return; $("say-text").value = ""; const r = $("say-radio"); let secret = false; if (r.checked && phase === "battle") { if (radio.left) { radio.left--; secret = true; note(`秘密の無線（のこり ${radio.left} 回）`); } else note("無線はもう使えません"); r.checked = false; } heard(t, { secret, hold: true }); panels(); };
// 押して話す: スペースか、画面のボタン。秘密の無線: R か、画面のボタン（1 試合 2 回。相手に聞こえない）
const radioOn = () => { if (phase !== "battle" || radio.on || !radio.left) return; radio.on = true; radio.left--; $("radio").classList.add("on"); note(`秘密の無線（のこり ${radio.left} 回）: いまは相手に聞こえません`); panels(); press(true); };
const radioOff = () => { if (!radio.on) return; radio.on = false; radio.until = SET.hold ? 0 : performance.now() + RADIO_TAIL; $("radio").classList.remove("on"); panels(); if (SET.hold) release(); };
const bind = (el, on, off) => { el.onpointerdown = (e) => { el.setPointerCapture?.(e.pointerId); on(); }; el.onpointerup = off; el.onpointercancel = off; el.oncontextmenu = (e) => e.preventDefault(); };
bind($("talk"), () => press(), release); bind($("radio"), radioOn, radioOff);
const typing = () => /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "");
addEventListener("keydown", (e) => { if (phase === "ready" && !paused && !typing() && e.code === "Space") { e.preventDefault(); if (!e.repeat) startBattle(); return; }
  if (typing() || paused || !playing() || !["Space", "KeyR"].includes(e.code) || e.ctrlKey || e.metaKey) return; e.preventDefault(); if (e.repeat) return; e.code === "Space" ? press() : radioOn(); });
addEventListener("keyup", (e) => { if (e.code === "Space") { if (playing() && !typing()) e.preventDefault(); if (!radio.on) release(); } if (e.code === "KeyR") radioOff(); });
addEventListener("blur", () => { release(); radioOff(); });
G = newGame({ seed: 1, stage: SET.stage }); B = new Buddy({ G, mem, say: () => {}, note: () => {} }); buildBoard(); panels(); micMode(); refresh(); demoStart();
requestAnimationFrame(loop);
window.__duel = { get G() { return G; }, get B() { return B; }, get R() { return R; }, get can() { return can; }, dict, heard, preview, step, mouth, SET };
