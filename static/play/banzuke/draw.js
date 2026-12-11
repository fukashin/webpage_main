// 表を 1 枚の絵にする（Canvas 2D。外の絵は使わない。絵文字は、その端末の文字で描く）。

import { TIERS, tableOf } from "./rules/tiers.js";
import { TILES } from "./card.js";

const COLORS = { S: "#f2b632", A: "#ef7a5a", B: "#6cbf8a", C: "#5aa7d8", D: "#9a8fc4" };
const INK = "#3a2a1c", PAPER = "#fffaf0", BG = "#fbf3df", SUB = "#8a745c";
const FONT = '"Hiragino Maru Gothic ProN","BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif';
const EMOJI = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * topic と place（{id: 段}）から、表の絵を描いた canvas を返す。
 * opt.title … 上に出す題（例「わたしの番付」）。opt.order … 段の中の並び順。
 */
export function drawTable(topic, place, { title = "わたしの番付", order, foot = "ドットちゃんのかってに番付" } = {}) {
  const W = 1200, PAD = 36, LAB = 120, CW = 116, CH = 124, GAP = 10, PER = 8;
  const table = tableOf(topic, place, order);
  const lines = TIERS.map((t) => Math.max(1, Math.ceil(table[t].length / PER)));
  const rowH = (n) => n * (CH + GAP) + GAP;
  const HEAD = 118, FOOT = 54;
  const H = HEAD + lines.reduce((s, n) => s + rowH(n), 0) + FOOT + PAD;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  g.fillStyle = BG;
  g.fillRect(0, 0, W, H);
  // 題
  g.fillStyle = INK;
  g.textBaseline = "middle";
  g.font = `900 46px ${FONT}`;
  g.fillText(`${title}：${topic.title}`, PAD, 64);
  // 表の枠
  const top = HEAD, bw = W - PAD * 2;
  const bh = lines.reduce((s, n) => s + rowH(n), 0);
  g.fillStyle = PAPER;
  rr(g, PAD, top, bw, bh, 22);
  g.fill();
  g.save();
  rr(g, PAD, top, bw, bh, 22);
  g.clip();
  let y = top;
  TIERS.forEach((t, i) => {
    const h = rowH(lines[i]);
    g.fillStyle = COLORS[t];
    g.fillRect(PAD, y, LAB, h);
    g.fillStyle = "#fff";
    g.font = `900 68px ${FONT}`;
    g.textAlign = "center";
    g.fillText(t, PAD + LAB / 2, y + h / 2 + 4);
    g.textAlign = "left";
    table[t].forEach((it, k) => {
      const cx = PAD + LAB + GAP + (k % PER) * (CW + GAP), cy = y + GAP + Math.floor(k / PER) * (CH + GAP);
      const plain = !it.emoji && !it.mark; // 文字だけの札
      g.fillStyle = plain ? TILES[topic.items.indexOf(it) % TILES.length] : "#fff";
      rr(g, cx, cy, CW, CH, 14);
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = INK;
      g.stroke();
      g.textAlign = "center";
      if (plain) {
        // 名前を、札のまんなかに 1〜2 行で書く
        const chars = [...it.name], n = chars.length;
        const lines = n <= 4 ? [it.name] : [chars.slice(0, Math.ceil(n / 2)).join(""), chars.slice(Math.ceil(n / 2)).join("")];
        const per = Math.max(...lines.map((l) => [...l].length));
        const fs = Math.min(40, Math.floor((CW - 14) / per));
        g.fillStyle = INK;
        g.font = `900 ${fs}px ${FONT}`;
        lines.forEach((l, i) => g.fillText(l, cx + CW / 2, cy + CH / 2 + (i - (lines.length - 1) / 2) * fs * 1.25 + 2));
        g.textAlign = "left";
        return;
      }
      if (it.emoji) {
        g.font = `58px ${EMOJI}`;
        g.fillStyle = INK;
        g.fillText(it.emoji, cx + CW / 2, cy + 50);
      } else {
        g.fillStyle = it.color;
        g.beginPath();
        g.arc(cx + CW / 2, cy + 48, 32, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#fff";
        g.font = `900 34px ${FONT}`;
        g.fillText(it.mark, cx + CW / 2, cy + 50);
      }
      g.fillStyle = INK;
      const n = [...it.name].length;
      g.font = `700 ${n >= 7 ? 15 : n >= 6 ? 17 : 20}px ${FONT}`;
      g.fillText(it.name, cx + CW / 2, cy + CH - 20, CW - 8);
      g.textAlign = "left";
    });
    if (i > 0) {
      g.fillStyle = "#e2d2ae";
      g.fillRect(PAD, y - 1.5, bw, 3);
    }
    y += h;
  });
  g.fillStyle = INK;
  g.fillRect(PAD + LAB - 2, top, 4, bh);
  g.restore();
  g.lineWidth = 5;
  g.strokeStyle = INK;
  rr(g, PAD, top, bw, bh, 22);
  g.stroke();
  // 下の一行
  g.fillStyle = SUB;
  g.font = `700 22px ${FONT}`;
  g.textAlign = "right";
  g.fillText(foot, W - PAD, top + bh + FOOT / 2 + 8);
  g.textAlign = "left";
  return cv;
}
