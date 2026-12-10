// 皮むきラッシュの画面と操作（うすい層）。はじめにトップ画面（説明・音の あり／なし・サイトへもどる）を出す。むき方の計算は rules/peel.mjs、見た目は tasks/peel-view.js。
//
// ふつうの表示 … 人が遊ぶ。実の皮をこすってむく。下に操作の列（回す・ピーラーを強くする）が出る。
// 見る用（?watch=1）… 配信の枠に入れる表示。操作は無く、枠いっぱいに画面だけを出す。何も送らない。
// サーバーが無いとき（ページだけを置いたとき）… 1人用になる。たくわえは、このブラウザの中に残す。

import { createPeelView } from "./tasks/peel-view.js";
import { createSound } from "./sound.js";
import { makeItem, createState, step, enc, hashState, peelerOf, autoPeel, TPS, KIND_IDS, KINDS } from "./rules/peel.js";
import { countFruit, trialDone, mine } from "./score.js";
import { peelTask } from "./rules/peel-task.js";
import { blankSave, taskSave, ensureOrder, addFruit, buy, publicSave, machineStep, checkGoals, dayOf } from "./rules/shop.js";

const qs = new URLSearchParams(location.search);
const WATCH = qs.get("watch") === "1" || qs.get("capture") != null;
const CAPTURE = qs.get("capture"); // 撮影用（tools/capture.mjs）: 部屋にはつながず、決まった場面を1コマずつ描いて書き出す
if (WATCH) document.documentElement.classList.add("watch");
const $ = (id) => document.getElementById(id);
const TICK_MS = 1000 / TPS;
const now = () => performance.now();
const STATS = peelTask.stats;

const cv = $("cv");
const view = createPeelView(cv, { watch: WATCH });
const sound = createSound();
new ResizeObserver(() => view.resize()).observe($("stage"));

// ---- いまの様子 ----
let room = null; // サーバー（か、1人用の部屋）から届いた、部屋の様子
let item = null, tool = null, st = null;
let drive = "idle"; // idle = 待っている / human = 自分がむいている / sent = むき終わって結果を待っている / replay = 届いた入力の並びを再生している
const me = { inputs: [], lastV: -1, sent: 0, idle: 0, acc: 0 };
// 指（マウス）: mode = 'peel'（実をこすっている）/ 'rot'（外側をなぞって回している）/ null
const ptr = { mode: null, x: 0, y: 0, lastX: 0, lastY: 0, hit: null };
let rotDir = 0; // ◀ ▶ や ← → を押している間、回す向き
let tiltDir = 0; // ▲ ▼ や ↑ ↓ を押している間、かたむける向き
let rep = null; // 再生: { inputs, k, v, avail, wall0, live }
let link = null; // 送る口（サーバー or 1人用の部屋）
let thinkEnd = 0, thinkTotal = 1;
let lastFrame = now(), lastMoved = 0, lastTurnCheck = 0;
// ためしむき（だれでも同じ条件の記録）: いつも同じりんご1個を、はじめのピーラー（ぜんぶレベル 1）でむく時間
let trial = null; // { saved: {item, tool, st, n}, day, started, done }
const LV1 = { width: 1, sharp: 1, finish: 1 };
/** ためしむきの実（いつも同じ。日ごとに条件を変えない決まり）。 */
const TRIAL_DESC = { kind: "apple", seed: 20261210 };

// ---- 部屋とつなぐ ----
/** 手元のサーバー（このパソコン・同じ Wi-Fi）で開いたときだけ、部屋につなぐ。サイトに置いたときは、つながずに1人用で遊ぶ。 */
const LOCAL = /^(localhost|127.d+.d+.d+|[::1]|10.d+.d+.d+|192.168.d+.d+|172.(1[6-9]|2d|3[01]).d+.d+)$/.test(location.hostname) || qs.get("server") === "1";
function connect() {
  if (!location.host || location.protocol === "file:" || (!LOCAL && qs.get("solo") !== "0") || qs.get("solo") === "1") return startSolo();
  let opened = false;
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws${WATCH ? "?watch=1" : ""}`);
  ws.onopen = () => {
    opened = true;
    $("conn").classList.remove("on");
    link = { send: (o) => ws.readyState === 1 && ws.send(JSON.stringify(o)), solo: false };
  };
  ws.onmessage = (e) => {
    try {
      onMsg(JSON.parse(e.data));
    } catch (err) {
      console.error(err);
    }
  };
  ws.onclose = () => {
    link = null;
    // 一度もつながらなかった: サーバーが無いので、1人用にする（見る用は、つながるまで待つ）
    if (!opened && !WATCH && !room) return startSolo();
    $("conn").classList.add("on");
    setTimeout(connect, 2000);
  };
  ws.onerror = () => {};
}

/** 1人用の部屋（サーバーなし）。たくわえは、このブラウザの中（localStorage）に残す。 */
function startSolo() {
  const KEY = "sagyou-save-v2";
  let save = blankSave();
  try {
    const o = JSON.parse(localStorage.getItem(KEY));
    if (o && o.v === 2) save = o;
  } catch {}
  const keep = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {}
  };
  const S = { n: 0, desc: null, lv: null, phase: "wait", last: null };
  const base = (Date.now() & 0x7fffffff) | 1;
  let seedN = 0;
  const seed = () => (Math.imul(base + ++seedN * 7919, 2654435761) >>> 1) | 1;
  const t = () => taskSave(save, peelTask);
  checkGoals(t(), peelTask); // 前にかなえていた目標は、黙って入れておく
  const goals = () => {
    for (const g of checkGoals(t(), peelTask)) onMsg({ t: "goal", ...g, text: peelTask.goalText(g) });
  };
  let machineAt = Date.now();
  setInterval(() => {
    const now = Date.now(), sec = (now - machineAt) / 1000;
    machineAt = now;
    const made = machineStep(t(), peelTask, sec);
    if (!made.length) return;
    keep();
    onMsg({ t: "machine", made, shop: publicSave(t(), peelTask) });
    goals();
    pub();
  }, 1000);
  const pub = () => onMsg({ t: "room", task: "peel", n: S.n, desc: S.desc, lv: S.lv, mode: "human", phase: S.phase, turn: S.phase === "show" ? null : "human", ai: null, human: "あなた", plan: null, shop: publicSave(t(), peelTask), last: S.last, solo: true });
  const next = () => {
    if (ensureOrder(t(), peelTask, seed())) keep();
    S.n++;
    S.desc = peelTask.pickItem(seed(), t().order);
    S.lv = { ...t().level };
    S.phase = "wait";
    pub();
  };
  link = {
    solo: true,
    send(m) {
      if (m.t === "buy") {
        if (!buy(t(), peelTask, m.stat)) return;
        if (S.phase === "wait") S.lv = { ...t().level };
        keep();
        onMsg({ t: "bought", stat: m.stat, lv: t().level[m.stat], by: "human" });
        goals();
        return pub();
      }
      if (m.t !== "run" || m.n !== S.n) return;
      const it = makeItem(S.desc);
      const end = peelTask.verify(it, peelerOf(S.lv, it), m);
      if (!end) return onMsg({ t: "reject", why: "記録が合わなかった" });
      const res = peelTask.result(end, it, { by: "human", name: "あなた", level: t().level });
      const { delivered } = addFruit(t(), res);
      keep();
      S.last = res;
      S.phase = "show";
      onMsg({ t: "fin", n: S.n, res, delivered, shop: publicSave(t(), peelTask) });
      goals();
      pub();
      setTimeout(next, delivered ? 3600 : 1500);
    },
  };
  next();
}

function restart() {
  st = createState(item, tool);
  view.begin();
  rep = null;
}

function onMsg(m) {
  // ためしむきの間は、台の実を入れかえない（終わってから、いまの部屋に合わせ直す）
  // トップ画面の見本を見せている間も同じ（台は見本の物）
  const held = trial || demo;
  if (held && (m.t === "airun" || m.t === "hstart" || m.t === "hin" || m.t === "fin" || m.t === "redo" || m.t === "reject")) return;
  if (held && m.t === "room") {
    room = m;
    view.setShelf(m.shop);
    $("mode").value = m.mode;
    $("modeGrp").style.display = m.solo ? "none" : "";
    $("chat").classList.toggle("on", !!m.ai && !m.solo);
    return;
  }
  if (demo && m.t === "machine") {
    if (room) room.shop = m.shop;
    return;
  }
  if (m.t === "room") {
    const fresh = !room || m.n !== room.n || !item;
    const first = !room;
    room = m;
    if (fresh && m.desc) {
      item = makeItem(m.desc);
      tool = peelerOf(m.lv, item);
      view.setItem(item, { instant: first });
      view.setTool(tool.R);
      st = createState(item, tool);
      drive = "idle";
      rep = null;
      ptr.mode = null;
      if (!first) sound.pop();
      if (item.gold) toast(`金の${item.name}だ！ コイン 5 倍`, "good");
    }
    // まだ手を付けていない実の間に、道具が強くなった: いまの実から、新しい道具でむく
    if (!fresh && item && drive === "idle" && tool && m.lv && peelerOf(m.lv, item).R + peelerOf(m.lv, item).power + peelerOf(m.lv, item).finish !== tool.R + tool.power + tool.finish) {
      tool = peelerOf(m.lv, item);
      view.setTool(tool.R);
      st = createState(item, tool);
    }
    // 自分がむいている途中で、番が AI に回った（しばらく始めなかったとき）
    if ((drive === "human" || drive === "sent") && m.turn !== "human" && m.phase !== "show") {
      drive = "idle";
      restart();
    }
    view.setShelf(m.shop);
    if (first && m.shop.order) view.setBowl(m.shop.order.have, m.shop.order.kind);
    const aiName = m.ai?.name || "AI";
    if (m.phase === "think" && m.think_left != null) setThink(m.think_left, `${aiName}が、むき方を考えています…`, "");
    else if (m.phase === "shop" && m.shop_left != null) setThink(m.shop_left, `${aiName}が、何を強くするか考えています…`, shopLine(m.shop));
    else setThink(0);
    $("mode").value = m.mode;
    $("modeGrp").style.display = m.solo ? "none" : "";
    $("chat").classList.toggle("on", !!m.ai && !m.solo);
    return;
  }
  if (m.t === "airun") {
    restart();
    rep = { inputs: m.inputs, k: 0, v: 0, avail: m.ticks, wall0: now() + (m.delay || 0) - (m.skip || 0) * TICK_MS };
    drive = "replay";
    setThink(0);
    if (m.line) bubble(m.line);
    return;
  }
  if (m.t === "hstart") {
    // ほかの画面で、人がむき始めた（見る用の画面などに、そのまま映す）
    restart();
    rep = { inputs: [], k: 0, v: 0, avail: 0, wall0: now() + 350, live: true };
    drive = "replay";
    return;
  }
  if (m.t === "hin") {
    if (!rep || !rep.live) return;
    rep.inputs.push(...m.ins);
    rep.avail = m.upto;
    return;
  }
  if (m.t === "fin") {
    // 再生が終わりまで行っていなければ、先に追いつく
    if (drive === "replay" && rep && st && !st.done) pump(rep.avail, true);
    // このブラウザの人が台でむいた1個: きょうの個数を数えて、記録の板に送る
    if (drive === "sent" && m.res.by === "human") countFruit(dayOf());
    drive = "idle";
    rep = null;
    view.finish();
    const r = m.res;
    toast(`${"★".repeat(r.star)}${"☆".repeat(3 - r.star)}　＋${r.coin} コイン`, r.star === 3 || r.gold ? "good" : "");
    sound.chime(false);
    setTimeout(() => sound.thunk(), 700);
    if (m.delivered) {
      const d = m.delivered;
      setTimeout(() => {
        view.deliver();
        view.setShelf(m.shop, true);
        showDeliver(d, m.shop.coins);
        sound.coin(4);
      }, 900);
    }
    return;
  }
  if (m.t === "aishop") return;
  if (m.t === "machine") {
    for (const f of m.made) view.machinePop(f.kind, f.toOrder);
    if (room) room.shop = m.shop;
    sound.coin(1);
    return;
  }
  if (m.t === "goal") {
    if (m.final) {
      const el = $("master");
      el.classList.add("on");
      setTimeout(() => el.classList.remove("on"), 6500);
      sound.chime(true);
      setTimeout(() => sound.levelup(), 700);
    } else {
      toast(`★ ${m.text}`, "good");
      sound.chime(true);
    }
    return;
  }
  if (m.t === "bought") {
    setThink(0);
    if (m.stat) {
      const s = STATS[m.stat];
      toast(m.stat === "gold" ? "金のピーラーを手に入れた！" : m.stat === "auto" && m.lv === 1 ? `自動皮むき機がきた！（${s.word(1)}）` : `${s.name}が レベル${m.lv} に！（${s.word(m.lv)}）`, "up");
      sound.levelup();
    } else if (m.by === "ai") toast("コインをためる", "");
    return;
  }
  if (m.t === "reject" || m.t === "redo") {
    if (m.t === "reject") toast("記録が合いませんでした。もう一度どうぞ", "bad");
    drive = "idle";
    if (item) restart();
    return;
  }
  if (m.t === "bubble") return bubble(m.text);
  if (m.t === "chat") return bubble(`${m.who}: ${m.text}`);
}

// ---- 画面の文字 ----
let toastTimer = 0, bubbleTimer = 0, deliverTimer = 0;
function toast(text, cls = "") {
  const el = $("toast");
  el.textContent = text;
  el.className = `card on ${cls}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 1900);
}
function bubble(text) {
  if (WATCH) return; // 配信の字幕と二重になるので、見る用には出さない
  const el = $("bubble");
  el.textContent = text;
  el.classList.add("on");
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => el.classList.remove("on"), 4200);
}
function setThink(leftMs, text = "", opts = "") {
  if (leftMs <= 0) return $("think").classList.remove("on");
  $("thinkText").textContent = text;
  $("thinkOpts").textContent = opts;
  thinkEnd = now() + leftMs;
  thinkTotal = leftMs;
  $("think").classList.add("on");
}
const shopLine = (shop) => Object.keys(STATS).map((k) => (shop.prices[k] == null ? `${STATS[k].name} さいこう` : `${STATS[k].name} ◎${shop.prices[k]}`)).join(" ／ ");
function showDeliver(d, coins) {
  const el = $("deliver");
  el.innerHTML = `<h2>納品！</h2><div class="rows a"></div><div class="big"></div><div class="rows b"></div>`;
  el.querySelector(".a").textContent = `注文 ${d.no}件目　${d.name} ${d.n} 個　${"★".repeat(Math.round(d.star))}`;
  el.querySelector(".big").innerHTML = `＋${d.coins + d.bonus}<small> コイン</small>`;
  el.querySelector(".b").textContent = `むいた分 ${d.coins} ＋ おまけ ${d.bonus}　→　手持ち ◎${coins}`;
  el.classList.add("on");
  clearTimeout(deliverTimer);
  deliverTimer = setTimeout(() => el.classList.remove("on"), 2800);
}
const setText = (el, t) => {
  if (el._t !== t) {
    el._t = t;
    el.textContent = t;
  }
};
function hud() {
  if (!room || !item || !st) return;
  const sh = room.shop, o = sh.order;
  const aiName = room.ai?.name || "AI";
  const mine = room.turn === "human" && !WATCH;
  setText($("orderNo"), o ? `注文 ${o.no}件目` : "注文");
  const who = $("who");
  setText(who, room.turn === "ai" ? `${aiName}の番` : room.turn === "human" ? (WATCH ? `${room.human}の番` : "あなたの番") : "");
  who.className = room.turn === "human" ? "human" : "";
  setText($("orderItem"), o ? `${o.name}を ${o.need} 個` : "");
  // 注文の進み具合（●）
  const dots = $("dots"), key = o ? `${o.no}/${o.need}/${o.have}/${room.phase === "show"}` : "";
  if (!trial && dots._k !== key) {
    dots._k = key;
    dots.innerHTML = "";
    for (let i = 0; o && i < o.need; i++) {
      const d = document.createElement("i");
      d.className = i < o.have ? "on" : i === o.have && room.phase !== "show" ? "now" : "";
      dots.appendChild(d);
    }
  }
  const left = Math.max(0, Math.round((100 * st.left) / item.total));
  setText($("left"), String(left));
  $("leftFill").style.width = `${left}%`;
  // ここまでむけば終わり、の印
  const goal = Math.round(tool.finish * 100);
  $("goalMark").style.left = `${goal}%`;
  setText($("goalText"), st.done ? "むき終わり！" : `残り ${goal}% まででOK`);
  setText($("coins"), String(sh.coins));
  setText($("lvTitle"), room.practice ? "ピーラー（練習）" : "ピーラー");
  setText($("lvW"), `刃の幅 Lv${sh.level.width}`);
  setText($("lvS"), `切れ味 Lv${sh.level.sharp}`);
  setText($("lvF"), `しあげ Lv${sh.level.finish}`);
  setText($("lvA"), sh.machine ? `自動皮むき機 Lv${sh.machine.lv}` : "自動皮むき機 なし");
  setText($("lvG"), `看板 ×${1 + 0.25 * (sh.level.sign - 1)}${sh.level.gold ? "・金 ×2" : ""}`);
  const mc = $("machine");
  mc.classList.toggle("on", !!sh.machine);
  if (sh.machine) {
    // 次の1個までの帯（サーバーから届いた時から、こちらの時計で進める）
    if (mc._acc !== sh.machine.acc || mc._every !== sh.machine.every) {
      mc._acc = sh.machine.acc;
      mc._every = sh.machine.every;
      mc._at = now();
    }
    const p = Math.min(1, (mc._acc + (now() - mc._at) / 1000) / sh.machine.every);
    $("mFill").style.width = `${Math.round(p * 100)}%`;
    setText($("mText"), `自動皮むき機（${sh.machine.every}秒に1個）`);
    setText($("mMade"), `${sh.machine.made} 個`);
  }
  // 目標
  const g = sh.goal;
  if (g) {
    $("goal").classList.toggle("master", g.master);
    setText($("gTitle"), g.next ? (g.next.final ? "最終目標" : "目標") : "皮むき名人");
    setText($("gCount"), `${g.done} / ${g.of}`);
    setText($("gName"), g.next ? g.next.name : `★ 皮むき名人（これまでに ${sh.total} 個）`);
    const has = g.next && g.next.need != null;
    $("gBar").style.display = has ? "" : "none";
    if (has) $("gFill").style.width = `${Math.min(100, Math.round((100 * g.next.now) / g.next.need))}%`;
    setText($("gNum"), has ? (g.next.final ? `◎${g.next.now} / ${g.next.need}` : `${g.next.now} / ${g.next.need}`) : "");
    view.setMaster(g.master);
  }
  if (trial) trialHud(); // ためしむきの間は、左の札を、ためしむきの物に書きかえる
  view.setMachine(sh.machine ? sh.machine.lv : 0, sh.machine ? Math.min(1, ($("machine")._acc + (now() - $("machine")._at) / 1000) / sh.machine.every) : 0, sh.order ? sh.order.kind : sh.shelf.length ? sh.shelf[sh.shelf.length - 1].kind : "apple");
  setText($("today"), String(sh.today || 0));
  setText($("delivered"), String(sh.delivered || 0));
  if (!WATCH) $("trialBtn").disabled = !canTrial();
  // 下の1行
  const msg = $("msg");
  let text = "";
  msg.className = "card";
  if (room.phase === "show" || room.phase === "shop") text = "";
  else if (room.turn === "ai" && room.plan) {
    text = `${aiName}のむき方: ${room.plan.words}${room.plan.fallback ? "（ゲームの代わりの作戦）" : ""}`;
    msg.className = "card ai";
  } else if (room.turn === "ai") text = "";
  else if (mine) text = drive === "idle" ? "皮を、押したままこすると、むけます。実の外側をなぞると、回したり、かたむけたりできます" : "";
  else if (room.turn === "human") text = `${room.human}がむいています`;
  else text = room.mode === "ai" ? "AI を待っています…" : WATCH ? "待っています…" : "";
  setText(msg, text);
  // 考え中の帯
  if ($("think").classList.contains("on")) {
    const l = thinkEnd - now();
    $("thinkFill").style.width = `${Math.max(0, Math.min(100, (100 * l) / thinkTotal))}%`;
  }
  // 強化のボタン
  if (!WATCH)
    for (const b of document.querySelectorAll("#bar .up")) {
      const k = b.dataset.stat, lv = sh.level[k], p = sh.prices[k], s = STATS[k];
      b.classList.toggle("got", p == null && s.max === 1); // 金のピーラーは、手に入れたら消す
      const html = p == null ? `<b>${s.name} Lv${lv}</b><span>さいこう</span>` : s.max === 1 ? `<b>${s.name}</b><span>◎${p}</span>` : lv === 0 ? `<b>${s.name}を買う</b><span>◎${p}</span>` : `<b>${s.name} Lv${lv} → ${lv + 1}</b><span>◎${p}</span>`;
      if (b._h !== html) {
        b._h = html;
        b.innerHTML = html;
        b.title = p == null ? STATS[k].word(lv) : `${STATS[k].about}（${STATS[k].word(lv)} → ${STATS[k].word(lv + 1)}）`;
      }
      const can = p != null && sh.coins >= p;
      b.disabled = !can;

      b.classList.toggle("can", can);
    }
}

// ---- 決まりを進める ----
function trialHud() {
  setText($("orderNo"), "ためしむき");
  setText($("who"), "");
  setText($("orderItem"), `${item.name}1個（はじめのピーラー）`);
  const dots = $("dots");
  if (dots._k !== "trial") {
    dots._k = "trial";
    dots.innerHTML = "";
  }
  const left = Math.max(0, Math.round((100 * st.left) / item.total));
  setText($("left"), String(left));
  $("leftFill").style.width = `${left}%`;
  $("goalMark").style.left = `${Math.round(tool.finish * 100)}%`;
  const best = mine(trial.day).trial;
  setText($("goalText"), trial.started ? `${(st.tick / TPS).toFixed(1)} 秒${best ? `（ベスト ${(best / 1000).toFixed(1)} 秒）` : ""}` : `さわった時から計ります${best ? `（ベスト ${(best / 1000).toFixed(1)} 秒）` : ""}`);
  setText($("msg"), "ためしむき: はじめのピーラーで、りんごを1個。速さを計ります（コインは入りません）");
  $("trialBtn").textContent = "ためしむきをやめる";
  $("trialBtn").disabled = !!trial.done;
}
const canTrial = () => !trial && canPlay() && drive === "idle";
/** ためしむきを始める。台の実は、終わるまで横に置いておく。 */
function startTrial() {
  if (!canTrial()) return;
  sound.unlock();
  const day = dayOf();
  trial = { saved: { item, tool, st, n: room.n }, day, started: false, done: false };
  link?.send({ t: "began", n: room.n }); // 部屋の番を、自分のままにしておく（AI に回らないように）
  item = makeItem(TRIAL_DESC);
  tool = peelerOf(LV1, item);
  st = createState(item, tool);
  view.setItem(item);
  view.setTool(tool.R);
  drive = "trial";
  Object.assign(me, { idle: 0, acc: 0 });
  toast("ためしむき: りんごを1個、はじめのピーラーで", "up");
}
/** ためしむきを終える（done = むき終わった）。台の実を、元にもどす。 */
function endTrial() {
  if (!trial) return;
  const s = trial.saved;
  trial = null;
  ptr.mode = null;
  $("trialBtn").textContent = "ためしむき";
  if (room && room.n === s.n && room.desc) {
    item = s.item;
    tool = s.tool;
    st = createState(item, tool);
    view.setItem(item, { instant: true });
    view.setTool(tool.R);
    drive = "idle";
  } else {
    // ためしむきの間に、台の実が変わった: いまの部屋に合わせる
    item = null;
    drive = "idle";
    if (room) onMsg(room);
  }
}
// ---- トップ画面の見本: 自動の手が、実を回しながらむいて見せる（決まりの autoPeel と同じ手。部屋には何も送らない） ----
let demo = null; // { k, n, h: { item, tool, st, inputs, i, v, t0 } | null, wait }
const DEMO_KINDS = ["apple", "kaki", "nashi", "imo", "potato", "daikon"];
const DEMO_LV = { width: 4, sharp: 4, finish: 3 };
function demoStart() {
  if (WATCH || demo) return;
  demo = { k: 0, n: 0, h: null, wait: now() + 300 };
  document.documentElement.classList.add("titling");
  ptr.mode = null;
  rep = null;
  view.deliver(); // 鉢の実は、送り出しておく
  requestAnimationFrame(demoCam);
}
function demoNext() {
  const kind = DEMO_KINDS[demo.k % DEMO_KINDS.length];
  demo.k++;
  const it = makeItem({ kind, seed: 4242 + demo.k * 131, gold: demo.k % 7 === 0 });
  const tl = peelerOf(DEMO_LV, it);
  const { inputs } = autoPeel(it, tl, { pattern: demo.k % 3 === 2 ? "tate" : "uzu", pitch: "normal" });
  demo.h = { item: it, tool: tl, st: createState(it, tl), inputs, i: 0, v: 0, t0: now() + 650 };
  view.setItem(it);
  view.setTool(tl.R);
  view.begin();
}
function demoFrame(t) {
  const h = demo.h;
  if (!h) {
    if (t >= demo.wait) demoNext();
    return;
  }
  const want = Math.floor((t - h.t0) / TICK_MS);
  const far = want - h.st.tick > 8; // 裏に回っていて遅れたときは、皮を飛ばさずに追いつく
  while (!h.st.done && h.st.tick < want) {
    while (h.i < h.inputs.length && h.inputs[h.i] <= h.st.tick) {
      h.v = h.inputs[h.i + 1];
      h.i += 2;
    }
    step(h.st, h.item, h.v);
    view.sync(h.st, { follow: true, quiet: far });
  }
  if (h.st.done) {
    view.finish();
    demo.h = null;
    demo.n++;
    demo.wait = t + 1100;
    if (demo.n % 3 === 0) setTimeout(() => demo && view.deliver(), 900); // 3 個たまったら、納品して見せる
  }
}
/** 見本のときのカメラ: 実が、札にかくれない所（横長なら左、縦長なら上）に、大きめに映るようにする。 */
function demoCam() {
  if (!demo) return;
  const W = cv.clientWidth || 1, H = cv.clientHeight || 1, aspect = W / H;
  const r = document.querySelector("#top .tcard").getBoundingClientRect();
  const side = aspect > 1;
  // 実を置きたい所（画面の割合）と、使える広さ
  const fx = side ? Math.max(0.2, r.left / 2 / W) : 0.5;
  const fy = side ? 0.5 : Math.max(0.14, Math.min(0.42, r.top / 2 / H));
  const roomW = side ? r.left / W : 1, roomH = side ? 1 : r.top / H;
  const tanH = Math.tan((28 * Math.PI) / 360);
  const SIZE = 11; // 実と、ピーラーのまわりの大きさ（センチ）
  const dist = Math.max(38, SIZE / (2 * tanH * Math.min(0.36, roomH * 0.8)), SIZE / (2 * tanH * aspect * Math.min(0.5, roomW * 0.8)));
  const halfH = dist * tanH, halfW = halfH * aspect;
  const FX = -3, FY = 16.5;
  const ty = FY - (0.5 - fy) * 2 * halfH;
  view.setCamera({ tx: FX + (0.5 - fx) * 2 * halfW, ty, dist, y: ty + dist * 0.08 });
}
addEventListener("resize", () => requestAnimationFrame(demoCam));
/** 見本をやめて、台を、いまの部屋の実にもどす。 */
function demoStop() {
  if (!demo) return;
  demo = null;
  document.documentElement.classList.remove("titling");
  view.setCamera(null);
  view.deliver();
  item = null;
  st = null;
  drive = "idle";
  if (room) {
    onMsg(room);
    const o = room.shop.order;
    if (o) view.setBowl(o.have, o.kind);
  }
}
const topOn = () => !WATCH && $("top").classList.contains("on");
const canPlay = () => !WATCH && room && item && room.turn === "human" && (room.phase === "wait" || room.phase === "human");

/** 再生を、tick が upto になるまで進める。quick = 飛ぶ皮を出さずに、一気に。 */
function pump(upto, quick) {
  let guard = 0;
  const far = upto - st.tick > 6;
  while (!st.done && st.tick < upto && guard++ < 60000) {
    while (rep.k < rep.inputs.length && rep.inputs[rep.k] <= st.tick) {
      rep.v = rep.inputs[rep.k + 1];
      rep.k += 2;
    }
    step(st, item, rep.v);
    view.sync(st, { follow: true, quiet: quick || far });
  }
}

function frame() {
  const t = now();
  const dt = Math.min(250, t - lastFrame);
  lastFrame = t;
  if (demo) demoFrame(t);
  else if (item && st) {
    // 回す（◀ ▶・← →）
    if (rotDir && !WATCH) view.rotateBy(rotDir * dt * 0.0032);
    if (tiltDir && !WATCH) view.tiltBy(tiltDir * dt * 0.0022);
    // 指が実の上にあるとき: いまの向きで、表面のどこに当たっているかを取り直す（実が回ると、当たる所も変わる）
    if (ptr.mode === "peel") {
      ptr.hit = view.pick(ptr.x, ptr.y);
      // 実のはしをこすっている間は、その側が手前に来るように、ゆっくり回す（回しながらむく）
      if (ptr.hit && Math.abs(ptr.hit.edge) > 0.62) view.rotateBy(-Math.sign(ptr.hit.edge) * (Math.abs(ptr.hit.edge) - 0.62) * dt * 0.006);
      // 上のはし・下のはしをこすっている間は、そこが手前に来るように、ゆっくりかたむける
      if (ptr.hit && Math.abs(ptr.hit.edgeY) > 0.6) view.tiltBy(Math.sign(ptr.hit.edgeY) * (Math.abs(ptr.hit.edgeY) - 0.6) * dt * 0.005);
    }
    if (drive === "human" && !st.done) {
      // 自分でむく: 1/30 秒ごとに、いまの入力で 1 tick。手を離して 1 秒たったら、時計を止める（こすり始めるまで進めない）
      me.acc += dt;
      let n = 0;
      while (me.acc >= TICK_MS && n++ < 8 && !st.done) {
        me.acc -= TICK_MS;
        const down = ptr.mode === "peel" && !!ptr.hit && canPlay();
        if (!down && me.idle > TPS) continue;
        me.idle = down ? 0 : me.idle + 1;
        const v = down ? enc({ down: 1, u: ptr.hit.u, v: ptr.hit.v }) : 0;
        if (v !== me.lastV) {
          me.inputs.push(st.tick, v);
          me.lastV = v;
        }
        step(st, item, v);
        view.sync(st);
        // ほかの画面（見る用など）に、むいている様子を流す
        if (st.tick % 10 === 0 || st.done) {
          link?.send({ t: "in", n: room.n, upto: st.tick, ins: me.inputs.slice(me.sent) });
          me.sent = me.inputs.length;
        }
      }
      if (n >= 8) me.acc = 0;
      // 手前の皮が無くなったら、皮の残っている面を手前に回す
      if (!st.done && ptr.mode !== "rot" && !rotDir && !tiltDir && t - lastTurnCheck > 350) {
        lastTurnCheck = t;
        view.turnToSkin(st);
      }
      if (st.done) {
        drive = "sent";
        ptr.mode = null;
        link?.send({ t: "run", n: room.n, inputs: me.inputs, ticks: st.tick, hash: hashState(st) });
      }
    } else if (drive === "trial" && trial && !st.done) {
      // ためしむき: さわった時から時計が進む（手を離していても止まらない）。部屋には何も送らない
      me.acc += dt;
      let n = 0;
      while (me.acc >= TICK_MS && n++ < 8 && !st.done) {
        me.acc -= TICK_MS;
        const down = ptr.mode === "peel" && !!ptr.hit;
        if (!trial.started && !down) continue;
        trial.started = true;
        step(st, item, down ? enc({ down: 1, u: ptr.hit.u, v: ptr.hit.v }) : 0);
        view.sync(st);
      }
      if (n >= 8) me.acc = 0;
      if (!st.done && ptr.mode !== "rot" && !rotDir && !tiltDir && t - lastTurnCheck > 350) {
        lastTurnCheck = t;
        view.turnToSkin(st);
      }
      if (st.done) {
        trial.done = true;
        ptr.mode = null;
        const ms = Math.round(st.tick * TICK_MS);
        const r = trialDone(trial.day, ms);
        view.finish();
        sound.chime(r.newBest);
        toast(`ためしむき ${(ms / 1000).toFixed(1)} 秒${r.newBest ? "　ベスト！" : `（ベスト ${(r.best / 1000).toFixed(1)} 秒）`}`, r.newBest ? "good" : "");
        setTimeout(endTrial, 2200);
      }
    } else if (drive === "replay" && rep && !st.done) {
      const want = Math.min(rep.avail, Math.floor((t - rep.wall0) / TICK_MS));
      if (want > st.tick) pump(want, false);
    } else if (drive === "idle" && ptr.mode === "peel" && ptr.hit) view.hover(ptr.hit);
    // こする音: 速くこするほど高く、皮がむけているほど大きい
    const sp = (st.moved - lastMoved) / Math.max(1, dt / 1000);
    lastMoved = st.moved;
    sound.peel(st.down && !st.done ? Math.min(1, sp / 45) : 0, st.gone > 0 ? 1 : 0.15);
  }
  hud();
  // トップ画面: 前に遊んだことがあれば「つづきから」
  if (room && topOn()) {
    const sh = room.shop;
    setText($("startText"), (sh.total || 0) > 0 || (sh.delivered || 0) > 0 ? "つづきから" : "はじめる");
    setText($("saveNote"), room.solo ? "進み具合は、このブラウザの中に残ります" : "進み具合は、このパソコンの中に残ります");
  }
  view.render(t);
  requestAnimationFrame(frame);
}

// ---- 人の操作: 実の皮をこする・外側をなぞって回す ----
function press() {
  if (!canPlay()) return;
  if (drive === "idle") {
    // むき始め
    drive = "human";
    restart();
    Object.assign(me, { inputs: [], lastV: -1, sent: 0, idle: 0, acc: 0 });
    link?.send({ t: "began", n: room.n });
  }
}
if (!WATCH) {
  cv.addEventListener("pointerdown", (e) => {
    try {
      cv.setPointerCapture(e.pointerId);
    } catch {}
    sound.unlock();
    ptr.x = ptr.lastX = e.clientX;
    ptr.y = ptr.lastY = e.clientY;
    ptr.hit = view.pick(e.clientX, e.clientY);
    if (ptr.hit) {
      ptr.mode = "peel";
      press();
    } else ptr.mode = "rot";
    e.preventDefault();
  });
  cv.addEventListener("pointermove", (e) => {
    if (ptr.mode === "rot") {
      // 実の外側をなぞる: 横で回す・たてでかたむける
      view.rotateBy((e.clientX - ptr.lastX) * 0.011);
      view.tiltBy((e.clientY - ptr.lastY) * 0.009);
    }
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.lastX = e.clientX;
    ptr.lastY = e.clientY;
  });
  const up = () => {
    ptr.mode = null;
    ptr.hit = null;
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", (e) => view.rotateBy(Math.sign(e.deltaY) * 0.25), { passive: true });
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.code === "ArrowLeft") rotDir = -1;
    else if (e.code === "ArrowRight") rotDir = 1;
    else if (e.code === "ArrowUp") tiltDir = 1;
    else if (e.code === "ArrowDown") tiltDir = -1;
    else return;
    e.preventDefault();
  });
  addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") rotDir = 0;
    if (e.code === "ArrowUp" || e.code === "ArrowDown") tiltDir = 0;
  });
  addEventListener("blur", () => {
    up();
    rotDir = tiltDir = 0;
  });
  for (const b of document.querySelectorAll("#bar .rotb")) {
    b.addEventListener("pointerdown", () => {
      rotDir = Number(b.dataset.rot || 0);
      tiltDir = Number(b.dataset.tilt || 0);
    });
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => (rotDir = tiltDir = 0));
  }
  for (const b of document.querySelectorAll("#bar .up"))
    b.addEventListener("click", () => {
      sound.unlock();
      link?.send({ t: "buy", stat: b.dataset.stat });
    });
  $("trialBtn").addEventListener("click", () => (trial ? endTrial() : startTrial()));
  // ---- トップ画面 ----
  // 音の あり／なし は、このブラウザに覚えておく
  const SND_KEY = "kawamuki-sound";
  try {
    const o = JSON.parse(localStorage.getItem(SND_KEY));
    if (o) {
      sound.setBgm(o.bgm !== false);
      sound.setSe(o.se !== false);
    }
  } catch {}
  const sndShow = () => {
    for (const [id, on] of [["bgmBtn", sound.bgm], ["seBtn", sound.se]]) {
      $(id).setAttribute("aria-pressed", String(on));
      $(id).querySelector(".st").textContent = on ? "あり" : "なし";
    }
    try {
      localStorage.setItem(SND_KEY, JSON.stringify({ bgm: sound.bgm, se: sound.se }));
    } catch {}
  };
  sndShow();
  $("bgmBtn").addEventListener("click", () => {
    sound.setBgm(!sound.bgm);
    sound.unlock();
    sndShow();
  });
  $("seBtn").addEventListener("click", () => {
    sound.setSe(!sound.se);
    sound.unlock();
    sndShow();
    sound.click();
  });
  // ドットピア（本体のサイト）の、この作品のページへ。本体のサイト（civildot.dev）の中に置いたときだけ、同じサイトの中のアドレスにする
  // （サブドメインに置いたときや手元では、https://civildot.dev/works/kawamuki/ のまま）
  if (location.hostname === "civildot.dev" || location.hostname === "www.civildot.dev") $("siteBtn").href = "/works/kawamuki/";
  $("startBtn").addEventListener("click", () => {
    sound.unlock();
    sound.click();
    $("top").classList.remove("on");
    demoStop();
  });
  $("topBtn").addEventListener("click", () => {
    if (trial) endTrial();
    ptr.mode = null;
    ptr.hit = null;
    rotDir = tiltDir = 0;
    sound.click();
    if (drive === "human") {
      // むいている途中の実は、最初からにもどす
      drive = "idle";
      restart();
    }
    $("top").classList.add("on");
    demoStart();
  });
  $("mode").addEventListener("change", () => link?.send({ t: "mode", mode: $("mode").value }));
  const say = () => {
    const el = $("chatIn");
    if (el.value.trim()) link?.send({ t: "chat", text: el.value.trim() });
    el.value = "";
  };
  $("chatGo").addEventListener("click", say);
  $("chatIn").addEventListener("keydown", (e) => e.key === "Enter" && say());
} else if (qs.get("sound") === "1") {
  // 見る用で音も出したいとき（?watch=1&sound=1）。ブラウザが許すときだけ鳴る（OBS のブラウザソースなど）
  // BGM は配信の側の音と重なるので、?bgm=1 のときだけ流す
  sound.setBgm(qs.get("bgm") === "1");
  sound.unlock();
  addEventListener("pointerdown", () => sound.unlock());
}

// 確かめ用（コンソールやテストから、いまの様子を見る）
window.__sagyou = {
  get room() { return room; }, get st() { return st; }, get drive() { return drive; }, me, ptr, view,
  /** 確かめ用: 自分の番の実を、自動の手で1個むいて、記録を送る（画面を裏に置いていて、こま数が出ないときの確かめに使う）。 */
  debugRun(plan = { pattern: "uzu", pitch: "normal" }) {
    if (!canPlay() || drive !== "idle") return false;
    press();
    const r = autoPeel(item, tool, plan);
    st = r.st;
    me.inputs = r.inputs;
    view.sync(st, { quiet: true });
    drive = "sent";
    link?.send({ t: "run", n: room.n, inputs: r.inputs, ticks: st.tick, hash: hashState(st) });
    return true;
  },
};

if (CAPTURE) import("./capture.js").then((m) => m.run(CAPTURE, view));
else {
  if (!WATCH) demoStart();
  connect();
  requestAnimationFrame(frame);
}
