// うたって格闘の絵。ステージとキャラ。どのステージにも五線がかくれている（道場 = 壁の板、夕方の町 = 電線、山 = 段々畑）
// 世界の大きさは 1000×440、床は 370。画面には 2 倍の細かさで描く。縦に長い画面では、いちばん上と下の 1 列をのばして埋める
import { MOVES, CHARS, SP_HOLD } from "./rules.js?v=43923195";
import { drawMan, face } from "./men.js?v=43923195";
export const W = 1000, H = 440, FLOOR = 370, INK = "#2a1a2e", HI = "#ff9a2e", LO = "#2fa8e6";
export const LOOK = {                                  // body = 当たったときに飛ぶ音符の色、size = 数字や音符を出す高さ、stage = れんしゅうの場所
  tan: { body: "#fec611", size: 1.12, stage: "dojo" },
  piko: { body: "#e8543c", size: 1.18, stage: "town" },
  zun: { body: "#6f78d6", size: 1.26, stage: "market" },
  puo: { body: "#3a4a94", size: 1.05, stage: "eki" },
  yaho: { body: "#fdefd4", size: 1.3, stage: "yuki" },
};
export const STAGE_NAMES = { dojo: "五線の道場", town: "電線の町", hill: "段々畑の山", market: "夜明けの魚市場", matsuri: "ちょうちん広場", eki: "終点の駅", yuki: "山びこの雪原" };

// ---------------- ステージ ----------------
const make = (draw) => { const cv = document.createElement("canvas"); cv.width = W * 2; cv.height = H * 2; const c = cv.getContext("2d"); c.scale(2, 2); draw(c); return cv; };
const sky = (c, ...col) => { const g = c.createLinearGradient(0, 0, 0, FLOOR); col.forEach((k, i) => g.addColorStop(i / (col.length - 1), k)); c.fillStyle = g; c.fillRect(0, 0, W, H); };
const box = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const poly = (c, col, pts) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const disc = (c, col, x, y, r, ry = r) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, 7); c.fill(); };
// 音符。壁の飾りや、電線の鳥に使う
export function note(c, x, y, s, col, tail = 0, ang = 0) {
  c.save(); c.translate(x, y); c.rotate(ang); c.scale(s, s); c.fillStyle = c.strokeStyle = col; c.lineWidth = 3; c.lineCap = "round";
  c.beginPath(); c.ellipse(0, 0, 9, 6.5, -0.35, 0, 7); c.fill(); c.beginPath(); c.moveTo(7.5, -2); c.lineTo(7.5, -34); c.stroke();
  for (let i = 0; i < tail; i++) { c.beginPath(); c.moveTo(7.5, -34 + i * 9); c.quadraticCurveTo(12, -24 + i * 9, 18, -18 + i * 9); c.stroke(); }
  c.restore();
}
const STAGES = {
  // 道場: 明るい板の壁。板の合わせ目が五線、掛け物が音符
  dojo: {
    far(c) {
      sky(c, "#f3c98b", "#f7dba9");
      box(c, "#8a4b2c", 0, 0, W, 34); box(c, "#6d3820", 0, 34, W, 8);
      for (let i = 0; i < 5; i++) box(c, "#c98a4e", 0, 118 + i * 34, W, 4);
      for (const x of [70, 690]) {                                // 丸い窓と、外の竹
        c.save(); c.beginPath(); c.arc(x + 120, 178, 82, 0, 7); c.clip(); box(c, "#bfe8e4", x, 80, 240, 200);
        disc(c, "#fff7d6", x + 160, 140, 26); for (const [a, k] of [[52, "#5fae74"], [92, "#4a9763"], [176, "#5fae74"]]) { box(c, k, x + a, 80, 13, 200); for (let y = 108; y < 270; y += 44) box(c, "#3b7d50", x + a - 2, y, 17, 4); }
        c.restore(); c.strokeStyle = "#8a4b2c"; c.lineWidth = 12; c.beginPath(); c.arc(x + 120, 178, 82, 0, 7); c.stroke();
      }
      box(c, "#fff8e6", 432, 62, 136, 214); box(c, "#c8402f", 432, 62, 136, 12); box(c, "#c8402f", 432, 264, 136, 12); box(c, "#6d3820", 422, 54, 156, 10); box(c, "#6d3820", 422, 274, 156, 10);
      note(c, 486, 226, 3.4, INK, 1);
      for (const x of [0, 330, 646, 976]) { box(c, "#a65f35", x, 34, 24, 300); box(c, "#8a4b2c", x + 17, 34, 7, 300); }
    },
    floor(c) {
      box(c, "#8a4b2c", 0, 318, W, 14); box(c, "#d9914f", 0, 332, W, 108);
      for (let i = -6; i < 18; i++) poly(c, i % 2 ? "#cf8443" : "#d9914f", [[500 + (i * 90 - 500) * 0.86, 332], [500 + (i * 90 - 410) * 0.86, 332], [500 + (i * 90 - 410) * 1.25, 440], [500 + (i * 90 - 500) * 1.25, 440]]);
      box(c, "#f0b070", 0, 332, W, 3);
    },
  },
  // 夕方の町: 5 本の電線に、音符の形の鳥がとまる
  town: {
    far(c) {
      sky(c, "#e8517a", "#ff8a5c", "#ffd07a"); disc(c, "#fff1b8", 640, 262, 74);
      for (const [x, y, s] of [[150, 74, 1], [820, 110, 1.3], [430, 50, 0.7]]) for (const [a, b, r] of [[-46, 8, 18], [0, 0, 26], [44, 8, 20]]) disc(c, "#ffb48c", x + a * s, y + b * s, r * 1.7 * s, r * 0.62 * s);
      let x = -10, n = 0; for (const [w, h] of [[90, 70], [60, 110], [110, 58], [70, 92], [120, 66], [80, 124], [100, 74], [70, 96], [130, 60], [80, 104], [110, 78]]) { box(c, "#a8456f", x, 330 - h, w, h); if (n++ % 2) poly(c, "#a8456f", [[x - 8, 331 - h], [x + w / 2, 304 - h], [x + w + 8, 331 - h]]); for (let a = 14; a < w - 16; a += 22) for (let b = 16; b < h - 10; b += 24) if ((a * 7 + b * 3 + n * 5) % 4 < 2) box(c, "#ffd98a", x + a, 330 - h + b, 9, 11); x += w; }
      const pole = (x) => { box(c, "#4b2347", x - 7, 34, 14, 310); box(c, "#4b2347", x - 48, 62, 96, 9); box(c, "#4b2347", x - 40, 122, 80, 8); disc(c, "#6c3763", x + 20, 168, 15, 22); };
      c.strokeStyle = "#4b2347"; c.lineWidth = 3;
      const wire = (i, x) => 64 + i * 25 + 34 * (1 - ((x - 500) / 430) ** 2);
      for (let i = 0; i < 5; i++) { c.beginPath(); for (let x = -60; x <= 1060; x += 10) { const k = x < 70 ? 1130 : x > 930 ? -130 : 0; c.lineTo(x, k ? 64 + i * 25 + 12 * Math.sin((Math.min(Math.abs(x - 70), Math.abs(x - 930)) / 130) * 1.5) : wire(i, x)); } c.stroke(); }
      pole(70); pole(930);
      for (const [x, i, t] of [[210, 3, 0], [268, 2, 1], [330, 4, 0], [470, 1, 2], [560, 3, 0], [742, 2, 1], [804, 0, 0]]) { const y = wire(i, x) - 4; note(c, x, y, 1.15, "#35163a", t); poly(c, "#ffb84d", [[x - 9, y - 3], [x - 18, y + 1], [x - 9, y + 4]]); disc(c, "#fff", x - 4, y - 2, 2); }
    },
    floor(c) {
      box(c, "#5b2c55", 0, 322, W, 118); box(c, "#7d3f6b", 0, 336, W, 104); box(c, "#c9699a", 0, 336, W, 3);
      for (let i = 0; i < 9; i++) poly(c, "#f7c9a0", [[i * 130 - 46, 410], [i * 130 + 26, 410], [i * 130 + 14, 420], [i * 130 - 62, 420]]);
      for (let x = 10; x < W; x += 46) box(c, "#4b2347", x, 300, 6, 34); box(c, "#4b2347", 0, 306, W, 5);
    },
  },
  // 山: 5 段の段々畑が五線。雲は全音符
  hill: {
    far(c) {
      sky(c, "#46b8d8", "#a8e4dc", "#f4f6c8"); disc(c, "#fffbe0", 190, 92, 40);
      poly(c, "#7cc4c4", [[0, 260], [140, 130], [230, 200], [360, 84], [520, 240], [640, 150], [800, 250], [900, 170], [1000, 230], [1000, 360], [0, 360]]); poly(c, "#e9f7ee", [[360, 84], [318, 122], [344, 118], [362, 134], [384, 116], [408, 128]]);
      for (const [x, y, s] of [[560, 82, 1.1], [840, 64, 0.8], [60, 176, 0.7]]) { disc(c, "#ffffffe0", x, y, 58 * s, 27 * s); c.save(); c.translate(x, y); c.rotate(0.5); disc(c, "#a4dfe0", 0, 0, 17 * s, 25 * s); c.restore(); }
      const TER = ["#5fae5a", "#6fbd5c", "#82c95e", "#95d463", "#a9de6c"];
      TER.forEach((k, i) => { const y = 214 + i * 25, f = (x) => y + 13 * Math.sin(x / 150 + i * 0.7) + 9 * Math.sin(x / 61 + i); c.fillStyle = k; c.beginPath(); c.moveTo(0, 440); for (let x = 0; x <= W; x += 10) c.lineTo(x, f(x)); c.lineTo(W, 440); c.fill(); c.strokeStyle = "#fbf6cf"; c.lineWidth = 4; c.beginPath(); for (let x = 0; x <= W; x += 10) c.lineTo(x, f(x)); c.stroke(); for (let x = 60 + i * 47; x < W; x += 210) note(c, x, f(x) - 5, 0.85, "#2f7046", (x + i) % 3 | 0); });
    },
    floor(c) {
      box(c, "#7a5a3a", 0, 334, W, 106); c.fillStyle = "#4f9d4d"; c.beginPath(); c.moveTo(0, 326); for (let x = 0; x < W; x += 20) { c.lineTo(x + 10, 338 + (x % 60) / 6); c.lineTo(x + 20, 328); } c.lineTo(W, 322); c.lineTo(0, 322); c.fill();
      box(c, "#8f6b45", 0, 352, W, 88); for (let i = 0; i < 26; i++) disc(c, i % 2 ? "#a47e54" : "#7a5a3a", (i * 173) % W, 362 + ((i * 37) % 70), 9 + (i % 4) * 3, 4);
    },
  },
  // 夜明けの魚市場: 天井の 5 本の横木に、魚と電球がつるしてある
  market: {
    far(c) {
      sky(c, "#24466e", "#3f7391", "#f2b98a"); 
      box(c, "#1c3350", 0, 0, W, 40); for (let i = 0; i < 5; i++) { box(c, "#15283f", 0, 52 + i * 27, W, 6); box(c, "#3b628a", 0, 52 + i * 27, W, 2); }
      box(c, "#ffd9a6", 250, 196, 500, 120); disc(c, "#ff9a5c", 500, 300, 62); box(c, "#2f6f92", 250, 278, 500, 40);                        // 向こうの海
      for (let i = 0; i < 6; i++) box(c, "#9fd0dc", 268 + i * 82, 288 + (i % 3) * 8, 44, 3); poly(c, "#1c3350", [[590, 282], [700, 282], [682, 300], [606, 300]]); box(c, "#1c3350", 640, 240, 5, 42); poly(c, "#e8412f", [[646, 242], [646, 268], [678, 268]]);
      const fish = (x, y, s, col, eye) => { c.save(); c.translate(x, y); c.scale(s, s); c.strokeStyle = "#15283f"; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -70); c.lineTo(0, -30); c.stroke(); poly(c, "#15283f", [[-15, 46], [0, 24], [15, 46], [0, 40]]); disc(c, "#15283f", 0, 0, 16, 33); disc(c, col, 0, 0, 12, 29); disc(c, "#fdefd4", 4, 2, 6, 22); disc(c, eye, -2, -17, 3.2); c.restore(); };
      for (const [x, i, s, k] of [[96, 1, 1, "#e8543c"], [168, 3, 0.9, "#6fb3d6"], [232, 0, 1.1, "#f0b53a"], [770, 2, 1, "#6fb3d6"], [842, 0, 1.15, "#e8543c"], [912, 3, 0.9, "#f0b53a"]]) fish(x, 128 + i * 27, s, k, "#15283f");
      for (const x of [330, 500, 670]) { c.strokeStyle = "#15283f"; c.lineWidth = 3; c.beginPath(); c.moveTo(x, 40); c.lineTo(x, 176); c.stroke(); disc(c, "#ffe9a840", x, 190, 46); disc(c, "#ffe9a8", x, 190, 13); poly(c, "#15283f", [[x - 18, 182], [x + 18, 182], [x + 7, 168], [x - 7, 168]]); }
      for (const x of [0, 240, 744, 984]) { box(c, "#1c3350", x, 0, 16, 334); box(c, "#3b628a", x, 0, 4, 334); }
      for (const [x, y, w] of [[20, 268, 96], [36, 232, 80], [124, 276, 100], [780, 270, 96], [884, 262, 90], [796, 234, 78]]) { box(c, "#15283f", x - 3, y - 3, w + 6, 40); box(c, "#e9f3f4", x, y, w, 34); box(c, "#b9d3dc", x, y + 22, w, 12); for (let i = 8; i < w - 8; i += 18) disc(c, "#ffffff", x + i, y + 2, 11, 7); }
      for (const [x, y] of [[60, 226], [160, 270], [830, 228], [930, 256]]) { disc(c, "#15283f", x, y, 27, 10); disc(c, "#e8543c", x, y, 23, 7); poly(c, "#15283f", [[x + 20, y], [x + 38, y - 11], [x + 38, y + 10]]); }
    },
    floor(c) {
      box(c, "#15283f", 0, 306, W, 10); box(c, "#5f8496", 0, 316, W, 124); box(c, "#7da2b0", 0, 316, W, 4);
      for (let i = -4; i < 15; i++) poly(c, "#54788a", [[500 + (i * 110 - 500) * 0.9, 320], [500 + (i * 110 - 496) * 0.9, 320], [500 + (i * 110 - 496) * 1.25, 440], [500 + (i * 110 - 504) * 1.25, 440]]);
      for (const [x, y, r] of [[180, 392, 90], [560, 412, 120], [850, 380, 70]]) { disc(c, "#8fb4c0", x, y, r, r * 0.11); disc(c, "#a9cbd3", x - r * 0.2, y - 1, r * 0.5, r * 0.05); }
    },
  },
  // 夏の夜の広場: やぐらから張った 5 本のひもに、ちょうちん（音符の玉）
  matsuri: {
    far(c) {
      sky(c, "#1d1b4b", "#4a2a72", "#c2486e"); for (let i = 0; i < 46; i++) disc(c, "#ffffffb0", (i * 211) % W, (i * 67) % 190, 1 + (i % 3) * 0.6);
      for (const [x, y, r, k] of [[180, 96, 60, "#ffd23f"], [836, 78, 72, "#6cc9f5"], [330, 54, 34, "#ff86b0"]]) for (let q = 0; q < 16; q++) { const a = (q / 16) * 6.283; c.strokeStyle = k; c.lineWidth = 4; c.lineCap = "round"; c.beginPath(); c.moveTo(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35); c.lineTo(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75); c.stroke(); disc(c, k, x + Math.cos(a) * r, y + Math.sin(a) * r, 3.4); }
      let x = -20; for (const [w, h] of [[150, 70], [120, 96], [130, 64], [0, 0], [0, 0], [120, 88], [140, 66], [150, 94]]) { if (!w) { x += 100; continue; } box(c, "#2b1c4d", x, 320 - h, w, h); poly(c, "#e8412f", [[x - 10, 322 - h], [x + w + 10, 322 - h], [x + w, 294 - h], [x, 294 - h]]); for (let i = 0; i * 26 < w; i += 2) poly(c, "#fdefd4", [[x + i * 26, 322 - h], [x + Math.min(w, i * 26 + 26), 322 - h], [x + Math.min(w, i * 26 + 24), 294 - h], [x + i * 26 + 2, 294 - h]]); box(c, "#ffcf7a", x + 12, 334 - h, w - 24, h - 44); x += w + 14; }
      for (const u of [404, 580]) box(c, "#3a1f3f", u, 120, 14, 212); box(c, "#3a1f3f", 384, 204, 230, 14); box(c, "#3a1f3f", 390, 112, 220, 12); poly(c, "#e8412f", [[372, 112], [628, 112], [582, 74], [418, 74]]); for (let i = 0; i < 7; i++) box(c, i % 2 ? "#fdefd4" : "#e8412f", 398 + i * 29, 218, 29, 40); box(c, "#3a1f3f", 398, 258, 203, 5);
      disc(c, "#3a1f3f", 499, 172, 34, 30); disc(c, "#fdefd4", 499, 172, 26, 23); disc(c, "#e8412f", 499, 172, 8, 7);                       // 太鼓
      for (let i = 0; i < 5; i++) for (const d of [-1, 1]) { const x0 = 500 + d * 96, y0 = 98 + i * 6, x1 = 500 + d * 540, y1 = 56 + i * 44, f = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 40 * Math.sin(t * Math.PI)]; c.strokeStyle = "#1a1238"; c.lineWidth = 3; c.beginPath(); for (let t = 0; t <= 1.001; t += 0.05) c.lineTo(...f(t)); c.stroke(); for (let n = 0; n < 3; n++) { const [px, py] = f(0.3 + n * 0.26 + ((i * 7) % 5) * 0.03); disc(c, "#ffdf8a38", px, py + 13, 26); box(c, "#1a1238", px - 5, py, 10, 4); disc(c, (i + n) % 2 ? "#ff6a3c" : "#ffd98a", px, py + 14, 11, 12); box(c, "#1a1238", px - 5, py + 24, 10, 4); } }
    },
    floor(c) {
      box(c, "#2b1c4d", 0, 318, W, 16); box(c, "#6b4a6a", 0, 332, W, 108); box(c, "#a76f7f", 0, 332, W, 3); disc(c, "#8a5f74", 500, 400, 430, 34); disc(c, "#9c6d7c", 500, 402, 300, 20);
      for (let i = 0; i < 30; i++) disc(c, i % 2 ? "#7d5870" : "#5d3f5f", (i * 197) % W, 346 + ((i * 41) % 88), 7 + (i % 4) * 3, 3);
    },
  },
  // 終点の駅: 空をわたる 5 本の架線に、信号の玉（音符）
  eki: {
    far(c) {
      sky(c, "#7cc7d9", "#c4e6dc", "#fbe7b4"); for (const [x, y, s] of [[180, 92, 1], [560, 70, 0.8], [890, 120, 1.1]]) for (const [a, b, r] of [[-40, 8, 22], [0, 0, 32], [40, 8, 24]]) disc(c, "#ffffffd0", x + a * s, y + b * s, r * 1.5 * s, r * 0.6 * s);
      poly(c, "#8fc0b4", [[0, 250], [180, 190], [330, 236], [520, 176], [720, 238], [880, 196], [1000, 232], [1000, 340], [0, 340]]);
      for (let i = 0; i < 5; i++) box(c, "#2c3350", 0, 84 + i * 18, W, 3);
      for (const x of [58, 930]) { box(c, "#2c3350", x, 40, 12, 300); box(c, "#2c3350", x - 40, 74, 92, 8); box(c, "#2c3350", x - 40, 170, 92, 6); }
      for (const [x, i, t] of [[180, 3, 0], [262, 1, 1], [350, 2, 0], [640, 0, 2], [724, 3, 0], [812, 2, 1]]) note(c, x, 86 + i * 18, 1.1, "#2c3350", t);
      box(c, "#1a1612", 176, 196, 648, 120); box(c, "#e8542e", 182, 202, 636, 108); box(c, "#fdefd4", 182, 252, 636, 14); for (let i = 0; i < 6; i++) { box(c, "#1a1612", 200 + i * 104, 212, 78, 36); box(c, "#bfe8e4", 204 + i * 104, 216, 70, 28); poly(c, "#ffffff80", [[214 + i * 104, 244], [232 + i * 104, 216], [244 + i * 104, 216], [226 + i * 104, 244]]); } for (const x of [306, 514, 722]) box(c, "#1a1612", x - 13, 268, 4, 42);   // 停まっている電車
      box(c, "#fdefd4", 420, 128, 160, 50); c.strokeStyle = "#1a1612"; c.lineWidth = 5; c.strokeRect(420, 128, 160, 50); box(c, "#2f8f6b", 423, 158, 154, 8); note(c, 462, 150, 0.6, "#1a1612"); note(c, 498, 148, 0.6, "#1a1612", 1); note(c, 534, 150, 0.6, "#1a1612"); for (const x of [440, 554]) box(c, "#1a1612", x, 100, 5, 28);
    },
    floor(c) {
      box(c, "#4b5068", 0, 308, W, 18); box(c, "#c9c2b0", 0, 326, W, 114); box(c, "#f0ead8", 0, 326, W, 4); box(c, "#fec611", 0, 338, W, 12); for (let x = 6; x < W; x += 16) disc(c, "#e0a800", x, 344, 4, 2.6);
      for (let i = -4; i < 15; i++) poly(c, "#b3ac9b", [[500 + (i * 120 - 500) * 0.92, 352], [500 + (i * 120 - 497) * 0.92, 352], [500 + (i * 120 - 496) * 1.22, 440], [500 + (i * 120 - 501) * 1.22, 440]]); box(c, "#b3ac9b", 0, 392, W, 3);
    },
  },
  // 山びこの雪原: 夜空のオーロラが五線
  yuki: {
    far(c) {
      sky(c, "#142850", "#27568c", "#8fc4d8"); for (let i = 0; i < 50; i++) disc(c, "#ffffffc0", (i * 197) % W, (i * 53) % 210, 1 + (i % 3) * 0.7); disc(c, "#fff6d8", 838, 74, 34); disc(c, "#1d3f6e", 852, 66, 30);
      for (let i = 0; i < 5; i++) { const f = (x) => 66 + i * 22 + 20 * Math.sin(x / 130 + 0.4) + 8 * Math.sin(x / 47); for (const [w, k] of [[15, "#6fe3c428"], [4, ["#8ff0d0", "#7be0d8", "#6cc9f5", "#8fb4ff", "#b59cff"][i]]]) { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); for (let x = 0; x <= W; x += 10) c.lineTo(x, f(x)); c.stroke(); } if (i % 2 === 0) for (const x of [150 + i * 60, 520 + i * 40]) note(c, x, f(x), 1, "#fdefd4", i >> 1); }
      const mt = (x, y, w, k) => { poly(c, "#3b6a96", [[x - w, 330], [x, y], [x + w, 330]]); poly(c, "#2c5480", [[x, y], [x + w, 330], [x + w * 0.2, 330], [x + w * 0.12, y + 90]]); poly(c, "#f2fafc", [[x, y], [x - w * k, y + (330 - y) * k], [x - w * k * 0.5, y + (330 - y) * k * 0.8], [x - w * 0.06, y + (330 - y) * k * 1.15], [x + w * k * 0.4, y + (330 - y) * k * 0.78], [x + w * k, y + (330 - y) * k]]); };
      mt(170, 178, 210, 0.42); mt(860, 168, 230, 0.4); mt(520, 128, 280, 0.38);
      for (const [x, s] of [[40, 1.1], [104, 0.8], [250, 0.7], [736, 0.75], [900, 0.9], [966, 1.15]]) for (let q = 0; q < 3; q++) { const y = 330 - q * 30 * s; poly(c, "#1c3f52", [[x - (34 - q * 8) * s, y], [x, y - 52 * s], [x + (34 - q * 8) * s, y]]); poly(c, "#e6f4f8", [[x - (14 - q * 3) * s, y - 31 * s], [x, y - 52 * s], [x + (14 - q * 3) * s, y - 31 * s], [x, y - 24 * s]]); }
    },
    floor(c) {
      c.fillStyle = "#cfe6f0"; c.beginPath(); c.moveTo(0, 440); for (let x = 0; x <= W; x += 10) c.lineTo(x, 318 + 5 * Math.sin(x / 70)); c.lineTo(W, 440); c.fill(); c.fillStyle = "#eef8fb"; c.beginPath(); c.moveTo(0, 440); for (let x = 0; x <= W; x += 10) c.lineTo(x, 338 + 4 * Math.sin(x / 90 + 2)); c.lineTo(W, 440); c.fill();
      for (let i = 0; i < 22; i++) disc(c, i % 2 ? "#d5e9f2" : "#ffffff", (i * 181) % W, 352 + ((i * 43) % 66), 26 + (i % 4) * 10, 4);
    },
  },
};
const cache = {};
export function drawStage(c, k, cam) {                  // k = STAGE_NAMES の名前
  const s = (cache[k] ??= { far: make(STAGES[k].far), floor: make(STAGES[k].floor) });
  const put = (img, z, x) => { c.save(); c.translate(W / 2, FLOOR); c.scale(z, z); c.translate(-x, -FLOOR); if (img === s.far) c.drawImage(img, 0, 0, W * 2, 1, 0, -900, W, 901); c.drawImage(img, 0, H * 2 - 1, W * 2, 1, 0, H - 1, W, 500); c.drawImage(img, 0, 0, W, H); c.restore(); };
  const fz = 1 + (cam.z - 1) * 0.45, lim = W / 2 - W / 2 / fz;    // 奥は、寄っても少ししか動かない
  put(s.far, fz, W / 2 + Math.max(-lim, Math.min(lim, (cam.x - W / 2) * 0.5))); put(s.floor, cam.z, cam.x);
}
// カメラ: 近づくほど寄る
export function moveCam(cam, a, b, max = 1.5, k = 0.07) {
  const z = Math.max(1, Math.min(max, 1000 / (Math.abs(b.x - a.x) + 480))); cam.z += (z - cam.z) * k;
  const lim = W / 2 / cam.z; cam.x += ((a.x + b.x) / 2 - cam.x) * k * 1.6; cam.x = Math.max(lim, Math.min(W - lim, cam.x));
}

// ---------------- キャラ ----------------
// 体の絵は men.js。ここでは、体のまわりの印（ガード・必殺技の用意・次のパンチまで・突進の線）を足す
const HAND = { tan: [-56, 100], piko: [-22, 66], zun: [-50, 92], puo: [-74, 74], yaho: [-66, 62] };
export function drawFighter(c, f, a, view = {}) {
  const t = a.t, k = f.act?.k, free = !view.win && !view.ko, y = FLOOR - 84 * LOOK[f.ch].size;
  if (free && f.ch === "tan" && f.held >= SP_HOLD && !f.sw && f.guard) { c.fillStyle = "#ffdd55b0"; c.beginPath(); for (let i = 0; i < 20; i++) { const q = (i / 20) * 6.283 + t / 14, r = (i % 2 ? 62 : 82) + Math.sin(t / 3) * 4; c.lineTo(f.x + f.dir * 30 + Math.cos(q) * r, FLOOR - 78 + Math.sin(q) * r); } c.fill(); }
  if (k === "peck" && f.act.t > 4 && f.act.t < 20) for (let i = 0; i < 5; i++) { c.fillStyle = "#ffffffa0"; c.fillRect(f.x - f.dir * (120 + ((i * 37) % 50)) - 40, FLOOR - 52 - i * 17, 80 - i * 5, 5); }
  if (k === "train" && f.act.t >= 6 && f.act.t < 34) { const n = f.act.t; for (let i = 0; i < 6; i++) { const u = ((n * 2 + i * 9) % 54) / 54; c.fillStyle = `rgba(255,255,255,${0.85 * (1 - u)})`; c.beginPath(); c.arc(f.x - f.dir * (60 + u * 150), FLOOR - 20 - u * 34 - (i % 3) * 12, 10 + u * 20, 0, 7); c.fill(); } }   // 発車: けむり
  drawMan(c, f, a, view);
  if (!free) return;
  if (f.guard) for (const [r, w, col] of [[92, 7, "#ffffffe8"], [104, 4, "#ffffff98"]]) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = "round"; const m = f.dir > 0 ? 0 : Math.PI; c.beginPath(); c.arc(f.x + f.dir * 4, y, r + Math.sin(t / 4) * 2, m - 0.8, m + 0.8); c.stroke(); }
  if (f.wait > 0 && !f.act && !f.stun) { const [hx, hy] = HAND[f.ch]; c.lineCap = "round"; for (const [w, col] of [[9, INK], [4.5, "#fff"]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(f.x + f.dir * hx, FLOOR - hy, 23, -1.57, -1.57 + (1 - f.wait / CHARS[f.ch].wait) * 6.28); c.stroke(); } }     // 次のパンチまで
}
// 地ひびき: 床を走る波
export function quakeWave(c, f) {
  if (f.act?.k !== "quake" || f.act.t < MOVES.quake.start) return;
  const n = f.act.t - MOVES.quake.start; if (n > 16) return;
  for (let i = 0; i < 12; i++) { const h = Math.max(0, 1 - Math.abs(i - n * 1.1) / 4) * 84; if (!h) continue; const x = f.x + f.dir * (52 + i * 34); c.beginPath(); c.moveTo(x - 20, FLOOR + 6); c.lineTo(x + f.dir * 8, FLOOR - h); c.lineTo(x + 20, FLOOR + 6); c.closePath(); c.strokeStyle = INK; c.lineWidth = 7; c.lineJoin = "round"; c.stroke(); c.fillStyle = i % 2 ? "#bfe6f7" : "#5fb4e0"; c.fill(); }
}
// ヨーデル: 口から相手のほうへ広がる声の波
export function voiceWave(c, f) {
  if (f.act?.k !== "yodel") return; const m = MOVES.yodel, n = f.act.t - m.start; if (n < 0 || n > 22) return;
  c.save(); c.lineCap = "round"; for (let i = 0; i < 5; i++) { const r = 70 + ((n * 15 + i * 58) % 290), a = Math.min(1, (22 - n) / 8) * Math.min(1, (360 - r) / 90), h = 0.34 + r / 900; for (const [w, k] of [[15, INK], [8, ["#ffd23f", "#fff", "#8fdcff"][i % 3]]]) { c.globalAlpha = Math.max(0, a); c.strokeStyle = k; c.lineWidth = w; c.beginPath(); const o = f.dir > 0 ? 0 : Math.PI; c.arc(f.x + f.dir * 30, FLOOR - 118, r, o - h, o + h); c.stroke(); } } c.restore();
}
// 当たったときの、とげとげの光
export function burst(c, x, y, r, col, rot) {
  for (const [q, k] of [[1.22, INK], [1.08, col], [0.62, "#fff"]]) { c.fillStyle = k; c.beginPath(); for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283 + rot, d = r * q * (i % 2 ? 0.55 : 1); c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } c.fill(); }
}
export function portrait(cvs, ch) { const c = cvs.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cvs.width, cvs.height); face(c, cvs.width, ch); }
