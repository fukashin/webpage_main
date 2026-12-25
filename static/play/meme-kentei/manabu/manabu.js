// ミーム 1 本を ①知る → ②コツ の順に学ぶ画面。 ?m=<id>#shiru|kotsu   ③試すは、プレイ画面（../asobu/）
// ?embed=1 は「載せませんか」のページの見本の枠の中で使う（上下の案内を出さない・印を残さない）
import { h, ext, loadData, rec, mark, stepsOf, needOf, hasRef, reasons, canTry, draftBar } from "../lib/common.js?v=36205f6e";
import { TYPES } from "../lib/rule.js?v=36205f6e";
import { loadRef, play, stopAll, audioCtx, beep } from "../lib/audio.js?v=36205f6e";
import { drawFumen, fumenOf } from "../lib/fumen.js?v=36205f6e";
import { ME } from "../lib/next.js?v=36205f6e";

const DIR = "../meme";
const app = document.getElementById("app");
const q = new URLSearchParams(location.search);
const embed = q.has("embed");
const { draft, all, course } = await loadData(DIR);
const m = all.find((x) => x.id === q.get("m"));
if (m && canTry(m) && hasRef(m)) await loadRef(m, DIR).catch(() => null);   // 譜面を録音から作ることがあるので、先に読む
if (draft && !embed) document.body.prepend(draftBar(`../koukai/manabu/${location.search}`));

let view = 0, redraw = null;
const learn = (key) => { if (!embed) mark(m.id, key); };
const cur = () => { const k = location.hash.slice(1); return stepsOf(m).some((s) => s.key === k) ? k : "shiru"; };
const asobu = `../asobu/?m=${m?.id}${embed ? "&embed=1" : ""}${q.get("test") === "1" ? "&test=1" : ""}`;
const go = (key) => { if (key === "tamesu" && hasRef(m)) location.href = asobu; else if (cur() === key) render(); else location.hash = key; };

const top = () => h("div", { class: "topline" }, h("a", { class: "name", href: "../" }, "ミーム検定（仮）"), h("span", { class: "sp" }), h("a", { href: "../", class: "sub" }, "問題の一覧へ"));

function stepper() {
  const need = needOf(m).map((s) => s.key);
  return h("ol", { class: "steps" }, stepsOf(m).map((s) => h("li", {},
    h("button", { onclick: () => go(s.key), "aria-current": cur() === s.key ? "step" : null, "data-step": s.key },
      h("span", { class: `oval${rec(m.id)[s.key] ? " on" : ""}${cur() === s.key ? " now" : ""}` }, s.n), need.includes(s.key) ? s.t : `${s.t}（募集中）`))));
}

// ---------- ① 知る ----------
function shiru() {
  const c = canTry(m);
  return [
    h("p", { class: "imi" }, m.imi),
    h("dl", { class: "facts" },
      h("dt", {}, "いつごろ"), h("dd", {}, m.itsu),
      h("dt", {}, "どこから"), h("dd", {}, m.doko),
      h("dt", {}, "使う場面"), h("dd", {}, h("ul", {}, (m.bamen ?? []).map((b) => h("li", {}, b))))),
    h("section", { class: "sec prose" }, h("h2", {}, "どんなミーム？"), (m.kaisetsu ?? []).map((p) => h("p", {}, p))),
    m.rei?.length > 0 && h("section", { class: "sec" }, h("h2", {}, "使うとこうなる"), h("div", { class: "rei" }, m.rei.map((r) => h("div", { class: r.me ? "me" : "" }, r.t)))),
    m.quiz && h("section", { class: "sec" }, h("h2", {}, "使いどころ問題"), quiz(m.quiz)),
    !c && h("section", { class: "sec" }, h("h2", {}, "本物は公式で"), h("div", { class: "official" },
      h("p", {}, "作品や芸として持ち主がいるミームなので、ここでは解説だけです。声の採点はしません。"),
      m.koushiki?.length ? m.koushiki.map((l) => h("p", {}, ext(l))) : h("p", { class: "sub" }, "公式へのリンクは調べ中です。"))),
    h("div", { class: "onward" }, c ? h("button", { class: m.quiz && !rec(m.id).shiru ? "" : "main", id: "toKotsu", onclick: () => { learn("shiru"); go("kotsu"); } }, "コツを習う") : nextLink()),
  ];
}
function quiz(z) {
  const ans = h("p", { class: "ans", role: "status" });
  const list = [...z.choices];
  if (!q.has("test")) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const btns = list.map((c, i) => h("button", {
    onclick: (e) => {
      const b = e.currentTarget;
      b.querySelector(".oval").classList.add("on");
      b.disabled = true;
      b.classList.add(c.ok ? "yes" : "no");
      ans.replaceChildren(h("b", {}, c.ok ? "正解" : "おしい"), c.why);
      if (!c.ok) return;
      btns.forEach((x) => (x.disabled = true));
      learn("shiru");
      document.getElementById("toKotsu")?.classList.add("main");
      document.querySelector('.steps [data-step="shiru"] .oval')?.classList.toggle("on", !embed);
    },
  }, h("span", { class: "oval" }, "アイウエ"[i]), h("span", {}, c.t)));
  return h("div", { class: "quiz" }, h("p", {}, h("b", {}, z.q)), h("div", { class: "choices" }, btns), ans);
}

// ---------- お手本を鳴らしながら、譜面の上の線を動かす ----------
async function withHead(fu, dur, sound) {
  const v = view, t0 = performance.now();
  let on = true;
  const step = () => { if (!on || v !== view) return fu.head(null); fu.head(Math.min(1, (performance.now() - t0) / 1000 / dur)); requestAnimationFrame(step); };
  requestAnimationFrame(step);
  await sound;
  on = false; fu.head(null);
}
async function listen(fu, btn) {
  audioCtx(); stopAll();
  const ref = await loadRef(m, DIR);
  if (!ref) return;
  if (btn) btn.disabled = true;
  await withHead(fu, ref.dur, play(ref.buffer));
  if (btn) btn.disabled = false;
}
const refNote = (ref) => (ref.source === "karioto" ? "いまのお手本は、機械で作った仮の音です。声の質は採点に入れず、参考だけ出します。" : `お手本: ${m.otehon ?? "このサイトのために新しく録った声"}`);

// ---------- ② コツ ----------
function kotsu() {
  const box = h("div", { class: "fumen" });
  const items = (m.kotsu ?? []).map((k, i) => h("li", { class: `${k.me}` }, h("span", { class: "n" }, h("i", {}, i + 1)), h("div", {}, h("h3", {}, h("small", { class: k.me }, ME[k.me]), k.t), h("p", {}, k.setsumei))));
  let fu = { head() {} };
  redraw = () => (fu = drawFumen(box, m));
  const note = h("p", { class: "sub" });
  if (hasRef(m)) loadRef(m, DIR).then((r) => { if (r) note.textContent = refNote(r); });
  const bL = h("button", { onclick: () => listen(fu, bL) }, "お手本を聞く");
  const bT = h("button", {
    onclick: async () => {
      const ref = await loadRef(m, DIR); if (!ref) return;
      audioCtx(); stopAll(); bT.disabled = true;
      const v = view;
      for (const n of ["さん", "にい", "いち"]) { note.textContent = `${n}…（録音はしません）`; beep(660, 0.08, 0.15); await new Promise((r) => setTimeout(r, 600)); if (v !== view) return; }
      note.textContent = "線に合わせて、声に出して！";
      await withHead(fu, ref.dur, new Promise((r) => setTimeout(r, ref.dur * 1000)));
      note.textContent = refNote(ref); bT.disabled = false;
    },
  }, "線に合わせて練習");
  return [
    h("p", { class: "say" }, m.say),
    fumenOf(m).length > 0 && h("section", { class: "sec" }, h("h2", {}, "声の譜面"), h("p", { class: "sub" }, "線が上にあるほど高い声、横に長いほど長く伸ばします。番号は下のコツの場所です。"), box),
    hasRef(m) ? h("div", { class: "row playrow", style: "margin-top:12px" }, bL, bT) : wanted(),
    note,
    h("ol", { class: "kotsus" }, items),
    h("div", { class: "onward" }, hasRef(m)
      ? h("button", { class: "main", id: "toTamesu", onclick: () => { learn("kotsu"); go("tamesu"); } }, "自分の声で試す")
      : h("button", { class: "main", id: "toTamesu", onclick: () => { learn("kotsu"); location.href = "../"; } }, "おぼえた。一覧へもどる")),
  ];
}
const wanted = () => h("div", { class: "wanted", style: "margin-top:16px" }, h("b", {}, "お手本募集中"), h("p", {}, "このミームには、まだお手本の声がありません。声がそろったら、録音して試せるようになります。"));

function nextLink() {
  if (embed || m.mihon) return null;
  const n = course[course.indexOf(m) + 1];
  return n ? h("a", { class: "btn", href: `./?m=${n.id}` }, `次の問題「${n.title}」へ`) : h("a", { class: "btn", href: "../" }, "問題の一覧へ");
}

function sources() {
  const t = TYPES[m.type];
  return h("footer", { class: "foot" },
    h("p", {}, `載せ方: ${t?.name ?? "未設定"}（${m.mihon ? "これは架空の見本です" : t?.note ?? ""}）`),
    h("p", {}, `持ち主: ${m.mochinushi || "未記入"}`, m.credit && ` ／ クレジット: ${m.credit}`),
    canTry(m) && m.koushiki?.length > 0 && h("div", { class: "src" }, "公式: ", m.koushiki.map(ext)),
    m.shutten?.length > 0 && h("div", { class: "src" }, "出典", m.shutten.map(ext)),
    !embed && h("p", {}, h("a", { href: "../nosetai/" }, "持ち主の方へ: 直し・取り下げの相談")));
}

function render() {
  if (cur() === "tamesu" && hasRef(m)) return location.replace(asobu);
  view++; stopAll(); redraw = null;
  const why = draft && !embed ? reasons(m) : [];
  const key = cur();
  const body = key === "shiru" ? shiru() : kotsu();
  app.replaceChildren(...[
    !embed && top(),
    stepper(),
    why.length > 0 && h("p", { class: "sub", style: "color:var(--timing)" }, `下書き: ${why.join("、")}`),
    key === "shiru" && h("div", {}, h("div", { class: "word" }, m.title), h("div", { class: "yomi" }, m.yomi, h("span", { class: `badge ${m.type}` }, m.mihon ? "本人公認（見本）" : TYPES[m.type]?.name))),
    body, sources(),
  ].flat(9).filter((x) => x));
  redraw?.();
  scrollTo(0, 0);
}

if (!m) {
  app.replaceChildren(top(), h("div", { class: "wanted", style: "margin-top:28px" }, h("b", {}, "このミームは、いま載せていません"), h("p", {}, "準備中か、取り下げられたものです。"), h("p", {}, h("a", { href: "../" }, "問題の一覧へ"))));
} else {
  document.title = `${m.title}｜ミーム検定（仮）`;
  addEventListener("hashchange", render);
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => redraw?.(), 150); });
  render();
}
