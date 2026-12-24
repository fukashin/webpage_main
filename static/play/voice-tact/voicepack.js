// サイト版の相棒の声: 先に作った短い音（voice/<性格>.mp3 に全部つなげた物と、場所の表 .json）を、文に合わせてつないで鳴らす。鍵も通信料もいらない
import { speakable } from "./personas.js?v=d6dbbd23";
/** 音の札: 記号と空白を取った文 */
export const clipKey = (t) => speakable(t).normalize("NFKC").replace(/[\s、。，．・！？!?…〜「」『』"'.,]/g, "");
/** key を、has(札) がある音だけで全部うめる（いちばん少ない数で）。うめられなければ null */
export function cover(key, has, max = 80) {
  const best = Array(key.length + 1).fill(null); best[0] = [];
  for (let i = 0; i < key.length; i++) if (best[i]) for (let j = Math.min(key.length, i + max); j > i; j--) if (has(key.slice(i, j)) && (!best[j] || best[j].length > best[i].length + 1)) best[j] = [...best[i], key.slice(i, j)];
  return best[key.length];
}
/** 文 → 鳴らす札のならび。知らない言葉（人が決めた合言葉など）の入った文は飛ばして、言える文だけ言う */
export function plan(text, has) {
  const all = cover(clipKey(text), has); if (all) return all;
  return String(text).split(/(?<=[。！？])/).flatMap((s) => (clipKey(s) ? cover(clipKey(s), has) ?? [] : []));
}
let ctx = null; const packs = new Map();
/** 1 人ぶんの声を読みこむ（1 回だけ） */
export function loadPack(id) {
  if (!packs.has(id)) packs.set(id, (async () => {
    const [j, b] = await Promise.all([fetch(`voice/${id}.json?v=d6dbbd23`), fetch(`voice/${id}.mp3?v=d6dbbd23`)]); if (!j.ok || !b.ok) throw new Error("声のファイルが読めません");
    const map = (await j.json()).clips, raw = await b.arrayBuffer(), done = new Map();
    const get = (k) => { if (!done.has(k)) done.set(k, (async () => { ctx ??= new AudioContext(); const a = await ctx.decodeAudioData(raw.slice(map[k][0], map[k][0] + map[k][1])); // 音の大きさをそろえる
      const d = a.getChannelData(0); let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]) > 0.01) { s += d[i] * d[i]; n++; } return { a, gain: Math.min(2.5, Math.max(0.5, 0.13 / Math.sqrt(s / Math.max(1, n)))) }; })()); return done.get(k); };
    return { plan: (t) => plan(t, (k) => Object.hasOwn(map, k)), get, size: Object.keys(map).length };
  })().catch((e) => { packs.delete(id); throw e; }));
  return packs.get(id);
}
/** 札を順に鳴らす。返り値: { stop(), end: 終わりの約束 } */
export async function playClips(pack, keys) {
  const L = await Promise.all(keys.map(pack.get)); if (ctx.state === "suspended") await ctx.resume();
  let t = ctx.currentTime + 0.02; const S = L.map(({ a, gain }) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = a; g.gain.value = gain; s.connect(g).connect(ctx.destination); s.start(t); t += a.duration + 0.03; return s; });
  return { stop: () => S.forEach((s) => { try { s.stop(); } catch {} }), end: new Promise((ok) => { S.at(-1).onended = ok; }) };
}
