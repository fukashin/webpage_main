// 音（ブラウザの中で作る。音のファイルは無い）。最初に画面を押すまでは鳴らない。

let ctx = null, on = true;

export function setOn(v) {
  on = !!v;
}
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
  pick: () => tone(660, 0, 0.07),
  place: () => (tone(392, 0, 0.09), tone(523, 0.05, 0.12)),
  back: () => tone(294, 0, 0.1),
  drum: () => tone(180, 0, 0.18, "sine", 0.16),
  hit: () => (tone(784, 0, 0.12), tone(1047, 0.1, 0.22)),
  near: () => tone(659, 0, 0.2),
  miss: () => tone(196, 0, 0.25, "sawtooth", 0.06),
  done: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3)),
};
