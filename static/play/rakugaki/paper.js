// 作品を画面に描く部品。アトリエの画面・見る用の画面・作品集が、同じ物を使う。
// 道具ごとに描き方がちがうので、RENDERERS に道具の id で登録する。いまは筆（brush）だけ。
// 知らない道具の作品は、こわさずに「まだ表示できない」札を出す（道具を足したら、ここに1つ足す）。

import { pathD, planDraw } from "./strokes.js";

const NS = "http://www.w3.org/2000/svg";
const el = (name, attrs = {}) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2); // 線の出だしと終わりを、ゆっくりに

/** 紙（100×100 の絵を入れる SVG）を作る。 */
export function makeSvg(className = "") {
  const svg = el("svg", { viewBox: "0 0 100 100", class: `sheet ${className}`.trim(), "aria-hidden": "true" });
  return svg;
}

/** 筆の絵（線の先に付いて動く）。先っぽが (0,0)。 */
function brushIcon() {
  const g = el("g", { class: "brush" });
  g.append(
    el("path", { d: "M11.3 -17.3 L12.5 -16.5 L5.3 -4.7 L3.3 -6 Z", fill: "#a5683a" }),
    el("path", { d: "M3.3 -6 L5.3 -4.7 L4.4 -3.3 L2.4 -4.6 Z", fill: "#c9c2b4" }),
    el("path", { d: "M0 0 C1 -2 1.6 -3.6 2.4 -4.6 L4.4 -3.3 C3.2 -2.4 1.8 -1 0 0 Z", fill: "#2b2622" }),
  );
  return g;
}

export const RENDERERS = {
  brush: {
    /** できあがった絵を、そのまま描く。 */
    still(svg, data) {
      for (const s of data.strokes) svg.append(el("path", { d: pathD(s), class: "ink" }));
    },
    /** 作る動きの時間の割りふり（作品集で再生するとき用。アトリエでは、サーバーが決めた物を使う）。 */
    plan(data, opt) {
      return planDraw(data.strokes, opt);
    },
    /**
     * 線を1本ずつ描く動き。seek(ms) で、その時刻の絵にする。
     * 返り値: { total, seek(ms), count（いま何本目まで描いたか） }
     */
    player(svg, data, plan) {
      const paths = data.strokes.map((s) => {
        const p = el("path", { d: pathD(s), class: "ink", pathLength: "1", "stroke-dasharray": "1 1", "stroke-dashoffset": "1" });
        p.style.visibility = "hidden";
        svg.append(p);
        return p;
      });
      const brush = brushIcon();
      brush.style.display = "none";
      svg.append(brush);
      const lens = paths.map((p) => p.getTotalLength());
      const api = {
        total: plan.total,
        count: 0,
        seek(ms) {
          let tip = null;
          let count = 0;
          plan.steps.forEach((st, i) => {
            const raw = (ms - st.at) / st.ms;
            const p = Math.max(0, Math.min(1, raw));
            const path = paths[i];
            if (!path) return;
            if (raw <= 0) path.style.visibility = "hidden";
            else {
              path.style.visibility = "visible";
              path.setAttribute("stroke-dashoffset", String(1 - ease(p)));
              count = i + 1;
              if (raw < 1) tip = path.getPointAtLength(lens[i] * ease(p));
            }
          });
          // 線と線の間は、次の線の出だしで筆を待たせる
          if (!tip && ms < plan.total) {
            const next = plan.steps.findIndex((st) => ms < st.at);
            if (next >= 0 && paths[next]) tip = paths[next].getPointAtLength(0);
          }
          if (tip) {
            brush.style.display = "";
            brush.setAttribute("transform", `translate(${tip.x.toFixed(2)} ${tip.y.toFixed(2)})`);
          } else brush.style.display = "none";
          api.count = count;
        },
      };
      return api;
    },
  },
};

/** 知らない道具の作品に出す札。 */
function unknown(svg, tool, tools) {
  const label = tools?.[tool]?.label ?? tool;
  svg.append(el("rect", { x: 8, y: 8, width: 84, height: 84, rx: 4, class: "unknown-box" }));
  const t1 = el("text", { x: 50, y: 46, class: "unknown-text" });
  t1.textContent = `「${label}」の作品`;
  const t2 = el("text", { x: 50, y: 58, class: "unknown-text small" });
  t2.textContent = "この画面では、まだ表示できません";
  svg.append(t1, t2);
}

/** できあがった作品を、紙に描く。 */
export function drawStill(svg, work, tools) {
  svg.replaceChildren();
  const r = RENDERERS[work.tool];
  if (r) r.still(svg, work.data);
  else unknown(svg, work.tool, tools);
  return svg;
}

/**
 * 作る動きを再生する準備。plan を渡さなければ、speed（"fast" か "real"）で割りふる。
 * 知らない道具なら、できあがりを出すだけ（total は 0）。
 */
export function makePlayer(svg, work, plan = null, speed = "fast", tools) {
  svg.replaceChildren();
  const r = RENDERERS[work.tool];
  if (!r) {
    unknown(svg, work.tool, tools);
    return { total: 0, count: 0, seek() {} };
  }
  const p = plan ?? r.plan(work.data, speed === "real" ? { strokeMs: [2000, 3000], gapMs: 500 } : { strokeMs: [550, 900], gapMs: 160 });
  return r.player(svg, work.data, p);
}

/** 小さな絵（一覧・壁に出す）。 */
export function thumb(work, tools) {
  return drawStill(makeSvg("thumb"), work, tools);
}
