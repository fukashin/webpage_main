// 歌詞の言葉が、歌のどこで歌われたかを当てる。聞き取りは時刻をくれないので、「言葉の拍の数」と「音の頭」を順にならべて合わせる
import { moras } from "./words.js?v=6d0d4f3a";
/** → words それぞれに t（歌の頭からの秒）をつけた物 */
export function placeWords(lyrics, words, m, segs) {
  if (!words.length) return []; const N = m.notes; if (!N.length) return words.map((w, i) => ({ ...w, t: (i + 0.5) * m.sec / words.length }));
  const mo = moras(lyrics, words, segs), lines = []; let s = 0;
  for (let i = 0; i <= lyrics.length; i++) if (i === lyrics.length || /[\s、。]/.test(lyrics[i])) { if (i > s) lines.push([s, i]); s = i + 1; }
  const sum = (a, b) => { let q = 0; for (let i = a; i < b; i++) q += mo[i]; return q; }, total = sum(0, lyrics.length) || 1;
  // 息つぎの数と、歌詞の区切りの数が同じなら、ひと息ずつ合わせる。ちがえば、息の切れ目ごとの音の数で、区切りを割りふる
  const inP = m.phrases.map((p) => N.filter((q) => q.t >= p.s - 0.06 && q.t < p.e)).filter((a) => a.length), same = inP.length > 1 && inP.length === lines.length;
  const at = (notes, f) => { const x = Math.min(notes.length - 1, f * notes.length), i = Math.floor(x); return notes[Math.min(notes.length - 1, x - i > 0.6 ? i + 1 : i)].t; };
  return words.map((w) => { if (same) { const l = lines.findIndex(([a, b]) => w.at >= a && w.at < b); if (l >= 0) return { ...w, t: at(inP[l], sum(lines[l][0], w.at) / (sum(...lines[l]) || 1)) }; } return { ...w, t: at(N, sum(0, w.at) / total) }; });
}
/** 歌詞ぜんぶの字に、歌われる秒をつける（字幕用） */
export function placeChars(lyrics, words, m, segs) { const mo = moras(lyrics, words, segs), tot = mo.reduce((a, b) => a + b, 0) || 1; let c = 0; const N = m.notes; return [...lyrics].map((_, i) => { const t = N.length ? N[Math.min(N.length - 1, Math.floor(c / tot * N.length))].t : i / lyrics.length * m.sec; c += mo[i]; return t; }); }
