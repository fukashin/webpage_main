// だるま（機械）の声: 「だるまさんがころんだ」を読み上げる。速さのパターンは song.mjs。言い終わりが、振り向くとき
import { SONGS } from "./song.js";
export const SONG = [..."だるまさんがころんだ"];
/** ctx(): 音の出口（ドットちゃんの声と同じ物）、at: 声の出る場所 */
export function makeRobo({ url, ctx, at, vol = 0.9 }) {
  let c = null, out = null, bufs = null, now = null; const on = () => { if (c || !(c = ctx())) return; out = c.createGain(); out.gain.value = vol; const p = new PannerNode(c, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 5, rolloffFactor: 0.5, positionX: at[0], positionY: at[1], positionZ: at[2] }); out.connect(p); p.connect(c.destination); };
  const hush = () => { if (now) { const { s, g } = now; g.gain.setTargetAtTime(0, c.currentTime, 0.01); s.stop(c.currentTime + 0.06); now = null; } };
  const api = { muted: false, n: 0, hush, get on() { return !!now; }, async warm() { on(); if (!c || bufs) return; bufs = {}; await Promise.all(Object.keys(SONGS).map(async (k) => { try { bufs[k] = await c.decodeAudioData(await (await fetch(`${url}${k}.mp3`)).arrayBuffer()); } catch {} })); },
    /** 毎コマ: 歌の進み（G）に、声を合わせる。止めていた所・遅れて読みこんだ所からも、続きを言う。low: ドットちゃんが話している間は、少し小さく */
    sync(G, live, low = false) { const want = live && !G.over && G.phase === "call" && G.pt >= 0; if (!want) { if (now && (!live || G.over)) hush(); return; } const id = `${G.tries}/${G.song}/${G.rate}`; if (now && now.id === id) { now.g.gain.setTargetAtTime(low ? 0.6 : 1, c.currentTime, 0.05); return; } if (now) hush(); const b = bufs?.[G.song], t = G.pt * G.rate; if (api.muted || !b || t > b.duration - 0.05 || api.last === id && t < 0.05) return;
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = G.rate; g.gain.value = low ? 0.6 : 1; s.connect(g).connect(out); s.start(0, t); api.n++; api.last = id; now = { s, g, id }; s.onended = () => { if (now?.s === s) now = null; }; },
    /** マイクに入った文が、この読み上げか */ mine: (t) => /^(だるま|ダルマ|達磨)さん(が|は|の)?(転|ころ|$)/.test(t.replace(/\s/g, "")) || /^(さんが)?(転んだ|ころんだ)[。！!]?$/.test(t.trim()) };
  return api;
}
