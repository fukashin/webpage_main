// 声タイマン（仮。前の名前は「うたって格闘」「ウタイマン」）: 画面と音。声の聞き取りは voice.js、試合の決まりは rules.js
import { Mic, audioCtx } from "./lib/audio.js?v=43923195";
import { whyMic, pickedMic, pickMic, listMics, loadVoice, saveVoice, stuck, TEXT, Fit, Health } from "./lib/koe.js?v=43923195";
import { PitchStream, Calibrator, VoiceCmd, DEFAULTS } from "./voice.js?v=43923195";
import { newGame, tick, MOVES, Cpu, LEVELS, HEAL, levelAt, FPS, KICK_HOLD, CHARS, SP_REP, SP_HOLD, SP_BACK, SP_RUN, THROW_FAR, FPS as TICKS } from "./rules.js?v=43923195";
import { Lock, mark, flip, flipEv } from "./lock.js?v=43923195";
import { connect, netUrl } from "./net.js?v=43923195";
import { loadMen, Anim } from "./men.js?v=43923195";
import * as snd from "./snd.js?v=43923195";
import { W, H, FLOOR, INK, HI, LO, LOOK, STAGE_NAMES, drawStage, moveCam, drawFighter, quakeWave, voiceWave, burst, note, portrait } from "./art.js?v=43923195";

const $ = (id) => document.getElementById(id);
let saved = loadVoice("uta.voice.v2");      // 前回の音程調整
const opt = { ...DEFAULTS };
const CHAR_KEY = "uta.char.v1";
let me = CHARS[localStorage.getItem(CHAR_KEY)] ? localStorage.getItem(CHAR_KEY) : "tan", foe = "zun";
let shift = 0;                                 // 音程調整で上げ下げした数（半音）
// 雑音を消す働きは、伸ばした声まで消すことがあるので切る
const mic = new Mic({ noiseSuppression: false, echoCancellation: false, autoGainControl: false });
let fit = null, health = null, held = false, heard = 0, trouble = null, lookT = 0;   // held = 試合を止めて調整中、trouble = いま出している知らせ
let stream = null, cal = null, cmd = null, useKeys = false;
let g = null, cpu = null, mode = "title", level = "easy", pending = [], keyGuard = false;
let trace = [], now = 0, done = new Set(), stat = null;
const fx = { parts: [], texts: [], notes: [], bursts: [], shake: 0, freeze: 0, t: 0, over: 0 }, cam = { x: 500, z: 1 };
let anim = [new Anim(), new Anim()], mouth = null, stage = "dojo";   // mouth = いまの声の大きさ（キャラの口が合わせて動く）
const nextStage = (seed = Math.random() * 1e6) => { const all = Object.keys(STAGE_NAMES).filter((k) => k !== stage || seed % 1 === 0); stage = all[Math.floor(seed) % all.length]; };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;   // 動きを減らす設定なら、画面を揺らさない

function show(id) { for (const s of ["title", "calib", "select", "play"]) $(s).classList.toggle("hide", s !== id); document.body.dataset.s = id; headView(); }
// 絵を画面いっぱいに出すとき（はじめの画面と、デスクトップ版の試合）。画面の細かさに合わせて、絵の大きさを変える
const wide = document.body.classList; if (new URLSearchParams(location.search).has("wide")) wide.add("wide");
// 全画面: ボタンでも F11 でも、試合を画面いっぱいに出す。録画のじゃまにならないよう、動かさないマウスの矢印は消す（デスクトップ版は、窓のほうを全画面にする）
const fullQ = matchMedia("(display-mode: fullscreen)"), wide0 = wide.contains("wide"); let idle = 0;
if (!window.__TAURI__) {
  const see = () => { const on = !!document.fullscreenElement || fullQ.matches, was = wide.contains("wide"), big = wide0 || (on && innerWidth > innerHeight); wide.toggle("wide", big); if (was && !big) for (const [id, w, h] of [["arena", 2000, 880], ["lane", 2000, 260]]) { $(id).width = w; $(id).height = h; }   // もどったら、絵の大きさも元に
    $("btnFull").textContent = on ? "全画面をやめる" : "全画面"; $("btnFull").classList.toggle("hide", !document.fullscreenEnabled || (on && !document.fullscreenElement)); };
  $("btnFull").onclick = (e) => { e.currentTarget.blur(); (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
  document.addEventListener("fullscreenchange", see); fullQ.addEventListener("change", see); addEventListener("resize", see); see();   // 縦長の画面（スマホの縦持ち）では、全画面でも縦向きの並びのまま
}
addEventListener("pointermove", () => { wide.remove("still"); clearTimeout(idle); idle = setTimeout(() => wide.toggle("still", wide.contains("wide")), 2000); });
function fill(cv) { const k = Math.min((devicePixelRatio || 1) * (cv.currentCSSZoom ?? 1), 2560 / Math.max(1, cv.clientWidth)), w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k); if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; } }
function headView() { $("btnRecal").classList.toggle("hide", !!net?.lock || !["practice", "ready", "match", "pause"].includes(mode)); $("btnRecal").textContent = useKeys ? "声で遊ぶ" : "音程調整"; $("btnQuit").classList.toggle("hide", !["ready", "match", "pause"].includes(mode)); music(); }

// ---------------- 声 ----------------
async function openMic(useSaved) {
  audioCtx();
  $("tMsg").textContent = "";
  try { await mic.open(pickedMic()); }
  catch (e) { mic.close(); const why = whyMic(e); $("tMsg").textContent = why; say(why); if (mode !== "title") help(why, "lost"); return; }
  useKeys = false; mics();
  listen(useSaved ? { ...saved } : null);
}
// 使うマイクを選ぶ欄
async function mics() {
  const list = await listMics();
  $("micSel").replaceChildren(...list.map((d) => new Option(d.label, d.label))); $("micSel").value = mic.name;
}
navigator.mediaDevices?.addEventListener?.("devicechange", () => { if (mic.ready) mics(); });
$("micSel").onchange = (e) => { pickMic(e.target.value); mic.close(); openMic(false); };
// 試合を止める・つづける。声が届かないまま負けることがないように
function pause() { if (net?.lock) return; if (mode === "match" || mode === "ready") { mode = "pause"; headView(); } }
function resume() { held = false; help(); health?.reset(); pending = []; show("play"); mode = "ready"; readyT = 45; headView(); }
function help(text = "", k = null) {
  trouble = k; $("help").classList.toggle("hide", !k); if (!k) return;
  $("hText").textContent = text; $("hGo").classList.toggle("hide", mode !== "pause" || !mic.ready); $("hFit").classList.toggle("hide", !!net?.lock); $("hFit").textContent = mic.ready ? "声を合わせなおす" : "マイクをつなぎなおす";
}
mic.onLost = () => { if (mode === "title" || useKeys) return; if (mode === "calib" || mode === "check") { say(TEXT.lost); return; } pause(); help(TEXT.lost, "lost"); };
const say = (s, good = false) => { $("cNote").textContent = s; $("cNote").classList.toggle("good", good); };
// 試合中に調整へ行ったら、終わったあと同じ試合にもどる
function refit() { held = ["match", "ready", "pause"].includes(mode); help(); if (useKeys || !mic.ready) openMic(false); else listen(null); }
function toKeys() {
  audioCtx(); useKeys = true; cmd = fit = health = null; mic.onChunk = null; mic.close(); now = 0; trace = []; pending = []; help();
  if (held || mode === "pause") resume(); else if (mode === "match" || mode === "ready" || mode === "practice") headView(); else pick();
}
// 0.5 秒ごとに、声が操作になっているかを見る
function watch() {
  if (useKeys || !health || (mode !== "match" && mode !== "practice")) return;
  if (mic.ready && performance.now() - heard > 2500) { heard = performance.now(); pause(); help(TEXT.mute, "stop"); return; }
  const k = health.look(mode === "match");
  if (k) { if (k !== trouble) help(TEXT[k], k); } else if (trouble) help();
}
// 声を聞き始める。base があれば（前回の音程）、すぐ練習へ。無ければ音程調整から
function listen(base) {
  stream = new PitchStream(audioCtx().sampleRate); pending = []; trace = []; now = 0; heard = performance.now(); fit = health = null;
  if (base) { cmd = new VoiceCmd(base, opt); health = new Health(base); if (held) resume(); else pick(); } else { cal = new Calibrator(); cmd = null; mode = "calib"; show("calib"); stageView(); }
  let stageT = 0, stage = "", near = [];
  mic.onChunk = (ch) => {
    heard = performance.now();
    for (const f of stream.push(ch)) {
      now = f.t;
      let ev = [], s = null, guard = false;
      if (cmd) { ev = cmd.feed(f); s = cmd.semi; guard = cmd.guard; if (mode !== "check") { pending.push(...ev); health?.feed(f, { on: s != null, acted: ev.length > 0, held: guard }); } else tryOut(f, s, ev); }
      else {
        cal.feed(f);
        if (cal.stage !== stage) { stage = cal.stage; stageT = f.t; stageView(); }
        if (cal.base) { cmd = new VoiceCmd(cal.base, opt); mode = "check"; shift = 0; fit = new Fit(cal.base, opt.loud); health = new Health(cal.base); keep(); lamps(); }
        else {
          $("cBar").style.width = `${cal.progress * 100}%`;
          near.push(f); if (near.length > 300) near.shift();
          if (stage === "mid" && f.t - stageT > 5 && cal.progress < 0.3) { if (near.length === 300 && !(Math.round(f.t * 100) % 50)) say(TEXT[stuck(near, cal.floor)]); } else say("");
        }
      }
      mouth = s != null ? Math.max(0.3, Math.min(1, 0.55 + (f.db - (cmd?.base.db ?? f.db)) / 16)) : 0;
      trace.push({ t: f.t, s, db: f.db, ev, guard });
      while (trace.length && trace[0].t < f.t - 5) trace.shift();
    }
  };
}
const STAGES = {
  quiet: ["声を出さずに待ってください", "まわりの音を聞いています"],
  mid: ["普通の声で「あー」と言ってください", "これを真ん中とします。話すときの楽な高さで、バーがいっぱいになるまで"],
  done: ["", ""],
};
// 確かめる: 3 つの声を順に出してもらう。入らなければ、境目のほうを声に合わせる
const TRY = {
  high: ["高い声を出してください", "「あっ」「ラー」など何でもかまいません。上の帯に入れば右足です"],
  low: ["低い声を出してください", "下の帯に入れば左足です"],
  loud: ["強く、短く「ハッ！」", "右の目もりの線を越えれば、パンチです。線は、高い声のときほど上がります"],
};
function lamps() {
  const k = fit.step;
  for (const li of $("lamps").children) { li.classList.toggle("done", fit.done.has(li.dataset.k)); li.classList.toggle("on", li.dataset.k === k); }
  [$("cHead").textContent, $("cText").textContent] = TRY[k] ?? ["3 つとも効きました", "もう少し試してもかまいません。歩きにくいときは、真ん中の高さを動かしてください"];
  $("btnGo").textContent = k ? "確かめずに始める" : held ? "試合にもどる" : "この音程で始める"; $("btnGo").className = k ? "" : "big go";
}
const AS = { R: "high", L: "low", back: "low", throw: "high", punch: "loud" };
function tryOut(f, s, ev) {
  const r = fit?.feed(f, s, ev.map((e) => AS[e])); if (!r) return;
  if (r.changed) { cmd.reset(); keep(); }
  if (r.done) lamps();
  say(r.text, r.changed);
}
function stageView() {
  const names = Object.keys(STAGES), n = names.indexOf(cal.stage);
  [...$("cStages").children].forEach((li, i) => { li.className = i < n ? "done" : i === n ? "on" : ""; });
  [$("cHead").textContent, $("cText").textContent] = STAGES[cal.stage];
  $("cBar").style.width = "0"; say("");
  const end = cal.stage === "done";
  $("check").classList.toggle("hide", !end); $("cBarBox").classList.toggle("hide", end); $("tuneLane").classList.toggle("hide", !end); $("lamps").classList.toggle("hide", !end);
}
function keep() {
  saved = cmd.base; saveVoice(saved);
  $("outM").textContent = shift > 0 ? `+${shift}` : `${shift}`;
}
$("check").onclick = (e) => {
  const b = e.target.closest("[data-d]"); if (!b) return;
  const d = Number(b.dataset.d); if (Math.abs(shift + d) > 12) return;
  shift += d; cmd.base.hz *= 2 ** (d / 12); if (cmd.base.topAt) cmd.base.topAt = Math.max(cmd.base.hi, cmd.base.topAt - d);
  for (const p of trace) if (p.s != null) p.s -= d;             // 出ている声の線も、いっしょに動かす
  cmd.reset(); fit?.next(); say(""); keep();
};

const KEYS = { ArrowRight: "R", ArrowLeft: "L", KeyX: "punch", ArrowDown: "back", KeyC: "throw" };
document.addEventListener("keydown", (e) => {
  if (!useKeys || mode === "title" || e.repeat) return;
  if (e.code === "KeyZ") keyGuard = true;
  const k = KEYS[e.code];
  if (k) { pending.push(k); trace.push({ t: now, s: k === "R" || k === "throw" ? 5 : k === "L" ? -5 : 0, db: -20, ev: [k], guard: false }); }
  if (k || e.code === "KeyZ") e.preventDefault();
});
document.addEventListener("keyup", (e) => { if (e.code === "KeyZ") keyGuard = false; });

// ---------------- 音（鳴らす部品は snd.js） ----------------
const SONG = { dojo: "dojo", town: "town", hill: "hill", market: "market", matsuri: "matsuri", eki: "eki", yuki: "yuki" }, SCALE = [0, 2, 4, 7, 9, 12];
/** いまの画面に合う曲を流す。声で遊ぶときは、イヤホンのときだけ */
function music() {
  snd.allow(!document.hidden && (useKeys || !mic.ready || snd.vol.phones));
  snd.bgm(mode === "calib" || mode === "check" || mode === "over" ? null : mode === "title" || mode === "select" ? "title" : mode === "ready" && readyT > 45 ? null : SONG[stage]);
  snd.hurry(mode === "match" && !!g && (g.limit - g.t < 10 * FPS || g.p.some((p) => p.hp < p.max * 0.3)));
}
document.addEventListener("visibilitychange", music);
for (const k of ["pointerdown", "keydown"]) addEventListener(k, () => { snd.wake(); music(); }, { once: true, capture: true });
document.addEventListener("click", (e) => { if (e.target.closest("button") && !e.target.closest("#btnStart, #btnRun, #btnAgain")) snd.play("ui"); });
function soundOf(e) {
  const x = e.who >= 0 ? g.p[e.who].x : 500, quiet = mode === "title" ? 0.35 : 1, p = (n, gain = 1, rate = 1) => snd.play(n, { gain: gain * quiet, rate, pan: (x - 500) / 900 });
  if (e.k === "step") p(e.foot === "R" ? "stepR" : "stepL", e.who ? 0.45 : 0.9, 2 ** (SCALE[e.groove] / 12));
  else if (e.k === "hit") p(e.by === "punch" ? "hit" : e.by === "throw" ? "throw" : "hit2", 1, 0.96 + Math.random() * 0.08);
  else if (e.k === "sp") p(e.by);
  else if (e.k === "blocked") p("block"); else if (e.k === "over") snd.play("ko", { gain: quiet });
  else if (["punch", "kick", "back", "trip", "break"].includes(e.k)) p(e.k); else if (e.k === "throw") p("grab"); else if (e.k === "clash") p("block");
}
const phonesView = () => { for (const c of document.querySelectorAll(".phones")) c.checked = snd.vol.phones; $("vBgm").value = snd.vol.bgm; $("vSe").value = snd.vol.se; };
document.addEventListener("change", (e) => { if (e.target.matches(".phones")) { snd.setVol("phones", e.target.checked); phonesView(); music(); } });
$("vBgm").oninput = (e) => snd.setVol("bgm", Number(e.target.value)); $("vSe").oninput = (e) => snd.setVol("se", Number(e.target.value)); $("vSe").onchange = () => snd.play("hit");
$("btnSnd").onclick = (e) => { e.currentTarget.blur(); phonesView(); $("snd").showModal(); }; $("snd").onclick = (e) => { if (e.target === $("snd")) $("snd").close(); }; phonesView();

// ---------------- 相手（NPC）を選ぶ ----------------
const SAY = {                                         // [試合の前, NPC が勝ったとき, NPC が負けたとき]
  tan: ["たっぷり息を吸って、待ってたぞ", "まだまだ、声が細いな！", "のどが…しぼんだ…"],
  piko: ["声の大きさなら負けないメェ！", "メェェェ！ 勝ったメェ！", "声がかれたメェ…"],
  zun: ["さあ張った張った！ 一本勝負！", "はい、この勝負もらった！", "まいった！ 持ってけ！"],
  puo: ["まもなく、試合が発車いたします", "定刻どおりの勝利です", "本日の運転は…終了です…"],
  yaho: ["あなたの声、山まで届くかしら？", "ヤッホー！ こだまも喜んでるわ", "なだれみたいな声ね…"],
};
const NPC_KEY = "uta.npc.v1", LVS = ["easy", "normal", "hard"]; let won = {}, pickFoe = "any", selEv = [[], []], selT = 0;   // won = { 相手: いちばん強く倒した強さ 1〜3 }
try { won = JSON.parse(localStorage.getItem(NPC_KEY)) ?? {}; } catch { /* 初めて */ }
function pick() {
  run = null; nextT = 0; held = false; cpu = null; help(); mode = "select"; stage = "matsuri"; foe = pickFoe === "any" ? Object.keys(CHARS).find((k) => k !== me) : pickFoe; selGame(); show("select"); selView();
}
function selGame() { g = newGame({ seconds: 9999, chars: [me, foe] }); g.p[0].x = 285; g.p[1].x = 715; clean(); selEv = [[], []]; }
const info = (k) => $("chars").querySelector(`[data-ch="${k}"] span`).lastChild.textContent;
function selView() {
  $("vMe").textContent = CHARS[me].name; $("vMeT").textContent = info(me); $("vFoe").textContent = pickFoe === "any" ? "おまかせ" : CHARS[foe].name; $("vFoeT").textContent = pickFoe === "any" ? "だれが来るかは、始まってから" : `「${SAY[foe][0]}」`;
  for (const [id, on] of [["meRow", me], ["foeRow", pickFoe]]) for (const b of $(id).children) { b.classList.toggle("on", b.dataset.k === on); b.setAttribute("aria-pressed", b.dataset.k === on); }
  for (const b of $("foeRow").children) { const n = won[b.dataset.k] ?? 0, s = b.querySelector("small"); if (b.dataset.k !== "any") s.textContent = "★".repeat(n) + "☆".repeat(3 - n); }
  for (const b of $("lvRow").children) { b.classList.toggle("on", b.dataset.lv === level); b.setAttribute("aria-pressed", b.dataset.lv === level); }
  const n = Object.keys(CHARS).reduce((a, k) => a + (won[k] ?? 0), 0); $("npcCount").textContent = `倒した ★ ${n} / ${Object.keys(CHARS).length * 3}`;
  $("btnRun").querySelector("small").textContent = best() ? `最高 ${best()} 人` : "負けるまで続く"; $("selPhones").classList.toggle("hide", useKeys);
}
for (const [id, list] of [["meRow", Object.keys(CHARS)], ["foeRow", [...Object.keys(CHARS), "any"]]]) $(id).append(...list.map((k) => {
  const b = document.createElement("button"); b.dataset.k = k; b.innerHTML = k === "any" ? "<em>？</em><b>おまかせ</b><small>&nbsp;</small>" : `<canvas width="176" height="176"></canvas><b>${CHARS[k].name}</b>${id === "foeRow" ? "<small></small>" : ""}`; return b;
}));
$("meRow").onclick = (e) => { const b = e.target.closest("[data-k]"); if (!b) return; me = b.dataset.k; localStorage.setItem(CHAR_KEY, me); done.delete("sp"); selGame(); selEv[0] = ["punch"]; selView(); };
$("foeRow").onclick = (e) => { const b = e.target.closest("[data-k]"); if (!b) return; pickFoe = b.dataset.k; if (pickFoe !== "any") foe = pickFoe; selGame(); selEv[1] = ["punch"]; selView(); };
$("lvRow").onclick = (e) => { const b = e.target.closest("[data-lv]"); if (b) { level = b.dataset.lv; selView(); } };
$("btnStart").onclick = (e) => { e.currentTarget.blur(); snd.play("go"); match(level); };
$("btnPrac").onclick = $("btnFight").onclick = (e) => { e.currentTarget.blur(); if (e.currentTarget.id === "btnPrac") practice(); else { if (net) netLeave(); pick(); } };
/** 選ぶ画面の 1 コマ。2 人はその場で待ち、選ばれたら 1 発打って見せる。おまかせは、顔が次々に替わる */
function selStep() {
  if (pickFoe === "any" && ++selT % 45 === 0) { const a = Object.keys(CHARS); foe = a[(a.indexOf(foe) + 1) % a.length]; g.p[1].ch = foe; anim[1] = new Anim(); }
  tick(g, selEv.map((ev) => ({ ev, guard: false }))); selEv = [[], []];
}

// ---------------- 試合 ----------------
function practice() {
  run = null; nextT = 0; held = false; help(); health?.reset(); mode = "practice"; cpu = null; foe = me === "zun" ? "tan" : "zun"; stage = LOOK[me].stage; g = newGame({ seconds: 9999, chars: [me, foe] }); pending = []; clean(); charView();
  $("over").classList.add("hide"); $("cpuName").textContent = "かかし"; $("clock").textContent = "∞";
  $("practice").classList.remove("hide"); $("chars").classList.remove("hide"); $("play").classList.add("prac"); $("levels").classList.remove("hide"); $("net").classList.toggle("hide", !net); if (net) { net.why = ""; netView(); }
  show("play");
}
// 下に出しておく、動きの手引き。出た動きを光らせ、キックは出せるときに光らせる
const cell = (k) => $("guide").querySelector(`[data-k="${k}"]`);
function guideFire(k) { const e = cell(k); e.classList.add("fire"); clearTimeout(e.off); e.off = setTimeout(() => e.classList.remove("fire"), 350); }
// キャラを選ぶ。必殺技の歌い方だけ、手引きが変わる
const SPV = {
  tan: ["ためパンチ", '<i class="g">あーーー</i><i class="s">ハッ！</i>', "長く伸ばしてから強く", "Z 長押し X"],
  piko: ["ピコ突進", '<i class="h">高</i><i class="h">高</i><i class="h">高</i>', "高い声を続けて 3 回", "→ → →"],
  puo: ["発車オーライ", '<i class="hl">高〜〜低</i><i class="s">ハッ！</i>', "下がって、すぐ強く", "↓ X"],
  yaho: ["山びこヨーデル", '<i class="h">高</i><i class="l">低</i><i class="h">高</i><i class="l">低</i><i class="h">高</i><i class="s">ハッ！</i>', "5 歩歩いてから強く", "→←→←→ X"],
  zun: ["地ひびき", '<i class="l">低</i><i class="l">低</i><i class="l">低</i>', "低い声を続けて 3 回", "← ← ←"],
};
function faces() { if (!window.menReady) return loadMen().then(() => { window.menReady = true; faces(); }); const [a, b] = document.querySelectorAll(".face"); portrait(a, me); portrait(b, foe); }
function clean() { fx.parts = []; fx.texts = []; fx.notes = []; fx.bursts = []; fx.over = 0; fx.freeze = 0; anim = [new Anim(), new Anim()]; cam.x = 500; cam.z = 1; }
function charView() {
  const [n, how, note, key] = SPV[me], e = cell("sp");
  e.querySelector("b").textContent = n; e.querySelector(".how").innerHTML = how; e.querySelector("small").dataset.note = note; e.querySelector("kbd").textContent = key;
  faces();
  document.querySelectorAll(".hud .nm")[0].textContent = `あなた（${CHARS[me].name}）`;
  for (const b of $("chars").children) b.classList.toggle("on", b.dataset.ch === me);
}
$("chars").onclick = (e) => {
  const b = e.target.closest("[data-ch]"); if (!b) return;
  b.blur(); me = b.dataset.ch; localStorage.setItem(CHAR_KEY, me); done.delete("sp"); practice(); if (net?.ready) netReady(true);
};
function guideView() {
  const p = g.p[0], kick = p.held >= KICK_HOLD && !p.wait && !p.kw;
  $("guide").classList.toggle("keys", useKeys);
  for (const e of $("guide").children) e.classList.toggle("done", mode === "practice" && done.has(e.dataset.k));
  [...cell("kick").querySelectorAll("i")].forEach((e, i) => e.classList.toggle("lit", kick || !i));
  cell("kick").classList.toggle("ready", kick); cell("kick").classList.toggle("wait", p.kw > 0); cell("punch").classList.toggle("wait", p.wait > 0);
  if (p.guard) guideFire("guard");
  const sp = cell("sp"), chips = [...sp.querySelectorAll("i")], k = CHARS[me].sp, now1 = k === "charge" ? p.held >= SP_HOLD : k === "train" ? g.t - p.backT < SP_BACK : k === "yodel" ? p.run >= SP_RUN : false, n = CHARS[me].rep ? p.rep : k === "yodel" ? p.run : 0;
  sp.classList.toggle("wait", p.sw > 0);
  sp.classList.toggle("ready", !p.sw && (CHARS[me].rep ? p.rep === SP_REP - 1 : now1));
  sp.querySelector("small").textContent = p.sw > 0 ? `あと ${Math.ceil(p.sw / TICKS)} 秒` : now1 ? "いま「ハッ！」" : sp.querySelector("small").dataset.note;
  chips.forEach((e, i) => { e.style.opacity = p.sw || !n || i < n || now1 ? "" : ".45"; });
}
// 勝ち抜き: 負けるまで続く。体力は次の試合へ持ちこし、勝つと少しもどる。run = { n 倒した数, hp 持ちこす体力, best }
const BEST_KEY = "uta.run.v1"; let run = null, nextT = 0;
const best = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
function runStart() { run = { n: 0, hp: null, best: best() }; runNext(); }
function runNext() {
  const all = Object.keys(CHARS).filter((k) => k !== me), rest = all.length > 1 ? all.filter((k) => k !== foe) : all; foe = rest[Math.floor(Math.random() * rest.length)];
  const keep = run; match(levelAt(keep.n), false); run = keep; if (run.hp != null) g.p[0].hp = run.hp; $("cpuName").textContent = `${CHARS[foe].name}（${run.n + 1} 人目）`;
}
function runEnd() {                                   // 1 試合おわったとき。勝ちなら true
  const p = g.p[0]; if (g.winner !== 0) { try { localStorage.setItem(BEST_KEY, Math.max(run.best, run.n)); } catch {} return false; }
  run.n++; run.hp = Math.min(p.max, Math.round(p.hp + p.max * HEAL)); nextT = 60 * 5; return true;
}
// ---- オンライン対戦 ----
// net = { c 線, no, seat, foe, ready, lock 試合中だけ, sim もとの試合（2 人とも同じ）, over }。g は、自分が左に見えるようにした写し
let net = null;
const netSay = (s = "") => { $("netMsg").textContent = s; };
function netView() {
  const on = !!net; $("netIn").classList.toggle("hide", on); $("netRoom").classList.toggle("hide", !on); if (!on) return;
  $("netNoBox").classList.toggle("hide", net.how === "any"); $("netShow").textContent = net.no ?? "……"; $("netReady").textContent = net.ready ? "準備をやめる" : "準備できた"; $("netReady").className = net.ready ? "" : "big go"; $("netReady").disabled = !net.no;
  netSay(!net.no ? "つないでいます……" : !net.foe ? (net.how === "any" ? "相手をさがしています。待っているあいだ、れんしゅうできます" : "この番号を友だちに伝えてください。待っているあいだ、れんしゅうできます") : net.foe.ready ? `相手（${CHARS[net.foe.ch].name}）は準備できています` : net.ready ? "相手の準備を待っています" : "相手が来ました。キャラを選んで「準備できた」を押してください");
}
function netReady(on) { net.c.send({ t: "ready", on, ch: me, lag: net.c.lag() }); net.ready = on; netView(); }
function netGo(how) {
  const c = connect(how, (m) => {
    if (net?.c !== c) return;
    if (m.t === "in") { net.no = m.no; net.seat = m.seat; netView(); }
    else if (m.t === "room") { const came = !net.foe && m.foe; net.foe = m.foe; if (!net.lock) net.ready = !!m.ready; if (came) snd.play("found"); netView(); }
    else if (m.t === "start") netStart(m);
    else if (m.t === "i") { if (net.lock && !net.lock.got(m.f, m.d)) netStop("相手の操作がうまく届きませんでした"); }
    else if (m.t === "gone") { if (net.lock && !g.over) netStop("相手がいなくなったので、あなたの勝ちです", 0); }
    else if (m.t === "split") { if (net.lock) netStop("2 人の画面がずれたので、引き分けにしました"); }
    else if (m.t === "bye") { const fight = net.lock && !g.over; net.dead = m.text; if (fight) netStop(m.text); else { net = null; netView(); } netSay(m.text); headView(); }
  });
  net = { c, how, no: null, seat: 0, foe: null, ready: false, lock: null, sim: null }; netView();
}
function netStart(m) {
  foe = m.chars[1 - m.seat]; me = m.chars[m.seat]; run = null; nextT = 0; nextStage(m.seed); arena(); net.seat = m.seat; net.ready = false; net.end = false;
  net.sim = newGame({ seed: m.seed, chars: m.chars }); g = m.seat ? flip(net.sim) : net.sim; cpu = null; net.lock = new Lock({ seat: m.seat, delay: m.delay, send: net.c.send });
  $("cpuName").textContent = `相手（${CHARS[foe].name}）`; $("net").classList.add("hide"); charView(); headView();
}
/** 1 コマ。相手の操作がまだなら進まない */
function netTick() {
  const r = net.lock.step(pending, useKeys ? keyGuard : !!cmd?.guard); if (!r) { if (net.lock.stall > 600) netStop("相手の画面が 10 秒止まったので、あなたの勝ちです", 0); return; }
  pending = []; let out = tick(net.sim, r); g = net.sim; if (net.seat) { g = flip(net.sim); out = out.map(flipEv); }
  if (net.sim.t % 60 === 0) net.c.send({ t: "h", f: net.sim.t, h: mark(net.sim) });
  if (net.sim.over) { net.lock.flush(); net.c.send({ t: "end" }); }
  for (const e of out) { effect(e); if (e.who === 0) count(e); }
}
/** 試合をとちゅうで終える。winner 0 = 自分の勝ち、-1 = 引き分け */
function netStop(why, winner = -1) { net.why = why; g = { ...g, over: true, winner }; net.c.send({ t: "end" }); if (mode === "ready") mode = "match"; finish(); }
function netLeave() { net?.c.close(); net = null; netSay(); netView(); }
$("btnNet").classList.toggle("hide", !netUrl());
$("btnNet").onclick = (e) => { e.currentTarget.blur(); $("net").classList.toggle("hide"); netView(); };
$("netAny").onclick = () => netGo("any"); $("netMake").onclick = () => netGo("make"); $("netOut").onclick = netLeave;
$("netForm").onsubmit = (e) => { e.preventDefault(); const n = $("netNo").value.normalize("NFKC").replace(/\D/g, ""); if (n.length === 6) { $("netNo").blur(); netGo(n); } else netSay("番号は 6 けたです"); };
$("netReady").onclick = (e) => { e.currentTarget.blur(); netReady(!net.ready); };
// 画面を隠しても、相手を待たせないように少しずつ進める
setInterval(() => { if (document.hidden && net?.lock && (mode === "match" || mode === "ready")) for (let i = 0; i < 70; i++) { step(); fxStep(); if (net.lock.stall) break; } }, 1000);

function arena() {
  help(); health?.reset(); mode = "ready"; stat = { steps: 0, groove: 0, trips: 0, hits: 0 }; pending = []; readyT = 150; clean();
  $("over").classList.add("hide"); $("practice").classList.add("hide"); $("chars").classList.add("hide"); $("play").classList.remove("prac"); $("levels").classList.add("hide"); $("net").classList.add("hide"); show("play"); scrollTo(0, 0);
}
function count(e) { if (e.k === "step") { stat.steps++; stat.groove = Math.max(stat.groove, e.groove); } if (e.k === "trip") stat.trips++; if (e.k === "hit") stat.hits++; }
function match(lv, choose = true) {
  if (net) netLeave(); run = null; level = lv;
  if (choose) { const all = Object.keys(CHARS).filter((k) => k !== me); foe = pickFoe === "any" ? all[Math.floor(Math.random() * all.length)] : pickFoe; }
  g = newGame({ seed: (Math.random() * 2 ** 32) >>> 0, chars: [me, foe] }); cpu = new Cpu(1, lv); pending = [];
  nextStage(); arena(); charView();
  $("cpuName").textContent = `${CHARS[foe].name}（${(LEVELS[lv] ?? lv).name}）`;
  faces(); headView();
}
let readyT = 0;
function step() {
  if (mode === "title") return demoStep();
  if (mode === "select") return selStep();
  if (mode === "over" && run && nextT > 0) { if (--nextT === 0) runNext(); else if (nextT < 240) $("btnAgain").textContent = `次の相手へ（${Math.ceil(nextT / 60)}）`; return; }
  if (mode === "ready") { pending = []; if (readyT === 149) snd.play("ready"); if (--readyT === 45) { snd.play("gong", { gain: 0.8 }); music(); } if (readyT <= 0) { mode = "match"; headView(); } return; }
  if (mode !== "match" && mode !== "practice") return;
  if (net?.lock && mode === "match") { if (fx.freeze > 0) { fx.freeze--; return; } netTick(); if (net.lock?.late && mode === "match") netTick(); return; }
  if (fx.freeze > 0) { fx.freeze--; return; }                 // 当たった瞬間の止め。入力は次のコマまで取っておく
  const inp = { ev: pending, guard: useKeys ? keyGuard : !!cmd?.guard };
  pending = [];
  const out = tick(g, [inp, cpu ? cpu.input(g) : { ev: [], guard: g.t % 480 > 300 && !g.p[1].stun }]);   // かかしは、ときどきガードする（投げのけいこ）
  for (const e of out) effect(e);
  if (mode === "practice") {
    const p = g.p[0], d = g.p[1];
    if (out.some((e) => e.who === 0 && e.k === "step" && e.run >= 4)) done.add("walk");
    for (const k of ["punch", "kick", "back", "throw", "sp"]) if (out.some((e) => e.who === 0 && e.k === k)) done.add(k);
    if (p.guard) done.add("guard"); if (out.some((e) => e.who === 0 && e.k === "far")) done.add("throw");   // 声は合っている
    if (d.hp < 40) d.hp = d.max;                                 // かかしは倒れない
    if (p.x > 860 && d.stun <= 0) { p.x = 320; d.x = 680; }
  } else for (const e of out) if (e.who === 0) count(e);
}
// はじめの画面では、プログラムどうしが戦って見せる
let demoCpu = null, demoN = 0;
function demoStart() {
  const all = Object.keys(CHARS), n = demoN++; g = newGame({ seed: 7 + n * 13, seconds: 40, chars: [all[(n * 2) % 5], all[(n * 2 + 3) % 5]] });
  demoCpu = [new Cpu(0, "normal"), new Cpu(1, "normal")]; nextStage(n); clean();
}
function demoStep() {
  if (!g || (g.over && fx.over > 170)) return demoStart();
  if (fx.freeze > 0) { fx.freeze--; return; }
  for (const e of tick(g, demoCpu.map((q) => q.input(g)))) effect(e);
}
function effect(e) {
  const demo = mode === "title", f = g.p[e.who], x = (i) => g.p[i].x;
  if (!demo && e.who === 0 && (e.k === "step" || cell(e.k))) guideFire(e.k === "step" ? "walk" : e.k);
  soundOf(e);
  if ((e.k === "kick" || e.k === "sp") && !e.who && !demo) { const p = trace.findLast((q) => q.ev.length); if (p) p.ev = [e.k]; }
  if (e.k === "far") { if (!e.who && !demo) fx.texts.push({ x: x(0), y: 230, s: "投げは近くで！", c: "#ffd23f", life: 50, size: 24 }); return; }
  if (e.k === "step" && !e.who && !demo) { const p = trace.findLast((q) => q.ev.length); if (p?.ev[0] === "throw") p.ev = ["R"]; }   // 遠くの投げは、右足になる
  if (e.k === "step") fx.notes.push({ x: f.x + f.dir * 34, y: FLOOR - 120 * LOOK[f.ch].size, d: f.dir, c: e.foot === "R" ? HI : LO, tail: Math.min(2, e.groove >> 1), life: 46 });   // 歌った音が、音符になって飛ぶ
  if (e.k === "sp") fx.texts.push({ x: f.x, y: 176, s: CHARS[f.ch].spName, c: "#ffd23f", life: 60, size: 38 });
  const heavy = e.by && e.by !== "punch";
  if (e.k === "hit") {
    anim[1 - e.who].hurt(e.by === "throw"); if (e.by === "throw") fx.texts.push({ x: x(e.who), y: 176, s: e.held ? "ガードくずし！" : "投げ！", c: "#ffd23f", life: 56, size: 36 }); const t = 1 - e.who, y = FLOOR - 88 * LOOK[g.p[t].ch].size;
    fx.shake = heavy ? 16 : 8; fx.freeze = heavy ? 8 : 4;
    fx.bursts.push({ x: x(t) - g.p[t].dir * -26, y, r: heavy ? 60 : 42, c: heavy ? "#ff5a3c" : "#ffd23f", rot: Math.random() * 6, life: 15 });
    for (let i = 0; i < 8; i++) fx.parts.push({ x: x(t), y, vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 9 - 1, s: 0.5 + Math.random() * 0.5, life: 34, c: LOOK[f.ch].body });
    fx.texts.push({ x: x(t) + g.p[e.who].dir * 30, y: y - 74, s: `${e.dmg}`, c: "#fff", life: 48, size: heavy ? 56 : 42 });
  }
  const word = { trip: "よろけた", break: "息切れ！", blocked: "ガード", clash: "ふりほどいた" }[e.k];
  if (word) fx.texts.push({ x: x(e.k === "blocked" ? 1 - e.who : e.who), y: 215, s: word, c: e.k === "blocked" ? "#8fdcff" : "#ffb3a6", life: 48, size: 28 });
  if (e.k === "over" && !demo) finish();
}
function finish() {
  mode = "over"; help(); headView(); setTimeout(() => { if (mode === "over") snd.play(g.winner === 0 ? "win" : "lose"); }, 700);
  let first = ""; if (cpu && !run && LVS.includes(level) && g.winner === 0) { const n = LVS.indexOf(level) + 1; if ((won[foe] ?? 0) < n) { won[foe] = n; first = `${LEVELS[level].name}の${CHARS[foe].name}を初めて倒した ${"★".repeat(n)}　`; try { localStorage.setItem(NPC_KEY, JSON.stringify(won)); } catch { /* 覚えられなくても遊べる */ } } }
  $("ovSay").textContent = cpu && g.winner >= 0 ? `${CHARS[foe].name}「${SAY[foe][g.winner === 0 ? 2 : 1]}」` : "";
  $("ovTitle").textContent = g.winner === 0 ? "勝ち！" : g.winner === 1 ? "負け…" : "引き分け"; $("ovTitle").classList.toggle("lose", g.winner !== 0);
  const on = run && runEnd(), end = run && !on, far = net?.lock ? net : null; if (far) { far.lock = null; if (far.dead) net = null; }
  $("btnAgain").textContent = far ? "もう一度たたかう" : on ? "次の相手へ" : end ? "もう一度いどむ" : "もう一回";
  if (on) $("ovTitle").textContent = `${run.n} 人抜き！`; else if (end) $("ovTitle").textContent = "ここまで";
  $("ovText").textContent = on ? `${run.hp > g.p[0].hp ? `体力が ${run.hp - g.p[0].hp} もどって ${run.hp}` : "体力は満タン"}。次は ${run.n + 1} 人目` : end ? `${run.n} 人抜き${run.n > run.best ? "。新記録！" : `（最高 ${run.best} 人）`}` : `${first}${far?.why ? `${far.why}。` : ""}${stat.steps} 歩・当てた技 ${stat.hits}・最高ののり ${stat.groove}・よろけ ${stat.trips} 回`;
  setTimeout(() => { if (mode === "over") $("over").classList.remove("hide"); }, 1100);
}
// 絵の動きを 1 コマ（1/60 秒）進める。画面の速さがちがっても、同じ速さで動く
function fxStep() {
  if (!g) return;
  fx.t++; if (g.over) fx.over++; g.p.forEach((f, i) => anim[i].update(f, i === 0 && !useKeys && mic.ready && mode !== "title" && mode !== "select" ? mouth ?? 0 : null)); moveCam(cam, g.p[0], g.p[1], g.over && fx.over > 24 ? 1.06 : mode === "select" ? 1 : mode === "practice" && wide.contains("wide") ? 1.12 : 1.5);   // 決着のあとは引いて、大きな文字に場所をあける
  fx.shake *= 0.85;
  for (const p of fx.parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.5; p.life--; }
  for (const n of fx.notes) { n.x += n.d * 1.1; n.y -= 1.7; n.life--; }
  for (const t of fx.texts) { t.y -= 0.7; t.life--; }
  for (const q of fx.bursts) q.life--;
  for (const k of ["parts", "notes", "texts", "bursts"]) fx[k] = fx[k].filter((p) => p.life > 0);
}

// ---------------- 絵（キャラとステージは art.js） ----------------
const FONT = '"BIZ UDPGothic", "Yu Gothic UI", "Hiragino Sans", sans-serif';
function word(c, s, x, y, size, col, tilt = 0) {
  c.save(); c.translate(x, y); c.rotate(tilt); c.font = `900 ${size}px ${FONT}`; c.textAlign = "center"; c.lineJoin = "round";
  c.strokeStyle = INK; c.lineWidth = size * 0.26; c.strokeText(s, 0, 0); c.fillStyle = col; c.fillText(s, 0, 0); c.restore();
}
function draw(cv) {
  const c = cv.getContext("2d"), sel = mode === "select", demo = mode === "title" || sel, [a, b] = g.p;
  // 画面いっぱいに出すときは、上下へ背景をのばす。床は、下に重ねる物の分だけ上げる
  const full = demo || wide.contains("wide"); if (full) fill(cv); const S = full ? Math.max(cv.width / W, cv.height / 720) : cv.width / W, vh = cv.height / S, low = full ? (sel ? 0.4 : demo ? 0.27 : 0.33) * vh : H - FLOOR, top = full ? FLOOR + low - vh : 0;
  c.setTransform(S, 0, 0, S, (cv.width - W * S) / 2, -top * S); c.save();
  if (!calm) c.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake * 0.5);
  drawStage(c, stage, cam);
  c.save(); c.translate(W / 2, FLOOR); c.scale(cam.z, cam.z); c.translate(-cam.x, -FLOOR);
  const v = (i) => ({ far: b.x - a.x, win: g.over && g.winner === i && fx.over > 24, ko: g.over && g.p[i].hp <= 0 ? Math.max(1, fx.over) : 0 });
  for (const f of [b, a]) { quakeWave(c, f); }
  const man = (i) => { const w = v(i); drawFighter(c, g.p[i], anim[i], w); }, near = a.act && !b.act ? 0 : 1;   // 技を出したほうが手前
  man(1 - near); man(near); voiceWave(c, a); voiceWave(c, b);
  for (const n of fx.notes) { c.globalAlpha = Math.min(1, n.life / 14); note(c, n.x, n.y, 1.25, INK, n.tail); note(c, n.x, n.y, 0.95, n.c, n.tail); }
  c.globalAlpha = 1;
  for (const q of fx.bursts) burst(c, q.x, q.y, q.r * Math.min(1, (18 - q.life) / 5) * Math.min(1, q.life / 6), q.c, q.rot);
  for (const p of fx.parts) { c.globalAlpha = Math.min(1, p.life / 12); note(c, p.x, p.y, p.s * 1.3, INK); note(c, p.x, p.y, p.s, p.c); }
  if (!demo && (mode === "match" || mode === "practice") && a.stun <= 0) {      // 伸ばしたあと、キックが出せることを足もとに
    if (a.held >= KICK_HOLD && !a.wait && !a.kw) word(c, useKeys ? "いま X でキック" : "いま「ハッ！」でキック", a.x, FLOOR + 42, 19, "#ffd23f");
  }
  if (!demo && b.guard && !a.act && b.x - a.x < THROW_FAR && !net?.lock && (mode === "practice" || (mode === "match" && !run && level === "easy"))) word(c, useKeys ? "ガード中！ C で投げ" : "ガード中！「低〜〜高」で投げ", (a.x + b.x) / 2, FLOOR + 34, 19, "#ffd23f");
  c.restore();
  // 数字と技の名前は、体力の棒の下に出す
  for (const t of fx.texts) { c.globalAlpha = Math.min(1, t.life / 14); word(c, t.s, Math.max(110, Math.min(890, 500 + (t.x - cam.x) * cam.z)), Math.max(demo ? 60 : 112 + t.size * 0.8, FLOOR + (t.y - FLOOR) * cam.z), t.size, t.c, -0.05); }
  c.globalAlpha = 1; c.restore();
  if (mode === "ready") {
    if (readyT > 45) { word(c, `${CHARS[a.ch].name} 対 ${CHARS[b.ch].name}`, 500, 186, 62, "#fff", -0.03); word(c, STAGE_NAMES[stage], 500, 234, 24, "#ffd23f", -0.03); }
    else word(c, "声を出せ！", 500, 210, 92, "#ffd23f", -0.05);
    if (cpu && readyT > 45) {                            // NPC のひとこと
      const s = SAY[foe][0]; c.font = `900 21px ${FONT}`; const w = c.measureText(s).width + 30, at = 500 + (b.x - cam.x) * cam.z, x = Math.min(985 - w, at - w / 2), y = FLOOR + 9; c.beginPath(); c.moveTo(at - 14, y + 1); c.lineTo(at + 4, y - 13); c.lineTo(at + 14, y + 1); c.roundRect(x, y, w, 34, 11); c.fillStyle = "#fff"; c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); c.fill(); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = INK; c.fillText(s, x + w / 2, y + 18); c.textBaseline = "alphabetic";
    }
  }
  if (demo) return;
  g.p.forEach((f, i) => {
    const w = `${(f.hp / f.max) * 100}%`; $(`hp${i}`).style.width = $(`tr${i}`).style.width = w; $(`hp${i}`).parentElement.classList.toggle("low", f.hp < f.max * 0.3);
    $(`br${i}`).style.width = `${f.breath}%`; [...$(`gr${i}`).children].forEach((e, n) => e.classList.toggle("on", n < f.groove));
  });
  if (cpu || net?.lock) $("clock").textContent = Math.max(0, Math.ceil((g.limit - g.t) / FPS));
}
// 声の帯: 歌った声が、そのまま楽譜になる。上が高い声（右足）、下が低い声（左足）。右はしが今
const EVN = { R: "右足", L: "左足", punch: "パンチ", kick: "キック", back: "うしろ", throw: "投げ", sp: "必殺技" }, EVC = { throw: "#ffd23f", R: HI, L: "#6cc9f5", back: "#cdeffd" };
function drawLane(cvs) {
  if (wide.contains("wide") && cvs.clientWidth) { const h = Math.round((2000 * cvs.clientHeight) / cvs.clientWidth); if (h && cvs.height !== h) cvs.height = h; }   // 平たく置いても、字がつぶれないように
  const l = cvs.getContext("2d"), H = cvs.height / 2, v = cmd?.base ?? { hi: 2, lo: 2 }, X = 940;
  const y = (s) => H / 2 - Math.max(-12, Math.min(12, s)) * (H / 26);
  l.setTransform(2, 0, 0, 2, 0, 0); l.fillStyle = "#fff"; l.fillRect(0, 0, 1000, H);
  l.fillStyle = "#ffe2bd"; l.fillRect(0, 0, X, y(v.hi)); l.fillStyle = "#cfecfb"; l.fillRect(0, y(-v.lo), X, H - y(-v.lo));
  l.fillStyle = "#2a1a2e30"; for (let i = -2; i <= 2; i++) l.fillRect(0, H / 2 + i * (H / 6) - 1, X, 2);
  l.font = `900 15px ${FONT}`; l.textAlign = "left"; l.textBaseline = "middle"; l.fillStyle = INK;
  const px = (t) => X - (now - t) * 235;
  for (const [w, k] of [[13, 0], [7, 1]]) for (const p of trace) if (p.s != null) { l.fillStyle = !k ? INK : p.guard ? "#8fdcff" : p.s >= v.hi ? HI : p.s <= -v.lo ? LO : "#fff"; l.beginPath(); l.arc(px(p.t), y(p.s), w / 2, 0, 7); l.fill(); }
  l.textAlign = "center";
  for (const p of trace) for (const e of p.ev) {
    const s = mode === "check" && e === "punch" ? "強い声" : EVN[e], low = e === "L" || e === "back", yy = low ? H - 17 : 17, w = s.length * 15 + 14;
    l.fillStyle = INK; l.beginPath(); l.roundRect(px(p.t) - w / 2 - 2, yy - 14, w + 4, 28, 8); l.fill(); l.fillStyle = EVC[e] ?? "#e8412f"; l.beginPath(); l.roundRect(px(p.t) - w / 2, yy - 12, w, 24, 6); l.fill();
    l.fillStyle = EVC[e] ? INK : "#fff"; l.fillText(s, px(p.t), yy + 1);
  }
  l.textAlign = "left"; for (const [s, yy, k] of [["高い声 → 右足", 16, "#ffe2bd"], ["低い声 → 左足", H - 16, "#cfecfb"]]) { l.fillStyle = k; l.fillRect(0, yy - 15, 126, 30); l.fillStyle = INK; l.fillText(s, 12, yy); }
  // 声の大きさ。線を越えるとパンチ
  l.fillStyle = INK; l.fillRect(X, 0, 3, H);
  if (cmd) {
    const lo = cmd.base.db - 25, hi = Math.max(cmd.punchDb + 8, -6), my = (d) => H - 8 - Math.max(0, Math.min(1, (d - lo) / (hi - lo))) * (H - 16);
    const d = trace.at(-1)?.db ?? lo;
    l.fillStyle = INK; l.fillRect(957, 6, 28, H - 12); l.fillStyle = "#fff"; l.fillRect(960, 9, 22, H - 18);
    l.fillStyle = d >= cmd.punchDb ? "#e8412f" : "#5cc98a"; l.fillRect(960, Math.max(9, my(d)), 22, Math.max(0, H - 9 - Math.max(9, my(d))));
    l.fillStyle = INK; l.fillRect(950, my(cmd.punchDb) - 2, 42, 4);
  }
}
let last = performance.now(), acc = 0;
function loop(t) {
  if (window.utaStop) return;
  const dt = Math.min(100, t - last); last = t;
  if (t - lookT > 500) { lookT = t; watch(); music(); }
  if (mode === "calib" || mode === "check") $("micLv").style.width = `${Math.max(0, Math.min(100, (20 * Math.log10(mic.level + 1e-6) + 60) * 2))}%`;
  if (mode === "calib") { /* 声を聞いている間は、バーだけ */ }
  else if (mode === "check") drawLane($("tuneLane"));
  else {
    if (useKeys) { now += dt / 1000; trace = trace.filter((p) => p.t > now - 5); }
    acc += dt;
    while (acc >= 1000 / FPS) { acc -= 1000 / FPS; step(); fxStep(); }
    if (mode === "title") { if (g) draw($("demo")); } else if (mode === "select") draw($("vs")); else { draw($("arena")); drawLane($("lane")); guideView(); }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------- 操作 ----------------
$("btnMic").onclick = () => openMic(false);
$("btnSaved").onclick = () => openMic(true);
if (saved) { $("btnSaved").classList.remove("hide"); $("btnMic").className = ""; $("btnMic").innerHTML = "音程を合わせなおす<small>声が合わないとき（10 秒）</small>"; }
$("btnGo").onclick = () => { cmd.reset(); if (held) resume(); else pick(); };
$("btnRedo").onclick = () => { if (mic.ready) listen(null); else openMic(false); };
$("btnRecal").onclick = $("hFit").onclick = (e) => { e.currentTarget.blur(); refit(); };
$("btnKeys").onclick = $("btnToKeys").onclick = $("hKeys").onclick = (e) => { e.currentTarget.blur(); toKeys(); };
$("hGo").onclick = resume;
$("btnHow").onclick = () => { $("howEnd").append($("priv")); $("how").showModal(); }; $("how").onclose = () => document.querySelector(".wrap").append($("priv")); $("how").onclick = (e) => { if (e.target === $("how")) $("how").close(); };
$("btnAgain").onclick = () => { if (net) { practice(); netReady(true); } else if (!run) match(level, false); else if (nextT > 0) { nextT = 0; runNext(); } else runStart(); };
$("btnRun").onclick = (e) => { e.currentTarget.blur(); runStart(); };
$("btnMenu").onclick = () => (net ? practice() : pick()); $("btnQuit").onclick = () => { if (net?.lock) { netLeave(); practice(); } else pick(); };
window.addEventListener("pagehide", () => mic.close());
loadMen().then(() => { faces(); for (const b of $("chars").children) portrait(b.querySelector("canvas"), b.dataset.ch); for (const b of [...$("meRow").children, ...$("foeRow").children]) if (b.dataset.k !== "any") portrait(b.querySelector("canvas"), b.dataset.k); });
window.utaMic = mic;
window.utaGame = () => g;
window.utaFilm = (n, skip) => { window.utaStop = true; demoN = n; demoStart(); const s = () => { demoStep(); fxStep(); }; for (let i = 0; i < skip; i++) s(); window.utaNext = () => { s(); s(); draw($("demo")); }; };   // 動画を撮るとき
// 試験用: 見本の試合を早送りして、技ごとの瞬間を 1 枚に並べる
window.utaShots = () => {
  const o = document.createElement("canvas"), cv = document.createElement("canvas"), c = o.getContext("2d"), seen = {}; o.width = 2000; o.height = 440 * 5; cv.width = 1000; cv.height = 440; let n = 0; demoN = 0;
  for (let i = 0; i < 60000 && n < 20; i++) { demoStep(); fxStep(); for (const f of g.p) { const k = f.act && `${f.ch} ${f.act.k}`, m = f.act && MOVES[f.act.k]; if (k && !seen[k] && f.act.t === m.start + 2) { seen[k] = 1; draw(cv); c.drawImage(cv, (n % 4) * 500, Math.floor(n / 4) * 220 * 2, 500, 220); c.drawImage(cv, 250, 60, 500, 330, (n % 4) * 500, Math.floor(n / 4) * 440 + 220, 330, 218); n++; } } if (g.over && fx.over === 60 && !seen[`over ${stage}`]) { seen[`over ${stage}`] = 1; draw(cv); c.drawImage(cv, (n % 4) * 500, Math.floor(n / 4) * 440, 500, 220); n++; } }
  return o.toDataURL("image/jpeg", 0.88);
};
window.utaNet = () => net && { no: net.no, seat: net.seat, foe: net.foe, ready: net.ready, on: !!net.lock, lag: net.c.lag(), delay: net.lock?.delay, late: net.lock?.stall };
window.utaSnd = () => snd.state();
window.utaRun = () => run && { ...run, nextT };
window.utaState = () => ({ mode, fit: fit && [...fit.done], trouble, keys: useKeys, me, foe, done: [...done], base: cmd?.base, stage: cal?.stage, t: g?.t, hp: g?.p.map((p) => p.hp), x: g?.p.map((p) => Math.round(p.x)), winner: g?.winner, stat });
