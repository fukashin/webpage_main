// このブラウザの中に残す物（localStorage）。名前は nurikae- で始める。
//   nurikae-save-v1 … 遊んだ回数・1 位の回数（人数ごと）・前に選んだ設定
//   nurikae-sound   … 音を出すか

const KEY = "nurikae-save-v1";
export const blankSave = () => ({ v: 1, played: 0, wins: 0, by: {}, set: { players: 4, seat: 1, level: "easy", peek: false } });

export function readSave(raw) {
  try {
    const o = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (o && o.v === 1 && typeof o.played === "number") return { ...blankSave(), ...o, set: { ...blankSave().set, ...(o.set || {}) } };
  } catch {}
  return blankSave();
}
export function loadSave() {
  try {
    return readSave(localStorage.getItem(KEY));
  } catch {
    return blankSave();
  }
}
export function writeSave(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}
/** 1 回遊んだ。rank は自分の順位、players は人数。 */
export function recordGame(s, players, rank, stones) {
  s.played++;
  const b = (s.by[players] ||= { played: 0, wins: 0, best: 0 });
  b.played++;
  b.best = Math.max(b.best, stones);
  if (rank === 1) (s.wins++, b.wins++);
  return s;
}
export const soundOn = () => {
  try {
    return localStorage.getItem("nurikae-sound") !== "0";
  } catch {
    return true;
  }
};
export const setSound = (v) => {
  try {
    localStorage.setItem("nurikae-sound", v ? "1" : "0");
  } catch {}
};
