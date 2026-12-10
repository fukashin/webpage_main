// 音（BGM と効果音）。音のファイルは使わず、ブラウザの中で音を作って鳴らす（WebAudio）。
// 曲は、このゲームのために書いた短いくり返し（オルゴールのような音）。
// 設定（BGM あり・なし／効果音 あり・なし／BGM と効果音の、それぞれの大きさ）は、このブラウザの中だけに残す。
// ブラウザは、人が画面を押すまで音を出させないので、押したときに unlock() を呼ぶ。

const KEY = "zukan.sound";
const DEF = { bgm: true, se: true, bgmVol: 0.6, seVol: 0.7 };
const vol01 = (v, d) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);

/** 残しておいた設定を読む（無ければ、はじめの設定）。BGM と効果音の大きさは別々。 */
export function loadSound(store = globalThis.localStorage) {
  try {
    const s = JSON.parse(store?.getItem(KEY) || "{}");
    return {
      bgm: typeof s.bgm === "boolean" ? s.bgm : DEF.bgm,
      se: typeof s.se === "boolean" ? s.se : DEF.se,
      bgmVol: vol01(s.bgmVol, vol01(s.vol, DEF.bgmVol)), // 前の形（大きさが1つ: vol）も読む
      seVol: vol01(s.seVol, vol01(s.vol, DEF.seVol)),
    };
  } catch {
    return { ...DEF };
  }
}

let set = loadSound();
let ctx = null;
let master = null;
let bgmGain = null;
let seGain = null;
let timer = null;
let nextAt = 0;
let step = 0;
let loop = 0;

export const settings = () => ({ ...set });

/** 設定を変える（変えた物だけ渡す）。 */
export function setSound(patch) {
  set = { ...set, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(set));
  } catch {}
  apply();
}

function apply() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const curve = (v) => v * v; // 耳に合わせて、小さいほうを細かく
  bgmGain.gain.setTargetAtTime(set.bgm ? 0.33 * curve(set.bgmVol) : 0, t, 0.15);
  seGain.gain.setTargetAtTime(set.se ? 0.65 * curve(set.seVol) : 0, t, 0.02);
  if (set.bgm && set.bgmVol > 0) startBgm();
  else stopBgm();
}

/** 画面を押したときに呼ぶ。はじめての1回で音の準備をする。何回呼んでもよい。 */
export function unlock() {
  try {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.connect(ctx.destination);
      bgmGain = ctx.createGain();
      seGain = ctx.createGain();
      bgmGain.gain.value = 0;
      seGain.gain.value = 0;
      bgmGain.connect(master);
      seGain.connect(master);
      document.addEventListener("visibilitychange", () => {
        // ほかのタブを見ている間は、止めておく
        if (document.hidden) ctx.suspend();
        else ctx.resume();
      });
    }
    if (ctx.state === "suspended" && !document.hidden) ctx.resume();
    apply();
  } catch {}
}

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function tone(dest, freq, at, dur, { type = "sine", vol = 1, attack = 0.006, glide = 0 } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g);
  g.connect(dest);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/** 紙に線を引いたときの「さっ」（少しの雑音を、高い所だけ通す）。 */
function swish(at, dur = 0.09, vol = 0.5) {
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 3200;
  f.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f);
  f.connect(g);
  g.connect(seGain);
  src.start(at);
}

/** 効果音を鳴らす。名前: line（線を引いた）・undo（もどした）・peek（見本を見る）・done（できた）・hit（当たり）・miss（はずれ）・win（ドットちゃんに勝った）・page（次のお題）・tap（ボタン）。 */
export function se(name) {
  if (!ctx || !set.se || ctx.state !== "running") return;
  const t = ctx.currentTime + 0.01;
  const S = seGain;
  switch (name) {
    case "line":
      swish(t);
      tone(S, 1320, t, 0.06, { vol: 0.12 });
      break;
    case "undo":
      tone(S, 660, t, 0.12, { type: "triangle", vol: 0.35, glide: 440 });
      break;
    case "peek":
      [88, 91, 96].forEach((m, i) => tone(S, hz(m), t + i * 0.06, 0.35, { type: "triangle", vol: 0.25 }));
      break;
    case "done":
      tone(S, hz(76), t, 0.14, { type: "triangle", vol: 0.4 });
      tone(S, hz(81), t + 0.1, 0.2, { type: "triangle", vol: 0.4 });
      break;
    case "hit":
      [72, 76, 79, 84].forEach((m, i) => tone(S, hz(m), t + i * 0.09, 0.6, { type: "triangle", vol: 0.42 }));
      tone(S, hz(88), t + 0.36, 0.9, { vol: 0.2 });
      break;
    case "miss":
      tone(S, hz(67), t, 0.22, { type: "sine", vol: 0.45, glide: hz(64) });
      tone(S, hz(62), t + 0.2, 0.42, { type: "sine", vol: 0.45, glide: hz(57) });
      break;
    case "win":
      [79, 84, 88, 91].forEach((m, i) => tone(S, hz(m), t + i * 0.07, 0.5, { type: "square", vol: 0.08 }));
      break;
    case "page":
      tone(S, hz(84), t, 0.12, { type: "triangle", vol: 0.25 });
      tone(S, hz(79), t + 0.07, 0.16, { type: "triangle", vol: 0.25 });
      break;
    case "tap":
      tone(S, 880, t, 0.06, { type: "triangle", vol: 0.25 });
      break;
  }
}

// ---- BGM: 8分音符 32 個で1回り（ド・ラ・ファ・ソの和音の上を、ゆっくり歩くメロディ） ----
const STEP = 0.32; // 1つの音の長さ（秒）
const MELODY = [
  76, null, 79, null, 84, null, 79, 76,
  72, null, 76, null, 81, null, null, 79,
  77, null, 81, null, 84, null, 81, 77,
  74, null, 79, null, 83, 79, null, null,
];
const BASS = [48, 45, 41, 43]; // 和音ごとの低い音（ド・ラ・ファ・ソ）

function playStep(at, i) {
  const m = MELODY[i];
  // 2回目の回りは、音を少しまばらにして、変化をつける
  if (m != null && !(loop % 2 === 1 && i % 4 === 2)) tone(bgmGain, hz(m), at, 1.1, { type: "triangle", vol: 0.5 });
  if (loop % 2 === 1 && i % 8 === 6) tone(bgmGain, hz(88), at, 0.8, { vol: 0.18 });
  if (i % 4 === 0) tone(bgmGain, hz(BASS[Math.floor(i / 8)]), at, STEP * 3.6, { vol: 0.55, attack: 0.02 });
}

function tick() {
  if (!ctx) return;
  while (nextAt < ctx.currentTime + 0.5) {
    playStep(nextAt, step);
    nextAt += STEP;
    step = (step + 1) % MELODY.length;
    if (step === 0) loop++;
  }
}

function startBgm() {
  if (timer || !ctx) return;
  nextAt = ctx.currentTime + 0.15;
  step = 0;
  timer = setInterval(tick, 120);
  tick();
}

function stopBgm() {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
