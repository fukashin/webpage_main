// 見る用の画面（?watch=1）と、サーバーの人の席（?play=1&name=なまえ）。配信の枠（幅÷高さ = 1.42）に入れる表示。
// 手元のサーバー（8799）につないで、盤・4 色の石の数・いまの番・置いた所とひっくり返った石・かけ声を出す。
//   ?watch=1&safeR=10&safeB=14 … 右と下に取る空き（枠の幅・高さに対する %）。配信で、右のキャラと下の字幕に隠れない所だけを使う。
//                                書かなければ 右 10%・下 14%（かってに番付と同じ。配信調整が、配信の画面に重ねて確かめた値）。0 で枠いっぱい
//   ?watch=1&names=0           … 名前・字・かけ声を出さない（サムネの絵を撮るとき用）
//   ?play=1&name=なまえ        … 人の席でつなぐ（サーバーを --human 1 などで立てたとき）。自分の番に、光っている所を押して置く
// サイトに置いた写し（この PC・家の中の網でないアドレス）では、つながない。

import { COLORS, posName, isCorner } from "./rules/board.js";
import { isLocalHost } from "./rules/host.js";
import { createBoard, stoneEl, el, gainText } from "./board.js";
import { sfx, setOn } from "./sound.js";

const W = 1420, H = 1000;
const BIG = 6; // ごっそり！ と出す数

export function startWatch(qs) {
  const playMode = qs.get("play") === "1";
  document.getElementById("watch").hidden = false;
  if (qs.get("names") === "0") document.documentElement.classList.add("nonames");
  setOn(playMode); // 見る用の画面は音を出さない（配信側が声と音を持つ）。人の席は出す
  const stage = document.getElementById("stage");
  const pct = (k, max) => (qs.get(k) != null && qs.get(k) !== "" && Number.isFinite(Number(qs.get(k))) ? Math.max(0, Math.min(max, Number(qs.get(k)))) : null);
  const safeR = pct("safeR", 20), safeB = pct("safeB", 25);
  if (safeR != null) stage.style.setProperty("--sr", Math.max(20, (W * safeR) / 100) + "px");
  if (safeB != null) stage.style.setProperty("--sb", Math.max(16, (H * safeB) / 100) + "px");

  // ---- 台を組む ----
  const head = el("div", "whead");
  const title = el("div", "game");
  title.innerHTML = '<span class="k1">よ</span><span class="k2">つ</span><span class="k3">い</span><span class="k4">ろ</span> ぬりかえ';
  const tRound = el("div", "tag"), tMove = el("div", "tag"), tPrac = el("div", "tag prac", "れんしゅう");
  head.append(title, tRound, tMove, tPrac);
  const bhost = el("div", "wb");
  const side = el("div", "side");
  const panels = el("div");
  panels.style.cssText = "display:flex;flex-direction:column;gap:10px;flex:1 1 auto;min-height:0";
  const ticker = el("div", "ticker");
  side.append(panels, ticker);
  const wait = el("div", "wwait");
  const res = el("div", "wres");
  res.hidden = true;
  stage.append(head, bhost, side, wait, res);

  const fit = () => {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    stage.style.transform = `translate(${(window.innerWidth - W * s) / 2}px, ${(window.innerHeight - H * s) / 2}px) scale(${s})`;
  };
  window.addEventListener("resize", fit);
  fit();

  if (!isLocalHost(location.hostname)) {
    wait.textContent = "この画面は、配信用です（手元のサーバーにつないで動きます）";
    return;
  }

  // ---- つなぐ ----
  let ws = null, st = null, board = null, size = 0, round = -1, shownMove = -1, shown = null, pp = [], you = 0, busyAnim = Promise.resolve(), denied = null;
  const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws` + (playMode ? `?play=1&name=${encodeURIComponent(qs.get("name") || "あなた")}` : "");
  const connect = () => {
    ws = new WebSocket(url);
    ws.onmessage = (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.t === "deny") {
        denied = m.why;
        wait.hidden = false;
        wait.textContent = `入れませんでした: ${m.why}`;
        return;
      }
      if (m.t === "room") {
        if (m.you) you = m.you;
        busyAnim = busyAnim.then(() => show(m));
      }
    };
    ws.onclose = () => {
      if (denied) return;
      wait.hidden = false;
      wait.textContent = "サーバーにつながっていません（node server/server.mjs を動かすと、ここに出ます）";
      setTimeout(connect, 2000);
    };
  };
  connect();

  function buildPanels(m) {
    panels.innerHTML = "";
    pp = m.players.map((p, i) => {
      const k = i + 1;
      const box = el("div", "pp k" + k);
      const big = el("div", "big");
      big.append(stoneEl(k));
      const nm = el("div", "nm");
      const ct = el("div", "ct");
      const sub = el("div", "sub");
      const say = el("div", "say");
      const bar = el("div", "bar");
      bar.append(el("i"));
      box.append(big, nm, ct, sub, say, bar);
      panels.append(box);
      return { box, nm, ct, sub, say, bar: bar.firstChild };
    });
  }

  let timerRaf = 0;
  function runTimer(m) {
    cancelAnimationFrame(timerRaf);
    for (const p of pp) p.bar.style.width = "0";
    if (!m.turn || !m.ask_ms || !(m.phase === "think" || m.phase === "wrap")) return;
    const end = performance.now() + m.left_ms, bar = pp[m.turn - 1]?.bar;
    if (!bar) return;
    const tick = () => {
      const left = Math.max(0, end - performance.now());
      bar.style.width = `${(100 * left) / m.ask_ms}%`;
      if (left > 0) timerRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  const nameOf = (m, k) => (k === you && playMode ? "あなた" : m.players[k - 1].name || `${COLORS[k - 1].name}の席`);

  function drawPanels(m, pops = {}) {
    const c = m.counts || [];
    const sorted = [...m.players.keys()].map((i) => i + 1).sort((a, b) => (c[b] || 0) - (c[a] || 0));
    const rankOf = (k) => 1 + sorted.filter((j) => (c[j] || 0) > (c[k] || 0)).length;
    m.players.forEach((p, i) => {
      const k = i + 1, P = pp[i];
      if (!P) return;
      P.nm.textContent = nameOf(m, k);
      P.ct.innerHTML = c.length ? `${c[k]}<small>個</small>` : "";
      const think = m.turn === k && (m.phase === "think" || m.phase === "wrap");
      const state = !p.here ? "まだ来ていない" : think ? (m.phase === "wrap" ? "ひとこと" : p.kind === "human" ? "えらび中…" : "考え中…") : m.turn === k && m.phase === "speak" ? "しゃべり中" : "";
      const kind = p.kind === "cpu" ? "CPU" : p.kind === "human" ? "人" : "AI";
      P.sub.innerHTML = "";
      if (c.length && m.phase !== "wait") P.sub.append(el("span", "rk" + (rankOf(k) === 1 ? " r1" : ""), `${rankOf(k)} 位`));
      P.sub.append(el("span", null, `${COLORS[k - 1].name}・${kind}`));
      if (p.wins) P.sub.append(el("span", "wins", `★${p.wins}`));
      if (state) P.sub.append(el("span", "state" + (think ? " think" : ""), state));
      P.box.classList.toggle("turn", m.turn === k && m.phase !== "result" && m.phase !== "done");
      P.box.classList.toggle("out", c.length > 0 && c[k] === 0 && m.phase !== "wait");
      const line = (m.wraps && m.wraps[k]) || (m.lines && m.lines[k]) || (m.chat && m.chat.color === k ? m.chat.text : "");
      if (P.say.textContent !== line) P.say.textContent = line || "";
      P.say.classList.toggle("now", !!(m.saying && m.saying.color === k));
      if (pops[k]) {
        const pop = el("span", "pop " + (pops[k] > 0 ? "plus" : "minus"), (pops[k] > 0 ? "+" : "") + pops[k]);
        P.box.append(pop);
        setTimeout(() => pop.remove(), 1600);
        if (pops[k] <= -3) {
          P.box.classList.remove("hurt");
          void P.box.offsetWidth;
          P.box.classList.add("hurt");
        }
      }
    });
  }

  async function show(m) {
    const prev = st;
    st = m;
    tPrac.hidden = !m.practice;
    if (m.phase === "wait" || !m.cells) {
      wait.hidden = false;
      const need = m.players.filter((p) => p.kind !== "cpu");
      const here = need.filter((p) => p.here).length;
      wait.innerHTML = "";
      wait.append(el("div", null, `そろうのを待っています（${here} / ${need.length}）`));
      if (!pp.length || pp.length !== m.players.length) buildPanels(m);
      drawPanels({ ...m, counts: null });
      tRound.textContent = "じゅんび中";
      tMove.hidden = true;
      res.hidden = true;
      runTimer(m);
      return;
    }
    wait.hidden = true;
    tMove.hidden = false;
    if (m.n !== round || m.size !== size || !board) {
      // 新しい勝負
      round = m.n;
      size = m.size;
      board = createBoard(bhost, size, { onPick: playMode ? (i) => ws.send(JSON.stringify({ t: "put", idx: i })) : null });
      shown = m.cells.slice();
      board.set(shown);
      shownMove = m.move_no;
      buildPanels(m);
      res.hidden = true;
    }
    tRound.textContent = `${m.n} 回目`;
    tMove.textContent = `${m.move_no} 手目・空き ${m.cells.filter((v) => v === 0).length}`;
    const pops = {};
    let anim = null;
    if (m.move_no !== shownMove && m.last) {
      if (m.move_no === shownMove + 1 && shown && shown[m.last.idx] === 0) {
        const before = countOf(shown, m.players.length);
        board.hints([]);
        board.preview([]);
        anim = board.play(m.last.idx, m.last.color, m.last.flips, m.last.flips.length < BIG);
        sfx.put();
        const after = countOf(m.cells, m.players.length);
        for (let k = 1; k <= m.players.length; k++) if (after[k] !== before[k]) pops[k] = after[k] - before[k];
        ticker.innerHTML = "";
        ticker.append(stoneEl(m.last.color, "solo"), document.createTextNode(` ${nameOf(m, m.last.color)}が ${m.last.at} に置いて、${m.last.flips.length} 個 ぬりかえた${m.last.sub ? "（時間切れ・ゲームが代わりに置いた）" : ""}`));
        shoutFor(m, before, after);
      } else board.set(m.cells);
      shown = m.cells.slice();
      shownMove = m.move_no;
    } else if (!anim) board.set(m.cells);
    if (anim) {
      // 返る動きのとちゅうで数が変わるように、少し待ってから数を出す
      drawPanels({ ...m, counts: countOf(prevCellsOr(prev, m), m.players.length) });
      await new Promise((r) => setTimeout(r, 380));
    }
    drawPanels(m, pops);
    runTimer(m);
    // パス
    if (m.phase === "pass" && m.passed && m.passed.length && (!prev || prev.phase !== "pass")) {
      const c = m.counts;
      const who = m.passed.filter((k) => c[k] > 0).map((k) => nameOf(m, k));
      if (who.length) board.shout(`${who.join("・")}\nパス`, "pass", 1500);
    }
    // 人の席: 自分の番
    if (playMode) {
      const mine = you && m.turn === you && m.phase === "think" && m.options;
      board.hints(mine ? m.options : [], you);
      if (mine && !(prev && prev.turn === you && prev.phase === "think")) {
        sfx.turn();
        ticker.innerHTML = "";
        ticker.append(stoneEl(you, "solo"), document.createTextNode(" あなたの番！ 光っている所を押して置こう"));
      }
    }
    // おしまい
    if (m.result && (m.phase === "result" || m.phase === "wrap" || m.phase === "done")) {
      if (res.hidden) showResult(m);
    } else res.hidden = true;
    if (anim) await anim;
  }

  const prevCellsOr = (prev, m) => (prev && prev.cells && prev.n === m.n ? prev.cells : m.cells);
  const countOf = (cells, np) => {
    const c = new Array(np + 1).fill(0);
    for (const v of cells) c[v]++;
    return c;
  };

  function shoutFor(m, before, after) {
    const L = m.last;
    const wiped = Object.keys(L.from).map(Number).filter((k) => after[k] === 0 && before[k] > 0);
    if (wiped.length) {
      board.shout(wiped.map((k) => `${nameOf(m, k)}の石が`).join("\n") + "\n全部ひっくり返された！", "wipe", 2600);
      sfx.ouch();
      return;
    }
    if (L.flips.length >= BIG) {
      const most = Object.entries(L.from).sort((a, b) => b[1] - a[1])[0];
      board.shout(`ごっそり！\n${gainText(L.flips.length)}` + (most && most[1] >= 4 ? `\n${nameOf(m, Number(most[0]))}から ${most[1]} まい` : ""), "big", 2000);
      sfx.big();
      return;
    }
    if (isCorner(m.size, L.idx)) board.shout("かど ゲット！", "corner", 1400);
  }

  function showResult(m) {
    res.innerHTML = "";
    const top = m.result.filter((x) => x.rank === 1);
    res.append(el("h2", null, top.length > 1 ? "1 位が ならんだ！" : `${nameOf(m, top[0].color)}の勝ち！`));
    const ol = el("ol", "rank");
    for (const x of m.result) {
      const li = el("li", x.color === you ? "me" : "");
      li.append(el("span", "no", `${x.rank} 位`), stoneEl(x.color, "solo"), el("span", "nm", nameOf(m, x.color)), el("span", "st", `${x.stones} 個`));
      ol.append(li);
    }
    res.append(ol);
    res.hidden = false;
    if (playMode) (you && m.result.find((x) => x.color === you)?.rank === 1 ? sfx.win() : sfx.lose());
  }
}
