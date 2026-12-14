// このブラウザの中に残す物（localStorage の magire-v1）: 前の設定（人数・名前・ルール）と、遊んだ回数、最近出たお題の組。
// 人のことばや投票は残さない。

const KEY = "magire-v1";
export const blank = () => ({ v: 1, n: 4, names: [], laps: 0, talk: 60, mode: "type", genre: "all", plays: 0, seen: [] });

export function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "null");
    if (o && o.v === 1) return { ...blank(), ...o, names: Array.isArray(o.names) ? o.names.slice(0, 4).map(String) : [], seen: Array.isArray(o.seen) ? o.seen.slice(-80) : [] };
  } catch {}
  return blank();
}

export function save(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, seen: s.seen.slice(-80) }));
  } catch {}
}
