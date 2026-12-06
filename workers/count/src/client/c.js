/* civildot count v1 — https://civildot.dev/
   遊ばれた回数（同じブラウザ・同じゲームは1日1回）と「いま◯人」を数える。
   送るのは作品名と、このタブだけの使い捨ての番号だけ。名前・IP・Cookie は扱わない。
   使い方: <script src="https://count.civildot.dev/v1/c.js" data-game="作品名" [data-auto="off"] defer></script>
           window.civildotCount.play() / .leave()（何度呼んでもよい） */
(function () {
  var s = document.currentScript;
  if (!s || window.civildotCount) return;
  var noop = { play: function () {}, leave: function () {} };
  var g = s.getAttribute("data-game") || "";
  // 自分の PC（localhost）や http では数えない
  if (!/^[a-z0-9-]{1,40}$/.test(g) || location.protocol !== "https:") { window.civildotCount = noop; return; }
  var base = s.src.replace(/\/v1\/c\.js.*$/, "");

  var id = "";
  try {
    var a = new Uint8Array(8);
    crypto.getRandomValues(a);
    for (var i = 0; i < a.length; i++) id += ("0" + a[i].toString(16)).slice(-2);
  } catch (e) {
    id = (Math.random().toString(16).slice(2) + "0000000000000000").slice(0, 16);
  }

  var on = false, last = 0;
  function day() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); } // 日本時間の日付
  function send(path, beacon) {
    var body = JSON.stringify({ g: g, id: id });
    try {
      if (beacon && navigator.sendBeacon) { navigator.sendBeacon(base + path, body); return; }
      fetch(base + path, { method: "POST", body: body, keepalive: true, credentials: "omit", mode: "no-cors" }).catch(function () {});
    } catch (e) {}
  }
  function beat() {
    if (!on || document.visibilityState !== "visible") return;
    last = Date.now();
    send("/v1/beat");
  }
  function play() {
    on = true;
    var k = "civildot-count:" + g, d = day(), seen = null;
    try { seen = localStorage.getItem(k); } catch (e) {}
    if (seen === d) { beat(); return; }
    try { localStorage.setItem(k, d); } catch (e) {}
    last = Date.now();
    send("/v1/play");
  }
  function leave() {
    if (!on) return;
    on = false;
    send("/v1/leave");
  }

  setInterval(beat, 60000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && Date.now() - last > 30000) beat();
  });
  window.addEventListener("pagehide", function () { if (on) send("/v1/leave", true); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) beat(); });

  window.civildotCount = { play: play, leave: leave };
  if (s.getAttribute("data-auto") !== "off") play();
})();
