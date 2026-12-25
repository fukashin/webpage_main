// うたって格闘（仮）: 画面と音。声の聞き取りは voice.js、試合の決まりは rules.js
import { Mic, audioCtx } from "./lib/audio.js";
import { PitchStream, Calibrator, VoiceCmd, DEFAULTS } from "./voice.js";
import { newGame, tick, Cpu, LEVELS, FPS, MOVES, KICK_STEPS, CHARS, SP_REP, SP_HOLD, FPS as TICKS } from "./rules.js";

const $ = (id) => document.getElementById(id);
const VOICE_KEY = "uta.voice.v2";
let saved = JSON.parse(localStorage.getItem(VOICE_KEY) || "null");      // 前回の音程調整
const opt = { ...DEFAULTS };
const CHAR_KEY = "uta.char.v1";
let me = CHARS[localStorage.getItem(CHAR_KEY)] ? localStorage.getItem(CHAR_KEY) : "tan", foe = "zun";
let shift = 0;                                 // 音程調整で上げ下げした数（半音）
// 雑音を消す働きは、伸ばした声まで消すことがあるので切る
const mic = new Mic({ noiseSuppression: false, echoCancellation: false, autoGainControl: false });
let stream = null, cal = null, cmd = null, useKeys = false, sound = false;
let g = null, cpu = null, mode = "title", level = "easy", pending = [], keyGuard = false;
let trace = [], now = 0, done = new Set(), stat = null;
const fx = { parts: [], texts: [], shake: 0, freeze: 0 };

function show(id) { for (const s of ["title", "calib", "play"]) $(s).classList.toggle("hide", s !== id); $("btnRecal").classList.toggle("hide", id !== "play" || useKeys); }

// ---------------- 声 ----------------
async function openMic(useSaved) {
  audioCtx();
  $("tMsg").textContent = "";
  try { await mic.open(); }
  catch { $("tMsg").textContent = "マイクが使えません。アドレス欄の左のマークからマイクを許可して、もう一度押してください。"; return; }
  useKeys = false;
  listen(useSaved ? { ...saved } : null);
}
// 声を聞き始める。base があれば（前回の音程）、すぐ練習へ。無ければ音程調整から
function listen(base) {
  stream = new PitchStream(audioCtx().sampleRate); pending = []; trace = []; now = 0;
  if (base) { cmd = new VoiceCmd(base, opt); practice(); } else { cal = new Calibrator(); cmd = null; mode = "calib"; show("calib"); stageView(); }
  let stageT = 0, stage = "";
  mic.onChunk = (ch) => {
    for (const f of stream.push(ch)) {
      now = f.t;
      let ev = [], s = null, guard = false;
      if (cmd) { ev = cmd.feed(f); s = cmd.semi; guard = cmd.guard; if (mode !== "check") pending.push(...ev); }
      else {
        cal.feed(f);
        if (cal.stage !== stage) { stage = cal.stage; stageT = f.t; stageView(); }
        if (cal.base) { cmd = new VoiceCmd(cal.base, opt); mode = "check"; shift = 0; keep(); }
        else {
          $("cBar").style.width = `${cal.progress * 100}%`;
          $("cNote").textContent = f.t - stageT > 7 && cal.progress < 0.1 ? "声が届いていないようです。マイクに近づくか、少し大きな声で" : "";
        }
      }
      trace.push({ t: f.t, s, db: f.db, ev, guard });
      while (trace.length && trace[0].t < f.t - 5) trace.shift();
    }
  };
}
const STAGES = {
  quiet: ["声を出さずに待ってください", "まわりの音を聞いています"],
  mid: ["普通の声で「あー」と言ってください", "これを真ん中とします。話すときの楽な高さで、バーがいっぱいになるまで"],
  done: ["高い声と低い声を出してみてください", "上の帯に入れば右足、下の帯に入れば左足です。上に入りにくければ真ん中を下げ、下に入りにくければ上げてください"],
};
function stageView() {
  const names = Object.keys(STAGES), n = names.indexOf(cal.stage);
  [...$("cStages").children].forEach((li, i) => { li.className = i < n ? "done" : i === n ? "on" : ""; });
  [$("cHead").textContent, $("cText").textContent] = STAGES[cal.stage];
  $("cBar").style.width = "0"; $("cNote").textContent = "";
  const end = cal.stage === "done";
  $("check").classList.toggle("hide", !end); $("cBarBox").classList.toggle("hide", end); $("tuneLane").classList.toggle("hide", !end);
}
function keep() {
  saved = cmd.base; localStorage.setItem(VOICE_KEY, JSON.stringify(saved)); 
  $("outM").textContent = shift > 0 ? `+${shift}` : `${shift}`;
}
$("check").onclick = (e) => {
  const b = e.target.closest("[data-d]"); if (!b) return;
  const d = Number(b.dataset.d); if (Math.abs(shift + d) > 12) return;
  shift += d; cmd.base.hz *= 2 ** (d / 12);
  for (const p of trace) if (p.s != null) p.s -= d;             // 出ている声の線も、いっしょに動かす
  cmd.reset(); keep();
};

const KEYS = { ArrowRight: "R", ArrowLeft: "L", KeyX: "punch", ArrowDown: "back" };
document.addEventListener("keydown", (e) => {
  if (!useKeys || mode === "title" || e.repeat) return;
  if (e.code === "KeyZ") keyGuard = true;
  const k = KEYS[e.code];
  if (k) { pending.push(k); trace.push({ t: now, s: k === "R" ? 5 : k === "L" ? -5 : 0, db: -20, ev: [k], guard: false }); }
  if (k || e.code === "KeyZ") e.preventDefault();
});
document.addEventListener("keyup", (e) => { if (e.code === "KeyZ") keyGuard = false; });

// ---------------- 音（ヘッドホンのときだけ） ----------------
function tone(f, dur, vol, type = "triangle", to = f) {
  if (!sound && !useKeys) return;                              // キーボードのときはマイクを使わないので、いつも鳴らす
  const c = audioCtx(), o = c.createOscillator(), a = c.createGain(), t = c.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(a).connect(c.destination); o.start(t); o.stop(t + dur);
}
const SCALE = [0, 2, 4, 7, 9, 12];
function soundOf(e) {
  if (e.k === "step") tone((e.who ? 165 : 262) * 2 ** ((SCALE[e.groove] + (e.foot === "R" ? 7 : 0)) / 12), 0.16, e.who ? 0.05 : 0.09);
  else if (e.k === "hit") tone(e.by === "kick" ? 220 : 160, 0.22, 0.4, "square", 50);
  else if (e.k === "blocked") tone(700, 0.1, 0.14, "square", 500);
  else if (e.k === "trip") tone(300, 0.25, 0.12, "sawtooth", 120);
  else if (e.k === "break") tone(500, 0.5, 0.2, "sawtooth", 80);
  else if (e.k === "sp") { tone(e.by === "peck" ? 900 : e.by === "quake" ? 90 : 300, 0.4, 0.25, "sawtooth", e.by === "peck" ? 1500 : e.by === "quake" ? 40 : 600); }
  else if (e.k === "kick") tone(700, 0.2, 0.1, "triangle", 250);
}

// ---------------- 試合 ----------------
function practice() {
  mode = "practice"; cpu = null; foe = me === "zun" ? "tan" : "zun"; g = newGame({ seconds: 9999, chars: [me, foe] }); pending = []; charView();
  $("over").classList.add("hide"); $("cpuName").textContent = "かかし"; $("clock").textContent = "∞";
  $("practice").classList.remove("hide"); $("chars").classList.remove("hide"); $("play").classList.add("prac"); $("levels").classList.remove("hide");
  show("play");
}
// 下に出しておく、動きの手引き。出た動きを光らせ、キックは何歩まで来たかを見せる
const cell = (k) => $("guide").querySelector(`[data-k="${k}"]`);
function guideFire(k) { const e = cell(k); e.classList.add("fire"); clearTimeout(e.off); e.off = setTimeout(() => e.classList.remove("fire"), 350); }
// キャラを選ぶ。必殺技の歌い方だけ、手引きが変わる
const SPV = {
  tan: ["ためパンチ", '<i class="g">あーーー</i><i class="s">ハッ！</i>', "長く伸ばしてから強く", "Z を長押し → X"],
  piko: ["ピコ突進", '<i class="h">高</i><i class="h">高</i><i class="h">高</i>', "高い声を続けて 3 回", "→ → →"],
  zun: ["地ひびき", '<i class="l">低</i><i class="l">低</i><i class="l">低</i>', "低い声を続けて 3 回", "← ← ←"],
};
function charView() {
  const [n, how, note, key] = SPV[me], e = cell("sp");
  e.querySelector("b").textContent = n; e.querySelector(".how").innerHTML = how; e.querySelector("small").dataset.note = note; e.querySelector("kbd").textContent = key;
  document.querySelectorAll(".hud .nm")[0].textContent = `あなた（${CHARS[me].name}）`;
  for (const b of $("chars").children) b.classList.toggle("on", b.dataset.ch === me);
}
$("chars").onclick = (e) => {
  const b = e.target.closest("[data-ch]"); if (!b) return;
  b.blur(); me = b.dataset.ch; localStorage.setItem(CHAR_KEY, me); done.delete("sp"); practice();
};
function guideView() {
  const p = g.p[0], run = Math.min(KICK_STEPS, p.run);
  $("guide").classList.toggle("keys", useKeys);
  for (const e of $("guide").children) e.classList.toggle("done", mode === "practice" && done.has(e.dataset.k));
  [...cell("kick").querySelectorAll("i")].forEach((e, i) => e.classList.toggle("lit", i < run || run === KICK_STEPS));
  cell("kick").classList.toggle("ready", run === KICK_STEPS); cell("punch").classList.toggle("wait", p.wait > 0);
  if (p.guard) guideFire("guard");
  const sp = cell("sp"), chips = [...sp.querySelectorAll("i")], held = p.held >= SP_HOLD;
  sp.classList.toggle("wait", p.sw > 0);
  sp.classList.toggle("ready", !p.sw && (CHARS[me].rep ? p.rep === SP_REP - 1 : held));
  sp.querySelector("small").textContent = p.sw > 0 ? `あと ${Math.ceil(p.sw / TICKS)} 秒` : held && !CHARS[me].rep ? "いま「ハッ！」" : sp.querySelector("small").dataset.note;
  chips.forEach((e, i) => { e.style.opacity = !CHARS[me].rep || p.sw || !p.rep || i < p.rep ? "" : ".45"; });
}
function match(lv, pickFoe = true) {
  level = lv; mode = "ready"; stat = { steps: 0, groove: 0, trips: 0, hits: 0 };
  if (pickFoe) { const others = Object.keys(CHARS).filter((k) => k !== me); foe = others[Math.floor(Math.random() * others.length)]; }
  g = newGame({ seed: (Math.random() * 2 ** 32) >>> 0, chars: [me, foe] }); cpu = new Cpu(1, lv); pending = [];
  $("over").classList.add("hide"); $("practice").classList.add("hide"); $("chars").classList.add("hide"); $("play").classList.remove("prac"); $("levels").classList.add("hide");
  $("cpuName").textContent = `${CHARS[foe].name}（${LEVELS[lv].name}）`;
  readyT = 150; scrollTo(0, 0);
}
let readyT = 0;
function step() {
  if (mode === "ready") { pending = []; if (--readyT <= 0) mode = "match"; return; }
  if (mode !== "match" && mode !== "practice") return;
  if (fx.freeze > 0) { fx.freeze--; return; }                 // 当たった瞬間の止め。入力は次のコマまで取っておく
  const me = { ev: pending, guard: useKeys ? keyGuard : !!cmd?.guard };
  pending = [];
  const out = tick(g, [me, cpu ? cpu.input(g) : { ev: [], guard: false }]);
  for (const e of out) effect(e);
  if (mode === "practice") {
    const p = g.p[0], d = g.p[1];
    if (out.some((e) => e.who === 0 && e.k === "step" && e.run >= 4)) done.add("walk");
    for (const k of ["punch", "kick", "back", "sp"]) if (out.some((e) => e.who === 0 && e.k === k)) done.add(k);
    if (p.guard) done.add("guard");
    if (d.hp < 40) d.hp = d.max;                                 // かかしは倒れない
    if (p.x > 860 && d.stun <= 0) { p.x = 320; d.x = 680; }
  } else for (const e of out) if (e.who === 0) {
    if (e.k === "step") { stat.steps++; stat.groove = Math.max(stat.groove, e.groove); }
    if (e.k === "trip") stat.trips++;
    if (e.k === "hit") stat.hits++;
  }
}
function effect(e) {
  if (e.who === 0 && (e.k === "step" || cell(e.k))) guideFire(e.k === "step" ? "walk" : e.k);
  soundOf(e);
  const x = (i) => g.p[i].x;
  if ((e.k === "kick" || e.k === "sp") && !e.who) { const p = trace.findLast((q) => q.ev.length); if (p) p.ev = [e.k]; }
  if (e.k === "sp") fx.texts.push({ x: x(e.who), y: 96, s: CHARS[g.p[e.who].ch].spName, c: "#ffe15c", life: 55, size: 30 });
  const heavy = e.by && e.by !== "punch";
  if (e.k === "hit") {
    const t = 1 - e.who;
    fx.shake = heavy ? 16 : 8; fx.freeze = heavy ? 7 : 4;
    for (let i = 0; i < 18; i++) fx.parts.push({ x: x(t), y: 200, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 9, life: 30, c: LOOK[g.p[e.who].ch].body });
    fx.texts.push({ x: x(t), y: 130, s: `${e.dmg}`, c: "#fff", life: 45, size: 40 });
  }
  const word = { trip: "よろけた", break: "息切れ！", blocked: "ガード" }[e.k];
  if (word) fx.texts.push({ x: x(e.k === "blocked" ? 1 - e.who : e.who), y: 120, s: word, c: e.k === "blocked" ? "#9fe6ff" : "#ff9a9a", life: 45, size: 24 });
  if (e.k === "over") finish();
}
function finish() {
  mode = "over";
  $("ovTitle").textContent = g.winner === 0 ? "勝ち" : g.winner === 1 ? "負け" : "引き分け";
  $("ovText").textContent = `${stat.steps} 歩・当てた技 ${stat.hits}・最高ののり ${stat.groove}・よろけ ${stat.trips} 回`;
  setTimeout(() => { if (mode === "over") $("over").classList.remove("hide"); }, 700);
}

// ---------------- 絵 ----------------
const cv = $("arena"); let c = cv.getContext("2d");
const FLOOR = 300;
// 見た目。どれも音符: タン = 四分音符（はちまき）、ピコ = 旗が 2 つの細かい音符（くちばし）、ズン = 棒の無い全音符（ねむそうな目）
const LOOK = {
  tan: { body: "#ffd34d", dark: "#b98a16", size: 1 },
  piko: { body: "#ff8fb8", dark: "#b5466f", size: 0.86 },
  zun: { body: "#6fd6a8", dark: "#2b8a63", size: 1.18 },
};
function portrait(b) {
  const back = c, cvs = b.querySelector("canvas"); c = cvs.getContext("2d");
  c.setTransform(0.6, 0, 0, 0.6, 0, 0); c.translate(-520 + 94, -FLOOR + 188);
  drawFighter({ x: 520, dir: 1, ch: b.dataset.ch, act: null, stun: 0, slideT: 0, guard: false, foot: "R", wait: 0, held: 0 }); c = back;
}
// 地ひびき: 床を走る波
function quakeWave(f) {
  if (f.act?.k !== "quake" || f.act.t < MOVES.quake.start) return;
  const n = f.act.t - MOVES.quake.start; if (n > 16) return;
  for (let i = 0; i < 12; i++) { const h = Math.max(0, 1 - Math.abs(i - n * 1.1) / 4) * 70; c.fillStyle = "#6fd6a8"; c.fillRect(f.x + f.dir * (50 + i * 34) - 13, FLOOR - h, 26, h + 8); }
}
function drawFighter(f) {
  const { body, dark, size } = LOOK[f.ch], k = f.act?.k;
  const swing = f.slideT > 0 && f.foot ? Math.sin((f.slideT / 9) * Math.PI) : 0;
  const m = f.act && MOVES[k], atk = m && k !== "back" && f.act.t < m.start + m.active + 4 ? Math.min(1, f.act.t / m.start) : 0;
  const kick = k === "kick" ? atk : 0, peck = k === "peck" ? atk : 0, charge = k === "charge" ? atk : 0, fist = k === "punch" || k === "charge" ? atk : 0;
  const hop = k === "back" ? Math.sin(Math.min(1, f.act.t / 14) * Math.PI) * 50 : k === "quake" ? Math.sin(Math.min(1, f.act.t / MOVES.quake.start) * Math.PI) * 60 : peck * 14;
  const lean = f.stun > 0 ? -0.28 : kick ? -0.3 * kick : peck ? 0.55 * peck : fist ? 0.18 : 0;
  const ready = f.ch === "tan" && f.held >= SP_HOLD && !f.sw && f.guard;
  c.save();
  c.fillStyle = "#0005"; c.beginPath(); c.ellipse(f.x, FLOOR + 6, 42, 8, 0, 0, 7); c.fill();
  c.translate(f.x, FLOOR - hop); c.scale(f.dir * size, size); c.rotate(lean);
  c.lineCap = "round";
  // 足: 右足は高い声の色、左足は低い声の色。動いた足が前に出る
  const leg = (foot, col) => { const front = (f.foot ?? "R") === foot, a = front ? 20 + swing * 16 : -18; c.strokeStyle = col; c.lineWidth = 13; c.beginPath(); c.moveTo(0, -48); c.lineTo(a * 0.6, -24 - (front ? swing * 14 : 0)); c.lineTo(a, front ? -swing * 16 : 0); c.stroke(); };
  const LEG = { R: "#ffb84d", L: "#5fd3ff" }, fr = f.foot ?? "R", bk = fr === "R" ? "L" : "R";
  if (kick) {                                                  // ぐんと伸びる足（届く長さは、決まりの reach に合わせてある）
    const kf = f.act.foot ?? "R", ex = 20 + (kick * 185) / size;
    leg(kf === "R" ? "L" : "R", LEG[kf === "R" ? "L" : "R"]);
    c.save(); c.rotate(-lean); c.strokeStyle = LEG[kf]; c.lineWidth = 17; c.beginPath(); c.moveTo(0, -50); c.lineTo(ex, -50 - kick * 34); c.stroke();
    c.fillStyle = LEG[kf]; c.beginPath(); c.arc(ex, -50 - kick * 34, 19, 0, 7); c.fill(); c.restore();
  } else { leg(bk, LEG[bk]); leg(fr, LEG[fr]); }
  // 体は音符
  c.strokeStyle = dark; c.lineWidth = 9;
  const stem = (d) => { c.beginPath(); d(); c.stroke(); };
  if (f.ch === "tan") stem(() => { c.moveTo(-30, -80); c.lineTo(-30, -168); });
  if (f.ch === "piko") { stem(() => { c.moveTo(-30, -80); c.lineTo(-30, -172); c.quadraticCurveTo(-54, -156, -60, -130); }); stem(() => { c.moveTo(-30, -146); c.quadraticCurveTo(-52, -132, -57, -110); }); }
  c.fillStyle = f.stun > 0 && g.t % 6 < 3 ? "#fff" : body; c.beginPath(); c.ellipse(0, -80, 40, 34, -0.25, 0, 7); c.fill();
  const sing = (f.slideT > 0 || atk || f.guard) && f.stun <= 0;
  c.fillStyle = "#1a1424";
  if (f.ch === "zun") {                                        // 全音符の穴と、ねむそうな目
    c.fillStyle = dark; c.beginPath(); c.ellipse(-14, -74, 11, 17, 0.5, 0, 7); c.fill();
    c.fillStyle = "#1a1424"; c.fillRect(5, -92, 12, 5); c.fillRect(22, -92, 12, 5); c.beginPath(); c.arc(11, -86, 4.5, 0, 7); c.arc(28, -86, 4.5, 0, 7); c.fill();
  } else { c.beginPath(); c.arc(10, -88, 5, 0, 7); c.arc(27, -88, 5, 0, 7); c.fill(); }
  if (f.ch === "tan") { c.strokeStyle = "#e8384f"; c.lineWidth = 8; stem(() => { c.moveTo(-29, -98); c.quadraticCurveTo(6, -112, 32, -103); }); c.lineWidth = 6; stem(() => { c.moveTo(-31, -97); c.lineTo(-52, -86 + swing * 8); }); }
  if (f.ch === "piko") { c.fillStyle = "#ffb84d"; c.beginPath(); c.moveTo(30, -80); c.lineTo(56 + peck * 20, -72 - (sing ? 5 : 0)); c.lineTo(30, -66); c.fill(); if (sing) { c.beginPath(); c.moveTo(30, -68); c.lineTo(48, -58); c.lineTo(28, -58); c.fill(); } }
  else { c.beginPath(); c.ellipse(19, -68, sing ? 8 : 6, sing ? 9 : 2, 0, 0, 7); c.fill(); }
  // 手
  c.strokeStyle = dark; c.lineWidth = 12; c.beginPath(); c.moveTo(6, -60);
  let hx = 40, hy = -54;
  if (f.guard) { hx = 48; hy = -96; } else if (fist) { hx = 40 + (charge ? 78 : 55) * fist; hy = -78; } else if (peck) { hx = -44; hy = -92; }
  c.lineTo(hx, hy); c.stroke();
  const r = charge ? 18 + charge * 16 : fist ? 18 : ready ? 20 + Math.sin(g.t / 3) * 4 : 12;
  c.fillStyle = ready || charge ? "#ff6a6a" : f.wait > 0 && !fist ? "#77738f" : body; c.beginPath(); c.arc(hx, hy, r, 0, 7); c.fill();
  if (f.wait > 0 && !atk) { c.strokeStyle = body; c.lineWidth = 4; c.beginPath(); c.arc(hx, hy, 18, -1.57, -1.57 + (1 - f.wait / CHARS[f.ch].wait) * 6.28); c.stroke(); }   // 次のパンチまで
  if (f.guard) { c.strokeStyle = "#9fe6ff"; c.lineWidth = 6; c.beginPath(); c.arc(0, -80, 72, -1.1, 1.1); c.stroke(); }
  c.restore();
}
function draw() {
  c.setTransform(1, 0, 0, 1, (Math.random() - 0.5) * fx.shake, 0); fx.shake *= 0.85;
  c.fillStyle = "#262247"; c.fillRect(-20, 0, 1040, 360);
  // 背景は五線
  c.strokeStyle = "#ffffff14"; c.lineWidth = 2;
  for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(-20, 90 + i * 26); c.lineTo(1020, 90 + i * 26); c.stroke(); }
  c.fillStyle = "#39335f"; c.fillRect(-20, FLOOR, 1040, 60);
  quakeWave(g.p[1]); quakeWave(g.p[0]); drawFighter(g.p[1]); drawFighter(g.p[0]);
  for (const p of fx.parts) { c.fillStyle = p.c; c.fillRect(p.x, p.y, 7, 7); p.x += p.vx; p.y += p.vy; p.vy += 0.5; p.life--; }
  fx.parts = fx.parts.filter((p) => p.life > 0);
  c.textAlign = "center";
  for (const t of fx.texts) { c.font = `900 ${t.size}px sans-serif`; c.fillStyle = t.c; c.globalAlpha = Math.min(1, t.life / 15); c.fillText(t.s, t.x, t.y); t.y -= 0.7; t.life--; }
  c.globalAlpha = 1; fx.texts = fx.texts.filter((t) => t.life > 0);
  if (mode === "ready") { c.font = "900 64px sans-serif"; c.fillStyle = "#fff"; c.fillText(readyT > 45 ? "よーい" : "うたって！", 500, 170); }
  else {                                                         // キックまでの歩数
    const run = Math.min(KICK_STEPS, g.p[0].run), full = run === KICK_STEPS;
    c.textAlign = "left"; c.font = "900 22px sans-serif"; c.fillStyle = full ? "#ffe15c" : "#ffffff88"; c.fillText(full ? "いま「ハッ！」でキック" : "キックまで", 20, 40);
    if (!full) for (let i = 0; i < KICK_STEPS; i++) { c.fillStyle = i < run ? "#ffe15c" : "#ffffff30"; c.beginPath(); c.arc(148 + i * 26, 33, 9, 0, 7); c.fill(); }
  }
  g.p.forEach((f, i) => { $(`hp${i}`).style.width = `${(f.hp / f.max) * 100}%`; $(`hp${i}`).parentElement.classList.toggle("low", f.hp < f.max * 0.3); $(`br${i}`).style.width = `${f.breath}%`; });
  if (cpu) $("clock").textContent = Math.max(0, Math.ceil((g.limit - g.t) / FPS));
}
// 声の帯: 上が高い声（右足）、下が低い声（左足）。右はしが今
const EVN = { R: "右足", L: "左足", punch: "パンチ", kick: "キック", back: "うしろ", sp: "必殺技" };
function drawLane(cvs) {
  const l = cvs.getContext("2d"), H = cvs.height, v = cmd?.base ?? { hi: 2, lo: 2 }, X = 940;
  const y = (s) => H / 2 - Math.max(-12, Math.min(12, s)) * (H / 26);
  l.clearRect(0, 0, 1000, H);
  l.fillStyle = "#ffb84d2b"; l.fillRect(0, 0, X, y(v.hi)); l.fillStyle = "#5fd3ff2b"; l.fillRect(0, y(-v.lo), X, H - y(-v.lo));
  l.fillStyle = "#ffffff40"; l.fillRect(0, y(0) - 1, X, 2);
  l.font = "bold 14px sans-serif"; l.textAlign = "left";
  l.fillStyle = "#ffb84d"; l.fillText("高い声 → 右足", 10, 20); l.fillStyle = "#5fd3ff"; l.fillText("低い声 → 左足", 10, H - 10);
  l.fillStyle = "#fffc"; l.fillText("真ん中", 10, y(0) - 5);
  const px = (t) => X - (now - t) * 235;
  l.textAlign = "center"; l.font = "bold 15px sans-serif";
  for (const p of trace) if (p.s != null) { l.fillStyle = p.guard ? "#9fe6ff" : p.s >= v.hi ? "#ffb84d" : p.s <= -v.lo ? "#5fd3ff" : "#fff"; l.fillRect(px(p.t) - 2, y(p.s) - 3, 5, 7); }
  for (const p of trace) for (const e of p.ev) { l.fillStyle = "#fff"; l.fillText(mode === "check" && e === "punch" ? "強い声" : EVN[e], px(p.t), e === "L" || e === "back" ? H - 28 : 38); }
  // 声の大きさ。線を越えるとパンチ
  if (cmd) {
    const lo = cmd.base.db - 25, hi = Math.max(cmd.punchDb + 8, -6), my = (d) => H - 6 - Math.max(0, Math.min(1, (d - lo) / (hi - lo))) * (H - 12);
    const d = trace.at(-1)?.db ?? lo;
    l.fillStyle = "#0006"; l.fillRect(960, 6, 24, H - 12);
    l.fillStyle = d >= cmd.punchDb ? "#ff6a6a" : "#7be38a"; l.fillRect(960, my(d), 24, H - 6 - my(d));
    l.fillStyle = "#fff"; l.fillRect(954, my(cmd.punchDb) - 1, 36, 3);
  }
}
let last = performance.now(), acc = 0;
function loop(t) {
  const dt = Math.min(100, t - last); last = t;
  if (mode === "calib") { /* 声を聞いている間は、バーだけ */ }
  else if (mode === "check") drawLane($("tuneLane"));
  else if (g && mode !== "title") {
    if (useKeys) { now += dt / 1000; trace = trace.filter((p) => p.t > now - 5); }
    acc += dt;
    while (acc >= 1000 / FPS) { acc -= 1000 / FPS; step(); }
    draw(); drawLane($("lane")); guideView();
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------- 操作 ----------------
$("btnMic").onclick = () => openMic(false);
$("btnSaved").onclick = () => openMic(true);
if (saved) { $("btnSaved").classList.remove("hide"); $("btnMic").className = ""; $("btnMic").textContent = "音程調整をやり直す"; }
$("btnGo").onclick = () => { cmd.reset(); practice(); };
$("btnRedo").onclick = $("btnRecal").onclick = () => listen(null);
$("btnKeys").onclick = () => { audioCtx(); useKeys = true; cmd = null; mic.onChunk = null; now = 0; trace = []; practice(); };
$("phones").onchange = (e) => { sound = e.target.checked; };
sound = $("phones").checked;
$("levels").onclick = (e) => { const b = e.target.closest("[data-lv]"); if (b) { b.blur(); match(b.dataset.lv); } };
$("btnAgain").onclick = () => match(level, false);
$("btnMenu").onclick = practice;
window.addEventListener("pagehide", () => mic.close());
for (const b of $("chars").children) portrait(b);
window.utaState = () => ({ mode, me, foe, done: [...done], base: cmd?.base, stage: cal?.stage, t: g?.t, hp: g?.p.map((p) => p.hp), x: g?.p.map((p) => Math.round(p.x)), winner: g?.winner, stat });
