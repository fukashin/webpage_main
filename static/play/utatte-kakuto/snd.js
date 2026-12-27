// 曲と効果音を鳴らす。音の元は snd/（tools/sound.py が計算で作った物）。鳴らしてよいかどうかは uta.js が allow で決める
// （マイクで遊ぶとき、スピーカーから鳴らすとゲームの音をマイクが拾って勝手に動くため、イヤホンのときだけにする）
import { audioCtx } from "./lib/audio.js?v=43923195";

const KEY = "uta.snd.v1", DIR = new URL("./snd/", import.meta.url);
export const vol = { phones: false, bgm: 0.5, se: 0.8 };
try { const v = JSON.parse(localStorage.getItem(KEY)); for (const k in vol) if (typeof v?.[k] === typeof vol[k]) vol[k] = v[k]; } catch { /* 初めて */ }
export function setVol(k, v) { vol[k] = v; try { localStorage.setItem(KEY, JSON.stringify(vol)); } catch { /* 覚えられなくても鳴る */ } level(); }

let bus = null, info = null, on = false, want = null, cur = null, turn = 0;
const se = new Map(), songs = new Map();
const read = async (n) => audioCtx().decodeAudioData(await (await fetch(new URL(`${n}.mp3?v=43923195`, DIR))).arrayBuffer());
function level() { if (!bus) return; const t = audioCtx().currentTime; bus.bgm.gain.setTargetAtTime(on ? vol.bgm * 0.8 : 0, t, 0.08); bus.se.gain.setTargetAtTime(on ? vol.se : 0, t, 0.02); }
/** 画面を 1 回押したあとに呼ぶ（それより前は、ブラウザーが音を出させてくれない） */
export async function wake() {
  if (bus) return; const c = audioCtx(), end = c.createDynamicsCompressor(); end.threshold.value = -10; end.ratio.value = 4; end.release.value = 0.12; end.connect(c.destination);
  bus = { bgm: c.createGain(), se: c.createGain() }; bus.bgm.gain.value = bus.se.gain.value = 0; bus.bgm.connect(end); bus.se.connect(end); level();
  try { info = await (await fetch(new URL("snd.json?v=43923195", DIR))).json(); next(); await Promise.all(info.se.map(async (n) => se.set(n, await read(n)))); } catch (e) { console.warn("音を読めませんでした", e); }
}
export function allow(v) { if (v === on) return; on = v; level(); next(); }
/** 効果音を 1 つ。pan = 左 -1 〜 右 1 */
export function play(name, { gain = 1, rate = 1, pan = 0 } = {}) {
  window.sndLog?.push([performance.now(), name, on ? gain : 0, rate, pan]);
  const b = se.get(name); if (!on || !b) return;
  const c = audioCtx(), s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = pan; s.connect(g).connect(p).connect(bus.se); s.start();
}
/** 曲を替える。null で止める。同じ曲ならそのまま続く */
export function bgm(name) { if (name === want) return; want = name; window.sndLog?.push([performance.now(), `bgm:${name ?? ""}`, on ? 1 : 0, 1, 0]); next(); }
export function hurry(v) { const r = v ? 1.07 : 1; if (cur && cur.s.playbackRate.value !== r) cur.s.playbackRate.value = r; }
async function next() {
  if (!bus || !info) return; const name = on && info.bgm[want] ? want : null, me = ++turn; if (cur?.name === name || (!cur && !name)) return;
  if (cur) { const t = audioCtx().currentTime; cur.g.gain.setTargetAtTime(0, t, 0.12); cur.s.stop(t + 0.7); cur = null; }
  if (!name) return;
  if (!songs.has(name)) { try { const b = await read(`bgm-${name}`); songs.set(name, b); if (songs.size > 3) songs.delete([...songs.keys()].find((k) => k !== name)); } catch { return; } }
  if (me !== turn) return;                                 // 読んでいる間に、別の曲に替わった
  const c = audioCtx(), s = c.createBufferSource(), g = c.createGain(), [a, b] = info.bgm[name]; s.buffer = songs.get(name); s.loop = true; s.loopStart = a; s.loopEnd = b;
  g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(1, c.currentTime + 0.15); s.connect(g).connect(bus.bgm); s.start(0, a); cur = { name, s, g };
}
export const state = () => ({ on, want, now: cur?.name ?? null, loaded: se.size, ...vol });
