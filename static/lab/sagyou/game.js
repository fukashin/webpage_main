// こつこつ作業場（仮）の画面と操作（うすい層）。むき方の計算は rules/peel.mjs、見た目は tasks/peel-view.js。
//
// ふつうの表示 … 人が遊ぶ。実の皮をこすってむく。下に操作の列（回す・ピーラーを強くする）が出る。
// 見る用（?watch=1）… 配信の枠に入れる表示。操作は無く、枠いっぱいに画面だけを出す。何も送らない。
// サーバーが無いとき（ページだけを置いたとき）… 1人用になる。たくわえは、このブラウザの中に残す。

import { createPeelView } from "./tasks/peel-view.js";
import { createSound } from "./sound.js";
import { makeItem, createState, step, enc, hashState, peelerOf, autoPeel, TPS } from "../sagyou-rules/peel.js";
import { peelTask } from "../sagyou-rules/peel-task.js";
import { blankSave, taskSave, ensureOrder, addFruit, buy, publicSave } from "../sagyou-rules/shop.js";

const qs = new URLSearchParams(location.search);
const WATCH = qs.get("watch") === "1";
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
const ptr = { mode: null, x: 0, y: 0, lastX: 0, hit: null };
let rotDir = 0; // ◀ ▶ や ← → を押している間、回す向き
let rep = null; // 再生: { inputs, k, v, avail, wall0, live }
let link = null; // 送る口（サーバー or 1人用の部屋）
let thinkEnd = 0, thinkTotal = 1;
let lastFrame = now(), lastMoved = 0, lastTurnCheck = 0;

// ---- 部屋とつなぐ ----
function connect() {
  if (!location.host || location.protocol === "file:") return startSolo();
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
        return pub();
      }
      if (m.t !== "run" || m.n !== S.n) return;
      const it = makeItem(S.desc);
      const end = peelTask.verify(it, peelerOf(S.lv, it), m);
      if (!end) return onMsg({ t: "reject", why: "記録が合わなかった" });
      const res = peelTask.result(end, it, { by: "human", name: "あなた" });
      const { delivered } = addFruit(t(), res);
      keep();
      S.last = res;
      S.phase = "show";
      onMsg({ t: "fin", n: S.n, res, delivered, shop: publicSave(t(), peelTask) });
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
  if (m.t === "bought") {
    setThink(0);
    if (m.stat) {
      toast(`${STATS[m.stat].name}が レベル${m.lv} に！（${STATS[m.stat].word(m.lv)}）`, "up");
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
  if (dots._k !== key) {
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
  setText($("coins"), String(sh.coins));
  setText($("lvTitle"), room.practice ? "ピーラー（練習）" : "ピーラー");
  setText($("lvW"), `刃の幅 Lv${sh.level.width}`);
  setText($("lvS"), `切れ味 Lv${sh.level.sharp}`);
  setText($("lvF"), `しあげ Lv${sh.level.finish}`);
  setText($("today"), String(sh.today || 0));
  setText($("delivered"), String(sh.delivered || 0));
  // 下の1行
  const msg = $("msg");
  let text = "";
  msg.className = "card";
  if (room.phase === "show" || room.phase === "shop") text = "";
  else if (room.turn === "ai" && room.plan) {
    text = `${aiName}のむき方: ${room.plan.words}${room.plan.fallback ? "（ゲームの代わりの作戦）" : ""}`;
    msg.className = "card ai";
  } else if (room.turn === "ai") text = "";
  else if (mine) text = drive === "idle" ? "皮を、押したままこすると、むけます。実の外側を横になぞると、回せます" : "";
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
      const k = b.dataset.stat, lv = sh.level[k], p = sh.prices[k];
      const html = p == null ? `<b>${STATS[k].name} Lv${lv}</b><span>さいこう</span>` : `<b>${STATS[k].name} Lv${lv} → ${lv + 1}</b><span>◎${p}</span>`;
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
  if (item && st) {
    // 回す（◀ ▶・← →）
    if (rotDir && !WATCH) view.rotateBy(rotDir * dt * 0.0032);
    // 指が実の上にあるとき: いまの向きで、表面のどこに当たっているかを取り直す（実が回ると、当たる所も変わる）
    if (ptr.mode === "peel") {
      ptr.hit = view.pick(ptr.x, ptr.y);
      // 実のはしをこすっている間は、その側が手前に来るように、ゆっくり回す（回しながらむく）
      if (ptr.hit && Math.abs(ptr.hit.edge) > 0.62) view.rotateBy(-Math.sign(ptr.hit.edge) * (Math.abs(ptr.hit.edge) - 0.62) * dt * 0.006);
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
      if (!st.done && ptr.mode !== "rot" && !rotDir && t - lastTurnCheck > 350) {
        lastTurnCheck = t;
        view.turnToSkin(st);
      }
      if (st.done) {
        drive = "sent";
        ptr.mode = null;
        link?.send({ t: "run", n: room.n, inputs: me.inputs, ticks: st.tick, hash: hashState(st) });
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
    ptr.y = e.clientY;
    ptr.hit = view.pick(e.clientX, e.clientY);
    if (ptr.hit) {
      ptr.mode = "peel";
      press();
    } else ptr.mode = "rot";
    e.preventDefault();
  });
  cv.addEventListener("pointermove", (e) => {
    if (ptr.mode === "rot") view.rotateBy((e.clientX - ptr.lastX) * 0.011);
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.lastX = e.clientX;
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
  });
  addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") rotDir = 0;
  });
  addEventListener("blur", () => {
    up();
    rotDir = 0;
  });
  for (const b of document.querySelectorAll("#bar .rotb")) {
    b.addEventListener("pointerdown", () => (rotDir = Number(b.dataset.rot)));
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => (rotDir = 0));
  }
  for (const b of document.querySelectorAll("#bar .up"))
    b.addEventListener("click", () => {
      sound.unlock();
      link?.send({ t: "buy", stat: b.dataset.stat });
    });
  $("snd").addEventListener("click", () => {
    sound.unlock();
    sound.setOn(!sound.on);
    $("snd").textContent = sound.on ? "音 ♪" : "音 なし";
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

connect();
requestAnimationFrame(frame);
