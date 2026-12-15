// 人が遊ぶ画面: 1 台のスマホ（パソコン）を、みんなで回して遊ぶ（2〜4 人）。サーバーは要らない。
// 流れ: はじめの画面 → お題を 1 人ずつ見る → ヒント → 話し合い → 投票（→ 決選）→ 票を開く →（まぎれっ子なら）お題当て → 結果
//       2 人のときは: お題を見る → ヒント → おそろい？の答え → 結果
// 決まりの計算は rules/（サーバーの AI の回と同じ物）。

import { HINT_MAX, GUESS_MAX, saysWord, cleanText } from "./rules/words.js";
import { deal, hintOrder, lapsFor, tally, voteChoices, wolfOutcome, sideOf, duoOutcome } from "./rules/game.js";
import { load, save } from "./store.js";
import { sendScore } from "./score.js";

const COLORS = ["var(--p0)", "var(--p1)", "var(--p2)", "var(--p3)"];
const DEFAULT_NAMES = ["Aさん", "Bさん", "Cさん", "Dさん"];
const TALKS = [[0, "なし"], [60, "1分"], [120, "2分"], [180, "3分"]];

const $ = (s) => document.querySelector(s);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const btn = (text, cls, on) => {
  const b = el("button", "btn " + (cls || ""), text);
  b.type = "button";
  if (on) b.onclick = on;
  return b;
};
const dot = (i) => {
  const d = el("span", "dot");
  d.style.background = COLORS[i];
  return d;
};

export function startGame(data, qs) {
  const genres = data.genres;
  const S = load();
  if (Number(qs.get("n")) >= 2 && Number(qs.get("n")) <= 4) S.n = Number(qs.get("n"));
  let R = null; // いまの回

  const names = () => Array.from({ length: S.n }, (_, i) => cleanText(S.names[i] || "", 8) || DEFAULT_NAMES[i]);
  const pname = (i) => {
    const s = el("span", "pname");
    s.append(dot(i), names()[i]);
    return s;
  };
  const laps = () => S.laps || lapsFor(S.n);
  /** 呼び名（さん・ちゃん・くんが付いていなければ「さん」を付ける）。 */
  const san = (i) => {
    const nm = names()[i];
    return /(さん|ちゃん|くん|さま|様)$/.test(nm) ? nm : nm + "さん";
  };

  // ================= はじめの画面 =================

  function seg(box, list, get, set) {
    box.textContent = "";
    for (const [v, label] of list) {
      const b = el("button", get() === v ? "on" : "", label);
      b.type = "button";
      b.onclick = () => {
        set(v);
        save(S);
        renderHome();
      };
      box.append(b);
    }
  }

  function renderHome() {
    $("#home").hidden = false;
    $("#play").hidden = true;
    seg($("#countSeg"), [[2, "2人"], [3, "3人"], [4, "4人"]], () => S.n, (v) => ((S.n = v), (S.laps = 0)));
    $("#countLead").textContent = S.n === 2 ? "2 人のときは「おそろい？」: 2 人のお題は、同じかもしれないし、ちがうかもしれない。" : `${S.n} 人のうち 1 人が まぎれっ子。だれかは、本人も知らない。`;
    const box = $("#names");
    box.textContent = "";
    for (let i = 0; i < S.n; i++) {
      const lab = el("label");
      const inp = el("input");
      inp.maxLength = 8;
      inp.placeholder = DEFAULT_NAMES[i];
      inp.value = S.names[i] || "";
      inp.autocomplete = "off";
      inp.oninput = () => {
        S.names[i] = inp.value;
        save(S);
      };
      lab.append(dot(i), inp);
      box.append(lab);
    }
    seg($("#lapSeg"), [1, 2, 3].map((k) => [k, `${k} 周`]), laps, (v) => (S.laps = v));
    $("#talkLab").hidden = $("#talkSeg").hidden = S.n === 2;
    seg($("#talkSeg"), TALKS, () => S.talk, (v) => (S.talk = v));
    seg($("#modeSeg"), [["type", "打つ"], ["voice", "声で言う"]], () => S.mode, (v) => (S.mode = v));
    seg($("#genreSeg"), [["first", "はじめて"], ["all", "ぜんぶ"], ...genres.map((g) => [g.id, g.name])], () => S.genre, (v) => (S.genre = v));
    $("#playsNote").textContent = S.plays ? `このブラウザで遊んだ回数: ${S.plays} 回` : "";
  }
  $("#start").onclick = () => startRound();

  // ================= 回 =================

  function pickPair() {
    const pool0 = data.pairs.filter((p) => S.genre === "all" || (S.genre === "first" ? p.first : p.genre === S.genre));
    const pool = pool0.filter((p) => !S.seen.includes(p.id));
    const list = pool.length ? pool : pool0;
    const p = list[Math.floor(Math.random() * list.length)];
    S.seen = [...S.seen.filter((x) => x !== p.id), p.id];
    if (!pool.length) S.seen = [p.id]; // ひと回りしたら、はじめから
    save(S);
    return p;
  }

  function startRound() {
    const n = S.n;
    const pair = pickPair();
    const dealt = deal(pair, n);
    const first = Math.floor(Math.random() * n);
    R = { n, pair, dealt, first, order: hintOrder(n, laps(), first), hi: 0, hints: [], votes: Array(n).fill(null), runoff: null, answers: Array(n).fill(null), guess: null };
    passAround(0, "word", () => hintTurn());
  }

  /** 画面を入れかえる（いちばん上へ）。 */
  function screen(...nodes) {
    $("#home").hidden = true;
    const p = $("#play");
    p.hidden = false;
    p.textContent = "";
    const top = el("div", "bar");
    const title = el("span", null, R && R.n === 2 ? "おそろい？" : "まぎれっ子さがし");
    const quit = btn("やめる", "small", () => {
      if (confirm("この回をやめて、はじめの画面にもどりますか？")) renderHome();
    });
    top.append(title, quit);
    p.append(top, ...nodes.filter(Boolean));
    window.scrollTo(0, 0);
  }

  // ---- 1 人ずつ回す（お題を見る・投票・答え）----

  /** 席 from から順に、1 人ずつ「わたす → 本人だけが見る」を回す。what は word / vote / judge。 */
  function passAround(k, what, done, seats = null) {
    const list = seats || Array.from({ length: R.n }, (_, i) => (R.first + i) % R.n);
    if (k >= list.length) return done();
    const i = list[k];
    const next = () => passAround(k + 1, what, done, seats);
    const lead = { word: "お題を見るよ。ほかの人は見ないでね", vote: "投票するよ。ほかの人は見ないでね", judge: "答えを決めるよ。ほかの人は見ないでね" }[what];
    const who = el("div", "who");
    who.append(pname(i));
    screen((() => {
      const box = el("div", "pass");
      box.append(el("div", "lead", `${k + 1} / ${list.length}`), el("div", null, "この人に わたしてね"), who, el("p", "lead", lead), btn(`${names()[i]}です`, "main wide", () => (what === "word" ? showWord(i, next) : what === "vote" ? voteFor(i, next) : judgeFor(i, next))));
      return box;
    })());
  }

  /** 長いことばでも 1 行に入るように、字の大きさを決める（画面の幅 ÷ 字数）。 */
  function fitWord(e, max, pad, cols) {
    const len = Math.max(3, [...e.textContent].length);
    e.style.fontSize = `min(${max}px, calc((min(100vw, 580px) - ${pad}px) / ${cols} / ${len}))`;
    return e;
  }

  function wordCard(i, note) {
    const c = el("div", "wordcard");
    c.append(el("div", "cap", `${san(i)}のお題`), fitWord(el("div", "w", R.dealt.words[i].word), 64, 90, 1), el("div", "hint", note));
    return c;
  }

  function showWord(i, next) {
    const note = R.n === 2 ? "相手のお題が同じかどうかは、まだ わかりません。" : "あなたが まぎれっ子かどうかは、あなたにも わかりません。";
    screen(wordCard(i, note), el("p", "lead center", "おぼえたら、かくしてから次の人へ。"), btn("おぼえた！ かくす", "main wide", next));
  }

  /** 自分のお題を、もう一度だけ見る（上にかぶせる窓）。 */
  function peek(i) {
    const sh = el("div", "shade");
    const sheet = el("div", "sheet");
    const ask = el("div");
    ask.append(el("p", null, `${san(i)}だけが見てね`), btn("見る", "main wide", () => {
      ask.replaceWith(wordCard(i, ""), btn("とじる", "wide", () => sh.remove()));
    }), el("div", null, " "), btn("やめる", "small", () => sh.remove()));
    sheet.append(ask);
    sh.append(sheet);
    document.body.append(sh);
  }

  // ---- ヒント ----

  function hintTable(curSeat = null) {
    const t = el("table", "hints");
    const order = Array.from({ length: R.n }, (_, k) => (R.first + k) % R.n);
    for (const i of order) {
      const tr = el("tr", i === curSeat ? "me" : "");
      const a = el("td", "nm"), b = el("td", "hs");
      a.append(pname(i));
      for (const h of R.hints.filter((x) => x.seat === i)) {
        const c = el("span", "chip" + (h.sub ? " pass" : ""));
        c.append(el("small", null, `${h.lap}`), h.hint);
        b.append(c);
      }
      if (i === curSeat) b.append(el("span", "chip now", "…"));
      tr.append(a, b);
      t.append(tr);
    }
    return t;
  }

  function hintTurn() {
    const it = R.order[R.hi];
    if (!it) return R.n === 2 ? passAround(0, "judge", showDuoResult) : talkPhase();
    const i = it.seat;
    const head = el("div", "bar");
    head.append(el("span", null, `ヒント ${it.lap} 周目（${it.lap}/${laps()}）`), el("b", null, `${R.hi + 1} / ${R.order.length}`));
    const tn = el("div", "turnname");
    tn.append(dot(i), `${san(i)}の番`);
    const card = el("div", "card");
    const err = el("div", "err");
    if (S.mode === "voice") {
      card.append(el("p", "center", "お題のヒントを、声で 1 言いってね。お題のことばそのものは だめ。"), btn("言った！", "main wide", () => commit("（声）")));
    } else {
      const row = el("div", "hintin");
      const inp = el("input");
      inp.maxLength = HINT_MAX;
      inp.placeholder = "ヒントを 1 言";
      inp.enterKeyHint = "done";
      inp.autocomplete = "off";
      const cnt = el("div", "count", `0 / ${HINT_MAX}`);
      inp.oninput = () => {
        cnt.textContent = `${[...inp.value].length} / ${HINT_MAX}`;
        err.textContent = "";
      };
      const go = () => {
        const h = cleanText(inp.value, HINT_MAX);
        if (!h) return (err.textContent = "ヒントを書いてね");
        if (saysWord(h, R.dealt.words[i])) return (err.textContent = "お題のことばが入っています。ちがう言い方にしてね");
        commit(h);
      };
      inp.onkeydown = (e) => e.key === "Enter" && !e.isComposing && go();
      row.append(inp, btn("出す", "main", go));
      card.append(el("p", "lead", "お題のことばそのもの（ひらがな・カタカナ・漢字）は言えないよ。"), row, cnt, err);
      setTimeout(() => inp.focus({ preventScroll: true }), 50);
    }
    const peekB = btn("自分のお題をもう一度見る", "small peekbtn", () => peek(i));
    screen(head, tn, card, el("div", "center", null), peekB, el("h2", null, "ここまでのヒント"), hintTable(i));
    function commit(h) {
      R.hints.push({ seat: i, hint: h, lap: it.lap });
      R.hi++;
      hintTurn();
    }
  }

  // ---- 話し合い ----

  function talkPhase() {
    const sec = S.talk;
    const tm = el("div", "timer", sec ? fmt(sec) : "");
    const lead = el("p", "center", sec ? "だれが まぎれっ子っぽい？ みんなで話そう。" : "ヒントが出そろった。投票の前に、少しだけ話してもいいよ。");
    const go = btn("投票へ", "main wide", () => (clearInterval(iv), passAround(0, "vote", openVotes)));
    let left = sec, iv = 0;
    if (sec) {
      iv = setInterval(() => {
        left--;
        tm.textContent = fmt(Math.max(0, left));
        tm.classList.toggle("low", left <= 10);
        if (left <= 0) {
          clearInterval(iv);
          beep();
          tm.textContent = "時間！";
        }
        if (!document.body.contains(tm)) clearInterval(iv);
      }, 1000);
    }
    screen(el("h2", null, "話し合い"), tm, lead, go, el("h2", null, "みんなのヒント"), hintTable());
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function beep() {
    try {
      const a = new (window.AudioContext || window.webkitAudioContext)();
      const o = a.createOscillator(), g = a.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.2, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.6);
      o.connect(g).connect(a.destination);
      o.start();
      o.stop(a.currentTime + 0.6);
    } catch {}
  }

  // ---- 投票 ----

  function voteFor(i, next) {
    const choices = voteChoices(R.n, i, R.runoff);
    let pick = null;
    const box = el("div", "choices");
    const ok = btn("これに決める", "wolf wide", () => {
      R.votes[i] = pick;
      next();
    });
    ok.disabled = true;
    for (const j of choices) {
      const b = btn("", "", () => {
        pick = j;
        for (const x of box.children) x.classList.remove("pick");
        b.classList.add("pick");
        ok.disabled = false;
      });
      b.append(pname(j));
      box.append(b);
    }
    screen(el("h2", null, R.runoff ? "決選の投票" : "投票"), el("p", null, `${san(i)}、まぎれっ子だと思う人は？`), box, el("div", "actions"), ok, el("h2", null, "みんなのヒント"), hintTable());
  }

  function openVotes() {
    const t = tally(R.votes, R.n, R.runoff);
    if (t.caught == null && !R.runoff && t.top.length > 1) {
      R.runoff = t.top;
      const tie = el("p", "big center");
      tie.append("同じ票！");
      const who = el("div", "center");
      t.top.forEach((j, k) => (k && who.append(" と "), who.append(pname(j))));
      R.votes = Array(R.n).fill(null);
      return screen(tie, who, el("p", "center", `${t.counts[t.top[0]]} 票ずつ。この中から、もう 1 回だけ投票します。それでも同じなら、まぎれっ子の逃げ切り！`), btn("決選の投票へ", "wolf wide", () => passAround(0, "vote", openVotes)));
    }
    R.opened = t;
    const max = Math.max(1, ...t.counts);
    const vs = el("div", "votes");
    const bars = [];
    for (let j = 0; j < R.n; j++) {
      const row = el("div", "vrow");
      const bar = el("div", "vbar"), fill = el("i");
      bar.append(fill);
      bars.push([fill, (t.counts[j] / max) * 100]);
      row.append(pname(j), bar, el("b", null, String(t.counts[j])));
      const from = R.votes.map((to, k) => (to === j ? names()[k] : null)).filter(Boolean);
      row.append(el("div", "vfrom", from.length ? `← ${from.join("・")}` : ""));
      vs.append(row);
    }
    setTimeout(() => bars.forEach(([f, w]) => (f.style.width = w + "%")), 60);
    const res = el("div", "center");
    if (t.caught == null) {
      res.append(el("p", "big", "決まらなかった…"));
      return screen(el("h2", null, "票を開く"), vs, res, btn("まぎれっ子は だれ？", "wolf wide", () => showResult()));
    }
    const caught = el("p", "big");
    caught.append("えらばれたのは ", pname(t.caught));
    res.append(caught);
    screen(el("h2", null, "票を開く"), vs, res, btn(`${san(t.caught)}の正体は…？`, "wolf wide", () => reveal(t.caught)));
  }

  function reveal(j) {
    if (j !== R.dealt.wolf) return showResult();
    const ttl = el("p", "big center");
    ttl.append(pname(j), el("br"), "まぎれっ子でした！");
    const card = el("div", "card");
    const err = el("div", "err");
    const row = el("div", "hintin");
    const inp = el("input");
    inp.maxLength = GUESS_MAX;
    inp.placeholder = "なかまのお題は？";
    inp.autocomplete = "off";
    const go = () => {
      const w = cleanText(inp.value, GUESS_MAX);
      if (!w) return (err.textContent = "答えを書いてね");
      R.guess = { word: w };
      showResult();
    };
    inp.onkeydown = (e) => e.key === "Enter" && !e.isComposing && go();
    row.append(inp, btn("答える", "wolf", go));
    const voice = el("div", "row2");
    voice.append(btn("声で答えた: 当たり", "small", () => ((R.guess = { word: null, voice: true, ok: true }), showResult())), btn("声で答えた: 外れ", "small", () => ((R.guess = { word: null, voice: true, ok: false }), showResult())));
    card.append(el("p", null, `さいごのチャンス！ ${san(j)}が、なかまのお題を当てたら逆転勝ち。`), row, err, el("p", "lead", "声で答えたときは、みんなで当たりか外れかを決めてね。"), voice);
    screen(ttl, card, el("h2", null, "みんなのヒント"), hintTable());
    setTimeout(() => inp.focus({ preventScroll: true }), 50);
  }

  // ---- 2 人: おそろい？ ----

  function judgeFor(i, next) {
    const card = el("div", "card center");
    const two = el("div", "row2");
    const more = el("div");
    const set = (same) => {
      if (same) {
        R.answers[i] = { same: true, guess: null };
        return next();
      }
      more.textContent = "";
      const row = el("div", "hintin");
      const inp = el("input");
      inp.maxLength = GUESS_MAX;
      inp.placeholder = "相手のお題は？（わからなければ空で）";
      inp.autocomplete = "off";
      row.append(inp, btn("決定", "wolf", () => {
        R.answers[i] = { same: false, guess: cleanText(inp.value, GUESS_MAX) || null };
        next();
      }));
      more.append(el("p", null, "ちがう！ 相手のお題も当てたら、もう 1 点。"), row);
      setTimeout(() => inp.focus({ preventScroll: true }), 50);
    };
    two.append(btn("おそろい", "ok wide", () => set(true)), btn("ちがう", "wolf wide", () => set(false)));
    card.append(el("p", null, `${san(i)}、相手のお題は 自分と…`), two, more);
    screen(el("h2", null, "おそろい？"), wordCard(i, "これが あなたのお題"), card, el("h2", null, "ヒント"), hintTable());
  }

  // ---- 結果 ----

  function countPlay() {
    S.plays = (S.plays || 0) + 1;
    save(S);
    sendScore("plays", S.plays);
  }

  function playerList(extra) {
    const list = el("div", "plist");
    for (let i = 0; i < R.n; i++) {
      const row = el("div");
      row.append(pname(i), el("span", null, `「${R.dealt.words[i].word}」`));
      for (const t of extra(i)) row.append(t);
      const hs = R.hints.filter((h) => h.seat === i).map((h) => h.hint).join(" ／ ");
      if (hs && S.mode !== "voice") row.append(el("span", "lead", hs));
      list.append(row);
    }
    return list;
  }

  function showResult() {
    countPlay();
    const d = R.dealt, p = R.pair;
    const major = p[d.major], minor = p[d.major === "a" ? "b" : "a"];
    const caught = R.opened ? R.opened.caught : null;
    let out = wolfOutcome(d, caught, R.guess && !R.guess.voice ? R.guess.word : null, p);
    if (R.guess && R.guess.voice && caught === d.wolf) out = R.guess.ok ? { winner: "wolf", how: "reversed", guessOk: true } : { winner: "major", how: "caught", guessOk: false };
    const ban = el("div", "banner " + (out.winner === "wolf" ? "wolfwin" : "majwin"));
    const how = {
      caught: "まぎれっ子を見つけた！",
      reversed: `お題を当てて、逆転！${R.guess?.word ? `（「${R.guess.word}」）` : ""}`,
      wrong: "ちがう人をえらんじゃった…",
      escaped: "票が決まらず、逃げ切り！",
    }[out.how];
    ban.append(el("div", "t1", how), el("div", "t2", out.winner === "wolf" ? "まぎれっ子の勝ち" : "なかまの勝ち"));
    if (out.how === "caught" && R.guess && R.guess.word) ban.append(el("div", "t1", `（まぎれっ子の答え「${R.guess.word}」は外れ）`));
    const w2 = el("div", "words2");
    const a = el("div"), b = el("div", "wolfw");
    a.append(el("div", "cap", "なかまのお題"), fitWord(el("div", "w", major.word), 30, 110, 2));
    b.append(el("div", "cap", "まぎれっ子のお題"), fitWord(el("div", "w", minor.word), 30, 110, 2));
    w2.append(a, b);
    const list = playerList((i) => {
      const t = [];
      if (i === d.wolf) t.push(el("span", "tag wolf", "まぎれっ子"));
      if ((sideOf(d, i) === "wolf") === (out.winner === "wolf")) t.push(el("span", "tag win", "勝ち"));
      return t;
    });
    screen(ban, w2, el("h2", null, "みんな"), list, actions());
  }

  function showDuoResult() {
    countPlay();
    const d = R.dealt, p = R.pair;
    const out = duoOutcome(d, R.answers, p);
    const ban = el("div", "banner " + (d.same ? "majwin" : "wolfwin"));
    ban.append(el("div", "t1", "2 人のお題は…"), el("div", "t2", d.same ? "おそろい！" : "ちがった！"));
    const w2 = el("div", "words2");
    for (let i = 0; i < 2; i++) {
      const c = el("div");
      const cap = el("div", "cap");
      cap.append(pname(i));
      c.append(cap, fitWord(el("div", "w", d.words[i].word), 30, 110, 2));
      w2.append(c);
    }
    const win = el("p", "big center", out.winner == null ? "引き分け" : `${san(out.winner)}の勝ち！`);
    const list = playerList((i) => {
      const a = R.answers[i] || {};
      const m = out.marks[i];
      const t = [el("span", "tag", `${a.same ? "おそろい" : "ちがう"} と答えた${m.sameOk ? " ○" : " ×"}`)];
      if (a.same === false) t.push(el("span", "tag", `答え「${a.guess ?? "なし"}」${m.guessOk ? " ○" : " ×"}`));
      t.push(el("span", "tag win", `${out.points[i]} 点`));
      return t;
    });
    screen(ban, w2, win, el("h2", null, "ふたり"), list, actions());
  }

  function actions() {
    const box = el("div", "actions");
    box.append(btn("もう 1 回（同じ人で）", "main wide", () => startRound()), btn("人数・名前をかえる", "wide", () => renderHome()));
    return box;
  }

  renderHome();
  if (qs.get("start") === "1") startRound();
}
