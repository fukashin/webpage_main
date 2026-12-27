// キャラの絵。部品（men/*.webp）を組み立てて、構え・歩き・ガード・うしろ跳びを動かし、技の決め・やられ・ダウン・勝ちは専用の 1 枚絵を出す
// 座標はどのキャラも元の絵（design/<名前>/parts/ref.png）のもの。手足の棒は線で描き、手・足・胴・頭は絵を置く。同じ入力なら同じ絵になる
import { MOVES } from "./rules.js?v=43923195";
const DIR = new URL("./men/", import.meta.url), INK = "#1a1612", SKIN = "#fec611", SAC = "#fdefd4", RED = "#db432b", FLOOR = 370;
let img = null, box = null, wait = null;
export const loadMen = () => (wait ??= (async () => { box = await (await fetch(new URL("men.json?v=43923195", DIR))).json(); const o = {}; await Promise.all(Object.keys(box).map(async (k) => { const i = new Image(); i.src = new URL(`${k}.webp?v=43923195`, DIR); await i.decode(); o[k] = i; })); img = o; })());
const lerp = (a, b, k) => a + (b - a) * k, mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (k) => k * k * (3 - 2 * k), back = (k) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

// ---------------- タン（カエル） ----------------
// 脚の形は「うしろ」と「まえ」の 2 つ（元の絵の 2 本）。踏みかえると、右足と左足がこの 2 つを入れかわる。足の色は左右で決まっている
const TAN = { cx: 560, ground: 1195, s: 0.1436, slot: {
  back: { hip: [350, 890], th: 185, a: -2.8, ankle: [340, 1052], w: [[40, 27], [24, 20]] },
  front: { hip: [505, 950], th: 245, a: -0.02, ankle: [640, 1087], w: [[34, 25], [24, 20]] },
} };
// s = { t: コマ, front: 前の足 "R"|"L", step: 踏みかえ 0〜1（1 = 着いた）, land: 着いた勢い, voice: 声 0〜1, sac: のどのふくらみ, guard, wind: ため 0〜1（big = 必殺技）, rec: もどり 1〜0, hop: 跳んでいる 0〜1, trip: よろけ 0〜1 }
function poseTan(s) {
  const { t, voice = 0, step = 1, front = "L" } = s, sw = step < 1 ? Math.sin(step * Math.PI) : 0, br = Math.sin(t / 13), br2 = Math.sin(t / 13 - 0.9);
  const p = { root: [0, br * 5 - sw * 34], lean: sw * 0.07, head: br2 * 0.018 + sw * 0.05, headY: br2 * 4, sac: s.sac ?? 1, mouth: voice > 0.45 ? "open" : voice > 0.12 ? "half" : "close", brow: voice > 0.12 ? 1 : 0, look: [1, -1], squash: 0, art: null, legs: {}, near: null, far: null };
  p.sac *= 1 + br2 * 0.018 + voice * 0.02 * Math.sin(t * 1.7);
  if (step < 1) p.root[1] += 0; else if (s.land > 0) { p.squash = s.land * 0.05; p.root[1] += s.land * 16; }          // 着いた瞬間、少し沈む
  for (const k of ["R", "L"]) {
    const mine = front === k, to = TAN.slot[mine ? "front" : "back"], from = TAN.slot[mine ? "back" : "front"], e = ease(clamp(step)), an = mix(from.ankle, to.ankle, e);
    p.legs[k] = { hip: mix(from.hip, to.hip, e), th: lerp(from.th, to.th, e), a: lerp(from.a, to.a, e), ankle: [an[0], an[1] - (mine ? sw * 150 : 0)], tilt: mine ? -sw * 0.4 : 0, slot: (e > 0.5) === mine ? "front" : "back" };
  }
  // 手: ひじと手首の場所（胴といっしょに動く前の値）
  const wave = Math.sin(t / 13 + 1.2);
  p.near = { sh: [425, 548], el: [248 + sw * 26, 348 + br * 7 - sw * 20], wr: [151 + sw * 60, 503 + br * 13 - sw * 30], rot: br * 0.05 - sw * 0.25 };
  p.far = { sh: [500, 720], el: [655 - sw * 40, 896 + wave * 7], wr: [905 - sw * 70, 914 + wave * 13 - sw * 60], rot: wave * 0.05 - sw * 0.3 };
  if (s.guard) { p.far.el = [820, 790]; p.far.wr = [1010, 640 + wave * 5]; p.far.rot = -1.1; p.near.el = [250, 420]; p.near.wr = [215, 590]; p.brow = 1; }
  if (s.wind) { const k = s.wind; p.lean = -0.16 * k; p.root = [-46 * k, 26 * k]; p.squash = 0.07 * k; p.sac = lerp(s.sac ?? 1, s.big ? 1.42 : 1.2, k); p.head = -0.12 * k; p.brow = 1; p.mouth = "close";   // ため: うしろへ引き、のどをふくらませる
    p.far.el = mix(p.far.el, [560, 900], k); p.far.wr = mix(p.far.wr, [640, 800], k); p.near.el = mix(p.near.el, [215, 420], k); p.near.wr = mix(p.near.wr, [90, 560], k); }
  if (s.rec) { const r = s.rec; p.lean = 0.2 * r; p.root = [70 * r, 14 * r]; p.sac = lerp(s.sac ?? 1, 0.5, clamp(r)); p.mouth = r > 0.4 ? "half" : "close"; p.brow = 1;   // もどり: のどは空。勢いで少し前へ残る
    p.far.el = mix(p.far.el, [840, 700], r); p.far.wr = mix(p.far.wr, [1090, 640], r); p.near.wr = mix(p.near.wr, [120, 600], r); }
  if (s.hop) { p.lean -= 0.12 * s.hop; for (const k of ["R", "L"]) { const g = p.legs[k]; g.ankle = [g.ankle[0] + (g.slot === "front" ? -40 : 60) * s.hop, g.ankle[1] - 60 * s.hop]; g.tilt = 0.3 * s.hop; } }
  if (s.trip) { p.lean += 0.32 * s.trip; p.head += 0.14 * s.trip; p.mouth = "half"; p.far.wr = mix(p.far.wr, [1010, 560], s.trip); p.near.wr = mix(p.near.wr, [90, 300], s.trip); p.near.el = mix(p.near.el, [230, 420], s.trip); }
  return p;
}
// 2 本の骨の手足を、すき間もつなぎ目も無い 1 つの形にする
function limb(c, a, b, d, [[r0, r1], [r2, r3] = []], ink = 17, col = SKIN, part = 3) {   // part: 1 = 線だけ、2 = 中だけ
  const seg = (p, q, u, v) => { const an = Math.atan2(q[1] - p[1], q[0] - p[0]), nx = Math.sin(an), ny = -Math.cos(an); c.moveTo(p[0] + nx * u, p[1] + ny * u); c.lineTo(q[0] + nx * v, q[1] + ny * v); c.lineTo(q[0] - nx * v, q[1] - ny * v); c.lineTo(p[0] - nx * u, p[1] - ny * u); c.closePath(); c.moveTo(p[0] + u, p[1]); c.arc(p[0], p[1], u, 0, 7); c.moveTo(q[0] + v, q[1]); c.arc(q[0], q[1], v, 0, 7); };
  for (const [e, k, n] of [[ink, INK, 1], [0, col, 2]]) if (part & n) { c.fillStyle = k; c.beginPath(); seg(a, b, r0 + e, r1 + e); c.fill(); if (d) { c.beginPath(); seg(b, d, r2 + e, r3 + e); c.fill(); } }
}
const put = (c, k) => { const b = box[k]; c.drawImage(img[k], b[0], b[1], b[2], b[3]); };
const turn = (c, p, a, f) => { c.save(); c.translate(p[0], p[1]); c.rotate(a); f(); c.restore(); };
const move = (p, o, a, r, sx = 1, sy = 1) => { const x = (p[0] - o[0]) * sx, y = (p[1] - o[1]) * sy; return [o[0] + r[0] + x * Math.cos(a) - y * Math.sin(a), o[1] + r[1] + x * Math.sin(a) + y * Math.cos(a)]; };
function drawTan(c, p, only = null) {                     // only = 試験用: この部品だけ、または "-名前" でこの部品を外す
  const on = (k) => !only || (only[0] === "-" ? only !== `-${k}` : only === k);
  const O = [430, 930], sx = 1 + p.squash, sy = 1 - p.squash, at = (q) => move(q, O, p.lean, p.root, sx, sy);
  const leg = (k) => { const g = p.legs[k], L = TAN.slot[g.slot], hip = at(g.hip), knee = [hip[0] + Math.cos(g.a) * g.th, hip[1] + Math.sin(g.a) * g.th]; limb(c, hip, knee, g.ankle, L.w); turn(c, g.ankle, g.tilt, () => { c.translate(-L.ankle[0], -L.ankle[1]); put(c, `tan-${g.slot}${k}`); }); };
  const arm = (A, w, part, piv) => { const a = at(A.sh), e = at(A.el), h = at(A.wr); limb(c, a, e, h, w); turn(c, h, A.rot + p.lean, () => { c.translate(-piv[0], -piv[1]); put(c, part); }); };
  if (on("far")) arm(p.far, [[20, 16], [16, 15]], "tan-hand", [915, 914]);
  for (const k of p.legs.R.slot === "front" ? ["R", "L"] : ["L", "R"]) if (on(`leg${k}`)) leg(k);
  const torso = (f) => { c.save(); c.translate(O[0] + p.root[0], O[1] + p.root[1]); c.rotate(p.lean); c.scale(sx, sy); c.translate(-O[0], -O[1]); f(); c.restore(); };
  torso(() => {
    if (on("body")) put(c, "tan-body");
    if (on("head")) { c.fillStyle = SKIN; c.beginPath(); c.moveTo(478, 503); c.quadraticCurveTo(512, 534, 551, 528); c.lineTo(556, 400); c.lineTo(440, 400); c.closePath(); c.fill(); c.strokeStyle = INK; c.lineWidth = 17; c.beginPath(); c.moveTo(473, 497); c.quadraticCurveTo(462, 460, 440, 420); c.moveTo(558, 526); c.lineTo(560, 420); c.stroke(); }   // 首
    // のど: 大きさが変わっても線の太さは同じ。あごの下に付いたまま、前と下へふくらむ
    if (on("sac")) { const k = p.sac, cx = lerp(665, 762, k), cy = lerp(438, 642, k) + p.headY, rx = 285 * lerp(0.42, 1, k), ry = 243 * k; c.beginPath(); c.ellipse(cx, cy, rx, ry, 0.34, 0, 7); c.fillStyle = SAC; c.fill(); c.strokeStyle = INK; c.lineWidth = 19; c.stroke(); c.beginPath(); c.moveTo(cx - rx * 0.9, cy - ry * 0.1); c.quadraticCurveTo(cx - rx * 0.87, cy - ry * 0.3, cx - rx * 0.76, cy - ry * 0.44); c.lineWidth = 9; c.stroke(); }
    if (on("head")) turn(c, [480, 480 + p.headY], p.head, () => {
      c.translate(-480, -480); put(c, `tan-${p.mouth}`);
      const blink = p.blink ?? 0;
      for (const [ex, ey, r] of [[665, 196, 53], [820, 192, 44]]) {
        if (blink) { c.fillStyle = SKIN; c.beginPath(); c.arc(ex, ey, r + 2, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 11; c.beginPath(); c.moveTo(ex - r, ey + 8); c.quadraticCurveTo(ex, ey + 28, ex + r, ey + 4); c.stroke(); }
        else { c.fillStyle = INK; c.beginPath(); c.ellipse(ex + p.look[0] * r * 0.45, ey + p.look[1] * r * 0.32, r * 0.25, r * 0.32, 0, 0, 7); c.fill(); }
      }
      c.strokeStyle = INK; c.lineWidth = 17; const b = p.brow * 7;
      for (const [x0, y0, x1, y1, d] of [[611, 101, 692, 101, 1], [779, 116, 846, 109, -1]]) { c.beginPath(); c.moveTo(x0, y0 - b * d * 0.6); c.lineTo(x1, y1 + b * d); c.stroke(); }
    });
  });
  if (on("near")) {                                      // 近いほうの腕は、そで口から出る（服の前がわを、もう一度上に重ねる）
    const cut = (q) => { q.moveTo(470, 470); q.quadraticCurveTo(446, 540, 402, 588); q.quadraticCurveTo(376, 616, 368, 668); };
    torso(() => { if (!on("body")) return; c.fillStyle = INK; c.beginPath(); c.ellipse(398, 588, 20, 48, 0.62, 0, 7); c.fill(); });
    arm(p.near, [[36, 25], [25, 17]], "tan-fist", [151, 503]);
    if (on("body")) torso(() => { c.save(); c.beginPath(); c.rect(300, 512, 400, 700); c.clip(); c.beginPath(); cut(c); c.lineTo(500, 760); c.lineTo(520, 500); c.closePath(); c.save(); c.clip(); c.fillStyle = RED; c.fillRect(360, 480, 90, 200); put(c, "tan-body"); c.restore(); c.restore(); c.beginPath(); c.moveTo(446, 536); c.quadraticCurveTo(428, 562, 402, 588); c.quadraticCurveTo(376, 616, 368, 668); c.strokeStyle = INK; c.lineWidth = 13; c.stroke(); });
  }
}

// ---------------- ピコ（ヤギ）・ズン（セリ人）・プオ（車掌）。同じ組み立て方で、寸法だけがちがう ----------------
const RIG = {
  piko: {
    cx: 385, ground: 1497, s: 0.1154, O: [325, 1090], neck: [340, 800], leg: "#212b4a", stripe: "#fdefd4", lift: 150, arm: { col: "#c93a26", line: "#fdefd4", far: [[52, 48], [46, 40]], near: [[62, 54], [50, 44]], hand: [594, 932], fist: [190, 942] },
    slot: { back: { hip: [238, 1125], th: 150, a: 2.2, ankle: [150, 1385], w: [[100, 86], [84, 88]] }, front: { hip: [405, 1125], th: 170, a: 0.8, ankle: [592, 1395], w: [[100, 88], [84, 88]] } },
  },
  puo: {
    cx: 620, ground: 997, s: 0.158, O: [610, 800], neck: [640, 500], leg: "#212b55", stripe: "#fec611", lift: 105, headTop: true, arm: { col: "#212b55", line: null, far: [[34, 31], [30, 27]], near: [[32, 30], [28, 26]], hand: [1242, 372], fist: [64, 476] },
    slot: { back: { hip: [430, 790], th: 95, a: 2.75, ankle: [288, 866], w: [[56, 50], [46, 44]] }, front: { hip: [780, 790], th: 95, a: 0.39, ankle: [918, 866], w: [[56, 50], [46, 44]] } },
  },
  zun: {
    cx: 490, ground: 1481, s: 0.134, O: [450, 1040], neck: [500, 520], leg: "#292b5b", lift: 120,
    slot: { back: { hip: [400, 1050], th: 120, a: 2.45, ankle: [285, 1215], w: [[96, 88], [84, 80]], o: [195, 1215] }, front: { hip: [580, 1050], th: 125, a: 0.6, ankle: [695, 1225], w: [[96, 88], [84, 80]], o: [768, 1225] } },
  },
};
function poseRig(ch, s) {
  const R = RIG[ch], { t, voice = 0, step = 1, front = "L", wind = 0, rec = 0, hop = 0, trip = 0 } = s, z = ch === "zun", sw = step < 1 ? Math.sin(step * Math.PI) : 0, br = Math.sin(t / (z ? 16 : 11)), br2 = Math.sin(t / (z ? 16 : 11) - 0.9), wave = Math.sin(t / 12 + 1.2);
  const p = { root: [0, br * 5 - sw * (z ? 14 : 34)], lean: sw * 0.05, head: br2 * 0.015 + sw * (z ? 0.03 : 0.07) - voice * 0.05, mouth: voice > 0.45 ? "open" : voice > 0.12 ? "half" : "close", squash: 0, legs: {}, tow: wave * 0.05 + sw * 0.16 - voice * 0.06 };
  if (s.land > 0) { p.squash = s.land * 0.05; p.root[1] += s.land * (z ? 22 : 16); }
  for (const k of ["R", "L"]) {
    const mine = front === k, to = R.slot[mine ? "front" : "back"], from = R.slot[mine ? "back" : "front"], e = ease(clamp(step)), an = mix(from.ankle, to.ankle, e), slot = (e > 0.5) === mine ? "front" : "back";
    p.legs[k] = { hip: mix(from.hip, to.hip, e), th: lerp(from.th, to.th, e), a: lerp(from.a, to.a, e), side: mine ? lerp(-1, 1, e) : lerp(1, -1, e), ankle: [an[0] + (slot === "front" ? -50 : 60) * hop, an[1] - (mine ? sw * R.lift : 0) - 70 * hop], tilt: (mine ? -sw * 0.3 : 0) + hop * 0.25, slot };
  }
  if (ch === "puo") {                                  // 指さし確認の腕は、いつも前。もう片方は腰のうしろで丸める
    p.near = { sh: [350, 505], el: [150 + sw * 30, 384 + br * 6 - sw * 20], wr: [66 + sw * 60, 478 + br * 10 - sw * 40], rot: br * 0.05 - sw * 0.3 };
    p.far = { sh: [880, 520], el: [1010 - sw * 20, 500 + wave * 6], wr: [1130 - sw * 50, 400 + wave * 12 - sw * 30], rot: -0.3 + wave * 0.06 - sw * 0.25 };
    if (s.guard) { p.far.el = [1040, 560]; p.far.wr = [1040, 420 + wave * 4]; p.far.rot = -1.15; p.near.el = [322, 660]; p.near.wr = [610, 730 + wave * 4]; p.near.rot = -1.25; }
    if (wind) { p.near.el = mix(p.near.el, [120, 330], wind); p.near.wr = mix(p.near.wr, [-20, 400], wind); p.far.el = mix(p.far.el, [980, 610], wind); p.far.wr = mix(p.far.wr, [1080, 520], wind); }
    if (rec) { p.far.el = mix(p.far.el, [1060, 480], rec); p.far.wr = mix(p.far.wr, [1230, 440], rec); p.far.rot = lerp(p.far.rot, 0.1, rec); p.near.wr = mix(p.near.wr, [20, 420], rec); }
    if (trip) { p.far.wr = mix(p.far.wr, [1190, 300], trip); p.near.el = mix(p.near.el, [130, 300], trip); p.near.wr = mix(p.near.wr, [40, 210], trip); p.near.rot = lerp(p.near.rot, 2.4, trip); }
  } else if (!z) {
    p.near = { sh: [222, 852], el: [118 + sw * 20, 950 + br * 6 - sw * 20], wr: [188 + sw * 40, 940 + br * 9 - sw * 30], rot: br * 0.04 - sw * 0.2 };
    p.far = { sh: [392, 880], el: [498 - sw * 16, 982 + wave * 6], wr: [592 - sw * 40, 934 + wave * 11 - sw * 20], rot: wave * 0.05 + sw * 0.15 };
    if (s.guard) { p.near.el = [190, 985]; p.near.wr = [330, 850 + wave * 4]; p.near.rot = -0.5; p.far.el = [545, 960]; p.far.wr = [625, 830 + wave * 4]; p.far.rot = -0.5; }
    if (wind) { p.near.el = mix(p.near.el, [70, 860], wind); p.near.wr = mix(p.near.wr, [20, 960], wind); p.far.wr = mix(p.far.wr, [520, 850], wind); p.far.el = mix(p.far.el, [470, 990], wind); }
    if (rec) { p.far.el = mix(p.far.el, [560, 900], rec); p.far.wr = mix(p.far.wr, [700, 870], rec); p.near.wr = mix(p.near.wr, [90, 960], rec); }
    if (trip) { p.far.wr = mix(p.far.wr, [660, 780], trip); p.near.el = mix(p.near.el, [80, 800], trip); p.near.wr = mix(p.near.wr, [40, 690], trip); }
  } else {                                             // ひじから先は 1 枚の絵。rot = その向き
    p.near = { sh: [292, 612], el: [150 + sw * 24, 632 + br * 6], rot: br * 0.05 - sw * 0.35 };
    p.far = { sh: [655, 605], el: [762 - sw * 18, 520 + wave * 5], rot: 0.26 + wave * 0.05 + sw * 0.12 };
    if (s.guard) { p.near.el = [255, 770]; p.near.rot = -2.45 + wave * 0.03; p.far.el = [800, 690]; p.far.rot = -0.12 + wave * 0.03; }
    if (wind) { p.near.el = mix(p.near.el, [120, 560], wind); p.near.rot = lerp(p.near.rot, 0.75, wind); p.far.el = mix(p.far.el, [745, 620], wind); p.far.rot = lerp(p.far.rot, 0.9, wind); }
    if (rec) { p.far.el = mix(p.far.el, [800, 600], rec); p.far.rot = lerp(p.far.rot, 1.2, rec); p.near.rot = lerp(p.near.rot, 0.5, rec); }
    if (trip) { p.far.rot = lerp(p.far.rot, 0.9, trip); p.near.el = mix(p.near.el, [130, 540], trip); p.near.rot = lerp(p.near.rot, 1.5, trip); }
  }
  if (wind) { p.lean = -0.15 * wind; p.root[0] -= 40 * wind; p.root[1] += 26 * wind; p.squash = 0.07 * wind; p.head -= 0.12 * wind; p.mouth = "close"; }
  if (rec) { p.lean = 0.16 * rec; p.root[0] += 60 * rec; p.root[1] += 14 * rec; p.head += 0.08 * rec; if (rec > 0.4) p.mouth = "half"; }
  if (hop) { p.lean -= 0.12 * hop; p.head -= 0.06 * hop; }
  if (trip) { p.lean += 0.26 * trip; p.head += 0.16 * trip; p.mouth = "half"; }
  return p;
}
function drawRig(ch, c, p, only) {
  const R = RIG[ch], z = ch === "zun", on = (k) => !only || (only[0] === "-" ? only !== `-${k}` : only === k), O = R.O, sx = 1 + p.squash, sy = 1 - p.squash, at = (q) => move(q, O, p.lean, p.root, sx, sy), P = (k) => put(c, `${ch}-${k}`);
  const torso = (f) => { c.save(); c.translate(O[0] + p.root[0], O[1] + p.root[1]); c.rotate(p.lean); c.scale(sx, sy); c.translate(-O[0], -O[1]); f(); c.restore(); };
  const bone = (A, w, col, side, line) => {              // 袖。肩のところは線を出さず、服とつなげる
    const a = at(A.sh), e = at(A.el), h = A.wr ? at(A.wr) : null; limb(c, a, e, h, w, 17, col); if (line) band(c, [a, e, ...(h ? [h] : [])], w, side, line, 0.42);
    c.fillStyle = col; const u = w[0][0]; c.beginPath(); c.arc(a[0] + (e[0] < a[0] ? 22 : -22), a[1] + 4, u + 4, 0, 7); c.fill(); return [a, e, h];
  };
  if (z && on("towel")) torso(() => turn(c, [418, 480], p.tow, () => { c.scale(0.46, 0.46); c.translate(-1372, -590); P("towel"); }));
  // うしろの腕
  if (on("far")) {
    if (!z) { const h = at(p.far.wr), A = R.arm; limb(c, at(p.far.sh), at(p.far.el), h, A.far, 17, A.col); if (A.line) band(c, [at(p.far.sh), at(p.far.el), h], A.far, 1, A.line, 0.4); turn(c, h, p.far.rot + p.lean, () => { c.translate(-A.hand[0], -A.hand[1]); P("hand"); }); }
    else { const e = at(p.far.el); turn(c, e, p.far.rot + p.lean, () => { c.scale(0.43, 0.43); c.translate(-275, -850); P("hand"); }); limb(c, at(p.far.sh), e, null, [[74, 76]], 17, R.leg); cuff(c, at(p.far.sh), e, 76); }
  }
  // 脚: 腰と 2 本をひとつづきの形にする
  const legs = (p.legs.R.slot === "front" ? ["R", "L"] : ["L", "R"]).filter((k) => on(`leg${k}`)), G = legs.map((k) => { const g = p.legs[k], hip = at(g.hip); return { k, g, w: R.slot[g.slot].w, q: [hip, [hip[0] + Math.cos(g.a) * g.th, hip[1] + Math.sin(g.a) * g.th], g.ankle] }; });
  for (const e of [17, 0]) for (const { q, w } of G) limb(c, q[0], q[1], q[2], w, e, R.leg, e ? 1 : 2);
  for (const { q, w, g } of G) if (R.stripe) band(c, q, w, g.side, R.stripe, 0.66);
  for (const { k, g } of G) { const L = R.slot[g.slot], o = L.o ?? L.ankle; turn(c, g.ankle, g.tilt, () => { c.translate(-o[0], -o[1]); P(g.slot + k); }); }
  torso(() => {
    const head = () => { if (on("head")) turn(c, R.neck, p.head, () => { c.translate(-R.neck[0], -R.neck[1]); P(p.mouth); }); };
    if (!R.headTop) head(); if (on("body")) P("body"); if (R.headTop) head();
  });
  if (on("near")) {
    if (!z) { const A = R.arm, [, , h] = bone(p.near, A.near, A.col, -1, A.line); turn(c, h, p.near.rot + p.lean, () => { c.translate(-A.fist[0], -A.fist[1]); P("fist"); }); }
    else { const e = at(p.near.el), hand = () => turn(c, e, p.near.rot + p.lean, () => { c.translate(-135, -632); P("fist"); }), up = p.near.rot < -1.2; if (!up) hand(); const [a] = bone(p.near, [[92, 84]], R.leg); cuff(c, a, e, 84); if (up) hand(); }   // ガードでは、こぶしが袖より手前
  }
}
// ジャージの線。side = どちらのふちに寄せるか
function band(c, q, w, side, col, k) {
  const n = (a, b, r) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [((b[1] - a[1]) / d) * r * side * k, (-(b[0] - a[0]) / d) * r * side * k]; }, u = n(q[0], q[1], w[0][0]), v = q[2] ? n(q[1], q[2], w[1][1]) : u, m = [(u[0] + v[0]) / 1.8, (u[1] + v[1]) / 1.8], end = q[2] ?? q[1];
  c.beginPath(); c.moveTo(q[0][0] + u[0], q[0][1] + u[1]); c.quadraticCurveTo(q[1][0] + m[0], q[1][1] + m[1], end[0] + v[0], end[1] + v[1]); c.strokeStyle = col; c.lineWidth = 19; c.lineCap = "butt"; c.stroke(); c.lineCap = "round";
}
// まくった袖口
function cuff(c, a, e, r) { const an = Math.atan2(e[1] - a[1], e[0] - a[0]); c.save(); c.translate(e[0], e[1]); c.rotate(an); c.strokeStyle = INK; c.lineCap = "round"; for (const [x, w] of [[-6, 13], [-44, 8]]) { c.lineWidth = w; c.beginPath(); c.moveTo(x, -r * 0.92); c.quadraticCurveTo(x + 26, 0, x, r * 0.92); c.stroke(); } c.restore(); }

// ---------------- ヤホ（雪の大女）。毛の体・腕・脚を、それぞれ 1 枚の絵で動かす ----------------
const YAHO = { cx: 600, ground: 1284, s: 0.16, O: [600, 1000], slot: { back: [330, 905], front: [890, 905] } };
function poseYaho(s) {
  const { t, voice = 0, step = 1, front = "L", wind = 0, rec = 0, hop = 0, trip = 0 } = s, sw = step < 1 ? Math.sin(step * Math.PI) : 0, br = Math.sin(t / 17), wave = Math.sin(t / 17 - 0.9), e = ease(clamp(step));
  const p = { root: [0, br * 6 - sw * 16], lean: sw * 0.045 + br * 0.006, squash: s.land > 0 ? s.land * 0.05 : 0, mouth: voice > 0.45 ? "open" : voice > 0.12 ? "half" : "close", legs: {}, near: { at: [352, 600], rot: wave * 0.04 + 0.1 - sw * 0.3 }, far: { at: [820, 700], rot: wave * 0.04 - 0.12 - voice * 0.08 + sw * 0.08 } };
  if (s.land > 0) p.root[1] += s.land * 22;
  for (const k of ["R", "L"]) { const mine = front === k, h = mix(YAHO.slot[mine ? "back" : "front"], YAHO.slot[mine ? "front" : "back"], e); p.legs[k] = { hip: [h[0], h[1] - (mine ? sw * 110 : 0) - 60 * hop], rot: (mine ? -sw * 0.22 : 0) + hop * 0.2, front: (e > 0.5) === mine }; }
  if (s.guard) { p.near.rot = -1.95 + wave * 0.03; p.near.at = [430, 780]; p.far.rot = 0.1; }
  if (wind) { p.near.rot = lerp(p.near.rot, 1.15, wind); p.far.rot = lerp(p.far.rot, 0.35, wind); p.lean = -0.13 * wind; p.root = [-50 * wind, 22 * wind]; p.squash = 0.06 * wind; p.mouth = "close"; }
  if (rec) { p.near.rot = lerp(p.near.rot, 0.7, rec); p.far.rot = lerp(p.far.rot, 0.5, rec); p.lean = 0.14 * rec; p.root = [60 * rec, 12 * rec]; if (rec > 0.4) p.mouth = "half"; }
  if (hop) p.lean -= 0.1 * hop; if (trip) { p.lean += 0.22 * trip; p.near.rot = lerp(p.near.rot, 1.5, trip); p.far.rot = lerp(p.far.rot, 0.5, trip); p.mouth = "half"; }
  return p;
}
function drawYaho(c, p, only) {
  const on = (k) => !only || (only[0] === "-" ? only !== `-${k}` : only === k), O = YAHO.O, sx = 1 + p.squash, sy = 1 - p.squash;
  const torso = (f) => { c.save(); c.translate(O[0] + p.root[0], O[1] + p.root[1]); c.rotate(p.lean); c.scale(sx, sy); c.translate(-O[0], -O[1]); f(); c.restore(); };
  const piece = (at, rot, k, piv, name) => turn(c, at, rot, () => { c.scale(k, k); c.translate(-piv[0], -piv[1]); put(c, `yaho-${name}`); });
  if (on("far")) torso(() => piece(p.far.at, p.far.rot, 0.64, [570, 800], "hand"));
  for (const k of p.legs.R.front ? ["L", "R"] : ["R", "L"]) if (on(`leg${k}`)) piece(p.legs[k].hip, p.legs[k].rot, 0.78, [1288, 449], `leg${k}`);
  torso(() => { if (on("body")) put(c, "yaho-body"); if (on("head") && p.mouth !== "open") put(c, `yaho-${p.mouth}`); if (on("near")) piece(p.near.at, p.near.rot, 0.72, [262, 215], "arm"); });
}

// ---------------- 1 枚絵。s = 大きさ、ax = キャラの真ん中になる横の場所、gy = 床になる高さ、tip = 先っぽ（届く所） ----------------
const ART = {
  tan: { punch: { s: 0.1637, ax: 515, gy: 905, tip: 1506 }, kick: { s: 0.19, ax: 251, gy: 950, tip: 1514 }, hurt: { s: 0.15, ax: 560, gy: 1180 }, ko: { s: 0.15, ax: 780, gy: 895 }, win: { s: 0.155, ax: 600, gy: 1100 } },
  piko: { punch: { s: 0.13, ax: 390, gy: 982, tip: 1518 }, kick: { s: 0.185, ax: 240, gy: 991, tip: 1499 }, sp: { s: 0.14, ax: 590, gy: 1060, tip: 1519 }, hurt: { s: 0.121, ax: 560, gy: 1482 }, ko: { s: 0.135, ax: 740, gy: 862 }, win: { s: 0.125, ax: 480, gy: 1498 } },
  zun: { punch: { s: 0.165, ax: 564, gy: 977, tip: 1503 }, kick: { s: 0.19, ax: 290, gy: 999, tip: 1511 }, sp: { s: 0.16, ax: 627, gy: 1212 }, hurt: { s: 0.142, ax: 600, gy: 1230 }, ko: { s: 0.15, ax: 750, gy: 893 }, win: { s: 0.13, ax: 510, gy: 1480 } },
  puo: { punch: { s: 0.17, ax: 520, gy: 972, tip: 1530 }, kick: { s: 0.185, ax: 300, gy: 994, tip: 1512 }, sp: { s: 0.178, ax: 700, gy: 988, tip: 1512 }, hurt: { s: 0.168, ax: 560, gy: 1236 }, ko: { s: 0.155, ax: 760, gy: 900 }, win: { s: 0.152, ax: 530, gy: 1480 } },
  yaho: { punch: { s: 0.18, ax: 560, gy: 948, tip: 1500 }, kick: { s: 0.19, ax: 300, gy: 990, tip: 1510 }, sp: { s: 0.19, ax: 620, gy: 980 }, hurt: { s: 0.165, ax: 600, gy: 1230 }, ko: { s: 0.165, ax: 760, gy: 900 }, win: { s: 0.165, ax: 620, gy: 1230 } },
};
const FIRST = { charge: "punch", peck: "sp", quake: "sp", train: "sp", yodel: "sp" };
/** 1 人ぶんの動きの覚え。毎コマ update し、drawMan で描く（踏みかえ・声・のど・やられは、試合の中身だけからは分からないため） */
export class Anim {
  constructor() { Object.assign(this, { front: "L", step: 1, land: 0, voice: 0, sac: 0.86, hit: 0, t: 0, footT: -999, down: 0, fly: 0 }); }
  hurt(thrown) { this.hit = 1; this.fly = thrown ? 1 : 0; }
  /** live = その人のマイクの声の大きさ 0〜1（無ければ、出した操作から決める） */
  update(f, live = null) {
    this.t++; const m = f.act && MOVES[f.act.k];
    if (f.foot && f.footT !== this.footT) { if (f.foot !== this.front) { this.front = f.foot; this.step = 0; } else this.land = 1; this.footT = f.footT; this.sing = 11; }
    if (this.step < 1) { this.step = Math.min(1, this.step + 1 / 9); if (this.step === 1) this.land = 1; } else this.land = this.land > 0.02 ? this.land * 0.78 : 0;
    if (this.sing > 0) this.sing--; const atk = m && f.act.k !== "back" && f.act.t < m.start + m.active + 6, want = live ?? (atk ? 1 : f.guard ? 0.6 : this.sing > 0 ? 0.65 : 0);
    this.voice += (want - this.voice) * 0.45; const big = this.voice > 0.12; this.sac += ((f.guard ? 0.95 + Math.min(1, f.held / 60) * 0.35 : big ? 0.95 + this.voice * 0.15 : 0.86) - this.sac) * 0.06;
    if (f.stun <= 0) this.hit = this.fly = 0; else if (this.hit) { this.hit++; if (this.fly) this.fly++; }
  }
}
const phase = (f) => {                                  // 技のどこか: { k, wind } → { k, art, n } → { k, rec }
  const k = f.act?.k, m = MOVES[k]; if (!m || k === "back") return null; const t = f.act.t;
  if (k === "throw") return t < m.start ? { k, wind: 0.6 * ease((t + 1) / m.start) } : f.act.hit && t < 36 ? { k, art: "win", n: t } : { k, rec: f.act.hit ? 0 : t < m.start + m.active + 8 ? 1 : 1 - ease(clamp((t - m.start - m.active - 8) / 16)) };   // つかめたら両手で持ち上げる。外したら前のめり
  const hold = m.active + { punch: 3, kick: 6, charge: 6, peck: 1, quake: 13, train: 3, yodel: 14 }[k], total = m.start + m.active + m.end;
  if (t < m.start) return { k, wind: ease((t + 1) / m.start) }; if (t < m.start + hold) return { k, art: FIRST[k] ?? k, n: t - m.start }; return { k, rec: 1 - back(clamp((t - m.start - hold + 1) / Math.min(16, total - m.start - hold))) };
};
/** f = rules.js の人。view = { win, ko: 倒れてからのコマ数か 0, far: 相手までの間, only: 試験用 } */
export function drawMan(c, f, a, view = {}) {
  if (!img) return; const ch = f.ch, A = ART[ch], ph = view.win || view.ko ? null : phase(f), hit = a.hit && f.stun > 3;
  let art = ph?.art, x = f.x, y = 0, rot = 0, kx = 1, ky = 1, s = 1, foot = f.act?.foot ?? a.front;
  if (view.ko) { const n = view.ko; art = n < 16 ? "hurt" : "ko"; const k = clamp(n / 16); x -= f.dir * 34 * clamp(n / 22); y = n < 16 ? Math.sin(k * Math.PI * 0.8) * 46 : Math.max(0, Math.sin(((n - 16) / 11) * Math.PI)) * (n < 27 ? 12 : 0); rot = n < 16 ? -0.5 * k : 0; if (n >= 16) x = clamp(x, 112, 888); }
  else if (view.win) { art = "win"; const b = Math.abs(Math.sin(a.t / 10)); y = b * ({ zun: 7, yaho: 9, puo: 16 }[ch] ?? 30); ky = 0.97 + b * 0.05; kx = 2 - ky; }
  else if (hit && a.fly) { const n = a.fly, u = clamp(n / 28); art = n < 28 ? "hurt" : "ko"; y = n < 28 ? Math.sin(u * Math.PI) * 150 + (1 - u) * 40 : Math.max(0, Math.sin(((n - 28) / 9) * Math.PI)) * (n < 37 ? 14 : 0); rot = n < 28 ? -6.283 * u : 0; if (n >= 28) x = clamp(x, 112, 888); }   // 投げられた: くるりと回って落ちる
  else if (hit) { art = "hurt"; const k = Math.min(1, (f.stun - 3) / 12); x += Math.sin(a.t * 2.1) * 3 * k; rot = -0.06 * k; }
  if (art === "punch" || art === "kick") { const n = ph.n, tip = (A[art].tip - A[art].ax) * A[art].s; if (ph.k === "charge") s = 1.22; art += foot; const want = Math.max(40, (view.far ?? 999) - 14); kx = clamp(want / (tip * s), 0.76, 1); x -= f.dir * clamp(tip * s * kx - want, 0, 60); if (kx === 1) kx = [1.1, 1.04, 1.01][n] ?? 1;   // 近い相手には、こぶしや足の先が体の手前で止まるように、縮めて引く
     ky = [0.93, 0.98][n] ?? 1; }
  if (art === "sp" && ch === "piko") { y = 6 + Math.sin(clamp(ph.n / 14) * Math.PI) * 10; kx = [1.12, 1.05][ph.n] ?? 1; }
  if (art === "sp" && ch === "puo") { y = Math.abs(Math.sin(ph.n * 0.9)) * 7; kx = [1.14, 1.07][ph.n] ?? 1; }
  if (art === "sp" && ch === "yaho") { const q = Math.sin(ph.n * 1.9) * Math.max(0, 1 - ph.n / 20); kx = 1 + q * 0.03; ky = 1 - q * 0.03; }
  if (art === "sp" && ch === "zun") { const q = Math.max(0, 1 - ph.n / 6); ky = 1 - q * 0.2; kx = 1 + q * 0.14; }
  const jump = ph?.k === "quake" && ph.wind, hop = f.act?.k === "back" ? Math.sin(clamp(f.act.t / 14) * Math.PI) : jump ? Math.sin(clamp(f.act.t / MOVES.quake.start) * Math.PI) : 0; if (hop) y = hop * (jump ? 84 : 50);
  c.fillStyle = "#2a1a2e4d"; c.beginPath(); c.ellipse(x, FLOOR + 6, (view.ko > 16 ? 104 : art && ph ? 70 : 58) * (1 - y / 220), 9, 0, 0, 7); c.fill();
  c.save(); c.imageSmoothingQuality = "high"; c.translate(x, FLOOR + 6 - y); c.scale(f.dir, 1); if (hit && !view.ko && a.hit < 7 && a.hit % 4 < 3) c.filter = "brightness(2.2)";
  if (art) { const q = A[art.replace(/[RL]$/, "")]; if (rot) { c.translate(0, -70); c.rotate(rot); c.translate(0, 70); } c.scale(q.s * s * kx, q.s * s * ky); c.translate(-q.ax, -q.gy); put(c, `${ch}-${art}`); }
  else {
    const w = ph?.wind ?? 0, st = { t: a.t, front: a.front, step: a.step, land: a.land, voice: a.voice, sac: a.sac, guard: f.guard, wind: jump ? Math.max(0, 1 - f.act.t / 5) : w, big: ph?.k === "charge", rec: ph?.rec ?? 0, hop, trip: f.stun > 0 && !a.hit ? Math.min(1, f.stun / 8) : 0 }, R = ch === "tan" ? TAN : ch === "yaho" ? YAHO : RIG[ch];
    c.scale(R.s, R.s); c.translate(-R.cx, -R.ground); c.lineCap = c.lineJoin = "round"; if (ch === "tan") drawTan(c, poseTan(st), view.only); else if (ch === "yaho") drawYaho(c, poseYaho(st), view.only); else drawRig(ch, c, poseRig(ch, st), view.only);
  }
  c.restore(); return y;
}
/** 顔（体力の棒の横・キャラえらび） */
const FACE = { tan: [505, 260, 700], piko: [560, 420, 1000], zun: [545, 340, 480], puo: [700, 330, 1050], yaho: [670, 470, 620] };
export function face(c, size, ch) { const [x, y, w] = FACE[ch], k = size / w; c.save(); c.translate(size / 2, size / 2); c.scale(k, k); c.translate(-x, -y); if (ch === "tan") drawTan(c, poseTan({ t: 0, voice: 0.6, sac: 0.86 })); else if (ch === "yaho") drawYaho(c, poseYaho({ t: 0, voice: 0.6 })); else drawRig(ch, c, poseRig(ch, { t: 0, voice: 0.6 })); c.restore(); }
