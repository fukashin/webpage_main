// 1 人で遊ぶ（コンピュータの相手 1〜3 人）。サーバーは要らない。外へは何も通信しない。
import { newGame, applyMove, options, cpuMove, eventText, viewOf, cardName } from "./rules/cards.js";
import { createPlayUI } from "./play-ui.js";
import { sound } from "./sound.js";

/** コンピュータの相手の名前（席の順）。 */
export const CPU_NAMES = ["ドットちゃん", "スミネ", "おとなりさん"];
/** 相手ごとの打ち筋（rules/cards.mjs の CPU_STYLES）。ドットちゃんは攻め、スミネは特別な札を取っておく、おとなりさんは ふつう。 */
export const CPU_STYLE = { ドットちゃん: "attack", スミネ: "keep", おとなりさん: "plain" };
const CPU_FORGET = 0.12; // コンピュータが ラスイチ を言いわすれる割合
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FX_SOUND = { skip: "skip", draw2: "draw2", rev: "rev", again: "again", color: "color", give: "give", forgot: "forgot", draw: "draw", play: "play" }; // ラスイチ（1 枚になった瞬間）の音は play-ui.js が鳴らす
const CPU_LINES = {
  call: ["ラスイチ！", "あと 1 枚！"],
  skip: ["とばしちゃえ！", "ごめんね〜"],
  draw2: ["+2 だよ！", "ひいてひいて〜"],
  again: ["もう 1 回！"],
  give: ["これ、あげる！"],
  color: ["色、かえるね"],
  win: ["あがり！", "やったー！"],
  forgot: ["あっ、言いわすれた…"],
};

export function startSolo(root, { onEnd, opponents = 2, fast = false } = {}) {
  const names = ["あなた", ...CPU_NAMES.slice(0, Math.max(1, Math.min(3, opponents)))];
  const g = newGame({ names, seed: (Math.random() * 2 ** 32) >>> 0 });
  let stopped = false;
  const ui = createPlayUI(root, {
    sound,
    onPick: (no, call) => {
      if (stopped) return;
      const r = applyMove(g, 0, no, call);
      if (r.ok) after(r.events);
    },
  });
  const wait = (ms) => sleep(fast ? 0 : ms);
  const model = (opts = null, waitText = "") => ({
    seats: g.players.map((p, i) => ({ name: p.name, kind: i ? "cpu" : "human", count: p.hand.length, ...(i === 0 ? { hand: p.hand } : {}) })),
    me: 0,
    view: viewOf(g, 0),
    options: opts,
    waitText,
  });
  const show = (events) => {
    const list = events.map((e) => ({ ...e, text: eventText(g, e, 0) }));
    ui.update(model());
    ui.fx(list);
    let snd = null;
    for (const e of events) if (FX_SOUND[e.type]) snd = FX_SOUND[e.type];
    if (snd) sound(snd);
    // コンピュータのひとこと
    const actor = events[0]?.seat;
    if (actor > 0) {
      const key = ["win", "call", "forgot", "draw2", "skip", "give", "again", "color"].find((k) => events.some((e) => e.type === k));
      const pool = CPU_LINES[key];
      if (pool) ui.say(actor, pool[Math.floor(Math.random() * pool.length)]);
    }
  };
  const special = (events) => events.some((e) => ["skip", "draw2", "rev", "again", "color", "give", "forgot"].includes(e.type));

  async function after(events) {
    show(events);
    await wait(special(events) ? 1300 : 650);
    loop();
  }
  async function loop() {
    if (stopped) return;
    if (g.phase === "over") {
      ui.update(model());
      sound(g.winner === 0 ? "win" : "lose");
      await wait(1400);
      return onEnd?.({ winner: g.winner, rank: g.rank, names, end: g.end, cards: g.players.map((p) => p.hand.length), turns: g.turnNo });
    }
    if (g.turn === 0) {
      ui.update(model(options(g, 0)));
      return;
    }
    ui.update(model(null, `${g.players[g.turn].name}が考え中…`));
    await wait(700 + Math.random() * 500);
    if (stopped) return;
    const m = cpuMove(g, g.turn, CPU_FORGET, CPU_STYLE[g.players[g.turn].name] || "plain");
    const r = applyMove(g, g.turn, m.no, m.call);
    after(r.events);
  }
  ui.update(model(null, "くばったよ。はじまるよ！"));
  ui.fx([{ type: "start", text: `はじめの札は ${cardName(g.pile[0])}。${g.turn === 0 ? "あなた" : g.players[g.turn].name}から` }]);
  setTimeout(loop, fast ? 0 : 900);
  return {
    stop: () => (stopped = true),
    game: g,
  };
}
