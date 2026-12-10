// 音。ぜんぶブラウザの中で作る（外の音のファイルは使わない）。最初の操作（unlock）までは鳴らさない。
// BGM と効果音は、べつべつに「あり／なし」を選べる。
//   しょりしょり … こすっている間の音（ざらざらした音を、こもらせる。速くこするほど高く、皮がむけているほど大きい）
//   ポン         … 実が出た / コトン … 実が鉢に入った / チャイム … むき終わった・納品
//   チャリン     … コイン / ドレミソ … ピーラーを強くした
//   BGM          … 木琴のような音の、のんびりした曲（16 小節で 1 回り。後半の 8 小節はメロディを休む）

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// ---- BGM の楽譜（ヘ長調・テンポ 96。1 小節 = 8 分音符 8 つ） ----
const BPM = 96;
const EIGHTH = 60 / BPM / 2;
// 小節ごとの和音: [ベースの音, 和音の3音]
const CHORDS = [
  [41, [57, 60, 65]], // F
  [38, [57, 62, 65]], // Dm
  [34, [58, 62, 65]], // B♭
  [36, [55, 60, 64]], // C
  [34, [58, 62, 65]], // B♭
  [36, [55, 60, 64]], // C
  [33, [57, 60, 64]], // Am
  [38, [57, 62, 65]], // Dm
];
// メロディ（null = 休み）
const MELODY = [
  [72, null, 69, 72, 77, null, 76, 72],
  [74, null, 72, 69, 65, null, 69, null],
  [70, 74, 77, null, 74, null, 70, 72],
  [72, null, 67, null, 64, 67, 72, null],
  [74, null, 77, null, 74, 72, 70, null],
  [72, null, 76, null, 79, null, 76, 72],
  [76, null, 72, 69, 72, null, 76, null],
  [74, null, 77, 76, 74, null, 72, null],
];
const LOOP = 16 * 8; // 16 小節

export function createSound() {
  let ctx = null, master = null, seBus = null, bgmBus = null, peelGain = null, peelFilter = null, noise = null;
  let seOn = true, bgmOn = true, bgmTimer = 0, bgmNext = 0, bgmStep = 0;
  const SE_VOL = 0.9, BGM_VOL = 0.32;
  const make = () => {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
    seBus = ctx.createGain();
    seBus.gain.value = seOn ? SE_VOL : 0;
    seBus.connect(master);
    bgmBus = ctx.createGain();
    bgmBus.gain.value = 0;
    bgmBus.connect(master);
    // ざらざらした音のもと（2 秒ぶんを、くり返す）
    const len = ctx.sampleRate * 2;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b = b * 0.6 + w * 0.4;
      d[i] = b;
    }
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    peelFilter = ctx.createBiquadFilter();
    peelFilter.type = "bandpass";
    peelFilter.frequency.value = 2400;
    peelFilter.Q.value = 0.9;
    peelGain = ctx.createGain();
    peelGain.gain.value = 0;
    src.connect(peelFilter).connect(peelGain).connect(seBus);
    src.start();
    // 画面を裏に回したら、音を止める（もどったら、つづきから）
    document.addEventListener("visibilitychange", () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend().catch(() => {});
      else ctx.resume().catch(() => {});
    });
  };
  const live = () => ctx && ctx.state === "running";
  const tone = (type, f0, f1, dur, vol, delay = 0) => {
    if (!live() || !seOn) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(seBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  };

  // ---- BGM の楽器 ----
  /** 木琴のような音（すぐ消える、まるい音）。 */
  const mallet = (n, t, vol, dur = 0.7) => {
    const f = midi(n);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bgmBus);
    o.start(t);
    o.stop(t + dur + 0.05);
    // たたいた瞬間の、かたい音（4 倍の高さを、ほんの少し）
    const o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o2.type = "sine";
    o2.frequency.value = f * 4;
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(vol * 0.25, t + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o2.connect(g2).connect(bgmBus);
    o2.start(t);
    o2.stop(t + 0.12);
  };
  const bass = (n, t, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = midi(n + 12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + EIGHTH * 1.8);
    o.connect(g).connect(bgmBus);
    o.start(t);
    o.stop(t + EIGHTH * 2);
  };
  const shaker = (t, vol) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    f.type = "highpass";
    f.frequency.value = 6500;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    s.connect(f).connect(g).connect(bgmBus);
    s.start(t, Math.random() * 1.5, 0.06);
  };
  const kick = (t, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(bgmBus);
    o.start(t);
    o.stop(t + 0.2);
  };
  /** 8 分音符 1 つぶんを鳴らす。 */
  const playStep = (k, t) => {
    const bar = Math.floor(k / 8) % 8, e = k % 8, rest = k >= 64; // 後半の 8 小節はメロディを休む
    const [root, ch] = CHORDS[bar];
    if (e === 0 || e === 4) bass(root, t, 0.34);
    if (e === 3) bass(root + 12, t, 0.18);
    if (e === 2 || e === 6) ch.forEach((n, i) => mallet(n, t + i * 0.012, 0.07, 0.45));
    if (e === 0 || e === 4) kick(t, 0.22);
    shaker(t, e % 2 ? 0.05 : 0.025);
    const m = MELODY[bar][e];
    if (m != null) {
      if (!rest) mallet(m, t, 0.16);
      else if (e === 0) mallet(m + 12, t, 0.06, 1.0); // 休みの間は、小節の頭だけ高い音をそっと
    }
  };
  const bgmTick = () => {
    if (!live()) return;
    // 裏に回っていて大きく遅れたときは、まとめて鳴らさずに、いまから始め直す
    if (bgmNext < ctx.currentTime - 0.1) bgmNext = ctx.currentTime + 0.05;
    while (bgmNext < ctx.currentTime + 0.3) {
      playStep(bgmStep, bgmNext);
      bgmNext += EIGHTH;
      bgmStep = (bgmStep + 1) % LOOP;
    }
  };
  const bgmStart = () => {
    if (!ctx || !bgmOn || bgmTimer) return;
    bgmNext = ctx.currentTime + 0.15;
    bgmBus.gain.cancelScheduledValues(ctx.currentTime);
    bgmBus.gain.setTargetAtTime(BGM_VOL, ctx.currentTime, 0.4);
    bgmTimer = setInterval(bgmTick, 90);
    bgmTick();
  };
  const bgmStop = () => {
    if (!bgmTimer) return;
    clearInterval(bgmTimer);
    bgmTimer = 0;
    if (ctx) {
      bgmBus.gain.cancelScheduledValues(ctx.currentTime);
      bgmBus.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    }
  };

  return {
    /** 最初の操作で呼ぶ（ブラウザは、操作の前には音を鳴らさせてくれない）。BGM が「あり」なら、ここで流し始める。 */
    unlock() {
      make();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
      bgmStart();
    },
    get ready() { return live(); },
    /** 効果音の あり／なし */
    setSe(v) {
      seOn = !!v;
      if (seBus) seBus.gain.value = seOn ? SE_VOL : 0;
    },
    get se() { return seOn; },
    /** BGM の あり／なし（音を鳴らせる前に呼んでもよい。そのときは unlock で流れ始める） */
    setBgm(v) {
      bgmOn = !!v;
      if (bgmOn) bgmStart();
      else bgmStop();
    },
    get bgm() { return bgmOn; },
    /** こすっている音。level = 0（止まっている）〜 1（速くこすっている）、bite = 皮がむけている量 0〜1 */
    peel(level, bite) {
      if (!live()) return;
      const t = ctx.currentTime;
      peelGain.gain.setTargetAtTime(Math.min(1, level) * (0.05 + 0.09 * bite), t, 0.03);
      peelFilter.frequency.setTargetAtTime(1500 + 1600 * Math.min(1, level) + 900 * bite, t, 0.05);
    },
    snap() {
      tone("triangle", 1100, 120, 0.14, 0.5);
      tone("square", 240, 60, 0.09, 0.15, 0.01);
    },
    pop() { tone("sine", 420, 760, 0.1, 0.22); },
    thunk() { tone("sine", 170, 60, 0.22, 0.5); tone("triangle", 700, 300, 0.05, 0.1); },
    chime(record) {
      [659, 880, 1175].forEach((f, i) => tone("sine", f, f, 0.5, 0.2, i * 0.11));
      if (record) [1319, 1568, 2093].forEach((f, i) => tone("sine", f, f, 0.6, 0.18, 0.4 + i * 0.1));
    },
    tick() { tone("sine", 900, 700, 0.05, 0.08); },
    /** ボタンを押した音（トップ画面など） */
    click() { tone("triangle", 660, 990, 0.07, 0.14); },
    /** コインをもらった（n = 鳴らす数） */
    coin(n = 2) { for (let i = 0; i < n; i++) tone("square", 1320 + i * 220, 1760 + i * 220, 0.09, 0.07, i * 0.07); },
    /** ピーラーを強くした */
    levelup() { [523, 659, 784, 1047].forEach((f, i) => tone("triangle", f, f, 0.22, 0.2, i * 0.08)); },
  };
}
