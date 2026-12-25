// あなたの番: マイクの音を 20 ms ごとに見て、声の高さをその場で出す。声が出た所から時計を動かし、言い終わったら自分で止まる
import { Mic, audioCtx, takeFromArray } from "./audio.js?v=36205f6e";
import { SYN_SR, synthesize } from "./synth.js?v=36205f6e";
import { resample, yinPitch } from "./dsp.js?v=36205f6e";

// 試験用（?test=1）: window.memeTest.push("ref" | 合成のレシピ | Float32Array) を、マイクの代わりに実際の速さで流す
class FakeMic {
  constructor() { this.queue = []; window.memeTest = { push: (v) => this.queue.push(v) }; }
  get sr() { return SYN_SR; }
  async open() {}
  start(ref) {
    const v = this.queue.shift() ?? "ref";
    const src = v === "ref" ? resample(ref.x, ref.sr, SYN_SR) : Array.isArray(v) ? synthesize(v) : v;
    const x = (this.x = new Float32Array(src.length + SYN_SR * 9));
    for (let i = 0; i < x.length; i++) x[i] = (src[i - SYN_SR * 0.4] ?? 0) * 0.6 + (Math.random() * 2 - 1) * 0.001;
    const t0 = performance.now(); this.at = 0;
    this.timer = setInterval(() => { const to = Math.min(x.length, Math.floor(((performance.now() - t0) / 1000) * SYN_SR)); if (to > this.at) this.onChunk?.(x.slice(this.at, to)); this.at = to; }, 16);
  }
  stop() { clearInterval(this.timer); return takeFromArray(this.x.slice(0, this.at), SYN_SR); }
  close() { clearInterval(this.timer); }
}
class RealMic extends Mic { get sr() { return audioCtx().sampleRate; } }
export const mic = new URLSearchParams(location.search).get("test") === "1" ? new FakeMic() : new RealMic();

const rmsOf = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };

// まわりの音の大きさ（合図の音が入っても引っぱられないよう、小さいほうを取る）
export function listenFloor() {
  const v = [];
  mic.onChunk = (c) => v.push(rmsOf(c, 0, c.length));
  return () => { mic.onChunk = null; v.sort((a, b) => a - b); return v[Math.floor(v.length * 0.3)] ?? 0; };
}

// onFrame({ t: 声が出てからの秒（出るまでは null）, semi: 高さ（半音）か null, level })
// 返り値の promise は { take } か { silent: true }。stop() で早く終えられる
export function yourTurn(ref, floor, fmax, onFrame) {
  const sr = mic.sr, hop = Math.round(sr * 0.02), win = Math.ceil(sr * 0.066), len = ref.an.dur;
  const th = Math.max(0.006, floor * 3);
  let buf = new Float32Array(0), n = 0, on = 0, onset = null, lastLoud = 0, prev = null, done;
  const promise = new Promise((r) => (done = r));
  let over = false;
  const finish = (silent) => { if (over) return; over = true; mic.onChunk = null; const take = mic.stop(); done(silent ? { silent: true } : { take }); };
  mic.onChunk = (c) => {
    if (over) return;
    const b = new Float32Array(buf.length + c.length); b.set(buf); b.set(c, buf.length); buf = b;
    // 直前の win 分を残しながら、hop ずつ見る
    while (!over && buf.length >= win + hop) {
      const w = buf.subarray(0, win), level = rmsOf(w, win - hop, win), t = (n + win) / sr;
      buf = buf.slice(hop); n += hop;
      if (level > th) { on++; lastLoud = t; } else on = 0;
      if (onset == null && on >= 2) onset = t - 0.04;
      let semi = null;
      if (onset != null && level > th * 0.7) {
        const { f0, conf } = yinPitch(resample(w, sr), 2, { fmax });
        if (f0[1] > 0 && conf[1] > 0.6) {
          semi = 12 * Math.log2(f0[1] / 110);
          if (prev != null) { if (semi - prev > 9) semi -= 12; else if (semi - prev < -9) semi += 12; }
        }
      }
      prev = semi ?? prev;
      const e = onset == null ? null : t - onset;
      onFrame({ t: e == null ? null : Math.max(0, e - win / sr / 2), semi, level });   // 高さは、見ている幅の真ん中の時刻のもの
      if (e == null) { if (t > 6) finish(true); }
      else if (e > len * 1.7 + 1 || (e > len + 0.15 && t - lastLoud > 0.55)) finish(false);
    }
  };
  mic.start(ref);
  return { promise, stop: () => finish(onset == null) };
}
