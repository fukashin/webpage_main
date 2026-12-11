// 「自分も描く」の画面。人が、ドットちゃんと同じ決まり（線は 12 本まで・1本は 12 個の点まで）で描いて、
// 同じ機械（rules/judge.mjs）に判定してもらう。計算は全部このページの中でやる（Claude もサーバーの計算も使わない）。
// 描いた絵は、どこにも送らないし、残さない。記録の板に送るのは、機械の点と当てた数だけ（record.js。受け口ができるまでは何も起きない）。

import { makeSvg, drawStill, thumb, makePlayer } from "./paper.js";
import { pathD, MAX_STROKES } from "./strokes.js";
import { simplify } from "./simplify.js";
import { makeJudge } from "./judge.js";
import { flattenThemes, pickTheme } from "./lottery.js";
import { recordsFor, sendScore } from "./record.js";
import { unlock, se, settings, setSound } from "./sound.js";

const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const MODE_KEY = "atelier.drawMode";

const paper = $("paper");
const sheet = makeSvg();
paper.append(sheet);

let themes = [];
let levels = {};
let refs = [];
let judge = null;
let works = []; // ドットちゃんの作品（くらべる相手）
let theme = null;
let strokes = [];
let recent = [];
// 描き方: look = 見本を見ながら描く（はじめはこちら。記録には数えない）/ blind = お題だけで描く（記録に数える）
let mode = "look";
try {
  if (localStorage.getItem(MODE_KEY) === "blind") mode = "blind";
} catch {}
let models = []; // いまのお題の見本（最初からある見本を先に）
let modelAt = 0; // いま見せている見本
let peeked = false; // このお題で、見本を見たか（見たら、お題だけにもどしても、記録に数えない）
let judged = false;
let live = null; // いま引いている最中の線 { el, pts }

function redraw() {
  drawStill(sheet, { tool: "brush", data: { strokes } });
  $("count").textContent = `線 ${strokes.length} / ${MAX_STROKES} 本`;
  $("bUndo").disabled = !strokes.length || judged;
  $("bClear").disabled = !strokes.length || judged;
  $("bDone").disabled = !strokes.length || judged;
  $("hint").textContent = strokes.length || judged ? "" : mode === "look" && models.length ? `見本を見ながら「${theme?.name ?? ""}」を描いてね` : `ここに「${theme?.name ?? ""}」を描いてね`;
  paper.classList.toggle("locked", judged || strokes.length >= MAX_STROKES);
}

function setMode(m) {
  if (m === mode) return;
  mode = m;
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {}
  se("page");
  renderTheme();
  redraw();
}

function renderTheme() {
  const box = $("theme");
  const look = mode === "look" && models.length > 0;
  if (look && !judged) peeked = true;
  box.classList.toggle("look", look);

  const text = h("div", "txt");
  const meta = h("div", "meta", `${levels[theme.level] ?? ""}・${look ? "見本を見ながら描く" : peeked ? "お題だけで描く（このお題は見本を見たので、記録には数えません）" : "お題だけで描く（記録に数えます）"}`);
  const tabs = h("div", "tabs");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "描き方");
  for (const [m, label] of [["look", "見本を見ながら"], ["blind", "お題だけ"]]) {
    const b = h("button", `tab${mode === m ? " on" : ""}`, label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(mode === m));
    b.disabled = judged || (m === "look" && !models.length);
    b.onclick = () => setMode(m);
    tabs.append(b);
  }
  const row = h("div", "row");
  const bNext = h("button", "btn", "お題を変える");
  bNext.type = "button";
  bNext.onclick = () => {
    se("page");
    newTheme();
  };
  row.append(bNext);
  text.append(h("div", "lbl", "お題"), h("div", "name", theme.name), meta, tabs, row);
  const parts = [text];

  if (look) {
    const ref = models[modelAt % models.length];
    const m = h("div", "model");
    const frame = h("div", "mframe");
    frame.append(thumb({ tool: "brush", data: { strokes: ref.strokes } }));
    m.append(h("div", "mlbl", models.length > 1 ? `見本 ${(modelAt % models.length) + 1} / ${models.length}` : "見本"), frame);
    if (models.length > 1) {
      const bAlt = h("button", "btn small", "別の見本");
      bAlt.type = "button";
      bAlt.disabled = judged;
      bAlt.onclick = () => {
        modelAt++;
        se("peek");
        renderTheme();
      };
      m.append(bAlt);
    }
    parts.push(m);
  }
  box.replaceChildren(...parts);
}

function newTheme(same = false) {
  if (!same) {
    theme = pickTheme(themes, { recent, avoid: 10, againRate: 0 });
    recent.push(theme.name);
    peeked = false;
    // 見本は、最初からある物を先に、ドットちゃんの当たりの絵をあとに
    models = refs.filter((r) => r.theme === theme.name).sort((a, b) => (a.src === "dot") - (b.src === "dot"));
    const base = models.filter((r) => r.src !== "dot").length || models.length;
    modelAt = base ? Math.floor(Math.random() * base) : 0;
  }
  strokes = [];
  judged = false;
  $("result").hidden = true;
  $("howto").hidden = false;
  renderTheme();
  redraw();
}

// ---- 描く ----
const pos = (e) => {
  const r = paper.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100];
};
paper.addEventListener("pointerdown", (e) => {
  if (judged || strokes.length >= MAX_STROKES || live) return;
  e.preventDefault();
  try {
    paper.setPointerCapture(e.pointerId); // 紙の外に出ても、線を引き続けられるように
  } catch {}
  const el = document.createElementNS(NS, "polyline");
  el.setAttribute("class", "live");
  sheet.append(el);
  live = { el, pts: [pos(e)], id: e.pointerId };
  $("hint").textContent = "";
});
paper.addEventListener("pointermove", (e) => {
  if (!live || e.pointerId !== live.id) return;
  live.pts.push(pos(e));
  live.el.setAttribute("points", live.pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "));
});
const endStroke = (e) => {
  if (!live || e.pointerId !== live.id) return;
  const s = simplify(live.pts); // 手の線を、ドットちゃんと同じ決まりの線（12 個までの点）にする
  live = null;
  if (s) {
    strokes.push(s);
    se("line");
  }
  renderTheme();
  redraw();
};
paper.addEventListener("pointerup", endStroke);
paper.addEventListener("pointercancel", endStroke);

$("bUndo").onclick = () => {
  strokes.pop();
  se("undo");
  renderTheme();
  redraw();
};
$("bClear").onclick = () => {
  strokes = [];
  se("undo");
  renderTheme();
  redraw();
};

// ---- 判定 ----
function mini(work, lines) {
  const box = h("div", "mini");
  const frame = h("div", `frame${work.weight === "heavy" ? " heavy" : ""}`);
  frame.append(thumb(work));
  box.append(frame, ...lines.map((t, i) => h("div", i ? "who" : null, t)));
  return box;
}

$("bDone").onclick = () => {
  if (!strokes.length || judged) return;
  judged = true;
  renderTheme();
  redraw();
  const j = judge.judge(strokes, theme.name);
  // 記録の板（見本を見た絵は数えない）。「きょう当てた数」は、このブラウザの中だけに残す
  const HITS_KEY = "atelier.hits";
  let prev = null;
  try {
    prev = JSON.parse(localStorage.getItem(HITS_KEY) || "null");
  } catch {}
  const rec = recordsFor(j, { peeked, prev });
  try {
    localStorage.setItem(HITS_KEY, JSON.stringify(rec.hits));
  } catch {}
  for (const [board, value] of rec.send) sendScore(board, value);
  se(j.hit ? "hit" : "miss");
  const box = $("result");
  const lbl = h("div", `evl${j.hit ? "" : " miss"}`, "ゲーム内評価（ゲームが、見本の絵とくらべた結果）");
  const head = h("h2", j.hit ? "hit" : "miss", j.hit ? `◎「${j.seen}」に見えた！ 当たり` : `✕「${j.seen}」に見えた（はずれ）`);
  const pts = h("div", "pts");
  const b = h("b", `mscore${j.hit ? "" : " miss"}`, String(j.score ?? "—"));
  pts.append(h("span", null, "ゲーム内評価"), b, h("span", "note", `点（「${theme.name}」の見本との近さ）`));
  const note = h("div", "note", `候補: ${j.top.map((t) => t.theme).join(" → ")}`);
  const rec2 = h("div", "note", peeked ? "見本を見て描いた絵は、記録に数えません（「お題だけ」で描くと数えます）。" : `きょう当てた数: ${rec.hits.n} 枚`);
  box.replaceChildren(lbl, head, pts, note, rec2);

  // いちばん近かった見本
  const ref = refs.find((r) => r.id === j.ref);
  if (ref) {
    box.append(h("h3", null, "いちばん近かった見本"));
    const strip = h("div", "strip");
    strip.append(mini({ tool: "brush", data: { strokes: ref.strokes } }, ref.src === "dot" ? [ref.title || theme.name, "ドットちゃんの絵（当たりだったので、見本になった）"] : [`「${theme.name}」の見本`]));
    box.append(strip);
  }

  // ドットちゃんの同じお題の絵と、ゲーム内評価の点でくらべる（自己評価は、くらべない）
  const dot = works.filter((w) => w.tool === "brush" && w.theme === theme.name && w.judge && !w.sample).sort((a, c) => c.judge.score - a.judge.score);
  box.append(h("h3", null, `ドットちゃんの「${theme.name}」`));
  if (dot.length) {
    const strip = h("div", "strip");
    for (const w of dot.slice(0, 3)) strip.append(mini(w, [w.title, `ゲーム内評価 ${w.judge.hit ? "◎" : "✕"}${w.judge.score}点${w.practice ? "（練習）" : ""}`, ...(w.score != null ? [`自己評価 ${w.score}点`] : [])]));
    const top = dot[0].judge.score;
    const vs = h("div", null, "ゲーム内評価で: " + (j.score > top ? `あなた ${j.score} 点 ／ ドットちゃん ${top} 点 → あなたの勝ち！` : j.score < top ? `あなた ${j.score} 点 ／ ドットちゃん ${top} 点 → ドットちゃんの勝ち！` : `あなた ${j.score} 点 ／ ドットちゃん ${top} 点 → 引き分け！`));
    vs.id = "versus";
    box.append(strip, vs);
    if (j.score > top) setTimeout(() => se("win"), 700);
  } else box.append(h("div", "note", "ドットちゃんは、まだこのお題を描いていません。アトリエで描くと、ここでくらべられます。"));

  const row = h("div", "row");
  row.style.cssText = "display:flex;gap:8px;margin-top:14px;flex-wrap:wrap";
  const again = h("button", "btn", "同じお題で、もう1回");
  again.type = "button";
  again.onclick = () => {
    se("page");
    newTheme(true);
  };
  const next = h("button", "btn main", "次のお題");
  next.type = "button";
  next.onclick = () => {
    se("page");
    newTheme();
  };
  row.append(next, again);
  box.append(row);
  box.hidden = false;
  $("howto").hidden = true;
};

// ---- トップ画面と音の設定 ----
const top = $("top");
function showSound() {
  const s = settings();
  for (const [id, on] of [["bBgm", s.bgm], ["bSe", s.se]]) {
    $(id).setAttribute("aria-pressed", String(on));
    $(id).querySelector("b").textContent = on ? "あり" : "なし";
  }
  $("rBgm").value = String(Math.round(s.bgmVol * 100));
  $("rSe").value = String(Math.round(s.seVol * 100));
}
function openTop(on) {
  top.classList.toggle("on", on);
  document.body.style.overflow = on ? "hidden" : "";
  if (on) {
    top.scrollTop = 0;
    $("bStart").focus({ preventScroll: true }); // スマホで、上の見本の動きが隠れないように
    demo.start();
  } else demo.stop();
}

// 題字は、1字ずつ弾んで出て、ゆれ続ける
{
  const l2 = top.querySelector(".logo .l2");
  const text = l2.textContent;
  l2.replaceChildren(...[...text].map((ch, i) => {
    const sp = h("span", null, ch);
    sp.setAttribute("aria-hidden", "true");
    sp.style.animationDelay = `${0.15 + i * 0.08}s, ${1 + i * 0.18}s`;
    return sp;
  }));
}

// 「◀ ドットピアにもどる」: サイトの上で開いたときは、同じサイトの中のアドレスにする
if (/(^|\.)civildot\.dev$/.test(location.hostname)) for (const a of document.querySelectorAll("#siteBtn")) a.href = "/works/zukan/";

/** トップ画面の見本の動き: ドットちゃんの絵を、筆が1本ずつ描き、ゲーム内評価の札を出して、次の絵へ。 */
const demo = (() => {
  const sheet = makeSvg();
  $("dPaper").append(sheet);
  let list = [];
  let i = 0;
  let raf = 0;
  let wait = 0;
  let on = false;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function next() {
    if (!on || !list.length) return;
    const w = list[i++ % list.length];
    $("dStamp").className = "dstamp";
    $("dCap").replaceChildren(h("span", null, "お題 "), h("b", null, `「${w.theme}」`));
    const p = makePlayer(sheet, w, null, "fast");
    const t0 = performance.now();
    const step = (now) => {
      if (!on) return;
      const ms = still ? p.total : now - t0;
      p.seek(ms);
      if (ms < p.total) raf = requestAnimationFrame(step);
      else done(w);
    };
    raf = requestAnimationFrame(step);
  }
  function done(w) {
    const j = w.judge;
    if (j) {
      const st = $("dStamp");
      st.replaceChildren(h("big", null, j.hit ? "◎" : "？"), document.createTextNode(j.hit ? `${j.score} 点` : `「${j.seen}」？`));
      st.className = `dstamp${j.hit ? "" : " miss"}`;
      requestAnimationFrame(() => st.classList.add("on"));
    }
    $("dCap").append(h("span", null, ` → ${w.title}`));
    wait = setTimeout(next, 2600);
  }
  return {
    set(works) {
      const brush = works.filter((w) => w.tool === "brush" && w.data?.strokes?.length);
      const hits = brush.filter((w) => w.judge?.hit);
      list = (hits.length >= 4 ? hits : brush).slice().sort(() => Math.random() - 0.5).slice(0, 20);
      if (on) this.stop(), this.start();
    },
    start() {
      if (on) return;
      on = true;
      next();
    },
    stop() {
      on = false;
      cancelAnimationFrame(raf);
      clearTimeout(wait);
    },
  };
})();
showSound();
// 図鑑から「描いてあそぶ」で来たときは、トップ画面を出さずに、すぐ描ける
openTop(location.hash !== "#play");
document.addEventListener("pointerdown", unlock); // どこかを押したら、音の準備（ブラウザの決まり）
document.addEventListener("keydown", unlock);
$("bStart").onclick = () => {
  unlock();
  se("tap");
  openTop(false);
};
$("bTop").onclick = () => {
  se("tap");
  openTop(true);
};
$("bBgm").onclick = () => {
  unlock();
  setSound({ bgm: !settings().bgm });
  showSound();
};
$("bSe").onclick = () => {
  unlock();
  setSound({ se: !settings().se });
  showSound();
  se("tap");
};
$("rBgm").oninput = () => {
  unlock();
  setSound({ bgmVol: Number($("rBgm").value) / 100 });
};
$("rSe").oninput = () => {
  unlock();
  setSound({ seVol: Number($("rSe").value) / 100 });
};
$("rSe").onchange = () => se("tap");

try {
  const get = async (url) => (await fetch(url, { cache: "no-store" })).json();
  const [tj, rj, wj] = await Promise.all([get("themes.json"), get("refs.json"), get("works.json").catch(() => ({ works: [] }))]);
  levels = tj.levels ?? {};
  refs = rj.refs ?? [];
  judge = makeJudge(refs);
  // 見本のあるお題だけ出す（見本が無いと、判定できない）
  themes = flattenThemes(tj).filter((t) => judge.themes.includes(t.name));
  works = wj.works ?? [];
  demo.set(works);
  if (wj.static) $("toAtelier").style.display = "none"; // サイトに置いた形には、アトリエの画面がない
  newTheme();
} catch (e) {
  $("hint").textContent = "お題と見本を読めませんでした。サーバーを起動してから、開き直してください。";
  console.error(e);
}
