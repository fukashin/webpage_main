// 作品集の並べ方（画面の部品を使わない、計算だけの所。テストからも使う）。

const byTime = (a, b) => String(a.at).localeCompare(String(b.at));

/** 出す作品をしぼる。tool = "all" か道具の id。 */
export function filterWorks(works, { tool = "all", sample = true, practice = true } = {}) {
  return works.filter((w) => (tool === "all" || w.tool === tool) && (sample || !w.sample) && (practice || !w.practice));
}

/** 新しい順。 */
export function newestFirst(works) {
  return [...works].sort((a, b) => byTime(b, a));
}

/** 同じ道具・同じお題の作品を、描いた順に。 */
export function sameTheme(works, work) {
  return works.filter((w) => w.tool === work.tool && w.theme === work.theme).sort(byTime);
}

/**
 * お題ごとにまとめる（見比べ用）。それぞれの中は、描いた順。
 * 並びは、枚数の多いお題が先。同じ枚数なら、いちばん新しい絵が新しいお題が先。
 * 返り値: [{ tool, theme, works: […] }]
 */
export function groupByTheme(works) {
  const map = new Map();
  for (const w of works) {
    const key = `${w.tool}\n${w.theme}`;
    if (!map.has(key)) map.set(key, { tool: w.tool, theme: w.theme, works: [] });
    map.get(key).works.push(w);
  }
  const groups = [...map.values()];
  for (const g of groups) g.works.sort(byTime);
  const last = (g) => String(g.works[g.works.length - 1].at);
  return groups.sort((a, b) => b.works.length - a.works.length || last(b).localeCompare(last(a)));
}

/** 日時を「2026年12月10日 15:30」の形に。 */
export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 重さの呼び名。 */
export const weightLabel = (w) => (w === "heavy" ? "本気の1枚" : "ふだんの絵");
