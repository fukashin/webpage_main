// 入口。ふつうは、1 台をみんなで回して遊ぶ画面。?watch=1 のときだけ、見る用の画面（配信用）。
// ?seat=1 は、AI とつなぐ版のサーバー（server/）で、人が AI の子たちの席にまざって遊ぶ画面。

const qs = new URLSearchParams(location.search);

if (qs.get("watch") === "1") {
  document.documentElement.classList.add("watch");
  document.getElementById("watch").hidden = false;
  const { startWatch } = await import("./watch.js");
  startWatch(qs);
} else if (qs.get("seat") === "1") {
  const { startSeat } = await import("./seat.js");
  startSeat(qs);
} else {
  try {
    const r = await fetch(new URL("./topics/pairs.json", import.meta.url));
    if (!r.ok) throw new Error(`お題が読めない（${r.status}）`);
    const data = await r.json();
    const { startGame } = await import("./game.js");
    startGame(data, qs);
  } catch (e) {
    console.error(e);
    document.getElementById("countLead").textContent = "お題が読みこめませんでした。ページを開き直してください。";
  }
}
