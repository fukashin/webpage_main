// はじめての試合で、話すボタンだけを明るくして「スペースを押したまま話す」を 1 回やってもらう。命令が 1 つ通るまで、試合は止めておく（game.mjs の loop）
const SAY = "みんな攻撃";
export function makeLesson({ talk, onEnd = () => {} }) {
  const box = document.createElement("div"); box.id = "lesson"; box.hidden = true;
  box.innerHTML = `<div class="spot"></div><div class="tip" role="status"><b></b><p></p><button type="button">とばす</button></div>`; document.body.append(box);
  const spot = box.firstElementChild, tip = box.lastElementChild, head = tip.querySelector("b"), sub = tip.querySelector("p"), skip = tip.querySelector("button"); let on = false, timer = 0, voice = true, state = "", told = false; // told: マイクのわけなど、消してはいけない知らせを出したか
  const touch = matchMedia("(pointer: coarse)").matches, HOW = touch ? "光っているボタンを押したまま" : "<kbd>スペース</kbd> を押したまま";
  const put = (h, p) => { head.innerHTML = h; sub.textContent = p; };
  const ask = (p) => put(voice ? `${HOW}<br>「${SAY}」と話して、はなそう` : `下のらんに「${SAY}」と打って、Enter`, p);
  const MORE = () => (voice ? `${touch ? "" : "光っているボタンを、マウスで押したままでも話せます。"}マイクを使うか聞かれたら「許可」を押してください。` : "このブラウザーでは声を使えないので、文字で命令します（PC の Chrome か Edge なら、声で遊べます）。");
  function place() {
    const t = (voice ? talk : document.getElementById("say")).getBoundingClientRect(), g = 8; Object.assign(spot.style, { left: t.left - g + "px", top: t.top - g + "px", width: t.width + g * 2 + "px", height: t.height + g * 2 + "px" });
    const b = tip.getBoundingClientRect(), side = t.left - b.width - 34 > 8, x = side ? t.left - b.width - 34 : Math.max(8, Math.min(innerWidth - b.width - 8, t.left + t.width / 2 - b.width / 2)), y = side ? t.top + t.height / 2 - b.height / 2 : t.top - b.height - 30;
    tip.classList.toggle("side", side); tip.style.left = x + "px"; tip.style.top = Math.max(8, Math.min(innerHeight - b.height - 8, y)) + "px";
  }
  function hide() { clearTimeout(timer); on = false; box.hidden = true; }
  skip.onclick = () => { hide(); onEnd(); };
  return {
    get on() { return on; }, hide,
    start(canSpeak) { clearTimeout(timer); voice = canSpeak; on = true; state = ""; box.className = ""; box.hidden = false; skip.hidden = false; ask(MORE()); if (innerWidth <= 760) (voice ? talk : document.getElementById("say")).scrollIntoView({ block: "center" }); place(); },
    /** 毎コマ呼ぶ。open: いま押しているか */
    tick(open, shown) { if (!on) return; box.hidden = !shown; if (!shown) return; const s = open ? "open" : ""; if (s !== state) { state = s; if (open) told = false; if (open) put(`「${SAY}」と話して…`, "話し終わったら、はなしてください。"); else if (sub.textContent.startsWith("話し終わったら")) put("読み取っています…", " "); } place(); },
    /** 聞き取れなかった・読めなかった・マイクが使えない */
    said(why, weak = false) { if (!on || (weak && told)) return; told = !weak; ask(why); },
    pass() { if (!on) return; on = false; box.className = "done"; skip.hidden = true; put("できた！ 駒が動きだしたよ", "この調子で、どんどん話そう。「槍、D4」のように、行き先のマスも言えます。"); place(); timer = setTimeout(hide, 5000); onEnd(); },
  };
}
