// プレイ画面: はじめる → お手本の音程バー → あなたの番（自分の音程バーが動く） → 一致度 → おわり   ?m=<id>
import { h, loadData, mark, saveBest, canTry, hasRef, draftBar } from "../lib/common.js?v=36205f6e";
import { loadRef, play, stopAll, joinTakes, wavBlob, download, audioCtx, beep } from "../lib/audio.js?v=36205f6e";
import { mic, listenFloor, yourTurn } from "../lib/live.js?v=36205f6e";
import { Lane } from "../lib/lane.js?v=36205f6e";
import { judge, refSig } from "../lib/judge.js?v=36205f6e";
import { rankName } from "../lib/score.js?v=36205f6e";
import { ME } from "../lib/next.js?v=36205f6e";

const DIR = "../meme", app = document.getElementById("app");
const q = new URLSearchParams(location.search), embed = q.has("embed");
const { draft, all } = await loadData(DIR);
const m = all.find((x) => x.id === q.get("m"));
const learnUrl = (key) => `../manabu/?m=${m.id}${embed ? "&embed=1" : ""}#${key}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const COLOR = {
  ref: { bar: css("--ink"), hit: css("--ink"), line: css("--pitch"), grid: "#f6dbe4", head: css("--lead") },
  you: { bar: "#ffffff52", hit: "#ffe45c", line: "#ffffff", grid: "#ffffff26", head: "#ffffff" },
  done: { bar: "#d3d3da", hit: "#f3c400", line: css("--pitch"), grid: "#eeeef1", head: css("--lead") },
};

if (!m || !canTry(m)) location.replace(m ? learnUrl("shiru") : `../manabu/${location.search}`);
else if (!hasRef(m) || !(await loadRef(m, DIR))) location.replace(learnUrl("kotsu"));
else start(await loadRef(m, DIR));

function start(ref) {
  document.title = `${m.title}｜声で試す`;
  if (draft && !embed) document.body.prepend(draftBar(`../koukai/asobu/${location.search}`));
  const lane = new Lane(h("canvas", { class: "lane", role: "img", "aria-label": "声の高さの動き" }), ref);
  const phases = ["お手本", "あなたの番", "一致度"].map((t) => h("li", {}, t));
  const turn = h("div", { class: "turn", role: "status" }), line = h("div", { class: "line" }, m.say), under = h("div", { class: "under" });
  let state = "title", run = 0, turnNow = null, color = COLOR.ref, onKey = null;

  const paint = () => { lane.draw(color); if (state !== "gone") requestAnimationFrame(paint); };
  function setBase(s, i, label, ...kids) {
    state = s; document.body.className = s === "you" || s === "count" ? "you" : s === "done" ? "done" : "";
    color = s === "you" || s === "count" ? COLOR.you : s === "done" ? COLOR.done : COLOR.ref;
    phases.forEach((p, k) => p.classList.toggle("now", k === i));
    turn.replaceChildren(label); turn.classList.toggle("hide", !label); line.classList.toggle("hide", s === "done");
    under.replaceChildren(...kids.flat().filter(Boolean));
  }
  const note = ref.source === "karioto" ? "お手本は機械で作った仮の音です。声の質は一致度に入れません。" : `お手本: ${m.otehon ?? "このゲームのために録った声"}`;

  function title(msg) {
    run++; lane.reset();
    const b = h("button", { class: "main big", id: "btnStart", onclick: go }, "はじめる");
    set("title", -1, m.title, h("div", { class: "row" }, b, h("a", { class: "btn", href: learnUrl("kotsu") }, "先にコツを見る")),
      h("p", { class: "hint", style: "margin-top:10px" }, msg ?? "お手本が 1 回流れます。そのあと、あなたの番です。"), h("p", { class: "sub" }, note, " 録音はこのブラウザーの中だけで、どこにも送りません。"));
    onKey = go;
  }

  async function go() {
    const my = ++run, alive = () => my === run;
    onKey = null; audioCtx(); stopAll(); lane.reset(); lane.grow = 0;
    set("ref", 0, "お手本", h("p", { class: "hint" }, "マイクの準備中…"));
    try { await mic.open(); } catch (e) { console.warn(e); if (alive()) title("マイクが使えません。アドレス欄の左のマークから、マイクを「許可」にして、もう一度押してください。"); return; }
    if (!alive()) return;
    // ---- お手本の番 ----
    under.replaceChildren(h("p", { class: "hint" }, "よく聞いて。高さと、間を覚えます。"));
    await wait(350); if (!alive()) return;
    const t0 = audioCtx().currentTime;
    let on = true;
    const step = () => { if (!on || !alive()) return; const t = Math.max(0, audioCtx().currentTime - t0 - ref.an.startSec); lane.grow = lane.head = Math.min(t, ref.an.dur); requestAnimationFrame(step); };
    step();
    await play(ref.buffer);
    on = false; lane.grow = lane.head = null;
    await wait(350); if (!alive()) return;
    // ---- あなたの番 ----
    const floor = listenFloor();
    set("count", 1, "あなたの番", h("p", { class: "hint" }, "3 つ数えたら、まねしてください"));
    for (const n of ["3", "2", "1"]) { turn.replaceChildren(`あなたの番　${n}`); beep(660, 0.09, 0.18); await wait(600); if (!alive()) return; }
    const quiet = floor();
    const hint = h("p", { class: "hint" }, "声が出たら、バーが動きだします");
    set("you", 1, "どうぞ！", hint, h("button", { id: "btnStop", onclick: () => turnNow?.stop() }, "言い終わった"));
    onKey = () => turnNow?.stop();
    turnNow = yourTurn(ref, quiet, m.type === "D" ? 2000 : 1000, (f) => { if (!alive() || f.t == null) return; if (hint.textContent[0] === "声") hint.textContent = "いい声。そのまま最後まで！"; lane.add(f.t, f.semi); });
    const r = await turnNow.promise; turnNow = null; onKey = null;
    if (!alive()) return;
    if (r.silent) return title("声が聞こえませんでした。マイクに近づいて、もう一回どうぞ。");
    under.replaceChildren(h("p", { class: "hint" }, "一致度を計算中…"));
    await wait(60);
    const out = judge(m, ref, r.take);
    if (!alive()) return;
    if (out.res.tooShort) return title("声がほとんど入りませんでした。マイクに近づいて、もう一回どうぞ。");
    done(out);
  }

  // ---- 一致度 ----
  function done(out) {
    const { res, kari, show, keys, kouhyou, next } = out, marks = Object.fromEntries(show.map((k) => [k, res[k]]));
    let best = false;
    if (!embed) { mark(m.id, "tamesu"); best = saveBest(m.id, { total: res.total, ...marks, src: refSig(ref) }); }
    window.memeLast = { total: res.total, ...marks, kari, kouhyou, next, id: m.id };
    lane.settle(res);
    const bar = (k) => h("div", { class: `bar ${k}${!keys.includes(k) ? " ref" : ""}` }, h("span", {}, ME[k], !keys.includes(k) && h("small", {}, "（参考）")), h("div", { class: "track" }, h("div", { class: "fill", "data-w": res[k] })), h("span", { class: "num" }, res[k]));
    const num = h("span", {}, "0");
    let j = null; const joined = () => (j ??= joinTakes(out.ref, out.take));
    set("done", 2, "",
      h("div", { class: "res" },
        h("div", {}, show.map(bar)),
        h("div", { class: "nextpoint", id: "nextpoint" }, h("p", { class: "kouhyou" }, kouhyou), h("h3", {}, next.clear ? "" : "次はここ: ", next.head), h("p", {}, next.why, next.clear ? "" : next.todo))),
      h("div", { class: "row acts" },
        h("button", { class: "main", id: "btnRetry", onclick: go }, "もう一回"),
        h("button", { id: "btnBoth", onclick: () => { audioCtx(); stopAll(); play(joined().buffer); } }, "お手本→自分を聞く"),
        h("a", { class: "btn", id: "btnEnd", href: embed ? learnUrl("shiru") : "../" }, "おわり"),
        h("button", { class: "plain", id: "btnSave", onclick: () => download(wavBlob(joined().x, joined().sr), `meme_${m.id}_${res.total}.wav`) }, "くらべ音声を保存"),
        h("a", { href: learnUrl("kotsu") }, "コツを見直す")));
    pct.replaceChildren(h("span", { class: "k" }, "一致度"), h("span", { class: "v", id: "pct" }, num, h("small", {}, "%")), h("span", { class: "r" }, rankName(res.total), best && "・自己ベスト"));
    pct.classList.remove("hide"); legend.classList.remove("hide");
    const t0 = performance.now(), my = run;
    const up = () => { const k = Math.min(1, (performance.now() - t0) / 1100); num.textContent = Math.round(res.total * (1 - (1 - k) ** 3)); if (k < 1 && my === run) requestAnimationFrame(up); };
    up();
    requestAnimationFrame(() => requestAnimationFrame(() => under.querySelectorAll(".fill").forEach((f) => (f.style.width = `${f.dataset.w}%`))));
    onKey = go;
    scrollTo(0, 0);
  }
  const pct = h("div", { class: "pct hide" });
  const legend = h("div", { class: "keys hide" }, ...[["#d3d3da", "お手本"], ["#f3c400", "高さが合った所"], [css("--pitch"), "あなたの声"]].map(([c, t]) => h("span", {}, h("i", { style: `background:${c}` }), t)));
  function set(s, ...a) { if (s !== "done") { pct.classList.add("hide"); legend.classList.add("hide"); } setBase(s, ...a); }

  app.append(h("div", { class: "bar0" }, !embed && h("a", { href: "../" }, "やめる"), h("span", { class: "sp" }), h("ol", { class: "phase" }, phases)), turn, line, pct, lane.c, legend, under);
  addEventListener("keydown", (e) => { if (e.code !== "Space" || e.repeat || e.target.closest?.("button, a") || !onKey) return; e.preventDefault(); onKey(); });
  addEventListener("pagehide", () => { run++; state = "gone"; mic.close(); });
  addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
  title(); paint();
}
