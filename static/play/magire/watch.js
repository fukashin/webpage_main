// 見る用の画面（?watch=1）: AI が 2〜4 人で遊ぶ回を、配信の枠に映す。操作は無い。
// 手元のサーバー（server/server.mjs）の /ws につなぎ、届いた様子をそのまま描く。
// 推理モード（ふだん）: 見ている人にも、票を開くまでは「なかまのお題」だけを見せる。まぎれっ子の名前・札・お題は伏せて、
//   上の欄は「ひとりだけ ちがうよ。だれかな？」。見ている人も、ヒントを比べて いっしょに さがす。
//   票を開く（open）ときは、1 票ずつ開いて、いちばん多い子を囲み、ひと呼吸おいてから正体を見せる。
//   &spoil=1 … はじめから両方のお題と まぎれっ子を見せる（前の形）。2 人の「おそろい？」は、どちらでも両方のお題を見せる。
//
// 空き: 配信では、右に AI の子たち、下に字幕とコメントが重なる。
//   &safeR=10&safeB=14 … 枠の幅・高さに対する %（ふだんは 番付と同じ 右 10%・下 14%）。0 にすると枠いっぱい。
//   大事な物（お題・席・ヒント・結果）は、空きの内側（左上）に置く。

const COLORS = ["var(--p0)", "var(--p1)", "var(--p2)", "var(--p3)"];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const dot = (i) => {
  const d = el("span", "dot");
  d.style.background = COLORS[i];
  return d;
};

export function startWatch(qs) {
  const stage = document.getElementById("stage");
  const pct = (k, d) => {
    const v = Number(qs.get(k));
    return qs.has(k) && Number.isFinite(v) ? Math.max(0, Math.min(40, v)) : d;
  };
  const safeR = pct("safeR", 10), safeB = pct("safeB", 14);
  const spoil = qs.get("spoil") === "1";

  // 台（1420×1000）を、枠に合わせて縮める。空きは、枠の大きさから台の上の長さに直す
  function fit() {
    const W = innerWidth, H = innerHeight;
    const s = Math.min(W / 1420, H / 1000);
    stage.style.transform = `scale(${s})`;
    const right = W / 2 + 710 * s, bottom = H / 2 + 500 * s;
    stage.style.setProperty("--sr", Math.max(0, (right - W * (1 - safeR / 100)) / s) + "px");
    stage.style.setProperty("--sb", Math.max(0, (bottom - H * (1 - safeB / 100)) / s) + "px");
  }
  addEventListener("resize", fit);
  fit();

  const inner = el("div", "inner");
  const head = el("div", "whead");
  const game = el("div", "game", "まぎれっ子さがし");
  const phase = el("div", "phase", "");
  const prac = el("div", "prac", "れんしゅう");
  const round = el("div", "round", "");
  head.append(game, phase, prac, round);
  const topics = el("div", "wtopics");
  const seatsBox = el("div", "wseats");
  const band = el("div", "wband", "");
  inner.append(head, topics, seatsBox, band);
  const wait = el("div", "wwait");
  stage.append(inner, wait);

  let cols = [], key = null, last = null, timerFrom = 0, timerMs = 0, timerAt = 0;
  let topicsKey = null, openKey = null, openAt = 0, openTimer = 0, popKey = null;

  // 票を開く段の進み: 何票目まで開いたか（votes）・いちばん多い子を囲んだか（top）・正体を見せたか（reveal）
  const FULL = { votes: 99, top: true, reveal: true, at: -1 };
  function openStage(m) {
    if (m.mode !== "wolf" || !m.opened) return FULL;
    if (m.phase !== "open") return FULL;
    const k = `${m.n}:${m.opened.runoff ? 1 : 0}`;
    if (k !== openKey) {
      openKey = k;
      openAt = performance.now();
    }
    const T = m.open_ms || 0;
    if (T < 300) return FULL;
    const start = T * 0.06, step = T * 0.09, topAt = start + step * m.need, revealAt = topAt + T * 0.17;
    const t = performance.now() - openAt;
    const votes = t < start ? 0 : Math.min(m.need, 1 + Math.floor((t - start) / step));
    const st = { votes, top: t >= topAt, reveal: t >= revealAt, at: votes };
    // 次の区切りで、もう 1 回 描く
    const bounds = [...Array.from({ length: m.need }, (_, j) => start + step * j), topAt, revealAt].filter((b) => b > t);
    clearTimeout(openTimer);
    if (bounds.length) openTimer = setTimeout(() => last && render(last), bounds[0] - t + 30);
    return st;
  }
  /** まぎれっ子のことを、もう見せてよいか（推理モードでは、票を開いて ひと呼吸おくまで伏せる）。 */
  const revealed = (m, st) => spoil || m.mode !== "wolf" || ["guess", "guess-say", "result", "done"].includes(m.phase) || (m.phase === "open" && st.reveal);

  function build(m) {
    seatsBox.textContent = "";
    seatsBox.style.gridTemplateColumns = `repeat(${m.need}, 1fr)`;
    cols = Array.from({ length: m.need }, (_, i) => {
      const c = el("div", "wseat");
      c.style.setProperty("--pc", COLORS[i]);
      const bar = el("div", "nmbar"), nm = el("div", "nm", "…"), st = el("div", "st", "");
      bar.append(nm, st);
      const tb = el("div", "tbar"), fill = el("i");
      tb.append(fill);
      const myw = el("div", "myw");
      const hl = el("div", "hl");
      const foot = el("div", "foot2");
      c.append(bar, tb, myw, hl, foot);
      seatsBox.append(c);
      return { c, nm, st, fill, myw, hl, foot, shown: 0 };
    });
  }

  function phaseLabel(m) {
    const st = m.step && m.step.open ? m.step : null;
    switch (m.phase) {
      case "intro": return m.mode === "duo" ? "お題を くばったよ（おそろい？）" : "お題を くばったよ";
      case "hint": case "hint-say": return `ヒント ${st?.lap ?? m.saying?.lap ?? lastLap(m)} 周目`;
      case "talk": case "talk-say": return "話し合い";
      case "vote": case "vote-say": return m.runoff ? "決選の投票（ひみつ）" : "投票（ひみつ）";
      case "runoff": return "同じ票！ 決選へ";
      case "open": return "票を開く";
      case "guess": case "guess-say": return "まぎれっ子の 逆転チャンス";
      case "judge": case "judge-say": return "おそろい？ 答えを決める";
      case "result": case "done": return "けっか";
      default: return "";
    }
  }
  const lastLap = (m) => (m.hints.length ? m.hints[m.hints.length - 1].lap : 1);

  function renderTopics(m, open) {
    topics.textContent = "";
    if (!m.deal) return;
    const w = m.deal.words;
    if (m.mode === "duo") {
      for (let i = 0; i < 2; i++) {
        const b = el("div", m.deal.same ? "" : "wolfw");
        b.append(dot(i), el("span", "cap", `${m.seats[i]?.name ?? ""}のお題`), el("span", "w", w[i]));
        topics.append(b);
      }
      const n2 = el("div", m.deal.same ? "" : "wolfw");
      n2.style.flex = "0 0 auto";
      n2.append(el("span", "w", m.deal.same ? "おそろい" : "ちがう"), el("span", "note2", m.outcome ? "答え" : "2 人は\nまだ知らない"));
      topics.append(n2);
      return;
    }
    const wolf = m.deal.wolf;
    const major = w[wolf === 0 ? 1 : 0], minor = w[wolf];
    const a = el("div"), b = el("div", "wolfw");
    a.append(el("span", "cap", "なかまのお題"), el("span", "w", major));
    if (open) {
      b.classList.add("shown");
      b.append(el("span", "cap", "まぎれっ子のお題"), el("span", "w", minor), el("span", "note2", `まぎれっ子は\n${m.seats[wolf]?.name ?? ""}`));
      b.querySelector(".note2").style.whiteSpace = "pre-line";
    } else {
      b.classList.add("secret");
      b.append(el("span", "w q", "ひとりだけ ちがうよ。だれかな？"));
    }
    topics.append(a, b);
  }

  function render(m) {
    wait.hidden = !!(m.ai && m.deal);
    if (!wait.hidden) {
      wait.textContent = "";
      const row = el("div", "seatsw");
      for (let i = 0; i < m.need; i++) row.append(el("span", m.seats[i] && !m.seats[i].wait ? "" : "empty", m.seats[i]?.name ?? `席 ${i + 1}`));
      wait.append(el("div", null, m.need === 2 ? "おそろい？" : "まぎれっ子さがし"), row, el("div", null, `${m.need} 人が そろうのを 待っています`));
    }
    prac.hidden = !m.practice;
    if (!m.deal) return;
    const k = `${m.n}:${m.pair?.id}`;
    const os = openStage(m);
    const open = revealed(m, os);
    if (k !== key || cols.length !== m.need) {
      key = k;
      build(m);
    }
    if (topicsKey !== `${k}:${open}`) {
      topicsKey = `${k}:${open}`;
      renderTopics(m, open);
    }
    round.textContent = `第 ${m.n} 回`;
    phase.textContent = phaseLabel(m);
    const done = m.phase === "result" || m.phase === "done";
    const opened = m.opened;
    // 開いた票だけで数える（1 票ずつ開く）
    const shownVotes = opened && m.votes ? m.votes.map((to, j) => (j < os.votes ? to : null)) : null;
    const counts = shownVotes ? Array.from({ length: m.need }, (_, i) => shownVotes.filter((to) => to === i).length) : null;
    const lastTo = shownVotes && os.votes > 0 && os.votes <= m.need ? shownVotes[os.votes - 1] : null;
    const pk = opened ? `${openKey}:${os.votes}` : null;
    const pop = pk !== popKey && os !== FULL;
    popKey = pk;

    // いま光らせる子: 話している子 → 考えている子（番が開いている）→ 最後に番だった子
    const thinkSeat = m.step && ["hint", "talk", "vote", "guess", "judge"].includes(m.phase) ? m.step.seat : null;
    const active = m.saying ? m.saying.seat : thinkSeat ?? m.turn;
    cols.forEach((c, i) => {
      const s = m.seats[i];
      c.nm.textContent = s?.name ?? `席 ${i + 1}`;
      const on = active === i && !done && m.phase !== "open" && m.phase !== "intro";
      c.c.classList.toggle("on", on);
      const thinking = thinkSeat === i;
      const speaking = m.saying && m.saying.seat === i;
      c.st.textContent = speaking ? "話している" : thinking ? (m.step.redo ? "言い直し中" : "考え中") : "";
      c.st.hidden = !c.st.textContent;
      // 見ている人にだけ見せる: その子のお題（と、まぎれっ子の印）
      c.myw.textContent = "";
      if (open) {
        c.myw.append("お題 ", el("b", null, m.deal.words[i]));
        if (m.mode === "wolf" && m.deal.wolf === i) c.myw.append(el("span", "tag wolf", "まぎれっ子"));
      } else c.myw.append("お題 ", el("b", "q", "？"));
      // ヒントと話し合い
      const items = [];
      for (const h of m.hints.filter((x) => x.seat === i)) items.push({ cls: "h" + (h.sub ? " pass" : ""), lap: `${h.lap}`, text: h.hint });
      for (const t of m.talks.filter((x) => x.seat === i)) items.push({ cls: "h talk", lap: "", text: t.say ? t.say + (t.doubt != null ? `（→ ${m.seats[t.doubt]?.name ?? ""}）` : "") : "（だまって考えている）" });
      if (m.guess && m.guess.seat === i) items.push({ cls: "h talk", lap: "答え", text: m.guess.word ? `「${m.guess.word}」` : "（答えられなかった）" });
      if (c.hl.children.length !== items.length) {
        const fresh = c.hl.children.length < items.length && c.shown;
        c.hl.textContent = "";
        items.forEach((it, k2) => {
          const d = el("div", it.cls + (fresh && k2 >= c.shown ? " new" : ""));
          if (it.lap) d.append(el("small", null, it.lap));
          d.append(it.text);
          c.hl.append(d);
        });
        // はみ出すときは、古い物から小さくする
        c.c.style.setProperty("--n", items.length);
        c.hl.style.fontSize = "";
      }
      c.shown = items.length || 1;
      const sz = items.length > 5 ? 24 : items.length > 3 ? 28 : 33;
      for (const d of c.hl.children) if (!d.classList.contains("talk")) d.style.fontSize = sz + "px";
      // 下: 投票・票・答え・勝った数
      c.foot.textContent = "";
      if (m.mode === "wolf") {
        if (opened && m.votes) {
          if (counts[i]) c.foot.append(el("span", "vcount" + (pop && lastTo === i ? " pop" : ""), `${counts[i]} 票`));
          const to = shownVotes[i];
          if (to != null) c.foot.append(el("span", "vto" + (pop && i === os.votes - 1 ? " pop" : ""), `→ ${m.seats[to]?.name ?? ""}`));
          else if (i >= os.votes) c.foot.append(el("span", "voteok", "投票ずみ"));
        } else if (m.voted[i]) c.foot.append(el("span", "voteok", "投票ずみ"));
      } else if (m.answers[i]) {
        const a = m.answers[i];
        c.foot.append(el("span", "voteok", done ? (a.same ? "おそろい" : `ちがう${a.guess ? `「${a.guess}」` : ""}`) : "答えた"));
        if (done && m.outcome) c.foot.append(el("span", "vcount", `${m.outcome.points[i]} 点`));
      }
      const wn = s && m.wins ? m.wins[s.name] || 0 : 0;
      if (wn) c.foot.append(el("span", "wins", `勝ち ${wn}`));
      // はんこ（中身が変わったときだけ付け直す。付け直すと、押す動きがもう 1 回 出る）
      const prevStamp = c.c.querySelector(".stamp");
      const prevKey = prevStamp ? prevStamp.className + prevStamp.textContent : "";
      prevStamp?.remove();
      const picked = !!opened && os.top && opened.caught === i;
      const isWolf = m.mode === "wolf" && m.deal.wolf === i;
      const shownWolf = isWolf && revealed(m, os) && (!!opened || done);
      c.c.classList.toggle("caught", picked);
      c.c.classList.toggle("unmask", shownWolf && m.phase === "open");
      if (m.mode === "wolf" && picked && !shownWolf) c.c.append(el("div", "stamp", "えらばれた"));
      if (shownWolf && (picked || done || m.phase === "open")) c.c.append(el("div", "stamp", "まぎれっ子"));
      if (m.mode === "duo" && done && m.outcome && m.outcome.winner === i) c.c.append(el("div", "stamp ok", "勝ち"));
      const nowStamp = c.c.querySelector(".stamp");
      if (nowStamp && nowStamp.className + nowStamp.textContent === prevKey) nowStamp.classList.add("still");
      // 考えている時間
      if (!thinking) c.fill.style.width = "0";
    });

    // 時間の帯（いま考えている子）
    timerFrom = m.step && ["hint", "talk", "vote", "guess", "judge"].includes(m.phase) ? m.step.seat : -1;
    timerMs = m.ask_ms;
    timerAt = performance.now() - (m.ask_ms - m.left_ms);

    // 下の帯: 話しているときは、その子の吹き出し。それ以外は、いまの様子・結果
    const r = m.redo && Date.now() - m.redo.at < 8000 && m.step && m.step.seat === m.redo.seat ? m.redo : null;
    band.className = "wband";
    band.textContent = "";
    if (m.saying && m.saying.text) {
      band.classList.add("speak");
      band.style.setProperty("--pc", COLORS[m.saying.seat]);
      band.append(dot(m.saying.seat), el("span", "who2", m.seats[m.saying.seat]?.name ?? ""), el("span", "txt", m.saying.text));
    } else if (r) {
      band.classList.add("speak", "redo");
      band.append(dot(r.seat), el("span", "who2", m.seats[r.seat]?.name ?? ""), el("span", "txt", `言い直し！ お題のことば「${r.said}」が入っていた`));
    } else {
      band.textContent = bandText(m);
      if (done && m.outcome) band.classList.add(m.mode === "duo" ? (m.deal.same ? "majwin" : "wolfwin") : m.outcome.winner === "wolf" ? "wolfwin" : "majwin");
    }
    last = m;
  }

  function bandText(m) {
    const nm = (i) => m.seats[i]?.name ?? "";
    const st = m.step && m.step.open ? m.step : null; // いま開いている番
    const nx = m.step && !m.step.open ? m.step : null; // 次の番（先に送ってある）
    const then = nx ? `つぎは ${nm(nx.seat)}` : "";
    if ((m.phase === "result" || m.phase === "done") && m.outcome) {
      const o = m.outcome;
      if (m.mode === "duo") return `${m.deal.same ? "おそろいだった！" : "ちがうお題だった！"}　${o.winner == null ? "引き分け" : `${nm(o.winner)}の勝ち`}（${o.points[0]} 対 ${o.points[1]}）`;
      const W = nm(o.wolf);
      return {
        caught: m.reversal === false ? `えらばれたのは ${W}。まぎれっ子だった！ なかまの勝ち` : `なかまの勝ち！ まぎれっ子の ${W}を見つけた`,
        reversed: `まぎれっ子の勝ち！ ${W}が「${o.major}」を当てて逆転`,
        wrong: `まぎれっ子の勝ち！ ${o.caught == null ? "" : `えらばれたのは ${nm(o.caught)}。`}${W}が まぎれっ子だった`,
        escaped: `まぎれっ子の勝ち！ 票が決まらず、${W}が逃げ切り`,
      }[o.how];
    }
    switch (m.phase) {
      case "intro": return m.mode === "duo" ? "2 人のお題は、同じかもしれないし、ちがうかもしれない" : "1 人だけ、ちがうお題の まぎれっ子がいる。本人も知らない";
      case "hint": case "hint-say": return st ? `${nm(st.seat)}のヒント（${st.turn} / ${st.turns}）` : nx && nx.game === "talk" ? "ヒントが出そろった。つぎは 話し合い" : nx && nx.game === "judge" ? "ヒントが出そろった。つぎは「おそろい？」の答え" : nx && nx.game === "vote" ? "ヒントが出そろった。つぎは 投票" : then;
      case "talk": case "talk-say": return st ? `${nm(st.seat)}の番（${st.turn} / ${st.turns}）` : nx && nx.game === "vote" ? "つぎは 投票。まぎれっ子だと思う人に 1 票" : then;
      case "vote": case "vote-say": return st ? `${nm(st.seat)}が投票中（${st.turn} / ${st.turns}）` : nx ? then : "全員 投票した。票を開くよ";
      case "runoff": return `${(m.runoff || []).map(nm).join("・")}が同じ票。この中から もう 1 回`;
      case "open": {
        const o = m.opened, os = openStage(m), W = nm(m.deal.wolf);
        if (!o) return "";
        if (!os.top) {
          if (!os.votes) return "票を 1 票ずつ 開くよ…";
          const j = os.votes - 1, to = m.votes?.[j];
          return to == null ? "…" : `${nm(j)} → ${nm(to)}`;
        }
        if (!revealed(m, os)) return o.caught == null ? "票が決まらなかった…… まぎれっ子は だれだった？" : `えらばれたのは ${nm(o.caught)}！ ほんとに まぎれっ子……？`;
        if (o.caught == null) return `票が決まらなかった。まぎれっ子は ${W}だった！`;
        if (o.caught === m.deal.wolf) return m.reversal === false ? `えらばれたのは ${W}。まぎれっ子だった！ なかまの勝ち` : `${W}は まぎれっ子だった！ なかまのお題を当てたら逆転`;
        return `ちがった！ ${nm(o.caught)}は なかま。まぎれっ子は ${W}だった`;
      }
      case "guess": case "guess-say": return `${nm(m.deal.wolf)}が、なかまのお題を当てたら逆転！`;
      case "judge": case "judge-say": return st ? `${nm(st.seat)}が答えを決めている（ひみつ）` : nx ? then : "2 人とも答えた。開くよ";
      default: return "";
    }
  }

  // 考えている時間の帯を、なめらかに動かす
  (function tick() {
    if (timerFrom >= 0 && cols[timerFrom] && timerMs) {
      const left = Math.max(0, 1 - (performance.now() - timerAt) / timerMs);
      cols[timerFrom].fill.style.width = left * 100 + "%";
    }
    requestAnimationFrame(tick);
  })();

  // ---- つなぐ ----
  wait.append(el("div", null, "つないでいます…"));
  let tries = 0;
  function connect() {
    let ws;
    try {
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    } catch {
      return;
    }
    ws.onmessage = (e) => {
      tries = 0;
      try {
        const m = JSON.parse(e.data);
        if (m.t === "room") render(m);
      } catch (err) {
        console.error(err);
      }
    };
    ws.onclose = () => {
      tries++;
      wait.hidden = false;
      wait.textContent = "";
      wait.append(el("div", null, tries > 3 ? "ゲームのサーバーが見つかりません（node server/server.mjs で立てる）" : "つなぎ直しています…"));
      setTimeout(connect, Math.min(5000, 800 * tries));
    };
  }
  connect();
  return { get last() { return last; } };
}
