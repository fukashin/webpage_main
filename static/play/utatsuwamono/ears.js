// 歌詞の聞き取り（ブラウザーの音声認識）。声が、ブラウザーを作った会社へ送られることがある。使うかどうかは、はじめに人が選ぶ
import { findWords } from "./core/words.js?v=6d0d4f3a";
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
export const canHear = () => !!SR();
/** この PC の中だけで聞き取れるか（言葉のデータが、もう入っているときだけ。ここではダウンロードしない） */
export async function localReady() { try { return (await SR()?.available?.({ langs: ["ja-JP"], processLocally: true })) === "available"; } catch { return false; } }
/** 聞き始める。stop() が、聞こえた文を返す */
export function listen({ local = false, track = null, live = () => {} } = {}) {
  const fin = []; let now = [], half = "", err = "", ended = null, over = false, rec; const isOver = new Promise((ok) => { ended = ok; });
  const text = () => [...fin, ...now, half].filter(Boolean).join(" ").trim(), best = (r) => { let b = "", s = -1; for (let k = 0; k < r.length; k++) { const t = r[k].transcript.trim(), n = findWords(t).length - k * 0.4; if (n > s) { s = n; b = t; } } return b; }; // 候補がいくつかあれば、属性の言葉が多い方を少しだけひいきする
  function go() {
    rec = new (SR())(); rec.lang = "ja-JP"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 3; if (local) try { rec.processLocally = true; } catch { /* 使えない版 */ }
    rec.onresult = (e) => { const F = [], H = []; for (const r of e.results) (r.isFinal ? F : H).push(r.isFinal ? best(r) : r[0].transcript.trim()); now = F.filter(Boolean); half = H.filter(Boolean).join(" "); live(text()); };
    rec.onerror = (e) => { if (!["no-speech", "aborted"].includes(e.error)) err = e.error; }; rec.onend = () => { if (over || err) ended(); else { fin.push(...now, ...(half ? [half] : [])); now = []; half = ""; try { go(); } catch { ended(); } } }; if (track?.readyState === "live") try { rec.start(track); return; } catch { /* 音を渡せない版は、いつものマイクで聞く */ } rec.start();
  }
  try { go(); } catch (e) { err = e.name; ended(); }
  return { stop: async (wait = 2500) => { over = true; try { rec.stop(); } catch { /* もう終わり */ } await Promise.race([isOver, new Promise((r) => setTimeout(r, wait))]); try { rec.abort(); } catch { /* 同じ */ } return { text: text(), err }; }, cancel: () => { over = true; try { rec.abort(); } catch { /* 同じ */ } } };
}
export const WHY = { "not-allowed": "音声認識が許可されていません。", network: "聞き取りのサービスにつながりませんでした。", "service-not-allowed": "このブラウザーでは音声認識が使えません。", "audio-capture": "聞き取りがマイクを使えませんでした。", "language-not-supported": "日本語の聞き取りが使えません。" };
