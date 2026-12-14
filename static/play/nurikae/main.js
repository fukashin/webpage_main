// 入口。ふつうは人が CPU と遊ぶ画面。?watch=1 は見る用の画面（配信の枠）、?play=1 はサーバーの人の席。

const qs = new URLSearchParams(location.search);
if (qs.get("watch") === "1" || qs.get("play") === "1") {
  document.documentElement.classList.add("watch");
  document.getElementById("home").hidden = true;
  const { startWatch } = await import("./watch.js");
  startWatch(qs);
} else {
  const { startGame } = await import("./game.js");
  startGame(qs);
}
