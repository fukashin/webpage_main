// いっしょに遊ぶ相棒。手元と配信ではドットちゃん（?who=a などで替えられる）、サイトに置く一式ではサンプルの 3 人だけ（tools/site.mjs が、dot の行を外す）
// talk: 話し方（つないだ AI に伝える）。live: 自由な返事を、その場で声にするときの設定（この PC で AivisSpeech が動いているときだけ。server は、ドットちゃんの声をサーバーに作ってもらう。rate は低くする分）・pitch: 読み上げの声の高さ
// me: 自分の呼び方。せりふの「ボク」をこれに替える（声も、その言い方で作ってある）
const at = (p) => new URL(p, import.meta.url).href;
export const WHO = {
  a: { name: "朝顔", me: "わたし", note: "おだやか", talk: "おだやかで、おっとり。やさしく「〜だね」「〜かな」と話す", live: { speaker: 1325133120, speed: 1.02, rate: 1.08, tone: 0.85 }, pitch: 1.1, url: new URL("../vrm/a.vrm", import.meta.url).href, voice: at("../duo/voice/a/") },
  b: { name: "すみれ", me: "あたし", note: "明るい声", talk: "明るくて元気。友だちのように「〜だよ！」「〜じゃん」と話す", live: { speaker: 345585728, speed: 1.15 }, pitch: 1.4, url: new URL("../vrm/b.vrm", import.meta.url).href, voice: at("../duo/voice/b/") },
  c: { name: "蓮", me: "オレ", note: "少年の声", talk: "まっすぐな少年。「〜だな」「〜だぜ」と、短く話す", live: { speaker: 1431611904, speed: 1.18, rate: 0.8 }, pitch: 0.8, url: new URL("../vrm/c.vrm", import.meta.url).href, voice: at("../duo/voice/c/") },
};
export const KEYS = Object.keys(WHO), own = (w, t) => String(t).replaceAll("ボク", w.me);
const KEY = "koekake.who", has = (k) => Object.hasOwn(WHO, k ?? "");
/** 相棒を決める。ドットちゃんのいる版では、いつもドットちゃんから始める（おぼえるのは、サイトの版だけ） */
export function chara(q = new URLSearchParams(location.search)) { let k = q.get("who"); if (!has(k) && !WHO.dot) try { k = localStorage.getItem(KEY); } catch {} if (!has(k)) k = KEYS[0]; return { key: k, ...WHO[k] }; }
/** 画面の「ドットちゃん」を相棒の名前にして、設定の頭に選ぶ欄を足す。替えると、読みこみ直す */
export function charaBox(w, box) {
  const N = "相棒", W = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); if (w.name !== N) { for (let n; (n = W.nextNode()); ) if (n.data.includes(N) && n.parentNode.nodeName !== "SCRIPT") n.data = n.data.replaceAll(N, w.name); for (const e of document.querySelectorAll(`[aria-label*="${N}"]`)) e.setAttribute("aria-label", e.getAttribute("aria-label").replaceAll(N, w.name)); }
  const l = Object.assign(document.createElement("label"), { htmlFor: "who", textContent: "いっしょに遊ぶ相棒" }), s = Object.assign(document.createElement("select"), { id: "who" }); s.append(...KEYS.map((k) => new Option(WHO[k].name + (WHO[k].note ? `（${WHO[k].note}）` : ""), k, false, k === w.key))); box.before(l, s);
  s.onchange = () => { try { localStorage.setItem(KEY, s.value); } catch {} const u = new URL(location.href); u.searchParams.set("who", s.value); location.replace(u); };
}
