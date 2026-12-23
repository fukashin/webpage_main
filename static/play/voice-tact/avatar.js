// 相棒と相手のドット絵（16×16。絵のファイルは使わず、ここの字から描く）。まばたき・口の動き・表情つき
// 字: . なし / o ふち / h 髪 / H 髪の明るい所 / s 肌 / c ほほ / a 飾り / b 服 / B 服の明るい所 / g めがね / k まゆ・ひげ
const BODY = ["....obbbbbbo....", "...obbBBBBbbo...", "...obbBBBBbbo..."];
const ART = {
  genki: { pal: { h: "#e8852b", H: "#ffb35c", a: "#ff4d5e", b: "#2f6bd8", B: "#79b2ff" }, top: [
    "....o..oo..o....", "...oHooHHooHo...", "..ohHHhHHhHHho..", "..ohhHhhhhHhho..", ".oaaaaaaaaaaaao.", ".ohhsshsshsshho.", ".ohssssssssssho.", ".ohssssssssssho.", "..osssssssssso..", "..ocssssssssco..", "...osssssssso...", "....oossssoo....", "......ossoo....."] },
  gunshi: { pal: { h: "#27365f", H: "#4a63a6", a: "#e9eefc", b: "#3b4a7a", B: "#e9eefc", g: "#cfe0ff" }, top: [
    "......oooo......", "....oohhhhoo....", "...ohhHHHhhho...", "..ohhHHhhhhhho..", "..ohhhhhhhhhho..", "..ohhhsshhhhho..", ".ohhsssssssshho.", ".ohssssssssssho.", ".ohssssssssssho.", ".ohssssssssssho.", ".ohhsssssssshho.", ".ohhoossssoohho.", ".ohho.ossoo.oho."] },
  tsun: { pal: { h: "#d8486f", H: "#ff8fae", a: "#ffe27a", b: "#5a2a4a", B: "#ff9cc0" }, top: [
    "......oooo......", "..oo.ohhhho.oo..", ".oaaohHHhhhoaao.", "ohhohHHhhhhhohho", "ohhohhhhhhhhohho", "oHhohhshhhshohHo", "ohhohssssssohhho", "ohhosssssssssoho", "ohoosssssssssoho", "oho.ocsssssco.oo", "oo..osssssso..o.", ".....oossoo.....", "......ossoo....."] },
  amae: { pal: { h: "#a07be0", H: "#d9c1ff", a: "#ff9fc4", b: "#f3d9ef", B: "#ffffff" }, top: [
    ".....oooooo.....", "...oohHHHHhoo...", "..ohHHHhhhhaaoo.", ".ohHHhhhhhhaaao.", ".ohHhhhhhhhhaho.", ".ohhhhshhshhhho.", ".ohhsssssssshho.", ".ohssssssssssho.", ".ohssssssssssho.", ".ohccssssssccho.", ".ohhsssssssshho.", "..ohoossssooho..", "...oo.ossoo.o..."] },
  aniki: { pal: { h: "#2f7a55", H: "#79d6a2", a: "#f0c14b", b: "#6b4a2c", B: "#c99a63", k: "#24563d" }, top: [
    ".....oooooo.....", "...oohHHHhhoo...", "..ohhHHhhhhhho..", "..ohhhhhhhhhho..", "..ohhshhhhshho..", "..ohssssssssho..", ".osssssssssssso.", ".osssssssssssso.", ".osssssssssssso.", "..osssssssssso..", "..okkssssskkoo..", "...okkkkkkkko...", "....oossssoo...."] },
  foe: { pal: { h: "#8b2039", H: "#ff6b8a", a: "#ffd75e", b: "#4a1426", B: "#8b2039" }, top: [
    "..o....oo....o..", ".oao..oaao..oao.", ".oaao.oaao.oaao.", "..oaaooaaooaao..", "...ohhHHHHhho...", "..ohhHHHHHHhho..", ".ohhhhhhhhhhhho.", ".ohssssssssssho.", ".ohssssssssssho.", ".ohssssssssssho.", ".ohhsssssssshho.", "..ohoossssooho..", "....o.osso.o...."] },
  foe2: { pal: { h: "#8a4a1c", H: "#ffb36b", a: "#ffd75e", b: "#4a2a14", B: "#8a4a1c" }, top: [
    "................", "......oooo......", "....oohHHhoo....", "...ohHHHHHhho...", "..ohhHHHHhhhho..", "..oaaaaaaaaaao..", ".ohhhhhhhhhhhho.", ".ohssssssssssho.", ".ohssssssssssho.", ".ohssssssssssho.", ".ohhsssssssshho.", "..ohoossssooho..", "....o.osso.o...."] },
};
const EYE = { genki: "#2a1a10", gunshi: "#1c2b55", tsun: "#5a1030", amae: "#4a2f86", aniki: "#12301f", foe: "#2a0610", foe2: "#2a1408" };
const px = (g, x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

/** mood: ふつう | うれしい | あせる | しょんぼり。mouth: 0 とじる / 1 半分 / 2 あける */
export function draw(g, id, { blink = false, mouth = 0, mood = "ふつう", dy = 0 } = {}) {
  const A = ART[id] ?? ART.genki, P = { o: "#10142a", s: "#ffd9bd", c: "#ff9f9f", k: "#24563d", ...A.pal };
  g.clearRect(0, 0, 16, 16);
  BODY.forEach((r, y) => [...r].forEach((c, x) => P[c] && px(g, x, y + 13, P[c])));
  A.top.forEach((r, y) => [...r].forEach((c, x) => P[c] && px(g, x, y + dy, P[c])));
  const e = EYE[id] ?? "#222", y = 7 + dy, L = 5, R = 10, dark = "#7a2f36";
  if (mood === "うれしい" && !blink) for (const x of [L, R]) { px(g, x - 1, y, e); px(g, x, y - 1, e); px(g, x + 1, y, e); }
  else if (blink || id === "amae" && mood === "ふつう") for (const x of [L, R]) px(g, x - (x === R ? 0 : 1), y + 1, e, 2, 1);
  else for (const x of [L, R]) { px(g, x, y, e, 1, 2); if (mood !== "しょんぼり") px(g, x, y, "#ffffff66"); }
  if (id === "gunshi") { for (const x of [L, R]) { px(g, x - 1, y - 1, P.g, 3, 1); px(g, x - 1, y + 2, P.g, 3, 1); px(g, x - 2 + (x === R ? 1 : 0), y, P.g, 1, 2); px(g, x + 2 - (x === L ? 1 : 0), y, P.g, 1, 2); } px(g, 7, y, P.g, 2, 1); }
  if (id === "tsun" || id === "aniki" || id === "foe" || mood === "あせる") { const k = e, s = mood === "あせる" ? 1 : 0; px(g, L - 1, y - 2 + s, k); px(g, L, y - 1, k); px(g, R + 1, y - 2 + s, k); px(g, R, y - 1, k); }
  if (mood === "あせる") px(g, 13, 5 + dy, "#7fd4ff", 1, 2);
  if (mouth === 2) px(g, 7, 9 + dy, dark, 2, 2); else if (mouth === 1) px(g, 7, 10 + dy, dark, 2, 1);
  else if (mood === "うれしい") { px(g, 6, 9 + dy, dark); px(g, 7, 10 + dy, dark, 2, 1); px(g, 9, 9 + dy, dark); }
  else if (mood === "しょんぼり") { px(g, 6, 10 + dy, dark); px(g, 7, 9 + dy, dark, 2, 1); px(g, 9, 10 + dy, dark); }
  else px(g, 7, 10 + dy, dark, 2, 1);
}
/** 動く絵。talking(): いま話しているか。動きをへらす設定なら、口だけ動かす */
export function makeAvatar(canvas, id, talking = () => false) {
  canvas.width = canvas.height = 16; const g = canvas.getContext("2d"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let who = id, mood = "ふつう", till = 0, blinkAt = 1500 + Math.random() * 2000, seen = "";
  const step = () => {
    const now = performance.now(), blink = now > blinkAt; if (now > blinkAt + 140) blinkAt = now + 1800 + Math.random() * 2600; if (now > till) mood = "ふつう";
    const t = talking(), mouth = t ? [0, 2, 1, 2][Math.floor(now / 110) % 4] : 0, dy = !calm && t && Math.floor(now / 220) % 2 ? 1 : 0, key = [who, blink, mouth, mood, dy].join();
    if (key !== seen) { seen = key; draw(g, who, { blink, mouth, mood, dy }); }
  };
  const timer = setInterval(step, 80); step();
  return { set id(v) { who = v; step(); }, /** しばらく、その顔にする */ feel(m, sec = 2.5) { mood = m; till = performance.now() + sec * 1000; step(); }, stop() { clearInterval(timer); } };
}
export const still = (id, o) => { const c = document.createElement("canvas"); c.width = c.height = 16; c.className = "px"; c.setAttribute("aria-hidden", "true"); draw(c.getContext("2d"), id, o); return c; };
/** 字の長さのまちがいを見つける（試し用） */
export const badRows = () => Object.entries(ART).flatMap(([k, a]) => [...a.top.map((r, i) => [k, i, r.length]), [k, "rows", a.top.length + 3]].filter(([, , n]) => n !== 16));
