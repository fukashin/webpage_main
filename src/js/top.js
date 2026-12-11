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

// ---------- ようこそ（入口）。押すか、しばらく待つと、斜めの帯が通って中へ ----------
(function () {
  var gate = document.querySelector('.gate');
  if (!gate || !document.documentElement.classList.contains('gate-on')) return;
  var WAIT = 5000; // ボタンのまわりの輪が一周したら、自動で中へ
  gate.style.setProperty('--gate-wait', WAIT / 1000 + 's');
  // 見出しを1文字ずつ跳ねさせる
  var c = 0;
  gate.querySelectorAll('[data-split]').forEach(function (el) {
    var t = el.textContent; el.textContent = '';
    el.setAttribute('aria-label', t);
    Array.prototype.forEach.call(t, function (ch) {
      var s = document.createElement('span');
      s.className = 'ch'; s.textContent = ch; s.setAttribute('aria-hidden', 'true');
      s.style.setProperty('--c', c++);
      el.appendChild(s);
    });
  });
  var go = gate.querySelector('.gate-go');
  var done = false, timer = setTimeout(enter, 2100 + WAIT);
  function enter() {
    if (done) return; done = true;
    clearTimeout(timer);
    try { localStorage.setItem('civildot.gate', String(Date.now())); } catch (e) {}
    gate.classList.add('is-leaving');
    setTimeout(function () { gate.classList.add('is-gone'); }, 380);
    setTimeout(function () {
      document.documentElement.classList.remove('gate-on');
      gate.remove();
      document.dispatchEvent(new Event('civildot:entered'));
    }, 900);
  }
  gate.addEventListener('click', enter);
  document.addEventListener('keydown', function k(e) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); enter(); document.removeEventListener('keydown', k); }
  });
  try { go.focus({ preventScroll: true }); } catch (e) {}
})();

// ---------- 生配信: 配信中かどうかは count.civildot.dev の /v1/onair に聞く。配信中だけ YouTube を音なしで流す ----------
(function () {
  var sec = document.querySelector('[data-count-api]');
  var off = document.querySelector('[data-onair-off]');
  if (!sec || !off || !window.fetch) return;
  var api = sec.getAttribute('data-count-api');
  var screen = off.parentNode;
  var badge = document.querySelector('[data-onair]');
  var label = document.querySelector('[data-onair-text]');
  var link = document.querySelector('[data-onair-link]');
  var next = document.querySelector('[data-onair-next]');
  var homeUrl = link ? link.href : '';
  var nextText = next ? next.textContent : '';
  var frame = null;
  var WD = ['日', '月', '火', '水', '木', '金', '土'];
  function when(iso) {
    // 日本時間で「12/14（日）21:00」
    var d = new Date(Date.parse(iso) + 9 * 3600e3);
    if (isNaN(d)) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '（' + WD[d.getUTCDay()] + '）' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }
  function show(d) {
    var live = d && d.live;
    if (live && (!frame || frame.getAttribute('data-video') !== live.video)) {
      if (!frame) {
        frame = document.createElement('iframe');
        frame.title = 'ドットちゃんの生配信';
        frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        frame.allowFullscreen = true;
        screen.insertBefore(frame, off);
      }
      frame.setAttribute('data-video', live.video);
      frame.src = 'https://www.youtube.com/embed/' + encodeURIComponent(live.video) + '?autoplay=1&mute=1&playsinline=1';
    } else if (!live && frame) {
      frame.remove();
      frame = null;
    }
    off.hidden = !!live;
    if (badge) badge.classList.toggle('is-on', !!live);
    if (label) label.textContent = live ? 'ON AIR' : 'OFF AIR';
    if (link) link.href = live ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(live.video) : homeUrl;
    if (next) next.textContent = live ? '配信中 — ' + live.title : (d && d.next ? when(d.next.start) + ' 〜 ' + d.next.title : nextText);
  }
  function load() {
    if (document.visibilityState !== 'visible') return;
    // ?m= は1分ごとに変わる。前に4時間取っておかれた答えをブラウザが使い回さないように
    fetch(api + '/v1/onair?m=' + Math.floor(Date.now() / 60000), { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d) show(d);
    }).catch(function () {});
  }
  load();
  setInterval(load, 60000);
  document.addEventListener('visibilitychange', load);
})();

// ---------- きょうのおすすめ: 開くたびに1つ選ぶ。「選び直す」で候補をくるくる回して止める ----------
(function () {
  var stage = document.querySelector('[data-pick]');
  var data = document.getElementById('pick-data');
  if (!stage || !data) return;
  var list; try { list = JSON.parse(data.textContent); } catch (e) { return; }
  if (!list.length) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var thumbs = Array.prototype.slice.call(document.querySelectorAll('.pick-thumb'));
  var reroll = stage.querySelector('.pick-reroll');
  var cur = 0, rolling = false;
  function q(k) { return stage.querySelectorAll('[data-p="' + k + '"]'); }
  function mark(k, cls) { thumbs.forEach(function (t, i) { t.classList.toggle(cls, i === k); }); }
  function show(k, anim) {
    var w = list[k]; cur = k;
    var apply = function () {
      q('image').forEach(function (im) { im.src = w.image; im.alt = w.title; im.style.objectPosition = w.imagePos || ''; });
      q('href').forEach(function (a) { a.href = w.href; });
      q('title').forEach(function (e) { e.textContent = w.title; });
      q('summary').forEach(function (e) { e.textContent = w.summary; });
      q('kindLabel').forEach(function (e) { e.textContent = w.kindLabel; e.className = e.classList.contains('kind') ? 'kind ' + w.kind : e.className; });
      q('year').forEach(function (e) { e.textContent = w.year; });
      q('author').forEach(function (e) { e.textContent = w.author ? ' · 作者 ' + w.author : ''; });
      q('play').forEach(function (a) {
        a.href = w.play || w.href;
        a.textContent = w.play ? '遊ぶ ▶' : 'くわしく見る →';
        if (w.play) { a.target = '_blank'; a.rel = 'noopener'; } else { a.removeAttribute('target'); a.removeAttribute('rel'); }
      });
      q('more').forEach(function (a) { a.href = w.href; a.hidden = !w.play; });
    };
    mark(k, 'on');
    if (!anim || reduce) { apply(); return; }
    stage.classList.remove('is-swap'); void stage.offsetWidth; stage.classList.add('is-swap');
    setTimeout(apply, 320); // 黄色の帯が画像をおおった瞬間に入れかえる
  }
  function rand(not) { var k; do { k = Math.floor(Math.random() * list.length); } while (list.length > 1 && k === not); return k; }
  function roll() {
    if (rolling) return;
    var target = rand(cur);
    if (reduce) { show(target, false); return; }
    rolling = true; reroll.classList.add('is-rolling');
    // 候補を順に光らせ、だんだん遅くして target で止める
    var steps = list.length * 2 + ((target - cur + list.length) % list.length);
    var i = 0, k = cur;
    (function tick() {
      k = (k + 1) % list.length; i++;
      mark(k, 'flash');
      if (i >= steps) {
        mark(-1, 'flash'); rolling = false; reroll.classList.remove('is-rolling');
        show(target, true); return;
      }
      setTimeout(tick, 40 + Math.pow(i / steps, 3) * 220);
    })();
  }
  reroll.addEventListener('click', roll);
  thumbs.forEach(function (t, i) { t.addEventListener('click', function () { if (!rolling && i !== cur) show(i, true); }); });
  show(rand(-1), false); // 開くたびにちがう作品
})();

// ---------- スクロールで入ってくる動き（JS が無いときは最初から見えている） ----------
(function () {
  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var groups = [
    ['.hub-head, .live, .now-head', 'rv'],
    ['.now-item', 'rv', 0.08],
    ['.sec-big', 'rv-skew'],
    ['.pick-stage, .pick-strip', 'rv'],
    ['.rank-head', 'rv'],
    ['.rank-item', 'rv', 0.12],
    ['.idx-head, .idx-group, .idx-more, .creator .sec-head, .creator-card, .contact-in', 'rv']
  ];
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' });
  var start = function () {
    groups.forEach(function (g) {
      document.querySelectorAll(g[0]).forEach(function (el, i) {
        el.classList.add(g[1]);
        if (g[2]) el.style.setProperty('--rv-d', (i * g[2]) + 's');
        io.observe(el);
      });
    });
  };
  // 入口が出ているときは、入ってから動かす
  if (document.documentElement.classList.contains('gate-on')) document.addEventListener('civildot:entered', start, { once: true });
  else start();
})();

// ---------- 後ろのプレイ映像: 2つの video を交互に使い、1本終わるごとに次の映像へ溶かして切りかえる ----------
(function () {
  var box = document.querySelector('.hub-video');
  if (!box) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.matchMedia('(min-width: 721px)').matches) return;
  if (navigator.connection && navigator.connection.saveData) return;
  var clips; try { clips = JSON.parse(box.getAttribute('data-clips')); } catch (e) { return; }
  var v = box.querySelectorAll('video'), k = 0, front = 0;
  function load(el, src) { el.src = src; el.load(); }
  function next() {
    var cur = v[front], nxt = v[1 - front];
    k = (k + 1) % clips.length;
    var p = nxt.play(); if (p && p.catch) p.catch(function () {});
    nxt.classList.add('on'); cur.classList.remove('on');
    front = 1 - front;
    setTimeout(function () { load(cur, clips[(k + 1) % clips.length]); }, 1300);
  }
  v.forEach(function (el) { el.addEventListener('ended', function () { if (el === v[front]) next(); }); });
  load(v[0], clips[0]); load(v[1], clips[1 % clips.length]);
  var p = v[0].play(); if (p && p.catch) p.catch(function () {});
  v[0].classList.add('on');
  // 見えていないときは止める
  document.addEventListener('visibilitychange', function () { var el = v[front]; if (document.hidden) el.pause(); else { var q = el.play(); if (q && q.catch) q.catch(function () {}); } });
})();

// ---------- ジャンルの列: はみ出したときだけ左右の矢印を出す ----------
(function () {
  document.querySelectorAll('.genre').forEach(function (g) {
    var track = g.querySelector('.genre-track'), arrows = g.querySelector('.genre-arrows');
    if (!track || !arrows) return;
    var btns = arrows.querySelectorAll('.genre-btn');
    function update() {
      var over = track.scrollWidth > track.clientWidth + 4;
      arrows.hidden = !over;
      btns[0].disabled = track.scrollLeft < 4;
      btns[1].disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 4;
    }
    btns.forEach(function (b) {
      b.addEventListener('click', function () { track.scrollBy({ left: +b.getAttribute('data-dir') * track.clientWidth * 0.8, behavior: 'smooth' }); });
    });
    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  });
})();

// ---------- 町のにぎわい（いま◯人・きょうの訪問者。count.civildot.dev。読めないとき・0人のときは出さない） ----------
(function () {
  var box = document.querySelector('[data-town]'), sec = document.querySelector('[data-count-api]');
  if (!box || !sec || !window.fetch) return;
  var api = sec.getAttribute('data-count-api');
  var nowEl = box.querySelector('[data-town-now]'), todayEl = box.querySelector('[data-town-today]');
  var totalBox = box.querySelector('[data-town-total-box]'), totalEl = box.querySelector('[data-town-total]');
  function load() {
    if (document.visibilityState !== 'visible') return;
    fetch(api + '/v1/visitors', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || typeof d.today !== 'number' || d.today < 1) return;
      nowEl.textContent = Math.max(1, d.now || 0); // 見ているあなたがいるので、いまは1人以上
      todayEl.textContent = d.today;
      if (totalEl && typeof d.total === 'number' && d.total >= d.today) { totalEl.textContent = d.total.toLocaleString('ja-JP'); totalBox.hidden = false; }
      box.hidden = false;
    }).catch(function () {});
  }
  load();
  setInterval(load, 60000);
})();
