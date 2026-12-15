// いろかずラスイチ の決まり（ブラウザ・サーバー・テストが同じ物を使う）。外へは何も通信しない。
//
// 遊び方の型は「同じ色か同じ数字を出して、手札を先になくす」（昔からあるクレイジーエイトの型）。
// 札の名前・色・見た目・特別な札（てん・せん）は、ドットピアのオリジナル。
//
//   4 色（ひまわり・そら・もも・ミント）× 数字 0〜9 ＋ 特別な札。ぜんぶで 100 枚。
//   手番では、場の札と「同じ色」か「同じ数字（特別な札なら同じ種類）」の札を 1 枚出す。いろかえ は、いつでも出せる。
//   出せる札が無いときだけ、山から 1 枚引く。引いた札が出せるなら、そのまま出す（出せなければ、番はおしまい）。
//   出して残りが 1 枚になったら「ラスイチ！」と言う。言いわすれたら、罰として 2 枚引く。
//   だれかの手札が 0 枚になったら、その人の勝ち。番の数が上限に来たら、手札がいちばん少ない人の勝ち。
//
// 状態（state）は、ただの JSON（関数も Map も入れない）。乱数の種も state の中に持つので、同じ種なら同じ回になる。

export const COLORS = ["sun", "sky", "peach", "mint"];
export const COLOR_INFO = {
  sun: { name: "ひまわり", mark: "★", hex: "#f0a500", ink: "#6b4300" },
  sky: { name: "そら", mark: "▲", hex: "#2f80e0", ink: "#0e3a72" },
  peach: { name: "もも", mark: "♥", hex: "#ec5f9e", ink: "#7a1748" },
  mint: { name: "ミント", mark: "◆", hex: "#1fb59b", ink: "#0b5c4e" },
};
/** 札の種類。num 以外が特別な札。 */
export const KIND_INFO = {
  num: { name: "数字", about: "" },
  skip: { name: "とばす", about: "つぎの人の番を とばす" },
  rev: { name: "ぎゃく", about: "まわる向きを ぎゃくにする（2 人のときは、もう 1 回）" },
  draw2: { name: "+2", about: "つぎの人が 2 枚ひいて、番を とばされる" },
  dot: { name: "てん", about: "ドットちゃんの点。出した人が、もう 1 回" },
  line: { name: "せん", about: "スミネの線。手札から 1 枚えらんで、つぎの人に わたす" },
  wild: { name: "いろかえ", about: "いつでも出せる。つぎの色を 4 色からえらぶ" },
};
export const HAND = 5; // はじめに配る枚数
export const CALL_PENALTY = 2; // ラスイチの言いわすれで引く枚数
export const MAX_TURNS = 60; // 番の数の上限（ここで、手札がいちばん少ない人の勝ち）
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

/** 山の札を作る（100 枚）。色ごとに 0 が 1 枚・1〜9 が 2 枚ずつ・とばす・ぎゃく・+2・てん・せん が 1 枚ずつ。いろかえ 4 枚。 */
export function makeDeck() {
  const out = [];
  let k = 0;
  const add = (color, kind, n = null) => out.push({ id: "c" + ++k, color, kind, n });
  for (const c of COLORS) {
    add(c, "num", 0);
    for (let n = 1; n <= 9; n++) add(c, "num", n), add(c, "num", n);
    for (const kind of ["skip", "rev", "draw2", "dot", "line"]) add(c, kind);
  }
  for (let i = 0; i < 4; i++) add(null, "wild");
  return out;
}

// ---- 乱数（state.rs に種を持つ。mulberry32） ----
export function rand(state) {
  let t = (state.rs = (state.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(state, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(state) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---- 札の呼び名 ----
export const colorName = (c) => COLOR_INFO[c]?.name || "";
/** 「そら の 5」「もも の とばす」「いろかえ」。 */
export function cardName(card) {
  if (!card) return "";
  if (card.kind === "wild") return "いろかえ";
  return `${colorName(card.color)} の ${card.kind === "num" ? card.n : KIND_INFO[card.kind].name}`;
}
/** 短い呼び名（「そら5」「ももとばす」）。AI に渡す一覧で使う。 */
export const cardShort = (card) => (card.kind === "wild" ? "いろかえ" : colorName(card.color) + (card.kind === "num" ? card.n : KIND_INFO[card.kind].name));

// ---- 回を始める ----
/**
 * 新しい回。names は 2〜4 人の名前（席の順＝まわる順）。
 * seed: 乱数の種（同じなら同じ回）。first: はじめの番の席（省くと乱数）。hand: 配る枚数。maxTurns: 番の数の上限。
 */
export function newGame({ names, seed = 1, first = null, hand = HAND, maxTurns = MAX_TURNS } = {}) {
  if (!Array.isArray(names) || names.length < MIN_PLAYERS || names.length > MAX_PLAYERS) throw new Error(`人数は ${MIN_PLAYERS}〜${MAX_PLAYERS} 人`);
  const state = { v: 1, rs: seed >>> 0 || 1, players: names.map((name) => ({ name: String(name), hand: [] })), deck: [], pile: [], color: null, dir: 1, turn: 0, again: false, turnNo: 0, maxTurns, phase: "play", winner: null, rank: null, end: null };
  state.deck = shuffle(state, makeDeck());
  for (let r = 0; r < hand; r++) for (const p of state.players) p.hand.push(state.deck.pop());
  // はじめの札は、数字の札が出るまでめくる（めくった特別な札は、山の底へ）
  const skipped = [];
  let top;
  while ((top = state.deck.pop()).kind !== "num") skipped.push(top);
  state.deck.unshift(...skipped);
  state.pile.push(top);
  state.color = top.color;
  state.turn = first == null ? Math.floor(rand(state) * names.length) : ((first % names.length) + names.length) % names.length;
  for (const p of state.players) sortHand(p.hand);
  return state;
}

/** 手札の並び（色の順 → 数字 → 特別な札。いろかえ は最後）。見やすさのためだけ。 */
export function sortHand(hand) {
  const ko = { num: 0, skip: 1, rev: 2, draw2: 3, dot: 4, line: 5 };
  const key = (c) => (c.kind === "wild" ? 9999 : COLORS.indexOf(c.color) * 100 + (c.kind === "num" ? c.n : 10 + ko[c.kind]));
  return hand.sort((a, b) => key(a) - key(b) || (a.id < b.id ? -1 : 1));
}

export const top = (state) => state.pile[state.pile.length - 1];
export const nextSeat = (state, from = state.turn, steps = 1) => {
  const n = state.players.length;
  return (((from + state.dir * steps) % n) + n) % n;
};

/** その札を、いま出せるか。 */
export function canPlay(state, card) {
  if (card.kind === "wild") return true;
  if (card.color === state.color) return true;
  const t = top(state);
  if (t.kind === "wild") return false;
  if (t.kind === "num") return card.kind === "num" && card.n === t.n;
  return card.kind === t.kind;
}

// ---- 打てる手の一覧（AI の options・人の画面・コンピュータの相手が、同じ一覧を使う） ----
/**
 * 席 seat がいま選べる手の一覧。番でなければ空。並びは、コンピュータの相手が好む順（1 番がおすすめ。ただし理由は書かない）。
 * 1 つの手: { no, play: 札の id, color?: いろかえ の色, give?: せん で わたす札の id, draw?: true, left: 出したあとの枚数, text }
 */
export function options(state, seat) {
  if (state.phase !== "play" || seat !== state.turn) return [];
  const me = state.players[seat];
  const list = [];
  for (const c of me.hand) {
    if (!canPlay(state, c)) continue;
    if (c.kind === "wild") for (const col of COLORS) list.push({ play: c.id, color: col, left: me.hand.length - 1 });
    else if (c.kind === "line" && me.hand.length >= 2) {
      for (const g of me.hand) if (g.id !== c.id) list.push({ play: c.id, give: g.id, left: me.hand.length - 2 });
    } else list.push({ play: c.id, left: me.hand.length - 1 });
  }
  if (!list.length) list.push({ draw: true, left: me.hand.length + (state.deck.length + state.pile.length > 1 ? 1 : 0) });
  // 好みの順に並べる（同じ点なら、手札の並び順）
  const scored = list.map((o, i) => ({ o, s: score(state, seat, o), i }));
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  return scored.map(({ o }, i) => ({ no: i + 1, ...o, text: optionText(state, seat, o) }));
}

function findCard(state, seat, id) {
  return state.players[seat].hand.find((c) => c.id === id) || null;
}

/** 手の説明（そのまま読める日本語）。 */
export function optionText(state, seat, o) {
  if (o.draw) return "出せる札が無いので、山から 1 枚ひく（ひいた札が出せるなら、そのまま出る）";
  const c = findCard(state, seat, o.play);
  let s = `${cardName(c)} を出す`;
  if (c.kind === "wild") s = `いろかえ を出して、色を ${colorName(o.color)} にする`;
  if (c.kind === "line") s += o.give ? `。${cardName(findCard(state, seat, o.give))} を ${state.players[nextSeat(state, seat)].name}に わたす` : "（わたす札は無い）";
  if (c.kind === "skip") s += `（${state.players[nextSeat(state, seat)].name}の番を とばす）`;
  if (c.kind === "draw2") s += `（${state.players[nextSeat(state, seat)].name}が 2 枚ひく）`;
  if (c.kind === "rev") s += state.players.length === 2 ? "（2 人なので、もう 1 回）" : "（まわる向きが ぎゃくになる）";
  if (c.kind === "dot") s += "（もう 1 回）";
  if (o.left === 0) s += "。これで あがり";
  else if (o.left === 1) s += "。残り 1 枚になる（ラスイチ と言う）";
  return s;
}

/** コンピュータの相手の好み（大きいほど先）。かんたんな決まりだけ。 */
function score(state, seat, o) {
  if (o.draw) return 0;
  const me = state.players[seat];
  const c = findCard(state, seat, o.play);
  const rest = me.hand.filter((x) => x.id !== o.play && x.id !== o.give);
  const nextCount = state.players[nextSeat(state, seat)].hand.length;
  const sameColor = (col) => rest.filter((x) => x.color === col).length;
  if (o.left === 0) return 1000; // あがれるなら、あがる
  let s;
  if (c.kind === "num") s = 10 + c.n * 0.1;
  else if (c.kind === "wild") s = 2;
  else if (c.kind === "line") s = 14;
  else if (c.kind === "dot") s = rest.some((x) => x.kind === "wild" || x.color === c.color || x.kind === "dot") ? 15 : 8;
  else s = 11 + (nextCount <= 2 ? 6 : 0); // とばす・ぎゃく・+2 は、つぎの人があがりそうなときに出す
  s += sameColor(o.color || c.color) * (c.kind === "wild" ? 2 : 1);
  if (o.give) {
    const g = findCard(state, seat, o.give);
    if (g.kind === "wild") s -= 12;
    else if (g.kind !== "num") s -= 3;
    else s += g.n * 0.05 - sameColor(g.color) * 0.5; // 大きい数字・少ない色の札を わたす
  }
  return s;
}

// ---- 手をうつ ----
/**
 * 席 seat が、手 no をうつ。call は「ラスイチ」を言ったか。
 * 返り値: { ok, why?, events: [...] }。events は、起きたことを順に（画面と AI への知らせの元）。
 *   play {seat, card, color}・give {seat, to, card}・draw {seat, n, cards}・call {seat}・forgot {seat, n}
 *   skip {seat, target}・rev {seat, dir}・draw2 {seat, target}・again {seat}・color {seat, color}・win {seat}・timeup {winner}
 */
export function applyMove(state, seat, no, call = false) {
  if (state.phase !== "play") return { ok: false, why: "回は おしまい", events: [] };
  if (seat !== state.turn) return { ok: false, why: "番ではない", events: [] };
  const o = options(state, seat).find((x) => x.no === Number(no));
  if (!o) return { ok: false, why: "一覧に無い手", events: [] };
  const ev = [];
  state.turnNo++;
  state.again = false;
  if (o.draw) {
    const got = drawCards(state, seat, 1);
    ev.push({ type: "draw", seat, n: got.length, cards: got });
    // ひいた札が出せるなら、そのまま出す（いろかえ の色・せん で わたす札は、一覧の 1 番。残り 1 枚になるなら、ゲームがラスイチを言う）
    const auto = got[0] && canPlay(state, got[0]) ? options(state, seat).find((x) => x.play === got[0].id) : null;
    if (auto) return playOption(state, seat, auto, true, ev, true);
    state.turn = nextSeat(state, seat);
    return finishTurn(state, ev);
  }
  return playOption(state, seat, o, call, ev, false);
}

function playOption(state, seat, o, call, ev, auto) {
  const me = state.players[seat];
  const n = state.players.length;
  const card = me.hand.splice(me.hand.findIndex((x) => x.id === o.play), 1)[0];
  state.pile.push(card);
  state.color = card.kind === "wild" ? o.color : card.color;
  ev.push({ type: "play", seat, card, color: state.color, ...(auto ? { auto: true } : {}) });
  const target = nextSeat(state, seat);
  if (o.give) {
    const g = me.hand.splice(me.hand.findIndex((x) => x.id === o.give), 1)[0];
    state.players[target].hand.push(g);
    sortHand(state.players[target].hand);
    ev.push({ type: "give", seat, to: target, card: g });
  }
  if (!me.hand.length) {
    ev.push({ type: "win", seat });
    return endGame(state, seat, ev);
  }
  if (me.hand.length === 1) {
    if (call) ev.push({ type: "call", seat, ...(auto ? { auto: true } : {}) });
    else {
      const got = drawCards(state, seat, CALL_PENALTY);
      ev.push({ type: "forgot", seat, n: got.length, cards: got });
    }
  }
  switch (card.kind) {
    case "skip":
      ev.push({ type: "skip", seat, target });
      state.turn = nextSeat(state, seat, 2);
      break;
    case "rev":
      state.dir = -state.dir;
      ev.push({ type: "rev", seat, dir: state.dir });
      state.turn = n === 2 ? seat : nextSeat(state, seat);
      break;
    case "draw2": {
      const got = drawCards(state, target, 2);
      ev.push({ type: "draw2", seat, target, n: got.length, cards: got });
      state.turn = nextSeat(state, seat, 2);
      break;
    }
    case "dot":
      ev.push({ type: "again", seat });
      state.turn = seat;
      break;
    case "wild":
      ev.push({ type: "color", seat, color: state.color });
      state.turn = target;
      break;
    default:
      state.turn = target;
  }
  state.again = state.turn === seat; // てん・2 人のときの とばす／ぎゃく／+2 は、同じ人の番がつづく
  return finishTurn(state, ev);
}

function finishTurn(state, ev) {
  if (state.turnNo >= state.maxTurns) {
    // 番の数の上限: 手札がいちばん少ない人の勝ち（同じなら、つぎに番が来る順で先の人）
    const order = [...Array(state.players.length).keys()].map((k) => nextSeat(state, state.turn, k));
    let best = order[0];
    for (const i of order) if (state.players[i].hand.length < state.players[best].hand.length) best = i;
    ev.push({ type: "timeup", winner: best });
    return endGame(state, best, ev);
  }
  return { ok: true, events: ev };
}

function endGame(state, winner, ev) {
  state.phase = "over";
  state.winner = winner;
  state.end = ev.some((e) => e.type === "timeup") ? "timeup" : "out";
  // 順位: 勝った人が 1 位。あとは手札の少ない順（同じ枚数は同じ順位）
  const others = state.players.map((p, i) => ({ i, c: p.hand.length })).filter((x) => x.i !== winner).sort((a, b) => a.c - b.c);
  const rank = Array(state.players.length).fill(0);
  rank[winner] = 1;
  let r = 1, prev = -1;
  others.forEach((x, k) => {
    if (x.c !== prev) r = k + 2;
    prev = x.c;
    rank[x.i] = r;
  });
  state.rank = rank;
  return { ok: true, events: ev };
}

/** 山から count 枚引く。山が無くなったら、場の札（いちばん上を残して）を切りなおす。どちらも無ければ引けない。 */
export function drawCards(state, seat, count) {
  const got = [];
  for (let k = 0; k < count; k++) {
    if (!state.deck.length && state.pile.length > 1) {
      const keep = state.pile.pop();
      state.deck = shuffle(state, state.pile);
      state.pile = [keep];
    }
    if (!state.deck.length) break;
    got.push(state.deck.pop());
  }
  state.players[seat].hand.push(...got);
  sortHand(state.players[seat].hand);
  return got;
}

// ---- コンピュータの相手 ----
/** コンピュータの相手の手（一覧の 1 番）と、ラスイチを言うか。forget は言いわすれる割合（0〜1）。 */
/**
 * コンピュータの打ち筋（1 人用の相手の性格）。手の一覧は同じで、選び方だけがちがう。
 *   plain  … 一覧の 1 番（ふつう。おとなりさん・サーバーのコンピュータの席）
 *   attack … 攻め。とばす・+2・ぎゃく・てん・せん を、出せたらすぐ出す（ドットちゃん）
 *   keep   … 取っておく。特別な札・いろかえ は、つぎの人か自分があがりそうになるまで出さない（スミネ）
 */
export const CPU_STYLES = ["plain", "attack", "keep"];
const ACTION = new Set(["skip", "draw2", "rev", "dot", "line"]);
function styleBonus(state, seat, o, style) {
  if (o.draw || o.left === 0) return 0;
  const c = findCard(state, seat, o.play);
  if (style === "attack") return ACTION.has(c.kind) ? 8 + (c.kind === "draw2" || c.kind === "skip" ? 2 : 0) : 0;
  if (style === "keep") {
    const close = state.players[nextSeat(state, seat)].hand.length <= 2 || state.players[seat].hand.length <= 3;
    if (close) return ACTION.has(c.kind) || c.kind === "wild" ? 4 : 0;
    return ACTION.has(c.kind) ? -9 : c.kind === "wild" ? -6 : 0;
  }
  return 0;
}

/** コンピュータの手。forget はラスイチを言いわすれる割合、style は打ち筋（CPU_STYLES）。 */
export function cpuMove(state, seat, forget = 0, style = "plain") {
  const list = options(state, seat);
  if (!list.length) return null;
  let o = list[0];
  if (style !== "plain") {
    let best = -Infinity;
    for (const x of list) {
      // 出せる札があるのに、ひくことはしない（取っておく子も、なにかは出す）
      const s = x.draw ? 0 : Math.max(0.5, score(state, seat, x) + styleBonus(state, seat, x, style));
      if (s > best) (best = s), (o = x);
    }
  }
  return { no: o.no, call: o.left === 1 ? rand(state) >= forget : false };
}

// ---- 見せる形 ----
/** 出来事 1 つを、そのまま読める文にする。me は、読む人の席（「あなた」にする。省くと名前）。 */
export function eventText(state, e, me = -1) {
  const who = (i) => (i === me ? "あなた" : state.players[i].name);
  const wa = (i) => who(i) + (i === me ? "は" : "は");
  switch (e.type) {
    case "play":
      return `${wa(e.seat)} ${e.auto ? "ひいた " : ""}${cardName(e.card)} を${e.auto ? "そのまま " : ""}出した${e.card.kind === "wild" ? `（色は ${colorName(e.color)}）` : ""}`;
    case "give":
      return `${wa(e.seat)} ${who(e.to)}に 1 枚わたした${me === e.seat || me === e.to ? `（${cardName(e.card)}）` : ""}`;
    case "draw":
      return e.n ? `${wa(e.seat)} 出せなくて 1 枚ひいた` : `${wa(e.seat)} 出せない。山も空っぽ`;
    case "call":
      return `${wa(e.seat)}「ラスイチ！」`;
    case "forgot":
      return `${wa(e.seat)} ラスイチを言いわすれた！ ${e.n} 枚ひく`;
    case "skip":
      return `${who(e.target)}は とばされた！`;
    case "rev":
      return state.players.length === 2 ? `ぎゃく！ ${wa(e.seat)} もう 1 回` : `ぎゃく！ まわる向きが かわった`;
    case "draw2":
      return `${who(e.target)}は 2 枚ひいて、番を とばされた！`;
    case "again":
      return `てん！ ${wa(e.seat)} もう 1 回`;
    case "color":
      return `色は ${colorName(e.color)} に`;
    case "win":
      return `${wa(e.seat)} あがり！`;
    case "timeup":
      return `番の数が上限。手札がいちばん少ない ${who(e.winner)}の勝ち`;
  }
  return "";
}

/** 画面に見せる形。hands: true なら全員の手札、席の番号ならその人の手札だけ、false ならだれのも見せない。 */
export function viewOf(state, hands = false) {
  return {
    players: state.players.map((p, i) => ({ name: p.name, count: p.hand.length, ...(hands === true || hands === i ? { hand: p.hand } : {}) })),
    top: top(state),
    color: state.color,
    dir: state.dir,
    turn: state.turn,
    again: state.again,
    deck: state.deck.length,
    turnNo: state.turnNo,
    maxTurns: state.maxTurns,
    phase: state.phase,
    winner: state.winner,
    rank: state.rank,
    end: state.end,
  };
}
