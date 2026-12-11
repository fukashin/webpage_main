// 入口。ふつうは人が遊ぶ画面。?watch=1 のときだけ、見る用の画面。

import { fillFaces } from "./card.js";

const qs = new URLSearchParams(location.search);
fillFaces();

const base = new URL("./topics/", import.meta.url);
async function get(name) {
  const r = await fetch(new URL(name, base));
  if (!r.ok) throw new Error(`${name} が読めない（${r.status}）`);
  return r.json();
}
/** お題を 1 つ読む（押したときに読む。一度読んだ物は、おぼえておく）。 */
const cache = new Map();
function loadTopic(id) {
  if (!cache.has(id)) cache.set(id, get(id + ".json").catch((e) => (cache.delete(id), Promise.reject(e))));
  return cache.get(id);
}

if (qs.get("watch") === "1") {
  document.documentElement.classList.add("watch");
  const { startWatch } = await import("./watch.js");
  startWatch(qs);
} else {
  try {
    const index = await get("index.json"); // お題の一覧（題・ジャンル・物の数・ドットちゃんの表があるか）
    const { startGame } = await import("./game.js");
    startGame({ index, loadTopic, qs });
  } catch (e) {
    console.error(e);
    document.getElementById("topics").textContent = "お題が読みこめませんでした。ページを開き直してください。";
  }
}
