// 試合をまたいでおぼえる物（この PC のブラウザーの中だけ。外へ出るのは、ひとりで勝った回数だけ: game.mjs の sendScore）
const KEY = "dotchan-duel.v1";
export function makeMemory() {
  let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch {}
  return { data, save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {} }, clear() { this.data = {}; try { localStorage.removeItem(KEY); } catch {} } };
}
