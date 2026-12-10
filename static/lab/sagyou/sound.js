// 音。ぜんぶブラウザの中で作る（外の音のファイルは使わない）。最初の操作（unlock）までは鳴らさない。
//   しょりしょり … こすっている間の音（ざらざらした音を、こもらせる。速くこするほど高く、皮がむけているほど大きい）
//   ポン         … 実が出た / コトン … 実が鉢に入った / チャイム … むき終わった・納品
//   チャリン     … コイン / ドレミソ … ピーラーを強くした

export function createSound() {
  let ctx = null, master = null, peelGain = null, peelFilter = null, on = true;
  const make = () => {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = on ? 0.9 : 0;
    master.connect(ctx.destination);
    // ざらざらした音のもと（2 秒ぶんを、くり返す）
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = b * 0.6 + w * 0.4; d[i] = b; }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    peelFilter = ctx.createBiquadFilter();
    peelFilter.type = "bandpass"; peelFilter.frequency.value = 2400; peelFilter.Q.value = 0.9;
    peelGain = ctx.createGain();
    peelGain.gain.value = 0;
    src.connect(peelFilter).connect(peelGain).connect(master);
    src.start();
  };
  const tone = (type, f0, f1, dur, vol, delay = 0) => {
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  };
  return {
    /** 最初の操作で呼ぶ（ブラウザは、操作の前には音を鳴らさせてくれない）。 */
    unlock() {
      make();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    },
    get ready() { return !!ctx && ctx.state === "running"; },
    setOn(v) {
      on = !!v;
      if (master) master.gain.value = on ? 0.9 : 0;
    },
    get on() { return on; },
    /** こすっている音。level = 0（止まっている）〜 1（速くこすっている）、bite = 皮がむけている量 0〜1 */
    peel(level, bite) {
      if (!ctx || ctx.state !== "running") return;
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
    /** コインをもらった（n = 鳴らす数） */
    coin(n = 2) { for (let i = 0; i < n; i++) tone("square", 1320 + i * 220, 1760 + i * 220, 0.09, 0.07, i * 0.07); },
    /** ピーラーを強くした */
    levelup() { [523, 659, 784, 1047].forEach((f, i) => tone("triangle", f, f, 0.22, 0.2, i * 0.08)); },
  };
}
