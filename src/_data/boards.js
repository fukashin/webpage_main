// 記録の板（受け口と同じ workers/count/src/boards.mjs を読む）。作品ページの「みんなの記録」を出すかどうかに使う。
// 置いてあるゲームが、まだ記録を送らない（civildotCount の score を呼んでいない）ときは、板があっても出さない
const fs = require("node:fs"), path = require("node:path");
function sends(dir) {
  if (!fs.existsSync(dir)) return false;
  return fs.readdirSync(dir, { withFileTypes: true }).some((e) => {
    if (e.isDirectory()) return e.name !== "vendor" && e.name !== "voice" && sends(path.join(dir, e.name));
    return /\.(js|html)$/.test(e.name) && /civildotCount\??\.score/.test(fs.readFileSync(path.join(dir, e.name), "utf8"));
  });
}
module.exports = async () => {
  const { BOARDS } = await import("../../workers/count/src/boards.mjs");
  return Object.fromEntries(Object.entries(BOARDS).filter(([slug]) => sends(path.join(__dirname, "../../static/play", slug))));
};
