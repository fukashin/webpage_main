// 声を文字にする（公開版）: ブラウザーの音声認識（Web Speech API）。お金はかからないが、声がブラウザーの会社（Google・Microsoft など）へ送られることがある
// 押している間だけ聞く。web/voice.mjs の makeHold と同じ考え方（このゲームは、あとで別のフォルダに分けるので、ここに持つ）
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const WHY = { "not-allowed": "マイクが許可されていません。アドレスの左の印から許可してください", "service-not-allowed": "マイクが許可されていません", "audio-capture": "マイクが見つかりません", network: "声を文字にするサービスにつながりません", aborted: "ほかのタブやアプリが音声認識を使っているかもしれません" };
/** pick(候補の文のならび) → 使う文 */
export function makeEar({ done, half, down, pick = (L) => L[0] }) {
  let cur = null;
  const textOf = (s) => [...s.fin.filter(Boolean), s.mid].join(" ").trim();
  function settle(s) { if (s.over) return; s.over = true; s.open = false; clearTimeout(s.timer); try { s.rec.abort(); } catch {} if (cur === s) cur = null; if (!s.dead || textOf(s)) done(textOf(s)); }
  function listen(s) {
    const r = (s.rec = new (SR())()), base = s.fin.length; Object.assign(r, { lang: "ja-JP", continuous: true, interimResults: true, maxAlternatives: 5 });
    r.onresult = (e) => { if (s.over) return; s.mid = ""; for (let i = 0; i < e.results.length; i++) { const x = e.results[i], L = Array.from({ length: x.length }, (_, k) => x[k].transcript.trim()).filter(Boolean); if (!L.length) continue; if (x.isFinal) s.fin[base + i] = pick(L); else s.mid += L[0]; } half(textOf(s)); if (!s.open && !s.mid) settle(s); };
    r.onerror = (e) => { if (e.error !== "no-speech" && s === cur && s.open) { s.dead = true; down(WHY[e.error] ?? e.error); } };
    r.onend = () => { if (s.over || s.rec !== r) return; if (s.open && !s.dead) setTimeout(() => { if (s.open && !s.over) listen(s); }, 60); else settle(s); }; // 押している間に切れたら、つづきを聞く
    try { r.start(); } catch { s.dead = true; down("音声認識を始められませんでした"); }
  }
  return {
    start() {}, // マイクは、はじめて押したときに開く
    press() { if (cur?.open) return; if (!SR()) return down("このブラウザーでは使えません。Chrome か Edge で開くか、文字で打ってください"); if (cur) settle(cur); cur = { fin: [], mid: "", open: true, over: false }; listen(cur); },
    release() { const s = cur; if (!s?.open) return; s.open = false; try { s.rec.stop(); } catch {} s.timer = setTimeout(() => settle(s), 900); }, // 言い終わりの知らせが来なければ、途中の文で決める
  };
}
export function earNote(show) { show(SR() ? "声は、ブラウザの音声認識で文字にします。押している間の声が、ブラウザの会社（Google・Microsoft など）へ送られることがあります。声を使わず、クリックと文字だけでも遊べます" : "このブラウザでは声が使えません。クリックと文字で遊べます。声で遊ぶときは、PC の Chrome か Edge で開いてください"); }
