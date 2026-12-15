// 小さな効果音（WebAudio で、その場で作る。音のファイルは使わない）。
let ctx = null;
let on = true;
try {
  on = localStorage.getItem("rasuichi.sound") !== "off";
} catch {}

export const soundOn = () => on;
/** この開いている間だけ、音を消す（覚えない）。見る用の画面の &sound=0 で使う。 */
export function muteNow() {
  on = false;
}
export function setSound(v) {
  on = !!v;
  try {
    localStorage.setItem("rasuichi.sound", on ? "on" : "off");
  } catch {}
}

const NOTES = {
  play: [[660, 0.06]],
  draw: [[330, 0.07]],
  no: [[180, 0.09]],
  call: [[880, 0.07], [1175, 0.1]],
  last: [[988, 0.05], [1319, 0.05], [1568, 0.05], [1976, 0.14]], // だれかが 残り 1 枚に なった瞬間（短く、高く）
  skip: [[520, 0.06], [390, 0.1]],
  draw2: [[440, 0.06], [440, 0.06], [330, 0.12]],
  rev: [[392, 0.06], [523, 0.06], [659, 0.08]],
  again: [[784, 0.05], [988, 0.08]],
  color: [[523, 0.05], [659, 0.05], [784, 0.05], [1047, 0.08]],
  give: [[600, 0.05], [450, 0.08]],
  forgot: [[300, 0.08], [220, 0.16]],
  win: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.25]],
  lose: [[392, 0.12], [330, 0.12], [262, 0.25]],
};

export function sound(name) {
  if (!on || !NOTES[name]) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    let t = ctx.currentTime + 0.01;
    for (const [f, d] of NOTES[name]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "square";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + d + 0.02);
      t += d * 0.9;
    }
  } catch {}
}
