// 画面と入力（うすい層）。決まりは ../rules/action-rules.mjs にあり、ここは「描く」「ボタンを読む」「サーバーと話す」だけ。
//   人の番 … このブラウザで step を回し、「seed と入力の並び」をサーバーに送る（サーバーが走らせ直して確かめる）
//   AI の番 … サーバーから届いた「seed と入力の並び」を、同じ決まりで再生する
// サーバーにつながらないときは、1人用（人だけ）で遊べる。
// 見る用（?watch=1）… 配信の枠に入れる表示。操作は無く、ゲームの画面・地図・成績だけを枠いっぱいに出す（index.html の html.watch）。

import { BTN, U, PW, PH, C, createState, step, hashState, moverRect, trapRect } from "./rules/action-rules.js";
import { createObserver, course, goalSeen } from "./rules/report.js";
import { scoresOnClear } from "./rules/score.js";

const $ = (id) => document.getElementById(id);
// 見る用: ?watch=1（?watch=0 は、ふつうの表示）
const WATCH = (() => {
  const v = new URLSearchParams(location.search).get("watch");
  return v != null && v !== "0";
})();
if (WATCH) document.documentElement.classList.add("watch");
const cv = $("cv");
const g = cv.getContext("2d");
const VW = 640;
const HUD = 40;
const sec = (ticks) => (ticks / 60).toFixed(1);

const stages = await (await fetch("./rules/stages.json")).json();

// ---- 部屋の様子（サーバーから届く。つながらないときは自分で持つ） ----
const blank = () => ({ tries: 0, deaths: 0, clear: null, best: 0 });
let online = false;
let ws = null;
let room = { stage: 0, stages: stages.length, mode: "human", phase: "wait", turn: "human", seed: (Date.now() & 0xffffff) | 1, known: [], stats: stages.map(() => ({ human: blank(), ai: blank() })), text: { human: "", ai: "" }, ai: null };
const localKnown = stages.map(() => []);
const localArmed = stages.map(() => []); // 1人用のとき: 「あとから出るトゲ」のうち、もう通った物

// ---- いま画面で動いている挑戦 ----
// sim = { who:'human'|'ai', stageIdx, seed, state, inputs, last, started, over, rep（再生する入力）, k, obs }
let sim = null;
let pendingAi = null; // 声を待ってから始める AI の走り
let parts = []; // やられたときの飛びちり（見た目だけ）
let shake = 0;
let frame = 0;

function arm(who, stageIdx, seed, rep, armed, limit, partial) {
  const stage = stages[stageIdx];
  // limit … AI の走りで、いま届いている分の終わりの tick。partial … そこで立ち止まって考えている（続きがあとで届く）
  sim = { who, stageIdx, seed, state: createState(stage, seed, { armed: armed || [] }), inputs: [], last: 0, started: who === "ai", over: 0, rep: rep || null, k: 0, cur: 0, obs: createObserver(stage), sent: false, limit: limit == null ? 1e9 : limit, partial: !!partial };
  pauseInfo = null;
}

function armHumanIfMyTurn() {
  if (WATCH) return; // 見る用では、人の走りは始めない
  if (room.phase === "wait" && room.turn === "human") {
    if (sim && sim.who === "human" && sim.stageIdx === room.stage && sim.seed === room.seed && !sim.sent) return; // そのまま続ける
    arm("human", room.stage, room.seed, null, room.armed || []);
  } else if (sim && sim.who === "human" && !sim.over) sim = null;
}

// ---- 入力（キーボードとタッチ） ----
const KEY = { ArrowLeft: BTN.L, KeyA: BTN.L, ArrowRight: BTN.R, KeyD: BTN.R, Space: BTN.J, ArrowUp: BTN.J, KeyW: BTN.J, KeyZ: BTN.J, ShiftLeft: BTN.D, ShiftRight: BTN.D, KeyX: BTN.D, KeyR: BTN.Q };
let keyBits = 0;
let padBits = 0;
addEventListener("keydown", (e) => {
  if (WATCH || e.target.tagName === "INPUT") return; // 見る用は、操作を受け付けない
  if (e.code === "Enter") return void (room.phase === "preview" ? skipPreview() : nextStage());
  const b = KEY[e.code];
  if (b) {
    keyBits |= b;
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => {
  const b = KEY[e.code];
  if (b) keyBits &= ~b;
});
addEventListener("blur", () => (keyBits = padBits = 0));
for (const btn of document.querySelectorAll("#pad button")) {
  const b = Number(btn.dataset.b);
  const down = (e) => {
    e.preventDefault();
    padBits |= b;
    btn.classList.add("on");
    try {
      btn.setPointerCapture(e.pointerId); // 指がボタンの外にすべっても、離すまで押したままにする
    } catch {}
  };
  const up = (e) => {
    e.preventDefault();
    padBits &= ~b;
    btn.classList.remove("on");
  };
  btn.addEventListener("pointerdown", down);
  btn.addEventListener("pointerup", up);
  btn.addEventListener("pointercancel", up);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}

// ---- 1 tick ----
function tick() {
  frame++;
  if (pendingAi && performance.now() >= pendingAi.at) {
    const m = pendingAi.m;
    arm("ai", m.stage, m.seed, m.inputs, m.armed, m.ticks, m.partial);
    // 途中から見はじめたときは、そこまで早送りする（同じ決まりなので、同じ所に追いつく）
    for (let n = m.skip || 0; n > 0 && sim.state.status === 0 && sim.state.tick < sim.limit; n--) stepAi();
    sim.t0 = performance.now() - (sim.state.tick * 1000) / 60; // tick 0 にあたる時刻（おくれたときに、時計に合わせて追いつくため）
    pendingAi = null;
  }
  if (!sim) return;
  const s = sim.state;
  if (sim.over) {
    sim.over++;
    // 時間切れは、理由の字を読めるように、少し長く見せてからやり直す
    if (sim.who === "human" && !sim.sent && sim.over > (s.status === 2 ? 50 : s.cause === "time" ? 90 : 26)) finishHuman();
    return;
  }
  let inp;
  if (sim.who === "ai") {
    if (s.tick >= sim.limit) return; // 届いている分を走り終えた（立ち止まって考えている・続きを待っている）
    inp = aiInput();
  } else {
    inp = keyBits | padBits;
    if (!sim.started) {
      if (!inp) return;
      sim.started = true;
      send({ t: "began" });
    }
    if (inp !== sim.last) {
      sim.inputs.push(s.tick, inp);
      sim.last = inp;
    }
  }
  const ev = step(s, inp);
  sim.obs.see(s, ev);
  for (const e of ev) {
    if (e.e === "die") {
      sim.over = 1;
      shake = 10;
      const col = sim.who === "ai" ? "#ff9a5c" : "#4fc3c8";
      for (let i = 0; i < 14; i++) parts.push({ x: e.x, y: Math.min(e.y, s.stage.h) - 10, vx: (Math.random() - 0.5) * 7, vy: -Math.random() * 6 - 1, life: 40, col });
    } else if (e.e === "goal") {
      sim.over = 1;
      for (let i = 0; i < 24; i++) parts.push({ x: s.gx / U, y: s.stage.base - 30, vx: (Math.random() - 0.5) * 8, vy: -Math.random() * 7 - 2, life: 60, col: ["#ffe066", "#7bd88f", "#ff9a5c", "#4fc3c8"][i % 4] });
    }
  }
}

function aiInput() {
  const s = sim.state;
  while (sim.k < sim.rep.length && sim.rep[sim.k] <= s.tick) {
    sim.cur = sim.rep[sim.k + 1];
    sim.k += 2;
  }
  return sim.cur;
}
function stepAi() {
  const ev = step(sim.state, aiInput());
  sim.obs.see(sim.state, ev);
}

function finishHuman() {
  const s = sim.state;
  sim.sent = true;
  if (online) return send({ t: "run", stage: sim.stageIdx, seed: sim.seed, inputs: sim.inputs, ticks: s.tick, hash: hashState(s) });
  // 1人用: 自分で数える
  const known = localKnown[sim.stageIdx];
  const knownBefore = known.slice();
  for (const i of sim.obs.trig) if (!known.includes(i)) known.push(i);
  for (const i of sim.obs.armed) if (!localArmed[sim.stageIdx].includes(i)) localArmed[sim.stageIdx].push(i);
  room.armed = localArmed[sim.stageIdx];
  const res = sim.obs.result(s, known, { knownBefore });
  const r = room.stats[sim.stageIdx].human;
  r.tries++;
  if (res.best > r.best) r.best = res.best;
  if (res.res === "clear") {
    r.clear = s.tick;
    sendScores(sim.stageIdx);
  } else {
    r.deaths++;
    localDeaths[sim.stageIdx].push({ w: "h", x: res.x });
  }
  room.deaths = localDeaths[sim.stageIdx];
  room.text.human = res.text;
  room.known = known;
  room.seed = (Math.imul(room.seed, 1103515245) + 12345) & 0x7fffffff;
  room.phase = r.clear != null ? "done" : "wait";
  room.turn = r.clear != null ? null : "human";
  armHumanIfMyTurn();
  showRoom();
}

// ---- スコア（記録の順位）を送る所は、ここ1つ ----
// 送るのは 1人用（サーバーなし = サイトに置いた形）で、人がステージをクリアした時だけ。板と値は ../rules/score.mjs が決める。
// window.civildotCount は、サイトの共通の1行（c.js）が用意する。入っていなければ何も起きない。失敗しても、ゲームは止めない。
function sendScores(stageIdx) {
  for (const [board, value] of scoresOnClear(room.stats.map((x) => x.human), stageIdx)) {
    try {
      window.civildotCount && window.civildotCount.score(board, value);
    } catch {}
  }
}

// ---- サーバーと話す ----
function send(o) {
  if (online && ws.readyState === 1) ws.send(JSON.stringify(o));
}
function connect() {
  try {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws${WATCH ? "?watch=1" : ""}`);
  } catch {
    return goOffline();
  }
  clearTimeout(giveUp);
  giveUp = setTimeout(() => online || goOffline(), 2000);
  ws.onopen = () => {
    online = true;
    clearTimeout(giveUp);
    $("net").textContent = "サーバーにつながっています";
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "room") {
      room = m;
      // 残り時間は、届いた時から自分の時計で数える
      const nowT = performance.now();
      clock.preview = m.preview ? { t0: nowT - (m.preview.ms - m.preview.left), ms: m.preview.ms } : null;
      clock.plan = m.plan_left != null ? nowT + m.plan_left : null;
      clock.pause = m.pause_left != null ? nowT + m.pause_left : null;
      armHumanIfMyTurn();
      if (room.phase !== "ai_run" && room.phase !== "ai_pause" && sim && sim.who === "ai" && !sim.over) sim.over = 1; // 再生がおくれていたら、そこで止める
      if (room.phase !== "ai_pause") pauseInfo = null;
      if (room.phase !== "ai_run" && room.phase !== "ai_pause") pendingAi = null; // 始まる前に取りやめになった AI の走りは、再生しない
      showRoom();
    } else if (m.t === "airun") {
      pendingAi = { m, at: performance.now() + (m.delay || 0) };
      if (m.line && m.when !== "after") bubble(m.line);
      runBody = m.body || null;
      runNotes = m.notes || [];
      $("plan").textContent = m.body ? `${m.demo ? "ためし" : "ドットちゃんの指示"}: 速い体 ${bodyWord(m.body)}` : "ドットちゃんの作戦: " + m.plan.map(planWord).join(" → ");
    } else if (m.t === "aicont") {
      // 立ち止まったあとの続き（または「止まれ」で切り直した走り）。入力の並びは、前の分の続き
      if (sim && sim.who === "ai" && sim.seed === m.seed && !sim.over) {
        // 止まって待っていたなら、時計をいまに合わせ直す（考えていた間、ゲームの中の時間は止まっていた）
        if (sim.partial) sim.t0 = performance.now() - (sim.limit * 1000) / 60;
        sim.rep = m.inputs;
        sim.k = 0;
        sim.cur = 0;
        sim.limit = m.ticks;
        sim.partial = m.partial;
        runNotes = runNotes.concat(m.notes || []);
        if (m.body) {
          runBody = m.body;
          $("plan").textContent = "ドットちゃんの指示: 速い体 " + bodyWord(m.body);
        }
        pauseInfo = null;
      }
    } else if (m.t === "aipause") pauseInfo = m;
    else if (m.t === "bubble") bubble(m.text);
    else if (m.t === "reject") $("net").textContent = "記録が通らなかった: " + m.why;
  };
  ws.onclose = () => goOffline();
}
let offline = false;
let retryTimer = 0;
let giveUp = 0;
function goOffline() {
  if (WATCH) {
    // 見る用は 1人用に切りかえない: つながるまで、2 秒おきにつなぎ直す（サーバーを起動し直しても、枠の中は勝手に戻る）
    online = false;
    pendingAi = null;
    sim = null;
    clearTimeout(giveUp);
    if (ws) {
      ws.onclose = ws.onmessage = ws.onopen = null;
      try {
        ws.close();
      } catch {}
    }
    ws = null;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, 2000);
    return;
  }
  if (offline) return;
  offline = true;
  const was = online;
  online = false;
  ws = null;
  $("net").textContent = was ? "サーバーが切れました（1人用で続けます）" : "1人用";
  document.documentElement.classList.add("solo"); // AI がいないと使えない物（遊び方・作戦タイム・AI の札・話しかける欄）をしまう（index.html の html.solo）
  room.mode = "human";
  room.ai = null;
  if (room.stats[room.stage].human.clear == null) {
    room.phase = "wait";
    room.turn = "human";
  }
  pendingAi = null;
  if (sim && sim.who === "ai") sim = null;
  armHumanIfMyTurn();
  showRoom();
}
function planWord(s) {
  if (s.do === "walk") return `歩く→${s.to}`;
  if (s.do === "jump") return `ジャンプ${s.power}${s.at != null ? "@" + s.at : ""}`;
  if (s.do === "dash") return `ダッシュ${s.at != null ? "@" + s.at : ""}`;
  if (s.do === "wait") return `待つ${s.ticks}`;
  return s.what === "platform_near" ? "床を待つ" : s.what === "x" ? `x≧${s.x} を待つ` : `高さ≧${s.h} を待つ`;
}
const STYLE_WORD = { careful: "慎重", normal: "ふつう", bold: "強気" };
function bodyWord(b) {
  const tw = (b.tweaks || []).map((t) => `${t.ob}番は${t.walk ? "歩く" : [t.jump === "big" ? "大ジャンプ" : t.jump === "mid" ? "中ジャンプ" : t.jump === "small" ? "小ジャンプ" : "", t.at != null ? "x=" + t.at + " で" : t.when === "early" ? "早め" : t.when === "late" ? "おそめ" : "", t.dash === true ? "ダッシュ" : t.dash === false ? "ダッシュなし" : ""].filter(Boolean).join("・")}`);
  return `第${b.gen}世代・${STYLE_WORD[b.style] || b.style}` + (tw.length ? "　上書き: " + tw.join(" / ") : "");
}
let runBody = null; // いま再生している走りが「速い体」なら、その指示
const clock = { preview: null, plan: null, pause: null }; // 下見・作戦タイム・立ち止まって考える所の、時間の目安
const localDeaths = stages.map(() => []); // 1人用のとき: やられた場所
function skipPreview() {
  if (online) return send({ t: "skip" });
  clock.preview = null;
  room.phase = room.stats[room.stage].human.clear != null ? "done" : "wait";
  room.turn = room.phase === "wait" ? "human" : null;
  armHumanIfMyTurn();
}
let pauseInfo = null; // 立ち止まって考えている所（目の前の物と、選べる行動）
let runNotes = []; // 走りの途中の知らせ（まもなく大ジャンプ / 穴を越えた）。AI に送っている物と同じ
let bubbleTimer = 0;
function bubble(text) {
  if (WATCH) return; // 見る用では出さない（配信の字幕と二重になるので）
  const b = $("bubble");
  b.textContent = text;
  b.classList.add("on");
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => b.classList.remove("on"), 4000);
}

// ---- 上のボタンと、結果の表 ----
stages.forEach((s, i) => $("selStage").add(new Option(`${i + 1}. ${s.name}`, i)));
$("selStage").onchange = (e) => {
  const i = Number(e.target.value);
  if (online) send({ t: "stage", i });
  else localStage(i);
  e.target.blur();
};
$("selMode").onchange = (e) => {
  if (online) send({ t: "mode", mode: e.target.value });
  else e.target.value = "human";
  e.target.blur();
};
$("btnNext").onclick = (e) => (nextStage(), e.target.blur());
$("btnReset").onclick = (e) => {
  if (online) send({ t: "reset" });
  else {
    room.stats = stages.map(() => ({ human: blank(), ai: blank() }));
    localKnown.forEach((k) => (k.length = 0));
    localArmed.forEach((k) => (k.length = 0));
    localDeaths.forEach((k) => (k.length = 0));
    localStage(0);
  }
  e.target.blur();
};
$("selPlan").onchange = (e) => {
  if (online) send({ t: "plantime", s: Number(e.target.value) });
  e.target.blur();
};
$("btnBodyRun").onclick = (e) => (send({ t: "bodyrun", gen: Number($("selGen").value) }), e.target.blur());
$("btnTrain").onclick = (e) => (send({ t: "train", n: 5 }), e.target.blur());
$("btnBodyReset").onclick = (e) => (send({ t: "bodyreset" }), e.target.blur());
$("selGen").onchange = (e) => e.target.blur();

/** 学習の様子: 世代ごとの「進めた距離」の棒と、数字。 */
function showLearn() {
  const b = room.body;
  $("learn").style.display = online ? "" : "none";
  const c = $("learnCv");
  const k = c.getContext("2d");
  k.clearRect(0, 0, c.width, c.height);
  if (!b || b.gen < 0) {
    $("learnInfo").innerHTML = "<small>まだ練習していません（AI の番が来ると、第0世代＝でたらめな体から始まります）</small>";
    $("selGen").innerHTML = "";
    return;
  }
  const stage = stages[Math.min(room.stage, stages.length - 1)];
  const best = Math.max(...b.hist.map((h) => h[0]));
  const firstClear = b.hist.findIndex((h) => h[1]);
  $("learnInfo").innerHTML = `<small>世代</small> ${b.gen}　<small>練習で走った回数</small> ${b.tries}　<small>いちばん遠く</small> x=${best}<small> / ゴール ${stage.goal}</small>　` + (firstClear >= 0 ? `<small>はじめてゴールできたのは第${firstClear}世代</small>` : "<small>まだゴールできていません</small>") + (b.done ? "　<small>（もう十分に上達）</small>" : "");
  const n = b.hist.length;
  const w = Math.max(3, Math.min(24, Math.floor((c.width - 8) / n) - 2));
  b.hist.forEach((h, i) => {
    const hh = Math.max(2, Math.round((Math.min(h[0], stage.goal) / stage.goal) * (c.height - 8)));
    k.fillStyle = h[1] ? "#7bd88f" : i === n - 1 ? "#ff9a5c" : "#8a6a52";
    k.fillRect(4 + i * (w + 2), c.height - 4 - hh, w, hh);
  });
  const sel = $("selGen");
  const key = n + ":" + b.tries;
  if (sel.dataset.k !== key) {
    sel.dataset.k = key;
    const keep = sel.options.length === n ? sel.value : "";
    sel.innerHTML = "";
    for (let i = 0; i < n; i++) sel.add(new Option(`第${i}世代（x=${b.hist[i][0]}${b.hist[i][1] ? "・ゴール" : ""}）`, i));
    sel.value = keep !== "" && Number(keep) < n - 1 ? keep : n - 1;
  }
}

$("chat").onsubmit = (e) => {
  e.preventDefault();
  const t = $("chatText").value.trim();
  if (t) send({ t: "chat", text: t });
  $("chatText").value = "";
  $("chatText").blur();
};
function nextStage() {
  if (online) send({ t: "next" });
  else localStage((room.stage + 1) % stages.length);
}
function localStage(i) {
  room.stage = i;
  room.known = localKnown[i];
  room.armed = localArmed[i];
  room.text = { human: "", ai: "" };
  room.deaths = localDeaths[i];
  sim = null;
  // 1人用でも、ステージの始まりに下見をする（Enter でとばせる）
  const ms = Math.max(3000, Math.min(6000, Math.round(stages[i].w / 40) * 100));
  room.phase = "preview";
  room.turn = null;
  clock.preview = { t0: performance.now(), ms };
  setTimeout(() => room.phase === "preview" && room.stage === i && skipPreview(), ms);
  showRoom();
}

function showRoom() {
  $("selStage").value = Math.min(room.stage, stages.length - 1);
  $("selMode").value = room.mode;
  if (room.planMs) $("selPlan").value = String(Math.round(room.planMs / 1000));
  const st = room.stats[Math.min(room.stage, stages.length - 1)];
  const nums = (r) => `<small>失敗</small>${r.deaths}　<small>進んだ x</small>${r.best}　<small>クリア</small>${r.clear == null ? "—" : sec(r.clear) + "秒"}`;
  $("numYou").innerHTML = nums(st.human);
  $("numAi").innerHTML = room.ai ? nums(st.ai) : `<small>${online ? "まだつないでいません" : "サーバーがないので、いません"}</small>`;
  $("aiName").textContent = (room.ai ? room.ai.name : "ドットちゃん") + "（AI）";
  $("lastYou").textContent = room.text.human || "";
  $("lastAi").textContent = room.text.ai || "";
  // 見る用: 遊び方に合わせて、出す札をしぼる（AI だけ → AI の札だけ）
  if (WATCH) {
    $("cardYou").style.display = room.mode === "ai" ? "none" : "";
    $("cardAi").style.display = room.mode === "human" ? "none" : "";
    $("score").style.gridTemplateColumns = room.mode === "alt" ? "1fr 1fr" : "1fr";
    $("hYou").textContent = "プレイヤー";
  }
  $("cardYou").classList.toggle("turn", room.turn === "human");
  $("cardAi").classList.toggle("turn", room.turn === "ai");
  if (offline) {
    // 1人用: AI の列は出さない
    const t = (r) => (r.clear == null ? (r.tries ? "挑戦中" : "—") : sec(r.clear) + "秒");
    $("tbl").innerHTML = "<tr><th>ステージ</th><th>失敗</th><th>クリアの時間</th></tr>" + room.stats.map((x, i) => `<tr><td>${i + 1}. ${stages[i].name}</td><td>${x.human.deaths}</td><td>${t(x.human)}</td></tr>`).join("");
    return showLearn();
  }
  let html = "<tr><th>ステージ</th><th>あなた 失敗</th><th>あなた 時間</th><th>AI 失敗</th><th>AI 時間</th><th>勝ち</th></tr>";
  let hw = 0;
  let aw = 0;
  room.stats.forEach((x, i) => {
    const h = x.human;
    const a = x.ai;
    let w = "";
    if (h.clear != null && a.clear != null) {
      const c = h.deaths !== a.deaths ? h.deaths - a.deaths : h.clear - a.clear;
      w = c < 0 ? "あなた" : c > 0 ? "AI" : "引き分け";
      if (c < 0) hw++;
      if (c > 0) aw++;
    }
    const t = (r) => (r.clear == null ? (r.tries ? "挑戦中" : "—") : sec(r.clear) + "秒");
    html += `<tr><td>${i + 1}. ${stages[i].name}</td><td>${h.deaths}</td><td>${t(h)}</td><td>${a.deaths}</td><td>${t(a)}</td><td class="${w ? "win" : ""}">${w || "—"}</td></tr>`;
  });
  html += `<tr><th>合計</th><th colspan="2">あなた ${hw} 勝</th><th colspan="2">AI ${aw} 勝</th><th></th></tr>`;
  $("tbl").innerHTML = html;
  showLearn();
}

// ---- 描く ----
const COL = { sky: "#1b2233", far: "#222b40", ground: "#3b4a3f", top: "#6fbf73", spike: "#e6e6ee", mover: "#c9a227", block: "#5a6072", you: "#4fc3c8", ai: "#ff9a5c", goal: "#ffe066" };

function drawSpikes(x, y, w, h, col) {
  g.fillStyle = col;
  const n = Math.max(1, Math.round(w / 8));
  const d = w / n;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    g.moveTo(x + i * d, y + h);
    g.lineTo(x + i * d + d / 2, y);
    g.lineTo(x + (i + 1) * d, y + h);
  }
  g.fill();
}

/** x の所の床の高さ（床が無ければ、基準の高さ）。 */
function groundTop(stage, x) {
  for (const gr of stage.ground) if (x >= gr.x && x <= gr.x + gr.w) return gr.top;
  return stage.base;
}
/** 番号の札を出す場所（ステージと「見つかったわな」が同じ間は、作り直さない）。 */
let badgeKey = "";
let badgeList = [];
function badges(stage, known) {
  const key = stage.id + ":" + known.join(",");
  if (key === badgeKey) return badgeList;
  badgeKey = key;
  badgeList = course(stage, known).map((it) => {
    const x = it.k === "sign" ? it.a + 18 : Math.round((it.a + it.b) / 2);
    let y = groundTop(stage, it.a - 1) - 22;
    if (it.k === "sign") y = groundTop(stage, it.a) - 58;
    else if (it.k === "mover" || it.k === "lift") y = stage.base - (it.hgt || it.h1 || 0) + 22;
    else if (it.k === "ghost") y = stage.base - it.h1 - 10;
    else if (it.k === "drop") y = stage.base - 130;
    else if (it.k === "step") y = groundTop(stage, it.a + 1) - 14;
    else if (it.k === "flag") y = stage.base - 66;
    return { n: it.n, x, y };
  });
  return badgeList;
}

function drawGround(x, top, w, bottom) {
  g.fillStyle = COL.ground;
  g.fillRect(x, top, w, bottom - top);
  g.fillStyle = COL.top;
  g.fillRect(x, top, w, 3);
}

function draw() {
  const stage = stages[sim ? sim.stageIdx : Math.min(room.stage, stages.length - 1)];
  const s = sim ? sim.state : null;
  const known = room.known || [];
  const px = s ? s.p.x / U : stage.start.x;
  let cam = Math.max(0, Math.min(stage.w - VW, Math.round(px - 240)));
  // 下見: ステージの端から端までを、ゆっくり流して見せる
  const pv = room.phase === "preview" && clock.preview ? Math.max(0, Math.min(1, (performance.now() - clock.preview.t0) / clock.preview.ms)) : -1;
  if (pv >= 0) cam = Math.round((stage.w - VW) * Math.min(1, pv / 0.92));
  let oy = HUD;
  if (shake > 0) {
    shake--;
    cam += (shake & 1 ? 1 : -1) * 2;
    oy += shake & 2 ? 2 : -2;
  }
  g.fillStyle = COL.sky;
  g.fillRect(0, 0, VW, 360);
  // 遠くの山（ゆっくり動く）
  g.fillStyle = COL.far;
  for (let i = 0; i < 9; i++) {
    const bx = i * 170 - ((cam * 0.3) % 170) - 60;
    g.fillRect(bx, oy + 150 + ((i * 37) % 50), 90, 200);
  }
  g.save();
  g.translate(-cam, oy);
  const bottom = stage.h;
  for (const gr of stage.ground) drawGround(gr.x, gr.top, gr.w, bottom);
  for (const b of stage.blocks || []) {
    g.fillStyle = COL.block;
    g.fillRect(b.x, b.y, b.w, b.h);
  }
  for (const k of stage.spikes || []) drawSpikes(k.x, k.y, k.w, k.h, COL.spike);
  // わな
  (stage.traps || []).forEach((t, i) => {
    const kn = known.includes(i);
    const st = s ? s.tr[i] : 0;
    if (t.k === "fake" && t.look === "plat") {
      // 足場に見える、にせの床
      g.globalAlpha = st === 1 || kn ? 0.28 : 1;
      g.fillStyle = COL.block;
      g.fillRect(t.x, t.y, t.w, t.h);
      g.fillStyle = COL.top;
      g.fillRect(t.x, t.y, t.w, 3);
      g.globalAlpha = 1;
    } else if (t.k === "fake") {
      if (st === 1 || kn) {
        g.globalAlpha = 0.28;
        drawGround(t.x, t.y, t.w, bottom);
        g.globalAlpha = 1;
      } else drawGround(t.x, t.y, t.w, bottom);
    } else if (t.k === "ghost") {
      // 見えないブロック: ぶつかるまで見えない
      if (st === 1 || kn) {
        g.fillStyle = "rgba(180,190,220,.22)";
        g.fillRect(t.x, t.y, t.w, t.h);
        g.strokeStyle = "rgba(200,210,240,.7)";
        g.setLineDash([3, 3]);
        g.strokeRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1);
        g.setLineDash([]);
      }
    } else if (t.k === "dud") {
      // にせトゲ: 見た目はトゲ。ばれたら、うすくなる
      g.globalAlpha = st === 1 || kn ? 0.35 : 1;
      drawSpikes(t.x, t.y, t.w, t.h, COL.spike);
      g.globalAlpha = 1;
    } else if (t.k === "late") {
      // あとから出るトゲ: 1回目はどこにも無い
      if (st >= 1) drawSpikes(t.x, st === 99 ? t.y : t.y + 5, t.w, st === 99 ? t.h : 3, "#ff6b6b");
      else if (kn && st === 0) {
        g.fillStyle = "rgba(255,107,107,.35)";
        g.fillRect(t.x, t.y + t.h - 2, t.w, 2);
      }
    } else if (t.k === "crumble") {
      if (st < 0) return;
      const dx = st > 0 ? (frame & 2 ? 1 : -1) : 0;
      drawGround(t.x + dx, t.y, t.w, t.y + t.h);
      if (kn || st > 0) {
        g.strokeStyle = "#20281f";
        g.beginPath();
        for (let x = t.x + 6; x < t.x + t.w; x += 12) {
          g.moveTo(x + dx, t.y + 3);
          g.lineTo(x + 4 + dx, t.y + t.h);
        }
        g.stroke();
      }
    } else if (t.k === "pop") {
      if (st >= 1) drawSpikes(t.x, st === 99 ? t.y : t.y + 5, t.w, st === 99 ? t.h : 3, "#ff6b6b");
      else if (kn) {
        g.fillStyle = "rgba(255,107,107,.35)";
        g.fillRect(t.x, t.y + t.h - 2, t.w, 2);
      }
    } else if (t.k === "drop") {
      if (st < 0) return;
      const r = s ? trapRect(s, i) : { y: t.y * U };
      g.fillStyle = kn || st === 1 ? "#8a4b4b" : COL.block;
      g.fillRect(t.x, r.y / U, t.w, t.h);
      g.fillStyle = "rgba(0,0,0,.25)";
      g.fillRect(t.x + 4, r.y / U + 4, t.w - 8, t.h - 8);
    }
  });
  // 動く床
  (stage.movers || []).forEach((m, i) => {
    const r = s ? moverRect(s, i) : { x: m.x * U, y: m.y * U };
    g.fillStyle = COL.mover;
    g.fillRect(r.x / U, r.y / U, m.w, m.h || 8);
    g.fillStyle = "rgba(0,0,0,.3)";
    g.fillRect(r.x / U, r.y / U + (m.h || 8) - 2, m.w, 2);
  });
  // 立て札
  g.font = "600 10px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const sg of stage.signs || []) {
    const top = groundTop(stage, sg.x);
    const w = Math.max(40, g.measureText(sg.text).width + 10);
    g.fillStyle = "#8a6a3a";
    g.fillRect(sg.x - 1, top - 30, 3, 30);
    g.fillStyle = "#e9d8a6";
    g.fillRect(sg.x - w / 2, top - 46, w, 18);
    g.fillStyle = "#3a2c14";
    g.fillText(sg.text, sg.x, top - 37);
  }
  // 障害物の番号（course の番号と同じ。人が「3番はこうだよ」と言えるように）
  for (const b of badges(stage, known)) {
    g.fillStyle = "rgba(14,16,22,.8)";
    const w = b.n > 9 ? 18 : 13;
    g.fillRect(b.x - w / 2, b.y - 7, w, 13);
    g.fillStyle = "#ffe066";
    g.fillText(String(b.n), b.x, b.y);
  }
  // ゴールの旗（逃げる旗のときは、いまいる所に描く）
  const gx = s ? s.gx / U : goalSeen(stage, known);
  g.fillStyle = "#ddd";
  g.fillRect(gx, stage.base - 56, 3, 56);
  g.fillStyle = COL.goal;
  g.beginPath();
  g.moveTo(gx + 3, stage.base - 56);
  g.lineTo(gx + 30, stage.base - 46);
  g.lineTo(gx + 3, stage.base - 36);
  g.fill();
  // 自分
  if (s && pv < 0 && !(sim.over && s.status === 1)) {
    const x = Math.round(s.p.x / U);
    const y = Math.round(s.p.y / U);
    const ai = sim.who === "ai";
    g.fillStyle = ai ? COL.ai : COL.you;
    g.fillRect(x, y + 2, PW, PH - 2);
    g.fillRect(x + 2, y, PW - 4, 2);
    if (ai) {
      // ドットちゃんの印: 頭の上の点
      g.fillRect(x + PW / 2 - 1, y - 5, 2, 4);
      g.fillRect(x + PW / 2 - 2, y - 8, 4, 4);
    }
    g.fillStyle = "#14161c";
    const ex = s.p.face > 0 ? 3 : -1;
    g.fillRect(x + 3 + ex, y + 6, 2, 4);
    g.fillRect(x + 8 + ex, y + 6, 2, 4);
    if (s.p.dashT > 0) {
      g.fillStyle = "rgba(255,255,255,.35)";
      g.fillRect(x - s.p.face * 10, y + 6, 8, 3);
      g.fillRect(x - s.p.face * 16, y + 13, 10, 3);
    }
  }
  for (const p of parts) {
    g.fillStyle = p.col;
    g.fillRect(p.x, p.y, 4, 4);
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.4;
    p.life--;
  }
  parts = parts.filter((p) => p.life > 0);
  g.restore();

  // 上の帯
  g.fillStyle = "#0e1016";
  g.fillRect(0, 0, VW, HUD);
  g.textBaseline = "middle";
  g.font = "600 15px system-ui, sans-serif";
  g.fillStyle = "#e8eaf0";
  g.textAlign = "left";
  const idx = sim ? sim.stageIdx : Math.min(room.stage, stages.length - 1);
  g.fillText(`${idx + 1}. ${stage.name}`, 12, 20);
  g.textAlign = "right";
  // 右上: たった時間。時間切れ（ステージごとに 30〜40 秒）の 10 秒前からは、残りを赤で出す
  const limitT = s ? s.stage.limit || C.LIMIT : 0;
  if (s && s.status === 0 && s.tick > 0 && limitT - s.tick <= 600) {
    g.fillStyle = "#ff6b6b";
    g.fillText(`時間切れまで あと ${Math.ceil((limitT - s.tick) / 60)} 秒`, VW - 12, 20);
    g.fillStyle = "#e8eaf0";
  } else if (s) g.fillText(`${sec(s.tick)}秒`, VW - 12, 20);
  // まん中の知らせ
  let msg = "";
  let col = "#e8eaf0";
  const left = (t) => Math.max(0, Math.ceil((t - performance.now()) / 1000));
  const hint = (t) => (WATCH ? "" : t); // 見る用には、操作の案内を出さない
  if (WATCH && !online) msg = "つないでいます…";
  else if (room.phase === "preview") msg = "ステージの下見" + hint("（Enter でとばす）");
  else if (room.phase === "end") msg = "全ステージ終わり！" + hint("（Enter で最初から）");
  else if (room.phase === "done" && (!sim || sim.over > 50)) msg = "このステージは終わり" + hint("（Enter で次へ）");
  else if (WATCH && room.phase === "wait" && room.turn === "human") (msg = "プレイヤーの番"), (col = COL.you);
  else if (sim && sim.who === "human" && !sim.started) (msg = "あなたの番 — 何かボタンを押すとスタート"), (col = COL.you);
  else if (sim && sim.who === "human") (msg = "あなたの番"), (col = COL.you);
  else if (room.phase === "ai_pause") (msg = "立ち止まって考え中…" + (clock.pause ? ` あと ${left(clock.pause)} 秒` : "")), (col = COL.ai);
  else if (room.phase === "ai_think") (msg = "作戦タイム" + (clock.plan ? ` あと ${left(clock.plan)} 秒` : "…") + "（助言はいまのうち）"), (col = COL.ai);
  else if (sim && sim.who === "ai") (msg = "ドットちゃんの番"), (col = COL.ai);
  else if (room.turn === "ai" && !room.ai) msg = "AI がつなぐのを待っています";
  g.textAlign = "center";
  g.fillStyle = col;
  g.fillText(msg, VW / 2, 20);
  // 立ち止まって考えている所: 目の前の物と、選べる行動を出す
  if (room.phase === "ai_pause" && pauseInfo) {
    const lines = ["考え中…　" + pauseInfo.thing, ...(pauseInfo.near ? ["そばに " + pauseInfo.near] : []), ...Object.values(pauseInfo.choices).map((c, i) => "・" + c)];
    g.font = "600 13px system-ui, sans-serif";
    g.textAlign = "left";
    const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 24;
    const x0 = Math.round(VW / 2 - w / 2);
    g.fillStyle = "rgba(14,16,22,.86)";
    g.fillRect(x0, 96, w, lines.length * 19 + 14);
    g.strokeStyle = COL.ai;
    g.strokeRect(x0 + 0.5, 96.5, w - 1, lines.length * 19 + 13);
    lines.forEach((l, i) => {
      g.fillStyle = i === 0 ? COL.ai : i === 1 && pauseInfo.near ? "#e9d8a6" : "#e8eaf0";
      g.fillText(l, x0 + 12, 113 + i * 19);
    });
    g.textAlign = "center";
  }
  // 途中の知らせ（AI に送っている物と同じ文）を、字幕として出す
  if (sim && sim.who === "ai" && !sim.over && room.phase !== "ai_pause") {
    const tk = sim.state.tick;
    const note = runNotes.filter((q) => q.t <= tk && tk < q.t + 100).pop();
    if (note) {
      g.font = "600 14px system-ui, sans-serif";
      g.textAlign = "center";
      const w = g.measureText(note.text).width + 20;
      g.fillStyle = "rgba(14,16,22,.75)";
      g.fillRect(VW / 2 - w / 2, 100, w, 24); // 吹き出し（かけ声）の下に出す
      g.fillStyle = note.kind === "intent" ? COL.goal : "#e8eaf0";
      g.fillText(note.text, VW / 2, 113);
    }
  }
  // 速い体で走っているときは、何世代目の体か・どれだけ練習したかを出す
  if (sim && sim.who === "ai" && runBody) {
    g.textAlign = "left";
    g.font = "600 13px system-ui, sans-serif";
    g.fillStyle = "rgba(14,16,22,.75)";
    g.fillRect(8, 334, 330, 20);
    g.fillStyle = COL.ai;
    g.fillText(`速い体 第${runBody.gen}世代（${STYLE_WORD[runBody.style] || ""}）` + (room.body && runBody.gen === room.body.gen ? `　練習 ${room.body.tries} 回` : ""), 14, 345);
    g.textAlign = "center";
  }
  if (sim && sim.over && sim.state.status === 2) {
    g.font = "700 30px system-ui, sans-serif";
    g.fillStyle = COL.goal;
    g.fillText(`ゴール！ ${sec(sim.state.tick)}秒`, VW / 2, 150);
  }
  // やられた理由が画面から分かりにくい物は、字で出す: 時間切れ / AI が進めなくなってあきらめた
  const why = sim && sim.over && sim.state.status === 1 ? (sim.state.cause === "time" ? ["時間切れ", `このステージは ${Math.round(limitT / 60)} 秒まで`] : sim.state.cause === "quit" && sim.who === "ai" ? ["あきらめた", "進めなくなったので、やり直す"] : null) : null;
  if (why) {
    g.textAlign = "center";
    g.font = "700 30px system-ui, sans-serif";
    g.fillStyle = "#ff6b6b";
    g.fillText(why[0], VW / 2, 150);
    g.font = "600 14px system-ui, sans-serif";
    g.fillStyle = "#e8eaf0";
    g.fillText(why[1], VW / 2, 180);
  }
}

// ---- 地図（ステージ全体を小さく。番号・いまの位置・やられた場所） ----
const mapCv = $("map");
// 見る用は大きく映るので、地図を 2 倍の細かさで描く（数字がぼやけないように）
const MAP_K = WATCH ? 2 : 1;
mapCv.width *= MAP_K;
mapCv.height *= MAP_K;
const mg = mapCv.getContext("2d");
function drawMap() {
  const stage = stages[sim ? sim.stageIdx : Math.min(room.stage, stages.length - 1)];
  const known = room.known || [];
  const W = mapCv.width / MAP_K;
  const Hh = mapCv.height / MAP_K;
  mg.setTransform(MAP_K, 0, 0, MAP_K, 0, 0);
  const k = W / stage.w;
  const yOf = (y) => 20 + ((y - (stage.base - 110)) * 30) / 170; // 高さは、だいたいの位置だけ
  mg.clearRect(0, 0, W, Hh);
  // 床（にせ床は、見つかるまで床として描く）
  mg.fillStyle = "#3b4a3f";
  // （はしを整数にそろえる: すき間の線が出ると、にせ床の場所がばれてしまう）
  const bar = (x, w, y, h) => mg.fillRect(Math.floor(x * k), Math.round(y), Math.ceil((x + w) * k) - Math.floor(x * k), h);
  for (const gr of stage.ground) bar(gr.x, gr.w, yOf(gr.top), Hh - Math.round(yOf(gr.top)));
  (stage.traps || []).forEach((t, i) => {
    if ((t.k === "fake" && !known.includes(i)) || t.k === "crumble") bar(t.x, t.w, yOf(t.y), t.look === "plat" || t.k === "crumble" ? 3 : Hh - Math.round(yOf(t.y)));
  });
  mg.fillStyle = "#c9a227";
  for (const m of stage.movers || []) mg.fillRect(Math.min(m.x, m.x + (m.dx || 0)) * k, yOf(m.y), (Math.abs(m.dx || 0) + m.w) * k, 2);
  // 画面に映っている所
  const sNow = sim ? sim.state : null;
  const camX = room.phase === "preview" && clock.preview ? (stage.w - VW) * Math.min(1, (performance.now() - clock.preview.t0) / clock.preview.ms / 0.92) : Math.max(0, Math.min(stage.w - VW, (sNow ? sNow.p.x / U : stage.start.x) - 240));
  mg.strokeStyle = "rgba(255,255,255,.35)";
  mg.strokeRect(camX * k + 0.5, 1.5, VW * k - 1, Hh - 3);
  // ゴール
  const gx = (sNow ? sNow.gx / U : goalSeen(stage, known)) * k;
  mg.fillStyle = "#ffe066";
  mg.fillRect(gx, yOf(stage.base) - 12, 2, 12);
  mg.fillRect(gx, yOf(stage.base) - 12, 7, 5);
  // 番号（見つかったわなは赤）
  mg.font = "600 9px system-ui, sans-serif";
  mg.textAlign = "center";
  mg.textBaseline = "middle";
  let row = 0;
  let lastX = -99;
  for (const it of course(stage, known)) {
    const x = ((it.a + it.b) / 2) * k;
    row = x - lastX < 11 ? (row + 1) % 2 : 0; // 近すぎる番号は、2段に分ける
    lastX = x;
    const trap = ["pop", "crumble", "drop", "ghost", "dud", "flag"].includes(it.k) || /乗れない/.test(it.text);
    mg.fillStyle = trap ? "#ff8a8a" : it.k === "sign" ? "#e9d8a6" : "#e8eaf0";
    mg.fillText(String(it.n), x, 7 + row * 9);
  }
  // やられた場所（青 = 人、だいだい = AI）
  for (const d of room.deaths || []) {
    mg.strokeStyle = d.w === "h" ? "#4fc3c8" : "#ff9a5c";
    const x = d.x * k;
    const y = Hh - (d.w === "h" ? 6 : 13);
    mg.beginPath();
    mg.moveTo(x - 2.5, y - 2.5);
    mg.lineTo(x + 2.5, y + 2.5);
    mg.moveTo(x + 2.5, y - 2.5);
    mg.lineTo(x - 2.5, y + 2.5);
    mg.stroke();
  }
  // いまの体の位置
  if (sNow && room.phase !== "preview") {
    mg.fillStyle = sim.who === "ai" ? "#ff9a5c" : "#4fc3c8";
    mg.fillRect((sNow.p.x / U) * k - 1, yOf((sNow.p.y / U) | 0) - 1, 4, 6);
  }
}

// ---- 回す（決まりは 1/60 秒きざみ。画面の速さがちがっても、進む速さは同じ） ----
let acc = 0;
let prev = performance.now();
function loop(now) {
  acc += Math.min(100, now - prev);
  prev = now;
  let n = 0;
  while (acc >= 1000 / 60 && n++ < 5) {
    tick();
    acc -= 1000 / 60;
  }
  // AI の走りの再生は、時計に合わせる: 画面がおそい（重い PC・裏に回ったタブ）ときも、サーバーの進み方からおくれないように追いつく
  if (sim && sim.who === "ai" && !sim.over && sim.t0 != null) {
    const target = Math.min(sim.limit, Math.floor(((now - sim.t0) * 60) / 1000));
    for (let k = 0; k < 900 && sim && sim.who === "ai" && !sim.over && sim.state.tick < target - 2; k++) tick();
  }
  draw();
  drawMap();
  requestAnimationFrame(loop);
}

showRoom();
connect();
requestAnimationFrame(loop);

// 試し・調べもの用（コンソールから見られるように）
window.__game = { get sim() { return sim; }, get room() { return room; }, C };
