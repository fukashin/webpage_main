// 声の大きさ（わざ「衝撃波」の強さ）。マイクの音の大きさだけを、この画面の中で測る。録音しない・どこにも送らない
// いつもの話し声とくらべて決めるので、マイクの大きさのちがいには左右されにくい
const MUL = [1.7, 2.8]; // いつもの声の何倍で、強さ 2・3 になるか
export const powerOf = (peak, usual) => (peak < usual * MUL[0] ? 1 : peak < usual * MUL[1] ? 2 : 3);
/** 大きさを測ってよいか: パソコンの Chrome・Edge だけ。スマホや Safari は、マイクを 2 か所で使うと、声の読み取りの方が止まることがある */
export const canMeasure = () => !!navigator.userAgentData && !navigator.userAgentData.mobile;
export function makeLevel({ show = () => {} } = {}) {
  let ctx = null, stream = null, an = null, buf = null, timer = 0, on = false, usual = 0.05, S = null;
  async function start() {
    if (on || !canMeasure()) return; on = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { autoGainControl: false, noiseSuppression: false, echoCancellation: true } }); } catch { on = false; return; } // 使えなくても遊べる（強さは、いつも 1）
    if (!on) return stop(); ctx = new AudioContext(); an = ctx.createAnalyser(); an.fftSize = 2048; buf = new Float32Array(2048); ctx.createMediaStreamSource(stream).connect(an);
    timer = setInterval(() => { if (!S?.open) return; an.getFloatTimeDomainData(buf); let e = 0; for (const v of buf) e += v * v; const r = Math.sqrt(e / buf.length); S.last.push(r); if (S.last.length > 5) S.last.shift(); const m = S.last.reduce((a, b) => a + b, 0) / S.last.length; if (S.last.length === 5) S.peak = Math.max(S.peak, m); if (r > 0.006) { S.sum += r; S.n++; } show(Math.min(1, m / (usual * MUL[1])), powerOf(S.peak, usual)); }, 50); // 0.25 秒のならし
  }
  function stop() { on = false; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; ctx?.close().catch(() => {}); ctx = null; S = null; }
  return {
    get on() { return on; }, start, stop,
    press() { S = { open: true, peak: 0, sum: 0, n: 0, last: [] }; },
    release() { if (!S) return; S.open = false; show(0, 1); if (S.n > 4 && powerOf(S.peak, usual) === 1) usual = Math.max(0.01, usual * 0.7 + (S.sum / S.n) * 0.3 * 1.3); }, // ふつうに話した文から、いつもの大きさをおぼえる
    /** いまの（終わったばかりの）文の強さ 1〜3。マイクで測れていなければ 0 */
    get power() { return on && an && S?.peak ? powerOf(S.peak, usual) : 0; },
  };
}
