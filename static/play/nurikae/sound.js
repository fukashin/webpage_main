// 音（ブラウザの中で作る。音のファイルは無い）。最初に画面を押すまでは鳴らない。

let ctx = null, on = true;

export function setOn(v) {
  on = !!v;
}
export const isOn = () => on;
function ac() {
  if (!on) return null;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}
function tone(freq, at, len, type = "triangle", vol = 0.12) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  const t = c.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}

export const sfx = {
  put: () => (tone(330, 0, 0.08, "square", 0.05), tone(523, 0.03, 0.12)),
  /** n 個返る音（少しずつ高く） */
  flips: (n) => {
    for (let i = 0; i < Math.min(n, 10); i++) tone(587 + i * 45, 0.14 + i * 0.11, 0.09, "triangle", 0.07);
  },
  big: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.05 + i * 0.07, 0.18, "square", 0.05)),
  ouch: () => (tone(330, 0, 0.16, "sawtooth", 0.06), tone(220, 0.14, 0.28, "sawtooth", 0.06)),
  pass: () => tone(247, 0, 0.22, "sine", 0.12),
  turn: () => tone(880, 0, 0.06, "sine", 0.06),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.32)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, i * 0.16, 0.3, "sine", 0.1)),
};
