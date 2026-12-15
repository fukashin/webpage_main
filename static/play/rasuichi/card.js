// 札の見た目（DOM）。札の色・形はドットピアのオリジナル（点の模様と、4 色の点の裏面）。
import { COLOR_INFO, KIND_INFO, cardName } from "./rules/cards.js";

const GLYPH = { skip: "⊘", rev: "⇄", draw2: "+2", dot: "●", line: "╱", wild: "" };
/** 小さな札の形（せん の「札 → 1 まい」の絵）。 */
export const MINI_CARD = `<i class="mc" aria-hidden="true"></i>`;
/** 札の下に書く効き目（てん・せん は、名前の代わりに効き目を絵で）。 */
const EFFECT = { dot: `<i class="kar" aria-hidden="true">↻</i>もう1かい`, line: `${MINI_CARD}<i class="kar" aria-hidden="true">→</i>1まい` };
/** 出した瞬間に、まん中の帯に出す効き目（HTML）。to は せん で受け取る人の名前。 */
export function effectHtml(type, { to } = {}) {
  if (type === "again") return `<span class="eico spin">↻</span> てん！ もう 1 かい`;
  if (type === "give") return `<span class="eico">${MINI_CARD}→</span> せん！ ${to ? `${String(to).replace(/[&<>"']/g, "")}に ` : ""}1 まい`;
  return null;
}

/** 札の中央に出す字。 */
export const glyphOf = (card) => (card.kind === "num" ? String(card.n) : GLYPH[card.kind]);

/**
 * 札を作る。opt: { size: "s"|"m"|"l", back: true（裏）, on: 出せる, off: 出せない, color: いろかえ の色（場の札で使う） }
 */
export function cardEl(card, opt = {}) {
  const el = document.createElement("div");
  el.className = `card size-${opt.size || "m"}`;
  if (opt.back || !card) {
    el.classList.add("back");
    el.innerHTML = `<i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="b4"></i>`;
    el.setAttribute("aria-label", "うら");
    return el;
  }
  el.dataset.id = card.id;
  el.classList.add(card.kind === "wild" ? "wild" : "c-" + card.color, "k-" + card.kind);
  if (opt.on) el.classList.add("on");
  if (opt.off) el.classList.add("off");
  const g = glyphOf(card);
  const mark = card.color ? COLOR_INFO[card.color].mark : "";
  if (card.kind === "wild") {
    const chosen = opt.color ? `<b class="chosen c-${opt.color}">${COLOR_INFO[opt.color].mark}</b>` : "";
    el.innerHTML = `<div class="face"><span class="q q1"></span><span class="q q2"></span><span class="q q3"></span><span class="q q4"></span><span class="wname">いろ<br>かえ</span>${chosen}</div>`;
  } else {
    const label = card.kind === "num" ? "" : `<span class="klabel">${EFFECT[card.kind] || KIND_INFO[card.kind].name}</span>`;
    el.innerHTML = `<div class="face"><span class="corner tl">${g}</span><span class="mid"><b>${g}</b>${label}</span><span class="corner br">${mark}</span></div>`;
  }
  el.setAttribute("aria-label", cardName(card) + (opt.color ? `（${COLOR_INFO[opt.color].name}）` : ""));
  el.title = cardName(card) + (card.kind !== "num" ? `: ${KIND_INFO[card.kind].about}` : "");
  return el;
}

/**
 * れんぞく（同じ子が、間にだれもはさまずに 2 枚以上つづけて出した: てん → てん → せん など）を数える。
 * 出来事を順に feed(f) に入れると、つづいている間は { seat, cards: [出した札…] } を返す（1 枚目だけのときは null）。
 * 同じ子が ひいて そのまま出したのも、つづきに数える。ほかの子が出す・ひくと切れる。回のはじめに reset()。
 */
export function makeChain() {
  let seat = null, cards = [];
  return {
    reset() {
      seat = null;
      cards = [];
    },
    feed(f) {
      if (f.type === "start" || f.type === "win" || f.type === "timeup") return (seat = null), (cards = []), null;
      if (f.type === "draw" && f.seat !== seat) return (seat = null), (cards = []), null;
      if (f.type !== "play") return null;
      if (f.seat === seat) cards.push(f.card);
      else (seat = f.seat), (cards = [f.card]);
      return cards.length >= 2 ? { seat, cards: cards.slice() } : null;
    },
  };
}

/** 札の CSS（ページの <style> に入れる）。--cw で大きさを決める。 */
export const CARD_CSS = `
.card{--cw:64px;position:relative;width:var(--cw);height:calc(var(--cw)*1.5);border-radius:calc(var(--cw)*.14);flex:none;box-shadow:0 2px 0 rgba(0,0,0,.35),0 4px 10px rgba(0,0,0,.25);user-select:none;-webkit-user-select:none;transition:transform .15s,box-shadow .15s,opacity .15s,filter .15s;background:#fff;padding:calc(var(--cw)*.06)}
.card.size-s{--cw:34px}.card.size-m{--cw:64px}.card.size-l{--cw:104px}.card.size-xl{--cw:150px}
.card .face{position:absolute;inset:calc(var(--cw)*.06);border-radius:calc(var(--cw)*.1);background:var(--cc);overflow:hidden;
  background-image:radial-gradient(rgba(255,255,255,.28) 18%,transparent 20%);background-size:calc(var(--cw)*.16) calc(var(--cw)*.16)}
.c-sun{--cc:#f0a500;--ci:#6b4300}.c-sky{--cc:#2f80e0;--ci:#0e3a72}.c-peach{--cc:#ec5f9e;--ci:#7a1748}.c-mint{--cc:#1fb59b;--ci:#0b5c4e}
.card .mid{position:absolute;inset:18% 12%;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#fff;border-radius:calc(var(--cw)*.12);
  box-shadow:inset 0 0 0 calc(var(--cw)*.035) var(--ci);outline:calc(var(--cw)*.03) dotted rgba(255,255,255,.9);outline-offset:calc(var(--cw)*.03)}
.card .mid b{font:900 calc(var(--cw)*.5)/1 system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif;color:var(--cc);-webkit-text-stroke:calc(var(--cw)*.025) var(--ci);letter-spacing:-.04em}
.card.k-draw2 .mid b,.card.k-skip .mid b,.card.k-rev .mid b{font-size:calc(var(--cw)*.4)}
.card.k-line .mid b{font-size:calc(var(--cw)*.46);-webkit-text-stroke:calc(var(--cw)*.05) var(--ci)}
.card .klabel{font:800 calc(var(--cw)*.13)/1 system-ui,sans-serif;color:var(--ci);margin-top:calc(var(--cw)*.05);white-space:nowrap;display:flex;align-items:center;gap:calc(var(--cw)*.02)}
.card.k-dot .klabel{font-size:calc(var(--cw)*.115);letter-spacing:-.04em}
.card .kar{font-style:normal;font-weight:900;font-size:1.35em;line-height:.8;color:var(--cc);-webkit-text-stroke:calc(var(--cw)*.008) var(--ci)}
.mc{display:inline-block;width:.62em;height:.9em;border-radius:.12em;background:currentColor;box-shadow:inset 0 0 0 .1em #fff;vertical-align:-.1em}
.eico{display:inline-flex;align-items:center;gap:.08em;color:var(--accent,#ff7a59)}
.eico .mc{width:.62em;height:.9em}
.eico.spin{animation:eSpin 1s ease-out}
.peel{animation:peel .9s cubic-bezier(.5,0,.9,.6) forwards!important;pointer-events:none}
@keyframes peel{0%{transform:translateX(-50%) rotate(-2deg);opacity:1}25%{transform:translateX(-46%) translateY(-6px) rotate(8deg)}100%{transform:translateX(-30%) translateY(90px) rotate(38deg);opacity:0}}
@keyframes eSpin{from{transform:rotate(-300deg)}to{transform:none}}
.card .corner{position:absolute;font:900 calc(var(--cw)*.2)/1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 0 var(--ci),0 0 2px var(--ci)}
.card .tl{left:7%;top:4%}.card .br{right:7%;bottom:4%}
.card.size-s .mid{inset:14% 8%;outline:none}.card.size-s .klabel,.card.size-s .corner{display:none}
.card.wild .face{background:#222;background-image:none}
.card.wild .q{position:absolute;width:50%;height:50%}
.card.wild .q1{left:0;top:0;background:#f0a500}.card.wild .q2{right:0;top:0;background:#2f80e0}.card.wild .q3{left:0;bottom:0;background:#ec5f9e}.card.wild .q4{right:0;bottom:0;background:#1fb59b}
.card.wild .wname{position:absolute;inset:26% 14%;display:flex;align-items:center;justify-content:center;text-align:center;background:#fff;border-radius:50%;font:900 calc(var(--cw)*.19)/1.05 system-ui,sans-serif;color:#222}
.card.wild .chosen{position:absolute;right:6%;bottom:4%;width:calc(var(--cw)*.3);height:calc(var(--cw)*.3);border-radius:50%;background:var(--cc);color:#fff;display:flex;align-items:center;justify-content:center;font-size:calc(var(--cw)*.18);border:2px solid #fff}
.card.size-s.wild .wname{font-size:0}
.card.back{background:#1b2140;padding:0;border:calc(var(--cw)*.06) solid #fff}
.card.back i{position:absolute;width:24%;aspect-ratio:1;border-radius:50%}
.card.back .b1{left:38%;top:24%;background:#f0a500}.card.back .b2{left:62%;top:42%;background:#2f80e0}.card.back .b3{left:38%;top:58%;background:#ec5f9e}.card.back .b4{left:14%;top:42%;background:#1fb59b}
.card.on{cursor:pointer;transform:translateY(-8%);box-shadow:0 0 0 3px #fff,0 0 16px 4px rgba(255,236,140,.85)}
.card.on:hover,.card.on:focus-visible{transform:translateY(-16%);outline:none}
.card.off{filter:saturate(.35) brightness(.75)}
`;
