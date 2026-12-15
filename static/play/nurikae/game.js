// 人が 1 人で、CPU（1〜3 人）と遊ぶ画面。サーバーは要らない（どこにも通信しない）。
//   ?players=4&seat=2&level=hard … 設定を決めて、すぐ始める（ふつうは、はじめの画面で選ぶ）

import { COLORS, newGame, play, counts, ranking, flipsAt, legalMoves, ensureTurn, isCorner, posName } from "./rules/board.js";
import { cpuPick, LEVELS, STYLES } from "./rules/cpu.js";
import { createBoard, stoneEl, el, gainText } from "./board.js";
import { sfx, setOn, isOn } from "./sound.js";
import { loadSave, writeSave, recordGame, soundOn, setSound } from "./store.js";
import { sendScore } from "./score.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** ごっそり！ と大きく出す、ひっくり返った数 */
export const BIG_FLIPS = 6;

/**
 * 1 人用の相手（いろかずラスイチの 1 人用と同じ顔ぶれ。相手が 1 人なら ドットちゃん、2 人なら ＋スミネ、3 人なら ＋おとなりさん）。
 * 打ち筋（rules/cpu.mjs の STYLES）も 1 人ずつちがう。seat は好きな色（その色が空いていれば、そこに入る）。
 */
export const CPU_CAST = [
  { name: "ドットちゃん", style: "greedy", seat: 1 },
  { name: "スミネ", style: "corner", seat: 2 },
  { name: "おとなりさん", style: "plain", seat: 0 },
];
/** 人数と自分の色から、色ごとの相手を決める。返すのは [色の番号] → {name, style}（自分の色は null）。 */
export function castFor(players, me) {
  const out = new Array(players + 1).fill(null);
  const free = [];
  for (let k = 1; k <= players; k++) if (k !== me) free.push(k);
  const use = CPU_CAST.slice(0, free.length);
  const rest = [];
  for (const c of use) {
    const at = free.indexOf(c.seat);
    if (at >= 0) (out[c.seat] = c), free.splice(at, 1);
    else rest.push(c);
  }
  rest.forEach((c, i) => (out[free[i]] = c));
  return out;
}

export function startGame(qs) {
  const save = loadSave();
  const set = { ...save.set };
  setOn(soundOn());
  for (const b of document.querySelectorAll(".snd")) {
    const show = () => (b.textContent = isOn() ? "🔊" : "🔈");
    show();
    b.addEventListener("click", () => {
      setOn(!isOn());
      setSound(isOn());
      for (const x of document.querySelectorAll(".snd")) x.textContent = isOn() ? "🔊" : "🔈";
      sfx.turn();
    });
  }

  // ---- はじめの画面 ----
  {
    // かざりの小さい盤（4 色が まざった所）
    const mini = createBoard($("mini"), 6, { coords: false });
    mini.set([0, 0, 0, 0, 0, 0, 0, 2, 3, 0, 1, 0, 0, 4, 1, 2, 4, 0, 0, 3, 3, 1, 2, 0, 0, 1, 4, 4, 2, 0, 0, 0, 0, 0, 0, 0]);
    mini.hints([9, 26], 1);
  }
  const seg = (host, items, get, put) => {
    host.innerHTML = "";
    for (const it of items) {
      const b = el("button", get() === it.v ? "on" : "");
      b.type = "button";
      if (it.k) b.append(stoneEl(it.k, "solo"));
      b.append(document.createTextNode(it.label));
      b.addEventListener("click", () => {
        put(it.v);
        drawHome();
      });
      host.append(b);
    }
  };
  function drawHome() {
    set.seat = Math.min(set.seat, set.players);
    seg($("segPlayers"), [2, 3, 4].map((v) => ({ v, label: `${v} 人` })), () => set.players, (v) => (set.players = v));
    seg($("segSeat"), COLORS.slice(0, set.players).map((c) => ({ v: c.id, k: c.id, label: `${c.id} 番目` })), () => set.seat, (v) => (set.seat = v));
    seg($("segLevel"), LEVELS.map((l) => ({ v: l.id, label: l.name })), () => set.level, (v) => (set.level = v));
    seg($("segPeek"), [{ v: false, label: "すぐ置く" }, { v: true, label: "みてから置く" }], () => !!set.peek, (v) => (set.peek = v));
    const cast = castFor(set.players, set.seat);
    const foes = cast.map((c, k) => c && `${stoneEl(k, "solo").outerHTML}${c.name}（${STYLES.find((x) => x.id === c.style).name}）`).filter(Boolean).join("・");
    $("stats").innerHTML = `あいて: ${foes}<br>` + (save.played ? `これまで <b>${save.played}</b> 回あそんで、1 位は <b>${save.wins}</b> 回` : "はじめは 4 人・やさしい が おすすめ");
  }
  drawHome();
  $("go").addEventListener("click", () => begin());

  // ---- 遊ぶ ----
  let run = 0; // 勝負の番号（やめた勝負の続きを止めるため）
  let g = null, board = null, me = 1, names = [], cast = [], pick = null;
  const chips = [];

  function begin() {
    save.set = { ...set };
    writeSave(save);
    $("home").hidden = true;
    $("play").hidden = false;
    $("result").hidden = true;
    window.scrollTo(0, 0);
    const id = ++run;
    me = set.seat;
    g = newGame(set.players);
    ensureTurn(g);
    cast = castFor(set.players, me);
    names = COLORS.slice(0, set.players).map((c) => (c.id === me ? "あなた" : cast[c.id].name));
    $("ptitle").textContent = `${set.players} 人・${LEVELS.find((l) => l.id === set.level).name}`;
    // 石の数のふだ
    const ch = $("chips");
    ch.innerHTML = "";
    ch.style.setProperty("--np", set.players);
    chips.length = 0;
    for (let k = 1; k <= set.players; k++) {
      const c = el("div", "chip k" + k);
      const nm = el("div", "nm", names[k - 1]);
      const ct = el("div", "ct");
      ct.append(stoneEl(k, "solo"), el("b", null, "0"));
      const bar = el("div", "bar");
      bar.append(el("i"));
      c.append(nm, ct, bar);
      ch.append(c);
      chips.push(c);
    }
    board = createBoard($("pboard"), g.n, {
      onPick: (i) => pick && pick(i),
      onHover: (i) => !set.peek && board.preview(i >= 0 && g.turn === me ? flipsAt(g, me, i) : []),
    });
    board.set(g.cells);
    drawChips();
    loop(id);
  }

  function drawChips(pops = {}) {
    const c = counts(g);
    const total = c.slice(1).reduce((a, b) => a + b, 0) || 1;
    chips.forEach((chip, i) => {
      const k = i + 1;
      chip.querySelector(".ct b").textContent = c[k];
      chip.querySelector(".bar i").style.width = `${(100 * c[k]) / total}%`;
      chip.classList.toggle("turn", !g.over && g.turn === k);
      chip.classList.toggle("out", c[k] === 0);
      if (pops[k]) {
        const p = el("span", "pop " + (pops[k] > 0 ? "plus" : "minus"), (pops[k] > 0 ? "+" : "") + pops[k]);
        chip.append(p);
        setTimeout(() => p.remove(), 1300);
        if (pops[k] < 0) {
          chip.classList.remove("hurt");
          void chip.offsetWidth;
          chip.classList.add("hurt");
        }
      }
    });
  }

  const say = (html) => ($("msg").innerHTML = html);
  const who = (k) => `<span class="stone c${k} solo">${stoneEl(k).innerHTML}</span> ${names[k - 1]}`;

  async function loop(id) {
    while (id === run && !g.over) {
      const k = g.turn;
      let idx;
      if (k === me) {
        const list = legalMoves(g, k).map((m) => m.idx);
        board.hints(list, k);
        for (const c of board.cells) c.tabIndex = c.classList.contains("hint") ? 0 : -1;
        say(set.peek ? `あなたの番。<b>光っている所</b>を おすと、変わる石が光るよ` : `あなたの番。<b>光っている所</b>に置けるよ`);
        sfx.turn();
        // おくまえに みる: 1 回目は えらぶだけ（変わる石が光る）。同じ所を もう 1 回おすと置く
        let sel = -1;
        idx = await new Promise((r) => (pick = (i) => {
          if (!set.peek || i === sel) return r(i);
          sel = i;
          const f = flipsAt(g, me, i);
          board.select(i, f);
          say(`<b>${posName(g.n, i)}</b> に置くと <b>${f.length} まい</b> 変わるよ。<b>もう 1 回 おすと 置く</b>`);
        }));
        pick = null;
        board.hints([]);
        board.select(-1);
        for (const c of board.cells) c.tabIndex = -1;
      } else {
        say(`${who(k)} が考え中 <span class="think"><i></i><i></i><i></i></span>`);
        await sleep(set.level === "hard" ? 750 : 600);
        if (id !== run) return;
        idx = cpuPick(g, k, set.level, Math.random, cast[k].style);
      }
      if (id !== run) return;
      const before = counts(g);
      const rec = play(g, idx);
      sfx.put();
      say(`${who(k)} が <b>${posName(g.n, idx)}</b> に置いて、<b>${rec.flips.length} まい</b> ぬりかえた`);
      setTimeout(() => sfx.flips(rec.flips.length), 0);
      await board.play(idx, k, rec.flips, rec.flips.length < BIG_FLIPS); // ごっそり！ のときは、大きい文字に まい数を入れる
      if (id !== run) return;
      const after = counts(g);
      const pops = {};
      for (let j = 1; j <= g.players; j++) if (after[j] !== before[j]) pops[j] = after[j] - before[j];
      drawChips(pops);
      // 大きい出来事
      const wiped = Object.keys(rec.from).map(Number).filter((j) => after[j] === 0);
      if (wiped.length) {
        board.shout(wiped.map((j) => (j === me ? "あなたの石が" : `${names[j - 1]}の石が`)).join("\n") + "\nぜんぶ ひっくり返された！", "wipe", 2000);
        sfx.ouch();
        await sleep(1500);
      } else if (rec.flips.length >= BIG_FLIPS) {
        board.shout(`ごっそり！\n${gainText(rec.flips.length)}`, "big");
        sfx.big();
        await sleep(900);
      } else if (isCorner(g.n, idx)) {
        board.shout("かど ゲット！", "corner", 1200);
        await sleep(600);
      } else if (rec.from[me] >= 4) {
        sfx.ouch();
      }
      for (const p of rec.over ? [] : rec.passed) {
        if (id !== run) return;
        if (after[p] === 0) continue; // 石が 0 個の人は、だまって とばす
        board.shout(`${p === me ? "あなた" : names[p - 1]}は 置ける所が無いので パス`, "pass", 1300);
        sfx.pass();
        await sleep(1200);
      }
      drawChips();
      await sleep(k === me ? 120 : 220);
    }
    if (id === run) finish();
  }

  function finish() {
    drawChips();
    const rk = ranking(g);
    const mine = rk.find((x) => x.color === me);
    const tie = rk.filter((x) => x.rank === 1).length > 1;
    $("rtitle").textContent = mine.rank === 1 ? (tie ? "1 位（ならんだ）！" : "あなたの勝ち！") : `${mine.rank} 位`;
    const list = $("rlist");
    list.innerHTML = "";
    for (const x of rk) {
      const li = el("li", x.color === me ? "me" : "");
      li.append(el("span", "no", `${x.rank} 位`), stoneEl(x.color, "solo"), el("span", "nm", names[x.color - 1]), el("span", "st", `${x.stones} 個`));
      list.append(li);
    }
    recordGame(save, g.players, mine.rank, mine.stones);
    writeSave(save);
    if (mine.rank === 1) sendScore("wins", save.wins);
    say(mine.rank === 1 ? "やったね！" : "おしまい");
    setTimeout(() => {
      $("result").hidden = false;
      mine.rank === 1 ? sfx.win() : sfx.lose();
    }, 700);
  }

  $("again").addEventListener("click", () => begin());
  const toHome = () => {
    run++;
    pick = null;
    $("play").hidden = true;
    $("result").hidden = true;
    $("home").hidden = false;
    drawHome();
  };
  $("home2").addEventListener("click", toHome);
  $("quit").addEventListener("click", toHome);

  // アドレスで設定を決めたときは、すぐ始める
  if (qs.get("players") || qs.get("seat") || qs.get("level")) {
    const p = Number(qs.get("players"));
    if ([2, 3, 4].includes(p)) set.players = p;
    const s = Number(qs.get("seat"));
    if (s >= 1 && s <= set.players) set.seat = s;
    if (LEVELS.some((l) => l.id === qs.get("level"))) set.level = qs.get("level");
    set.seat = Math.min(set.seat, set.players);
    begin();
  }
}
