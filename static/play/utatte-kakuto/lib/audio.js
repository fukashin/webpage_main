// 音の読みこみ・再生・マイク録音（すべてブラウザーの中。録音はどこにも送らない）
import { synthesize, SYN_SR } from "./synth.js?v=40598933";
import { resample, analyze } from "./dsp.js?v=40598933";
import { encodeWav } from "./wav.js?v=40598933";

let ctx = null;
export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function toBuffer(x, sr) {
  const c = audioCtx();
  const b = c.createBuffer(1, x.length, sr);
  b.copyToChannel(x, 0);
  return b;
}
function mono(buf) {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0).slice();
  const a = buf.getChannelData(0), b = buf.getChannelData(1), y = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) y[i] = (a[i] + b[i]) / 2;
  return y;
}

// お手本を読む: dir/<audio> があればそれ、無ければ karioto を合成する
export async function loadRef(item, dir) {
  if (item._ref) return item._ref;
  let x = null, sr = 0, source = "karioto", file = null;
  if (item.audio) {
    for (const f of [item.audio]) {
      try {
        const r = await fetch(`${dir}/${f}`, { cache: "no-store" });
        if (!r.ok) continue;
        const ab = await r.arrayBuffer();
        if (ab.byteLength < 100) continue;
        const buf = await audioCtx().decodeAudioData(ab);
        x = mono(buf); sr = buf.sampleRate; source = "file"; file = f;
        break;
      } catch { /* 次の拡張子 */ }
    }
  }
  if (!x) { x = synthesize(item.karioto ?? [{ tone: 440, dur: 0.5 }]); sr = SYN_SR; }
  x = trimEdges(x, sr);
  const ref = { x, sr, buffer: toBuffer(x, sr), source, file, dur: x.length / sr };
  ref.an = analyze(resample(x, sr));
  item._ref = ref;
  return ref;
}

// 再生用に前後の長い無音だけ落とす（採点は analyze の中で別に切り落とす）
function trimEdges(x, sr) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const th = peak * 0.02, pad = Math.round(sr * 0.08);
  let s = 0, e = x.length - 1;
  while (s < e && Math.abs(x[s]) < th) s++;
  while (e > s && Math.abs(x[e]) < th) e--;
  return x.slice(Math.max(0, s - pad), Math.min(x.length, e + pad));
}

// ---- 再生 ----
let playing = [];
export function stopAll() { for (const s of playing) try { s.stop(); } catch {} playing = []; }
export function play(buffer, { rate = 1, gain = 1, when = 0 } = {}) {
  const c = audioCtx();
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = buffer; src.playbackRate.value = rate; g.gain.value = gain;
  src.connect(g).connect(c.destination);
  src.start(c.currentTime + when);
  playing.push(src);
  return new Promise((res) => { src.onended = () => { playing = playing.filter((p) => p !== src); res(); }; });
}
// 合図の音（ぽん）
export function beep(freq = 880, dur = 0.12, vol = 0.25, when = 0) {
  const c = audioCtx();
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = freq; o.type = "sine";
  const t = c.currentTime + when;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}

// お手本 → ぽん → 自分、を 1 本につなげる（再生と保存に使う）
export function joinTakes(ref, user, sr = 44100) {
  const a = resample(ref.x, ref.sr, sr), b = resample(user.x, user.sr, sr);
  const gap = Math.round(sr * 0.55), y = new Float32Array(a.length + gap + b.length);
  y.set(a, 0);
  for (let i = 0; i < Math.round(sr * 0.1); i++) y[a.length + Math.round(sr * 0.2) + i] = Math.sin(2 * Math.PI * 1320 * i / sr) * 0.2 * (1 - i / (sr * 0.1));
  // 自分の声の大きさをお手本にそろえる
  let pa = 1e-6, pb = 1e-6;
  for (const v of a) pa = Math.max(pa, Math.abs(v));
  for (const v of b) pb = Math.max(pb, Math.abs(v));
  const k = Math.min(8, pa / pb);
  for (let i = 0; i < b.length; i++) y[a.length + gap + i] = b[i] * k;
  return { x: y, sr, buffer: toBuffer(y, sr) };
}
export function wavBlob(x, sr) { return new Blob([encodeWav(x, sr)], { type: "audio/wav" }); }
export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ---- マイク録音 ----
const WORKLET = `
class Grab extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
}
registerProcessor("koemane-grab", Grab);`;

let loaded = null;                 // 同じ部品を 2 回は入れられない
export class Mic {
  constructor(opt = {}) { this.opt = opt; this.stream = null; this.node = null; this.chunks = null; this.level = 0; this.onLevel = null; this.onChunk = null; }
  get ready() { return !!this.stream; }
  get name() { return this.stream?.getAudioTracks()[0]?.label ?? ""; }
  // name = 使いたいマイクの名前（無ければ、いつものマイク）。使っている間に外れたら onLost
  async open(name = "") {
    if (this.stream) return;
    const c = audioCtx();
    const grab = (id) => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false, channelCount: 1, ...this.opt, ...(id && { deviceId: { exact: id } }) } });
    let st = await grab();
    if (name && st.getAudioTracks()[0].label !== name) {
      const hit = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === "audioinput" && d.label === name);
      if (hit) { const other = await grab(hit.deviceId).catch(() => null); if (other) { st.getTracks().forEach((t) => t.stop()); st = other; } }
    }
    this.stream = st;
    for (const t of st.getTracks()) t.addEventListener("ended", () => { if (this.stream === st) { this.close(); this.onLost?.(); } });
    if (!loaded) loaded = c.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" })));
    await loaded;
    const src = this.src = c.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(c, "koemane-grab");
    const sink = c.createGain(); sink.gain.value = 0;      // 自分の声はスピーカーから出さない
    src.connect(this.node).connect(sink).connect(c.destination);
    this.node.port.onmessage = (e) => {
      const ch = e.data;
      let s = 0;
      for (let i = 0; i < ch.length; i++) s += ch[i] * ch[i];
      const rms = Math.sqrt(s / ch.length);
      this.level = Math.max(rms, this.level * 0.9);
      this.onLevel?.(this.level);
      if (this.chunks) this.chunks.push(ch);
      this.onChunk?.(ch);
    };
  }
  start() { this.chunks = []; this.t0 = performance.now(); }
  elapsed() { return this.chunks ? (performance.now() - this.t0) / 1000 : 0; }
  stop() {
    const ch = this.chunks ?? [];
    this.chunks = null;
    const n = ch.reduce((a, c) => a + c.length, 0), x = new Float32Array(n);
    let o = 0;
    for (const c of ch) { x.set(c, o); o += c.length; }
    const sr = audioCtx().sampleRate;
    return { x, sr, buffer: x.length ? toBuffer(x, sr) : null, dur: n / sr };
  }
  close() { this.src?.disconnect(); this.node?.disconnect(); if (this.node) this.node.port.onmessage = null; this.src = this.node = null; const s = this.stream; this.stream = null; s?.getTracks().forEach((t) => t.stop()); this.level = 0; }
}

// 試験用: 録音の代わりに音を差しこむ（?test が付いているときだけ使う）
export function takeFromArray(x, sr) { return { x, sr, buffer: toBuffer(x, sr), dur: x.length / sr }; }
