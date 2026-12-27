// みんなの記録（今週 = きょうをふくむ直近7日）。count.civildot.dev の /v1/records（トップ）と /v1/scores・/v1/mine（作品ページ）を読んで出す。
// 記録が無いとき・読めないときは、トップの枠は出さない。あだ名は受け口が決まった言葉で作った物だけ。
(function () {
  if (!window.fetch) return;
  var API = document.currentScript.getAttribute('data-api');
  var KEY = 'civildot-player';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function show(b, v) {
    if (b.kind !== 'time') return v.toLocaleString('ja-JP') + b.unit;
    var t = Math.floor(v / 100), m = Math.floor(t / 600);
    return (m ? m + '分' : '') + Math.floor((t % 600) / 10) + '秒' + (t % 10);
  }
  function get(url, cache) { return fetch(url, { credentials: 'omit', cache: cache || 'default' }).then(function (r) { return r.ok ? r.json() : null; }); }
  function post(url, body) { return fetch(url, { method: 'POST', body: JSON.stringify(body), credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }); }
  function rows(b, top) {
    var ol = el('ol', 'rec-list');
    top.forEach(function (r) {
      var li = el('li', r.rank === 1 ? 'is-first' : '');
      li.appendChild(el('span', 'rec-rank mono', String(r.rank)));
      li.appendChild(el('span', 'rec-name', r.name));
      li.appendChild(el('b', 'rec-v mono', show(b, r.v)));
      ol.appendChild(li);
    });
    return ol;
  }

  // ---------- 遊ばれた回数の累計（トップの札と作品ページ。まだ0回の作品は出さない） ----------
  var sums = document.querySelectorAll('[data-total]');
  if (sums.length) get(API + '/v1/totals').then(function (d) {
    if (!d || !d.totals) return;
    sums.forEach(function (m) {
      var n = d.totals[m.getAttribute('data-total')];
      if (!n) return;
      m.textContent = '累計 ' + n.toLocaleString('ja-JP') + '回';
      m.hidden = false; m.parentNode.hidden = false;
    });
  }).catch(function () {});

  // ---------- トップ: 作品ごとに3位まで ----------
  var home = document.querySelector('[data-records]');
  if (home) {
    var names = JSON.parse(document.getElementById('records-games').textContent);
    get(home.dataset.records + '/v1/records').then(function (d) {
      if (!d || !d.games) return;
      var box = home.querySelector('[data-records-list]');
      d.games.forEach(function (x) {
        var w = names[x.g];
        if (!w || !x.top.length) return;
        var a = el('a', 'rec-card'); a.href = w.href + '#records';
        var h = el('span', 'rec-card-h');
        h.appendChild(el('b', '', w.title)); h.appendChild(el('small', '', x.board.label + '・' + x.total + '人'));
        a.appendChild(h); a.appendChild(rows(x.board, x.top));
        box.appendChild(a);
      });
      home.hidden = !box.children.length;
    }).catch(function () {});
  }

  // ---------- 作品ページ: 板ごとに10位までと、あなたの順位 ----------
  var page = document.querySelector('[data-scores]');
  if (!page) return;
  var api = page.dataset.scores, g = page.dataset.game, you = page.querySelector('[data-you]');
  function player() { try { var p = JSON.parse(localStorage.getItem(KEY)); return p && p.id && p.n ? p : null; } catch (e) { return null; } }
  var picked = {}; // まとめた枠で、見ている人が選んだ板
  function load(fresh) {
    var p = player();
    return Promise.all([get(api + '/v1/scores?g=' + g, fresh === true ? 'reload' : ''), p ? post(api + '/v1/mine', { g: g, id: p.id }).catch(function () { return null; }) : null]).then(function (r) {
      var d = r[0], me = r[1], box = page.querySelector('[data-boards]');
      if (!d) return;
      box.textContent = '';
      function mineOf(b) { return me && me.boards[b.id]; }
      function body(b) {
        var s = el('div');
        if (b.top.length) s.appendChild(rows(b, b.top)); else s.appendChild(el('p', 'rec-none', '今週の記録は、まだありません。'));
        var m = mineOf(b);
        if (m) s.appendChild(el('p', 'rec-me', 'あなたは ' + m.rank + '位（' + show(b, m.v) + '）'));
        return s;
      }
      function frame(title, side) { var s = el('div', 'rec-board'), h = el('h3', '', title); h.appendChild(side); s.appendChild(h); box.appendChild(s); return s; }
      var groups = {};
      d.boards.forEach(function (b) {
        if (b.group) { (groups[b.group] = groups[b.group] || []).push(b); return; }
        frame(b.label, el('small', 'mono', b.total ? b.total + '人' : '')).appendChild(body(b));
      });
      // 面ごとの板は1つの枠にまとめて、面を選ぶ。はじめは、自分の記録のある、いちばん先の面（無ければ、だれかの記録のある最初の面）
      Object.keys(groups).forEach(function (k) {
        var list = groups[k], sel = el('select', 'rec-pick'), own = list.filter(mineOf).pop();
        var now = list.filter(function (b) { return b.id === picked[k]; })[0] || own || list.filter(function (b) { return b.total; })[0] || list[0];
        sel.setAttribute('aria-label', k + 'を見る面');
        list.forEach(function (b) { var o = el('option', '', b.pick + (b.total ? '（' + b.total + '人）' : '')); o.value = b.id; o.selected = b === now; sel.appendChild(o); });
        var s = frame(k, sel), at = s.appendChild(body(now));
        sel.addEventListener('change', function () {
          picked[k] = sel.value;
          var next = body(list.filter(function (b) { return b.id === sel.value; })[0]);
          s.replaceChild(next, at); at = next;
        });
      });
      you.hidden = !(me && me.name);
      if (me && me.name) you.querySelector('[data-name]').textContent = me.name;
    });
  }
  function fail() { var n = page.querySelector('.rec-none'); if (n) n.textContent = 'いまは読めませんでした。'; }
  load().catch(fail);
  page.querySelector('[data-reroll]').addEventListener('click', function () {
    var p = player(); if (!p) return;
    p.n = [Math.floor(Math.random() * 40), Math.floor(Math.random() * 40), 10 + Math.floor(Math.random() * 90)];
    post(api + '/v1/name', { id: p.id, n: p.n }).then(function (d) {
      if (!d) return;
      try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
      return load(true);
    }).catch(function () {});
  });
  page.querySelector('[data-forget]').addEventListener('click', function () {
    var p = player();
    if (!p || !window.confirm('このブラウザの記録とあだ名を、全部のゲームから消します。つないだアプリやほかのブラウザの記録も、いっしょに消えます。元には戻せません。')) return;
    post(api + '/v1/forget', { id: p.id }).then(function (d) {
      if (!d) return;
      try { localStorage.removeItem(KEY); } catch (e) {}
      return load(true);
    }).catch(function () {});
  });
})();
