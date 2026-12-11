// 作品集の画面。works.json（作品のデータ1つ）を読んで並べるだけ。Claude は呼ばない。
// サイトに置くときは、このページと works.json を一緒に置けば、そのまま動く（tools/export.mjs）。

import { makeSvg, makePlayer, thumb } from "./paper.js";
import { filterWorks, newestFirst, sameTheme, groupByTheme, fmtDate, weightLabel } from "./collect.js";

const $ = (id) => document.getElementById(id);
// 「◀ ドットピアにもどる」: サイトの上で開いたときは、同じサイトの中のアドレスにする
if (/(^|\.)civildot\.dev$/.test(location.hostname)) $("siteBtn").href = "/works/zukan/";
const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

let data = { works: [], tools: {}, levels: {} };
const view = { mode: "new", tool: "all", sample: true, practice: true };
let shown = []; // いま出している作品（しぼったあと）
let current = null; // 開いている作品
let player = null;
let playT0 = 0;
let speed = "fast";

const toolLabel = (id) => data.tools?.[id]?.label ?? id;
const levelLabel = (l) => data.levels?.[l] ?? l ?? "";

function badges(w) {
  const out = [];
  if (w.weight === "heavy") out.push(h("span", "badge heavy", "本気の1枚"));
  if (w.sample) out.push(h("span", "badge sample", "見本"));
  if (w.practice) out.push(h("span", "badge practice", "練習"));
  return out;
}

/** 作品1つの札（額ぶちの絵 ＋ 題 ＋ お題と点数）。order を渡すと「◯枚目」を上に出す。 */
function card(w, order = null) {
  const b = h("button", "work");
  b.type = "button";
  if (order != null) b.append(h("div", "order", `${order} 枚目`));
  const frame = h("div", `frame${w.weight === "heavy" ? " heavy" : ""}`);
  frame.append(thumb(w, data.tools));
  const meta = h("div", "meta");
  meta.append(`お題: ${w.theme}`);
  // 自己評価（ドットちゃんが自分で付けた点）と、ゲーム内評価（ゲームが見本とくらべた点）は、行を分けて出す
  if (w.score != null) meta.append(h("br"), "自己評価 ", h("span", "score", `${w.score}点`));
  if (w.judge) meta.append(h("br"), "ゲーム内評価 ", h("span", `mscore${w.judge.hit ? "" : " miss"}`, `${w.judge.hit ? "◎" : "✕"} ${w.judge.score}点`));
  const bs = badges(w);
  if (bs.length) meta.append(h("br"), ...bs.flatMap((x) => [x, " "]));
  b.append(frame, h("div", "ttl", w.title || w.theme), meta);
  b.setAttribute("aria-label", `${w.title || w.theme}（お題: ${w.theme}）をひらく`);
  b.onclick = () => open(w);
  return b;
}

function render() {
  shown = filterWorks(data.works, view);
  const list = $("list");
  list.replaceChildren();
  $("total").textContent = `${shown.length} 枚`;
  if (!shown.length) {
    const none = h("div", null, "まだ、作品がありません。アトリエでドットちゃんが描くと、ここに並びます。");
    none.id = "none";
    list.className = "";
    return list.append(none);
  }
  if (view.mode === "new") {
    list.className = "grid";
    for (const w of newestFirst(shown)) list.append(card(w));
  } else {
    list.className = "";
    for (const g of groupByTheme(shown)) {
      const row = h("section", "theme-row");
      const h2 = h("h2", null, g.theme);
      h2.append(h("small", null, `${toolLabel(g.tool)}・${g.works.length} 枚（左から、描いた順）`));
      const strip = h("div", "strip");
      g.works.forEach((w, i) => strip.append(card(w, i + 1)));
      row.append(h2, strip);
      list.append(row);
    }
  }
}

/** 1つ選んだとき: 大きな紙で、線を1本ずつ再生する。同じお題の絵を、描いた順に下に並べる。 */
function open(w) {
  current = w;
  const same = sameTheme(shown.includes(w) ? shown : data.works, w);
  const idx = same.indexOf(w);

  const info = $("dInfo");
  const dl = h("dl");
  const row = (k, v, cls) => {
    if (v == null || v === "") return;
    const dd = h("dd", cls);
    dd.append(v);
    dl.append(h("dt", null, k), dd);
  };
  row("お題", `${w.theme}${w.level ? `（${levelLabel(w.level)}）` : ""}`);
  row("何枚目", same.length > 1 ? `このお題の ${idx + 1} 枚目（全部で ${same.length} 枚）` : "このお題の 1 枚目");
  // 評価は2つの箱に分ける: 自己評価（ドットちゃんが自分で付けた点）と、ゲーム内評価（ゲームが見本とくらべた結果）
  const evals = h("div", "evals");
  const self = h("section", "ev self");
  self.append(h("h3", null, "自己評価"), h("div", `big${w.score != null ? " score" : ""}`, w.score != null ? `${w.score} 点` : "なし"), h("div", "note", "ドットちゃんが、自分の絵を見て付けた点"));
  evals.append(self);
  if (w.judge) {
    const j = w.judge;
    const game = h("section", `ev game${j.hit ? "" : " miss"}`);
    game.append(
      h("h3", null, "ゲーム内評価"),
      h("div", `big mscore${j.hit ? "" : " miss"}`, `${j.score} 点`),
      h("div", `mscore${j.hit ? "" : " miss"}`, j.hit ? `◎「${j.seen}」に見えた（当たり）` : `✕「${j.seen}」に見えた（はずれ）`),
      ...(j.note ? [h("div", "jnote", `審査係「${j.note}」`)] : []),
      h("div", "note", j.by === "ai" ? `ゲームの審査係（AI）が、絵を見た結果。点は「${w.theme}」の絵としてのそれらしさ` : `ゲームが、見本の絵とくらべた結果。点は「${w.theme}」の見本との近さ`),
    );
    if (Array.isArray(j.top) && j.top.length) game.append(h("div", "note", `候補: ${j.top.map((t) => t.theme).join(" → ")}`));
    evals.append(game);
  }
  row("描く前の一言", w.line ? `「${w.line}」` : "");
  row("できあがりの一言", w.comment ? `「${w.comment}」` : "");
  row("重さ", weightLabel(w.weight));
  row("道具", `${toolLabel(w.tool)}${w.data?.strokes ? `（線 ${w.data.strokes.length} 本）` : ""}`);
  row("描いた日", fmtDate(w.at));
  if (Array.isArray(w.fixed) && w.fixed.length) row("ゲームが直した所", w.fixed.join(" / "), "note");
  if (w.note) row("メモ", w.note, "note");
  const title = h("h2", null, w.title || w.theme);
  title.id = "dTitle";
  const bs = h("div", "badges");
  bs.append(...badges(w));
  info.replaceChildren(title, bs, evals, dl);

  const sameEl = $("dSame");
  sameEl.replaceChildren();
  if (same.length > 1) {
    sameEl.append(h("h3", null, `同じお題「${w.theme}」の絵（左から、描いた順）`));
    const strip = h("div", "strip");
    same.forEach((x, i) => {
      const c = card(x, i + 1);
      if (x === w) c.setAttribute("aria-current", "true");
      strip.append(c);
    });
    sameEl.append(strip);
    sameEl.style.display = "";
  } else sameEl.style.display = "none";

  $("dPrev").disabled = idx <= 0;
  $("dNext").disabled = idx < 0 || idx >= same.length - 1;
  $("dPrev").onclick = () => idx > 0 && open(same[idx - 1]);
  $("dNext").onclick = () => idx < same.length - 1 && open(same[idx + 1]);
  $("dFrame").className = `frame${w.weight === "heavy" ? " heavy" : ""}`;
  if (!$("dlg").open) $("dlg").showModal();
  replay();
}

function replay() {
  if (!current) return;
  const svg = makeSvg();
  $("dFrame").replaceChildren(svg);
  player = makePlayer(svg, current, null, speed, data.tools);
  playT0 = performance.now() + 350;
  requestAnimationFrame(tick);
}

function tick() {
  if (!player || !$("dlg").open) return;
  const t = performance.now() - playT0;
  player.seek(Math.max(0, t));
  const n = current.data?.strokes?.length;
  $("dCount").textContent = n ? `線 ${player.count} / ${n} 本` : "";
  if (t <= player.total + 50) requestAnimationFrame(tick);
}

function setup() {
  for (const b of $("gView").querySelectorAll("button")) {
    b.onclick = () => {
      view.mode = b.dataset.view;
      for (const x of $("gView").querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
      render();
    };
  }
  // 道具のしぼりこみ: データに出てくる道具の分だけボタンを作る（道具が増えたら、勝手に増える）
  const ids = [...new Set(data.works.map((w) => w.tool))];
  const gTool = $("gTool");
  const mk = (id, label) => {
    const b = h("button", null, label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(view.tool === id));
    b.onclick = () => {
      view.tool = id;
      for (const x of gTool.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
      render();
    };
    gTool.append(b);
  };
  mk("all", "すべて");
  for (const id of ids) mk(id, toolLabel(id));
  if (ids.length < 2) gTool.style.display = "none";
  $("cSample").onchange = (e) => ((view.sample = e.target.checked), render());
  $("cPractice").onchange = (e) => ((view.practice = e.target.checked), render());
  if (!data.works.some((w) => w.practice)) $("lPractice").style.display = "none";
  if (!data.works.some((w) => w.sample)) $("cSample").parentElement.style.display = "none";
  $("dClose").onclick = () => $("dlg").close();
  $("dlg").addEventListener("click", (e) => e.target === $("dlg") && $("dlg").close());
  $("dlg").addEventListener("close", () => (player = null));
  $("dReplay").onclick = replay;
  $("dSpeed").onclick = () => {
    speed = speed === "fast" ? "real" : "fast";
    $("dSpeed").setAttribute("aria-pressed", String(speed === "real"));
    replay();
  };
}

try {
  const res = await fetch("works.json", { cache: "no-store" });
  data = await res.json();
  if (data.static) $("back").style.display = "none"; // サイトに置いた形には、アトリエの画面がない（「自分も描く」はある）
  setup();
  render();
} catch (e) {
  $("list").textContent = "作品集のデータを読めませんでした。サーバーを起動してから、開き直してください。";
  console.error(e);
}
