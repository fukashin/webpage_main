// WAV の書き出し・読み込み（16 bit PCM、モノラル）
export function encodeWav(x, sr) {
  const n = x.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return buf;
}

// node の試験用（ブラウザーでは decodeAudioData を使う）。PCM 16 bit / 32 bit float、何チャンネルでも
export function decodeWav(arrayBuffer) {
  const v = new DataView(arrayBuffer);
  let o = 12, fmt = null, data = null;
  while (o + 8 <= v.byteLength) {
    const id = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    const size = v.getUint32(o + 4, true);
    if (id === "fmt ") fmt = { tag: v.getUint16(o + 8, true), ch: v.getUint16(o + 10, true), sr: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    if (id === "data") data = { o: o + 8, size: Math.min(size, v.byteLength - o - 8) };
    o += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error("WAV を読めません");
  const bps = fmt.bits / 8, frames = Math.floor(data.size / (bps * fmt.ch));
  const x = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < fmt.ch; c++) {
      const p = data.o + (i * fmt.ch + c) * bps;
      s += fmt.bits === 16 ? v.getInt16(p, true) / 32768 : fmt.bits === 32 && fmt.tag === 3 ? v.getFloat32(p, true) : fmt.bits === 8 ? (v.getUint8(p) - 128) / 128 : v.getInt32(p, true) / 2147483648;
    }
    x[i] = s / fmt.ch;
  }
  return { x, sr: fmt.sr };
}
