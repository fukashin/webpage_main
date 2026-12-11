// このブラウザの中に残す、自分の記録の決まり（計算だけ。localStorage には web/store.js が入れる）。
//
// 残すのは、お題ごとの「自分の番付」（packBoard の形）だけ。
// 記録の板は 1 つ（ウェブサイト！/docs/スコアとランキングの決まり.md）:
//   topics … つけた番付の数。最後まで並べたお題を、1 回ずつ数える
// 第 1 版にあった「当てた点の合計」は、やめた（点は運に近かった。2026-12-11 にユーザーが「一致度に変える」と決めた）。

export const blankSave = () => ({ v: 2, topics: {} });

/** そのお題の記録（無ければ、まっさらの形）。save は書きかえない。 */
export function topicRecord(save, id) {
  return save.topics[id] || { mine: null };
}

/** 番付を最後まで並べた。packed は packBoard の結果。 */
export function recordMine(save, id, packed) {
  if (!packed) return totals(save);
  (save.topics[id] ||= { mine: null }).mine = packed;
  return totals(save);
}

/** 板に出す数。 */
export function totals(save) {
  return { topics: Object.values(save.topics || {}).filter((s) => s && s.mine).length };
}

/** 読み出した物が、形に合っているか（合わなければ、まっさらから）。第 1 版の保存は、自分の番付だけ引きつぐ。 */
export function readSave(raw) {
  try {
    const o = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (o && o.topics && typeof o.topics === "object") {
      if (o.v === 2) return o;
      if (o.v === 1) {
        const out = blankSave();
        for (const [id, s] of Object.entries(o.topics)) if (s && s.mine) out.topics[id] = { mine: s.mine };
        return out;
      }
    }
  } catch {}
  return blankSave();
}
