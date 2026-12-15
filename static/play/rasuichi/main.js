// 入口。ふつうは人が 1 人で遊ぶ画面（コンピュータの相手）。
//   ?watch=1 … 配信で見る画面（サーバーが要る）
//   ?play=1  … サーバーの卓に、人として入る（サーバーが要る）
import { CARD_CSS, cardEl } from "./card.js";
import { HOW_TO, SPECIALS, TITLE } from "./rules/manual.js";
import { makeDeck, COLORS, COLOR_INFO } from "./rules/cards.js";
import { sound, soundOn, setSound } from "./sound.js";
import { sendScore } from "./score.js";

const qs = new URLSearchParams(location.search);
const style = document.createElement("style");
style.textContent = CARD_CSS;
document.head.prepend(style); // ページの <style> より前に置く（画面の大きさで札の大きさを変える規則が、あとから勝つように）
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const rec = (() => {
  try {
    return JSON.parse(localStorage.getItem("rasuichi.rec") || "{}");
  } catch {
    return {};
  }
})();
const saveRec = () => {
  try {
    localStorage.setItem("rasuichi.rec", JSON.stringify(rec));
  } catch {}
};

/** 遊び方（はじめの画面と「あそびかた」の窓）。 */
function fillHowTo(box) {
  const deck = makeDeck();
  const sample = (kind, color = "sky") => deck.find((c) => c.kind === kind && (kind === "wild" || c.color === color));
  box.innerHTML = `<ol class="howto">${HOW_TO.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
    <p class="hsub">色は 4 つ: ${COLORS.map((c) => `<span class="cchip c-${c}">${COLOR_INFO[c].mark} ${COLOR_INFO[c].name}</span>`).join(" ")}</p>
    <p class="hsub">特別な札</p><ul class="specials"></ul>`;
  const ul = box.querySelector(".specials");
  const colorOf = { skip: "sun", rev: "sky", draw2: "peach", dot: "sun", line: "sky", wild: null };
  for (const s of SPECIALS) {
    const li = document.createElement("li");
    li.appendChild(cardEl(sample(s.kind, colorOf[s.kind]), { size: "s" }));
    const t = document.createElement("div");
    t.innerHTML = `<b>${esc(s.name)}</b> ${esc(s.about)}`;
    li.appendChild(t);
    ul.appendChild(li);
  }
}

/** 手元（このパソコン・家の中の番号）で開いているか。サイトに置いたときは false（サーバーにつなぎに行かない）。 */
function isLocal() {
  if (location.protocol === "file:") return false;
  const h = location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h);
}
/** 手元のサーバー（AI の出入口つき）で開いているか。 */
async function hasServer() {
  if (!isLocal()) return false;
  try {
    const r = await fetch(new URL("/table/ping", location.href), { cache: "no-store" });
    return r.ok && (await r.json()).ok === true;
  } catch {
    return false;
  }
}

function soundButton() {
  const b = $("#soundBtn");
  const upd = () => (b.textContent = soundOn() ? "♪ 音あり" : "♪ 音なし", b.setAttribute("aria-pressed", String(soundOn())));
  b.onclick = () => (setSound(!soundOn()), upd(), sound("play"));
  upd();
}

function helpDialog() {
  const d = $("#help");
  fillHowTo(d.querySelector(".hbody"));
  $("#helpBtn").onclick = () => d.showModal();
  d.querySelector(".close").onclick = () => d.close();
}

// ---- 画面の切りかえ ----
const show = (id) => {
  for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== id;
  scrollTo(0, 0);
};

async function home() {
  show("home");
  fillHowTo($("#homeHow"));
  const fanEl = $("#fanHero");
  if (!fanEl.children.length) {
    const deck = makeDeck();
    const pickC = (kind, color, n) => deck.find((c) => c.kind === kind && (color == null || c.color === color) && (n == null || c.n === n));
    [pickC("num", "sun", 7), pickC("dot", "sky"), pickC("wild"), pickC("line", "peach"), pickC("num", "mint", 1)].forEach((c, i) => {
      const el = cardEl(c, { size: "l" });
      el.style.transform = `rotate(${(i - 2) * 9}deg) translateY(${Math.abs(i - 2) * 6}px)`;
      fanEl.appendChild(el);
    });
  }
  // 出し方の図: 「そら 7 → ひまわり 7」（おなじ数字）・「そら 7 → そら 3」（おなじ色）
  const demo = $("#ruleDemo");
  if (!demo.children.length) {
    const deck = makeDeck();
    const num = (color, n) => deck.find((c) => c.kind === "num" && c.color === color && c.n === n);
    for (const [a, b, label] of [[num("sky", 7), num("sun", 7), "<b>おなじ数字</b> なら 出せる"], [num("sky", 7), num("sky", 3), "<b>おなじ色</b> なら 出せる"]]) {
      const box = document.createElement("div");
      box.className = "rd";
      box.setAttribute("aria-label", `場が ${COLOR_INFO[a.color].name} ${a.n} のとき、${COLOR_INFO[b.color].name} ${b.n} を出せる`);
      const row = document.createElement("div");
      row.className = "row";
      row.append(cardEl(a, { size: "m" }), Object.assign(document.createElement("span"), { className: "arw", textContent: "→" }), cardEl(b, { size: "m" }));
      box.append(row, Object.assign(document.createElement("span"), { className: "ok", innerHTML: label }));
      demo.appendChild(box);
    }
  }
  const recEl = $("#rec");
  recEl.textContent = rec.games ? `これまで: ${rec.games} 回あそんで ${rec.wins || 0} 回 勝ち` : "";
  let opp = Number(rec.opp) || 3;
  const pick = (n) => {
    opp = n;
    document.querySelectorAll("#oppPick button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.n) === n)));
  };
  document.querySelectorAll("#oppPick button").forEach((b) => (b.onclick = () => pick(Number(b.dataset.n))));
  pick(opp);
  $("#startBtn").onclick = () => play(opp);
  if (await hasServer()) {
    $("#netBox").hidden = false;
    $("#netBtn").onclick = () => {
      const name = $("#netName").value.trim();
      if (!name) return $("#netName").focus();
      location.search = `?play=1&name=${encodeURIComponent(name)}`;
    };
  }
}

async function play(opp) {
  rec.opp = opp;
  saveRec();
  show("game");
  const { startSolo } = await import("./solo.js");
  const root = $("#table");
  const game = startSolo(root, {
    opponents: opp,
    fast: qs.get("fast") === "1",
    onEnd: (r) => result(r, opp),
  });
  $("#quitBtn").onclick = () => {
    game.stop();
    home();
  };
}

function result(r, opp) {
  rec.games = (rec.games || 0) + 1;
  if (r.winner === 0) rec.wins = (rec.wins || 0) + 1;
  saveRec();
  if (r.winner === 0) sendScore("wins", rec.wins);
  show("result");
  const order = r.names.map((name, i) => ({ name, i, rank: r.rank[i], c: r.cards[i] })).sort((a, b) => a.rank - b.rank);
  $("#resTitle").textContent = r.winner === 0 ? "あなたの勝ち！" : `${r.names[r.winner]}の勝ち`;
  $("#resSub").textContent = r.end === "timeup" ? `番が ${r.turns} 回まわったので、手札がいちばん少ない人の勝ち` : `${r.turns} 番で あがり`;
  $("#resList").innerHTML = order.map((o) => `<li class="${o.i === 0 ? "me" : ""}"><span class="rk">${o.rank} 位</span> ${esc(o.name)} <em>残り ${o.c} 枚</em></li>`).join("");
  $("#resRec").textContent = `これまで: ${rec.games} 回あそんで ${rec.wins || 0} 回 勝ち`;
  $("#againBtn").onclick = () => play(opp);
  $("#homeBtn").onclick = home;
  $("#againBtn").focus();
}

async function net() {
  show("game");
  $("#quitBtn").hidden = true;
  const { joinTable } = await import("./net.js");
  const st = $("#netStatus");
  st.hidden = false;
  joinTable($("#table"), { name: qs.get("name") || "あなた", onStatus: (t) => ((st.textContent = t), (st.hidden = !t)) });
}

document.title = `${TITLE}（ドットピア）`;
// 見る用の画面・サーバーの卓は、手元のサーバーがあるときだけ（サイトに置いた写しでは、1 人用だけ）
if (qs.get("watch") === "1" && isLocal()) {
  const { startWatch } = await import("./watch.js");
  window.__watch = startWatch($("#watch"), qs);
} else {
  soundButton();
  helpDialog();
  if (qs.get("play") === "1" && isLocal()) net();
  else home();
}
