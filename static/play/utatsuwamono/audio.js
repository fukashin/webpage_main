// 音の入り口（マイク）と出口（歌・効果音）。効果音はすべてこの中で合成。録音は、この画面のメモリーの中だけに置く
import { pickedMic, listMics } from "./lib/koe.js?v=6d0d4f3a";
const WORKLET = `class G extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}process(i){const c=i[0]&&i[0][0];if(!c)return true;this.b.set(c,this.n);this.n+=c.length;if(this.n>=1024){const x=this.b.slice(0);this.port.postMessage({x,t:currentFrame/sampleRate+c.length/sampleRate-1024/sampleRate},[x.buffer]);this.n=0}return true}}registerProcessor("uta-grab",G);`;
let ctx = null, ready = null, master = null;
export function audio() { if (!ctx) { ctx = new AudioContext({ latencyHint: "interactive" }); const c = ctx.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 4; master = ctx.createGain(); master.gain.value = 0.9; master.connect(c).connect(ctx.destination); } if (ctx.state !== "running") ctx.resume(); return ctx; }
/** 耳に届いている時刻（絵を音に合わせる） */
export function heard() { const s = ctx.getOutputTimestamp?.(); if (s?.performanceTime) { const t = s.contextTime + (performance.now() - s.performanceTime) / 1000; if (t <= ctx.currentTime + 0.05 && t > ctx.currentTime - 0.6) return t; } return ctx.currentTime - (ctx.outputLatency || 0); }

let mic = null;
export async function openMic(onLost) {
  audio(); closeMic(); const set = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("x", "NotSupportedError"); let st = await navigator.mediaDevices.getUserMedia({ audio: set });
  const want = pickedMic(), L = await listMics(), d = want && L.find((q) => q.label === want); if (d && st.getAudioTracks()[0].label !== want) { st.getTracks().forEach((t) => t.stop()); st = await navigator.mediaDevices.getUserMedia({ audio: { ...set, deviceId: { exact: d.deviceId } } }); }
  ready ??= ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }))); await ready;
  const src = ctx.createMediaStreamSource(st), node = new AudioWorkletNode(ctx, "uta-grab"), z = ctx.createGain(); z.gain.value = 0; src.connect(node).connect(z).connect(ctx.destination);
  mic = { st, src, node, to: null, name: st.getAudioTracks()[0].label }; node.port.onmessage = (e) => mic?.to?.(e.data); st.getTracks().forEach((t) => { t.onended = () => { closeMic(); onLost?.(); }; }); return mic.name;
}
export function closeMic() { if (!mic) return; const m = mic; mic = null; m.src.disconnect(); m.node.disconnect(); m.st.getTracks().forEach((t) => { t.onended = null; t.stop(); }); }
export const micOpen = () => !!mic;
export const micTrack = () => mic?.st.getAudioTracks()[0] ?? null;
/** t0 から sec 秒を録る。live(大きさ dB, 秒) がその場で届く。cancel() で止める */
export function record(t0, sec, live) {
  const sr = ctx.sampleRate, x = new Float32Array(Math.round(sec * sr)); let done, fail; const p = new Promise((ok, ng) => { done = ok; fail = ng; }); let last = performance.now();
  const watch = setInterval(() => { if (performance.now() - last > 2500 + Math.max(0, t0 - ctx.currentTime) * 1000 || !mic) end(new Error("lost")); }, 400), end = (e) => { clearInterval(watch); if (mic) mic.to = null; e ? fail(e) : done({ x, sr }); };
  mic.to = ({ x: c, t }) => { last = performance.now(); let o = Math.round((t - t0) * sr), e = 0; for (let i = 0; i < c.length; i++, o++) if (o >= 0 && o < x.length) { x[o] = c[i]; } for (const v of c) e += v * v; live?.(10 * Math.log10(e / c.length + 1e-10), t - t0); if (t + c.length / sr >= t0 + sec) end(); };
  p.cancel = () => end(new Error("cancel")); return p;
}
/** 歌の大きさをそろえた、流す用の音 */
export function songBuffer(take) {
  const { x, sr } = take, w = Math.round(sr * 0.05), e = []; for (let i = 0; i + w <= x.length; i += w) { let s = 0; for (let k = i; k < i + w; k++) s += x[k] * x[k]; e.push(s / w); }
  e.sort((a, b) => a - b); const loud = Math.sqrt(e[Math.floor(e.length * 0.85)] || 1e-9), g = Math.min(20, 0.2 / Math.max(loud, 1e-4)), b = audio().createBuffer(1, x.length, sr), y = b.getChannelData(0), F = Math.round(sr * 0.012); let p = 0, q = 0; const a = Math.exp(-2 * Math.PI * 80 / sr);
  for (let i = 0; i < x.length; i++) { const v = x[i] * g; q = a * (q + v - p); p = v; y[i] = Math.tanh(q * 1.1) * Math.min(1, i / F, (x.length - i) / F); } return b;
}
export function join(bufs) { const sr = bufs[0].sampleRate, n = bufs.map((b) => Math.round(b.duration * sr)), o = ctx.createBuffer(1, n.reduce((a, b) => a + b, 0), sr), y = o.getChannelData(0); let at = 0; bufs.forEach((b, i) => { const s = b.getChannelData(0); if (b.sampleRate === sr) y.set(s.subarray(0, n[i]), at); else for (let k = 0; k < n[i]; k++) y[at + k] = s[Math.floor(k * b.sampleRate / sr)] ?? 0; at += n[i]; }); return o; }
/** 鳴らす。止めるための物を返す */
export function play(buf, { at = 0, from = 0, dur, gain = 1, loop = false, onend } = {}) { const c = audio(), s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = loop; g.gain.value = gain; s.connect(g).connect(master); const t = Math.max(at, c.currentTime + 0.02); dur ? s.start(t, from, dur) : s.start(t, from); let off = false; s.onended = () => { if (!off) onend?.(); }; return { t, stop: (fade = 0.03) => { off = true; const n = c.currentTime; g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + fade); try { s.stop(n + fade + 0.02); } catch { /* もう止まっている */ } } }; }

let noise = null; const nz = () => { if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const y = noise.getChannelData(0); for (let i = 0; i < y.length; i++) y[i] = Math.random() * 2 - 1; } return noise; };
/** 効果音の置き場。戦いの音は、始まりに全部の時刻を予約する。stop() でまとめて消す */
export function sfxBus() {
  const c = audio(), out = c.createGain(); out.connect(master);
  const env = (t, a, d, v) => { const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(out); return g; };
  const tone = (t, f, f2, d, v, type = "sine", a = 0.003) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d); o.connect(env(t, a, d, v)); o.start(t); o.stop(t + d + 0.05); };
  const hiss = (t, f, q, d, v, type = "bandpass") => { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = nz(); b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(env(t, 0.002, d, v)); s.start(t, (t * 7.3) % 0.5, d + 0.1); };
  const S = {
    beat: (t) => { tone(t, 150, 52, 0.2, 0.5); hiss(t, 1800, 1, 0.03, 0.14); },
    crit: (t) => { tone(t, 190, 45, 0.34, 0.75); hiss(t, 2600, 0.7, 0.16, 0.34); tone(t, 660, 990, 0.12, 0.1, "triangle"); },
    chase: (t) => hiss(t, 4200, 2.5, 0.05, 0.22), foe: (t) => { tone(t, 95, 38, 0.28, 0.5, "triangle"); hiss(t, 500, 1, 0.12, 0.2); }, miss: (t) => hiss(t, 900, 3, 0.16, 0.12), trick: (t) => { tone(t, 420, 210, 0.35, 0.12, "triangle"); tone(t + 0.12, 380, 180, 0.35, 0.1, "triangle"); },
    guard: (t) => { tone(t, 520, 520, 0.3, 0.1, "triangle"); tone(t, 780, 780, 0.3, 0.07, "triangle"); }, stand: (t) => [0, 0.09, 0.18].forEach((d, i) => tone(t + d, [392, 523, 784][i], [392, 523, 784][i], 0.3, 0.16, "triangle")),
    wish: (t) => { [0, 0.06, 0.12, 0.18].forEach((d, i) => tone(t + d, 523 * [1, 1.25, 1.5, 2][i], 523 * [1, 1.25, 1.5, 2][i], 0.3, 0.12, "triangle")); S.crit(t + 0.2); }, fuse: (t) => { hiss(t, 1200, 0.5, 0.7, 0.3); tone(t, 60, 40, 0.7, 0.8); [1, 1.5, 2].forEach((r) => tone(t + 0.04, 330 * r, 330 * r, 0.6, 0.09, "sawtooth")); },
    word: (t, e) => { const f = { hi: 300, mizu: 700, mori: 390, kaze: 900, hikari: 1100, yoru: 250, koi: 830, meshi: 500, koe: 440 }[e] ?? 440; tone(t, f * 0.7, f * 1.5, 0.12, 0.13, "triangle"); tone(t, 130, 48, 0.24, 0.45); hiss(t + 0.02, f * 3, 1, 0.14, 0.2); },
    rhyme: (t) => { tone(t, 740, 740, 0.09, 0.14, "square"); tone(t + 0.08, 988, 988, 0.16, 0.14, "square"); tone(t + 0.08, 140, 55, 0.18, 0.4); }, charge: (t, e, d = 1) => { tone(t, 110, 440, d, 0.1, "sawtooth", d * 0.8); hiss(t + d * 0.5, 3000, 2, d * 0.5, 0.06); }, boom: (t) => { tone(t, 120, 30, 0.8, 0.95); hiss(t, 700, 0.5, 0.5, 0.4); tone(t, 880, 220, 0.25, 0.12, "sawtooth"); },
    finale: (t) => { S.fuse(t); [0, 0.1, 0.2, 0.3].forEach((d, i) => tone(t + d, 523 * [1, 1.25, 1.5, 2][i], 523 * [1, 1.25, 1.5, 2][i], 0.7, 0.13, "triangle")); S.boom(t + 0.3); },
    tick: (t) => tone(t, 880, 880, 0.06, 0.12, "triangle"), go: (t) => tone(t, 1320, 1320, 0.12, 0.14, "triangle"), pop: (t) => tone(t, 400, 800, 0.08, 0.12, "triangle"), up: (t) => [0, 0.05, 0.1].forEach((d, i) => tone(t + d, 440 * [1, 1.26, 1.5][i], 440 * [1, 1.26, 1.5][i], 0.15, 0.1, "triangle")),
    win: (t) => [[0, 523], [0.12, 659], [0.24, 784], [0.42, 1047]].forEach(([d, f]) => { tone(t + d, f, f, 0.35, 0.16, "triangle"); tone(t + d, f / 2, f / 2, 0.35, 0.1, "square"); }), lose: (t) => [[0, 392], [0.2, 349], [0.42, 262]].forEach(([d, f]) => tone(t + d, f, f * 0.98, 0.45, 0.16, "triangle")),
  };
  return { play: (n, t = c.currentTime, e, d) => S[n]?.(Math.max(t, c.currentTime), e, d), stop: () => { out.gain.value = 0; out.disconnect(); } };
}
export function toWav(buf) { const x = buf.getChannelData(0), b = new DataView(new ArrayBuffer(44 + x.length * 2)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); s(0, "RIFF"); b.setUint32(4, 36 + x.length * 2, true); s(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, buf.sampleRate, true); b.setUint32(28, buf.sampleRate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, x.length * 2, true); for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true); return new Blob([b], { type: "audio/wav" }); }
