// お題のくじ。一覧（themes.json）から1つ選ぶ。

/** 種から作る乱数（同じ種なら、同じ並びになる。テストで使う）。 */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** themes.json の中身を、[{name, level}] の並びにする。同じ名前が2回あれば、あとの物は捨てる。 */
export function flattenThemes(json) {
  const seen = new Set();
  const out = [];
  for (const [level, names] of Object.entries(json.themes ?? {})) {
    for (const name of names) {
      if (typeof name !== "string" || !name.trim() || seen.has(name)) continue;
      seen.add(name);
      out.push({ name, level });
    }
  }
  return out;
}

/**
 * お題を1つ選ぶ。
 *   recent      … 最近のお題の名前（新しい物が後ろ）。このうち後ろの avoid 個は選ばない
 *   drawn       … 前に描いたことのあるお題の名前。againRate の割合で、この中から選ぶ（見比べを増やす）
 *   levelWeights … むずかしさごとの出やすさ
 */
export function pickTheme(themes, { recent = [], drawn = [], avoid = 10, againRate = 0.2, levelWeights = {} } = {}, rand = Math.random) {
  if (!themes.length) return null;
  // 直前に出したお題は外す。一覧が小さくて外しきれないときは、外す数を減らす
  let pool = themes;
  for (let k = Math.min(avoid, recent.length, themes.length - 1); k > 0; k--) {
    const skip = new Set(recent.slice(-k));
    const p = themes.filter((t) => !skip.has(t.name));
    if (p.length) {
      pool = p;
      break;
    }
  }
  const pickFrom = (list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  const again = pool.filter((t) => drawn.includes(t.name));
  if (again.length && rand() < againRate) return pickFrom(again);
  // むずかしさを、出やすさの重みで選んでから、その中で同じ確率で選ぶ
  const levels = [...new Set(pool.map((t) => t.level))];
  const w = levels.map((l) => Math.max(0, Number(levelWeights[l] ?? 1)));
  const sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) return pickFrom(pool);
  let r = rand() * sum;
  let level = levels[levels.length - 1];
  for (let i = 0; i < levels.length; i++) {
    r -= w[i];
    if (r < 0) {
      level = levels[i];
      break;
    }
  }
  return pickFrom(pool.filter((t) => t.level === level));
}
