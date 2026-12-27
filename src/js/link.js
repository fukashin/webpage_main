// アプリ（デスクトップ版）の記録を、このブラウザの記録にまとめるページ（/link/）。約束は docs/アプリの記録.md
// 番号はアドレスの # の後ろで受け取る（サーバーへは送られない）。読んだらすぐ消す。開いただけでは、何もつながない
(function () {
  var code = decodeURIComponent(location.hash.slice(1));
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  var page = document.querySelector('.link-page'), KEY = 'civildot-player';
  // 手元で試すときは、手元の受け口（wrangler dev --port 8787）へ
  var API = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'http://127.0.0.1:8787' : page.dataset.api;
  var games = JSON.parse(document.getElementById('link-games').textContent);
  var form = page.querySelector('form'), ask = page.querySelector('[data-step="ask"]'), msg = page.querySelector('[data-msg]'), again = page.querySelector('[data-again]');
  var yes = ask.querySelector('[data-yes]'), no = ask.querySelector('[data-no]');

  // c.js の player() と同じ形。はじめての人の番号は、「はい」を押したときに残す
  var me = null;
  try { me = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!(me && /^[0-9a-f]{16}$/.test(me.id) && me.n && me.n.length === 3)) {
    var r = function (k) { return Math.floor(Math.random() * k); };
    me = { id: Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(8)), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''), n: [r(40), r(40), 10 + r(90)] };
  }
  function show(step, text, retry) {
    form.hidden = step !== 'code'; ask.hidden = step !== 'ask';
    msg.textContent = text || ''; msg.hidden = !text; again.hidden = !retry;
  }
  function post(path) {
    return fetch(API + path, { method: 'POST', body: JSON.stringify({ code: code, id: me.id, n: me.n }), credentials: 'omit' }).then(function (r) {
      if (r.ok) return r.json();
      throw new Error(r.status === 404 ? 'この番号は使えません。10分をすぎたか、もう使った番号です。アプリで「サイトとつなぐ」を押し直してください。'
        : r.status === 429 ? '少し続けて試しすぎました。1分ほど待ってから、もう一度どうぞ。' : 'いまはつなげませんでした。少し待ってから、もう一度どうぞ。');
    }, function () { throw new Error('いまはつなげませんでした。ネットのつながりを見てから、もう一度どうぞ。'); });
  }
  function fail(e) { show('', e.message, true); }
  function look() {
    show('', '番号を調べています…');
    post('/v1/link/look').then(function (d) {
      if (d.same) { show('', 'このアプリは、もうこのブラウザとまとまっています。このページは閉じてかまいません。'); return; }
      ask.querySelector('[data-game]').textContent = (games[d.game] || { title: d.game }).title;
      ask.querySelector('[data-app]').textContent = d.appName;
      ask.querySelectorAll('[data-me]').forEach(function (x) { x.textContent = d.myName; });
      yes.disabled = no.disabled = false;
      show('ask');
    }).catch(fail);
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); code = form.code.value; look(); });
  again.querySelector('button').addEventListener('click', function () { form.code.value = ''; show('code'); form.code.focus(); });
  no.addEventListener('click', function () { show('', 'まとめませんでした。何も変わっていません。このページは閉じてかまいません。'); });
  yes.addEventListener('click', function () {
    yes.disabled = no.disabled = true;
    try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) { fail(new Error('このブラウザには番号を残せないため、まとめられません。シークレットウィンドウでないか、確かめてください。')); return; }
    post('/v1/link/accept').then(function (d) { show('', 'まとめました。これからは「' + d.name + '」の記録になります。アプリにもどって、つづきをどうぞ。'); }).catch(fail);
  });
  // よそのサイトに埋めこんで「はい」を押させる手口を防ぐ
  if (window.top !== window.self) { show('', 'このページは、ほかのページの中では使えません。'); return; }
  // このページを開いたままのタブで、番号つきのアドレスを開いたとき（読み直しが起きない）
  window.addEventListener('hashchange', function () { if (location.hash.length > 1) location.reload(); });
  if (code) look(); else show('code');
})();
