// ファイルを直接開いた（file://）ときは動かないので、その場で正しい開き方を出す。module ではない普通の script として読む
if (location.protocol === "file:") {
  document.addEventListener("DOMContentLoaded", function () {
    var d = document.createElement("div");
    d.style.cssText = "max-width:680px;margin:40px auto;padding:28px;background:#fff;border:3px solid #d62e62;font:18px/1.9 sans-serif";
    d.innerHTML = '<b style="font-size:24px">ファイルを直接開くと動きません</b><br>dotchan-meme フォルダーの <b>遊ぶ.cmd</b> をダブルクリックしてから、<br><a href="http://127.0.0.1:8831/">http://127.0.0.1:8831/</a> を開いてください。';
    document.body.prepend(d);
  });
}
