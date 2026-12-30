// アプリ（PWA）として入れる・アプリの窓の中で遊ぶ
//   [data-app-go] を押すと、入れられるブラウザーではインストールの画面を、ほかでは入れ方の案内を出す
//   アプリで開いているときは、入れるボタンを消し、別アドレスのゲームも同じ窓で開く（ふつうのブラウザーでは今までどおり別タブ）
(function () {
  var MODES = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];
  var inApp = navigator.standalone === true || MODES.some(function (m) { return matchMedia('(display-mode: ' + m + ')').matches; });
  // F11 の全画面も display-mode: fullscreen になるブラウザーがあるので、アプリと分かったタブは覚えておき、fullscreen だけのときは信じない
  try {
    if (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches) sessionStorage.setItem('civildot.app', '1');
    else if (matchMedia('(display-mode: fullscreen)').matches) inApp = sessionStorage.getItem('civildot.app') === '1';
  } catch (e) {}
  var gos = document.querySelectorAll('[data-app-go]');

  if (inApp) {
    document.documentElement.classList.add('in-app');
    var OURS = /(^|\.)(civildot\.dev|aitrpglorenest\.uk)$/;
    addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[target="_blank"]');
      if (a && OURS.test(a.hostname)) a.removeAttribute('target');
    }, true);
    return;
  }

  var ask = null, box = null;
  gos.forEach(function (b) { b.hidden = false; b.addEventListener('click', go); });
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ask = e; });
  addEventListener('appinstalled', function () { ask = null; gos.forEach(function (b) { b.hidden = true; }); if (box && box.open) box.close(); });

  function go() {
    if (!ask) return guide();
    var e = ask; ask = null; // 1つの合図で出せるのは1回だけ。断られたら、次に押したときは案内を出す
    e.prompt();
  }

  function guide() {
    var ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var android = /Android/.test(ua), edge = /Edg\//.test(ua), firefox = /Firefox\//.test(ua), chrome = /Chrome\//.test(ua);
    var steps = ios ? ['Safari でこのページを開く', '共有ボタン（四角から矢印が出ている印）を押す', '「ホーム画面に追加」を押す']
      : android ? (firefox ? ['Chrome でこのページを開く', '右上の「⋮」を押す', '「ホーム画面に追加」か「アプリをインストール」を押す'] : ['右上の「⋮」を押す', '「ホーム画面に追加」か「アプリをインストール」を押す'])
      : edge ? ['右上の「…」を押す', '「アプリ」→「このサイトをアプリとしてインストール」を押す']
      : chrome ? ['右上の「⋮」を押す', '「キャスト、保存、共有」→「ページをアプリとしてインストール」を押す']
      : ['PC の Chrome か Edge でこのページを開く', 'もう一度「アプリで遊ぶ」を押す'];
    if (!box) {
      box = document.createElement('dialog');
      box.className = 'app-guide';
      box.setAttribute('aria-labelledby', 'app-guide-h');
      box.innerHTML = '<h2 id="app-guide-h">アプリの入れ方</h2><p>専用の窓で、ゲームの町を開けます。無料で、いつでも消せます。</p><ol></ol><p class="app-guide-s"></p><button type="button" class="btn">とじる</button>';
      box.querySelector('button').addEventListener('click', function () { box.close(); });
      box.addEventListener('click', function (e) { if (e.target === box) box.close(); });
      document.body.appendChild(box);
    }
    var ol = box.querySelector('ol'); ol.textContent = '';
    steps.forEach(function (s) { var li = document.createElement('li'); li.textContent = s; ol.appendChild(li); });
    box.querySelector('.app-guide-s').textContent = (ios || android) ? 'ゲームによっては、スマホに対応していません。' : 'もう入っているときは、アドレス欄の右の印か、スタートメニューの「ドットピア」から開けます。';
    box.showModal();
  }
})();
