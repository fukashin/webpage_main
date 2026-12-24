/* civildot count v1 — https://civildot.dev/
   遊ばれた回数（同じブラウザ・同じゲームは1日1回）と「いま◯人」を数える。
   送るのは作品名と、このタブだけの使い捨ての番号だけ。名前・IP・Cookie は扱わない。
   記録（スコア）が出たゲームでは、板の名前・値・ブラウザの番号（でたらめな16けた）・自動のあだ名の番号も送り、今週の順位を少しのあいだ出す。
   使い方: <script src="https://count.civildot.dev/v1/c.js" data-game="作品名" [data-auto="off"] defer></script>
           window.civildotCount.play() / .leave() / .score("板の名前", 整数)（何度呼んでもよい）
           順位を出したくないゲームは data-toast="off" */
(function () {
  var s = document.currentScript;
  if (!s || window.civildotCount) return;
  var noop = { play: function () {}, leave: function () {}, score: function () {} };
  var g = s.getAttribute("data-game") || "";
  // 自分の PC（localhost）や http、自動で動かしているブラウザ（テスト・検索の巡回）では数えない
  if (!/^[a-z0-9-]{1,40}$/.test(g) || location.protocol !== "https:" || navigator.webdriver || /bot|crawl|spider|headless/i.test(navigator.userAgent)) { window.civildotCount = noop; return; }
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

  // ---- 記録（スコア） ----
  var PLAYER = "civildot-player", GAP = 10000, wait = {}, timers = {}, sentAt = {}, place = {}, shownAt = 0;
  function hex() { var s = ""; for (var i = 0; i < 16; i++) s += Math.floor(Math.random() * 16).toString(16); return s; }
  function player() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(PLAYER)); } catch (e) {}
    if (p && /^[0-9a-f]{16}$/.test(p.id) && p.n && p.n.length === 3) return p;
    var r = function (k) { return Math.floor(Math.random() * k); };
    var id2 = hex();
    try { var a = new Uint8Array(8); crypto.getRandomValues(a); id2 = Array.prototype.map.call(a, function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); } catch (e) {}
    p = { id: id2, n: [r(40), r(40), 10 + r(90)] };
    try { localStorage.setItem(PLAYER, JSON.stringify(p)); } catch (e) {}
    return p;
  }
  function body(b, v) { var p = player(); return JSON.stringify({ g: g, b: b, v: v, id: p.id, n: p.n }); }
  function flush(b) {
    clearTimeout(timers[b]); timers[b] = 0;
    if (!(b in wait)) return;
    var v = wait[b]; delete wait[b]; sentAt[b] = Date.now();
    try {
      fetch(base + "/v1/score", { method: "POST", body: body(b, v), credentials: "omit" })
        .then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d && d.me) toast(b, d); }).catch(function () {});
    } catch (e) {}
  }
  // 続けて何度も呼ばれるゲームがあるので、同じ板は10秒に1回まで。最後の値を送る（よい方を残すのは受け口）
  function score(b, v) {
    if (typeof b !== "string" || typeof v !== "number" || !isFinite(v)) return;
    wait[b] = Math.round(v);
    if (timers[b]) return;
    var left = GAP - (Date.now() - (sentAt[b] || 0));
    if (left <= 0) flush(b); else timers[b] = setTimeout(function () { flush(b); }, left);
  }
  window.addEventListener("pagehide", function () {
    for (var b in wait) { clearTimeout(timers[b]); timers[b] = 0; try { navigator.sendBeacon(base + "/v1/score", body(b, wait[b])); } catch (e) {} }
    wait = {};
  });
  function show(d, v) {
    if (d.kind !== "time") return v.toLocaleString("ja-JP") + d.unit;
    var t = Math.floor(v / 100), m = Math.floor(t / 600);
    return (m ? m + "分" : "") + Math.floor((t % 600) / 10) + "秒" + (t % 10);
  }
  // 順位が上がったときだけ、画面の上に少しのあいだ出す（押せない。ゲームのじゃまをしない）
  function toast(b, d) {
    var up = !(b in place) || d.me.rank < place[b];
    place[b] = d.me.rank;
    if (!up || s.getAttribute("data-toast") === "off" || Date.now() - shownAt < 40000) return;
    shownAt = Date.now();
    var el = document.createElement("div"), one = d.first;
    var line = function (t, css) { var x = document.createElement("div"); x.textContent = t; x.style.cssText = css; el.appendChild(x); };
    el.setAttribute("role", "status");
    el.style.cssText = "all:initial;position:fixed;left:50%;top:max(12px,env(safe-area-inset-top));transform:translate(-50%,-24px);opacity:0;transition:opacity .3s,transform .3s;z-index:2147483647;pointer-events:none;box-sizing:border-box;width:max-content;max-width:calc(100vw - 24px);padding:9px 16px;background:rgba(17,18,20,.92);border:1px solid #ffc53d;border-radius:6px;font-family:system-ui,sans-serif;text-align:center;line-height:1.5";
    line("今週 " + d.me.rank + "位（" + d.me.total + "人中）", "color:#ffc53d;font-size:15px;font-weight:700");
    line(d.board.label + " " + show(d.board, d.me.v) + "・" + d.name, "color:#fff;font-size:12px");
    if (d.me.rank > 1 && one) line("1位 " + one.name + " " + show(d.board, one.v), "color:#b9b6ae;font-size:12px");
    (document.fullscreenElement || document.body).appendChild(el);
    setTimeout(function () { el.style.opacity = "1"; el.style.transform = "translate(-50%,0)"; }, 30);
    setTimeout(function () { el.style.opacity = "0"; }, 5000);
    setTimeout(function () { el.remove(); }, 5500);
  }

  window.civildotCount = { play: play, leave: leave, score: score };
  if (s.getAttribute("data-auto") !== "off") play();
})();
