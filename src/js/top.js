// トップページの動き: ショーケース（横に送る作品の展示）と、作品の索引（絞り込み・並べ替え・表示切替・画像の浮かび）
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- ショーケース ---------- */
  // 作品の並びを前後に1組ずつ複製して3組にし、真ん中の組を見せる。端の組で止まったら、
  // 同じ見た目の真ん中の組へ瞬時に戻す（どちらへ送っても途切れない）
  var sc = document.querySelector('.showcase');
  if (sc) {
    var track = sc.querySelector('.sc-track');
    var real = Array.prototype.slice.call(track.querySelectorAll('.sc-slide'));
    var n = real.length;
    var before = document.createDocumentFragment(), after = document.createDocumentFragment();
    real.forEach(function (s) {
      [before, after].forEach(function (frag) {
        var c = s.cloneNode(true);
        c.classList.remove('is-on');
        c.setAttribute('aria-hidden', 'true');
        c.querySelectorAll('a').forEach(function (l) { l.tabIndex = -1; });
        c.querySelectorAll('img').forEach(function (im) { im.loading = 'lazy'; });
        frag.appendChild(c);
      });
    });
    track.insertBefore(before, real[0]);
    track.appendChild(after);
    var slides = Array.prototype.slice.call(track.querySelectorAll('.sc-slide'));
    var bg = sc.querySelector('.sc-bg');
    var cur = sc.querySelector('.sc-cur');
    var bar = sc.querySelector('.sc-bar i');
    var active = -1;
    var INTERVAL = 7000;
    var timer = null, settle = null;
    var stopped = reduce; // 動きを減らす設定の人には自動で送らない
    var paused = false;

    function pad(k) { return (k < 10 ? '0' : '') + k; }
    function centerOf(s) { return s.offsetLeft + s.offsetWidth / 2 - track.clientWidth / 2; }

    function setActive(k) {
      if (k === active) return;
      active = k;
      slides.forEach(function (s, j) { s.classList.toggle('is-on', j === k); });
      real.forEach(function (s) { s.querySelector('.sc-btn').tabIndex = s === slides[k] ? 0 : -1; });
      cur.textContent = pad(k % n + 1);
      var img = slides[k].querySelector('img');
      bg.style.backgroundImage = 'url("' + (img.currentSrc || img.src) + '")';
    }

    function nearest() {
      var mid = track.scrollLeft;
      var best = 0, bestD = Infinity;
      slides.forEach(function (s, j) {
        var d = Math.abs(centerOf(s) - mid);
        if (d < bestD) { bestD = d; best = j; }
      });
      return best;
    }

    // 端の組にいたら、真ん中の組の同じ作品へ（見た目は変わらない）
    function normalize() {
      var k = nearest();
      if (k >= n && k < 2 * n) return;
      var m = k % n + n;
      track.style.scrollSnapType = 'none';
      track.scrollLeft += centerOf(slides[m]) - centerOf(slides[k]);
      track.style.scrollSnapType = '';
      active = -1;
      setActive(m);
    }

    function go(k, smooth) {
      track.scrollTo({ left: centerOf(slides[k]), behavior: smooth && !reduce ? 'smooth' : 'auto' });
      setActive(k);
      restartBar();
    }

    function restartBar() {
      if (!bar) return;
      bar.style.animation = 'none';
      void bar.offsetWidth;
      bar.style.animation = '';
      sc.classList.toggle('is-stopped', stopped);
    }

    function tick() {
      clearTimeout(timer);
      if (stopped) return;
      timer = setTimeout(function () {
        if (!paused && !document.hidden) go(active + 1, true);
        tick();
      }, INTERVAL);
    }

    // さわったら自動送りをやめる（読んでいる途中で勝手に動かさない）
    function userTook() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      restartBar();
    }

    sc.addEventListener('mouseenter', function () { paused = true; sc.classList.add('is-paused'); });
    sc.addEventListener('mouseleave', function () { paused = false; sc.classList.remove('is-paused'); });
    track.addEventListener('pointerdown', userTook);
    track.addEventListener('wheel', function (e) { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) userTook(); }, { passive: true });
    track.addEventListener('touchstart', userTook, { passive: true });

    var raf = 0;
    track.addEventListener('scroll', function () {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () { setActive(nearest()); });
      clearTimeout(settle);
      settle = setTimeout(normalize, 160);
    }, { passive: true });

    sc.querySelector('.sc-prev').addEventListener('click', function () { userTook(); go(active - 1, true); });
    sc.querySelector('.sc-next').addEventListener('click', function () { userTook(); go(active + 1, true); });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); userTook(); go(active + 1, true); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); userTook(); go(active - 1, true); }
    });
    // 脇の作品を押したら、その作品を真ん中へ（真ん中の作品はそのままリンクとして開く）
    track.addEventListener('click', function (e) {
      var media = e.target.closest('.sc-media');
      if (!media) return;
      var k = slides.indexOf(media.closest('.sc-slide'));
      if (k !== active) { e.preventDefault(); userTook(); go(k, true); }
    });

    window.addEventListener('resize', function () { go(active, false); });
    go(n, false);
    tick();
  }

  /* ---------- ランキングの期間の切りかえ（昨日・7日間・30日間） ---------- */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.rank-tab'));
  var rankDate = document.querySelector('[data-rank-date]');
  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      tabs.forEach(function (x) { var on = x === t; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); });
      document.querySelectorAll('[data-period-panel]').forEach(function (p) { p.hidden = p.dataset.periodPanel !== t.dataset.period; });
      if (rankDate) rankDate.textContent = t.dataset.date;
    });
  });

  /* ---------- 作品の索引 ---------- */
  var lists = Array.prototype.slice.call(document.querySelectorAll('.idx, [data-view-panel="cards"] .grid'));
  if (!lists.length) return;

  // 種類で絞り込む（一覧とカードの両方）。1つも残らない組は見出しごと隠す
  document.querySelectorAll('.filters button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.filters button').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      var f = b.dataset.f;
      lists.forEach(function (list) {
        var shown = 0;
        list.querySelectorAll('[data-k]').forEach(function (el) {
          el.hidden = !(f === 'all' || el.dataset.k.split(' ').indexOf(f) !== -1);
          if (!el.hidden) shown++;
        });
        list.hidden = !shown;
        var head = list.previousElementSibling;
        if (head && head.classList.contains('idx-group')) head.hidden = !shown;
      });
    });
  });

  // 表示のしかた（一覧 / カード）。選んだ方を覚えておく
  var viewBtns = document.querySelectorAll('[data-view]');
  function setView(v) {
    viewBtns.forEach(function (x) { x.classList.toggle('on', x.dataset.view === v); });
    document.querySelectorAll('[data-view-panel]').forEach(function (p) { p.hidden = p.dataset.viewPanel !== v; });
    try { localStorage.setItem('civildot.view', v); } catch (e) {}
  }
  viewBtns.forEach(function (b) { b.addEventListener('click', function () { setView(b.dataset.view); }); });
  try { if (localStorage.getItem('civildot.view') === 'cards') setView('cards'); } catch (e) {}

  // マウスで行に乗ると、その作品の画像がカーソルの近くに浮かぶ（指で触る端末では出さない）
  var preview = document.querySelector('.idx-preview');
  var panel = document.querySelector('[data-view-panel="list"]');
  if (preview && panel && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    var pimg = preview.querySelector('img');
    var x = 0, y = 0, px = 0, py = 0, on = false, loop = 0;
    var follow = function () {
      px += (x - px) * (reduce ? 1 : 0.18);
      py += (y - py) * (reduce ? 1 : 0.18);
      preview.style.transform = 'translate(' + px + 'px,' + py + 'px)';
      if (on) loop = requestAnimationFrame(follow);
    };
    panel.addEventListener('mousemove', function (e) { x = e.clientX + 24; y = e.clientY - 90; });
    panel.querySelectorAll('.idx-row').forEach(function (row) {
      row.addEventListener('mouseenter', function (e) {
        pimg.src = row.dataset.img;
        if (!on) { px = x = e.clientX + 24; py = y = e.clientY - 90; on = true; follow(); }
        preview.classList.add('is-on');
      });
      row.addEventListener('mouseleave', function () { preview.classList.remove('is-on'); });
    });
    panel.addEventListener('mouseleave', function () { on = false; cancelAnimationFrame(loop); preview.classList.remove('is-on'); });
  }
})();

// ---------- いま◯人（count.civildot.dev。0人のときと、読めないときは出さない） ----------
(function () {
  var sec = document.querySelector('[data-count-api]');
  var marks = document.querySelectorAll('[data-live]');
  if (!sec || !marks.length || !window.fetch) return;
  var api = sec.getAttribute('data-count-api');
  function load() {
    if (document.visibilityState !== 'visible') return;
    fetch(api + '/v1/live', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || !d.now) return;
      marks.forEach(function (m) {
        var n = d.now[m.getAttribute('data-live')] || 0;
        m.hidden = !(n > 0);
        m.textContent = 'いま' + n + '人';
      });
    }).catch(function () {});
  }
  load();
  setInterval(load, 60000);
})();
