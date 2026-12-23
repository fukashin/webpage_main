// 音: その場で作る（鐘・おみくじの箱・棒・紙・薪など）。ずっと鳴る波と焚き火だけは素材 waves.m4a・fire.m4a（環境音：VSQ plus+）。OBS のブラウザソースからも鳴る
// いきなり一度に鳴らさないように、音が止められている画面（まだ一度も押していないページ）では、その音は捨てる
const noise = (c) => (c._n ??= (() => { const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); let s = 1; for (let i = 0; i < d.length; i++) { s = (s * 48271) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; } return b; })());
const env = (c, t, a, d, v) => { const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); return g; };
const puff = (c, out, t, { type = "bandpass", f = 1000, q = 1, a = 0.002, d = 0.08, v = 0.3 }) => { const s = c.createBufferSource(), h = c.createBiquadFilter(), g = env(c, t, a, d, v); s.buffer = noise(c); h.type = type; h.frequency.value = f; h.Q.value = q; s.connect(h).connect(g).connect(out); s.start(t, (t * 7.13) % 1.5); s.stop(t + a + d + 0.05); };
const tone = (c, out, t, f, d, v, a = 0.004) => { const o = c.createOscillator(), g = env(c, t, a, d, v); o.frequency.value = f; o.connect(g).connect(out); o.start(t); o.stop(t + a + d + 0.05); };
export const SOUNDS = {
  /** 鐘: 近い高さの音を 2 つ重ねて、うなりを出す */
  bell(c, out, t) { for (const [r, v, d] of [[1, 0.28, 24], [1.0055, 0.18, 24], [1.98, 0.17, 16], [1.993, 0.11, 16], [2.71, 0.12, 9], [3.02, 0.07, 8], [4.12, 0.08, 5], [5.43, 0.05, 3], [7.2, 0.03, 1.6]]) tone(c, out, t, 126 * r, d, v, 0.006); puff(c, out, t, { type: "lowpass", f: 420, d: 0.16, v: 0.5 }); puff(c, out, t, { f: 1500, q: 0.8, d: 0.05, v: 0.25 }); },
  rattle(c, out, t) { for (let i = 0; i < 5; i++) puff(c, out, t + i * 0.017 + ((t * 91 + i * 37) % 1) * 0.012, { f: 1700 + ((i * 733 + t * 997) % 1500), q: 3, d: 0.04, v: 1.3 }); },
  stick(c, out, t) { tone(c, out, t, 1240, 0.07, 0.25, 0.001); tone(c, out, t, 2310, 0.04, 0.12, 0.001); puff(c, out, t, { f: 2600, q: 2, d: 0.03, v: 0.3 }); },
  paper(c, out, t) { for (let i = 0; i < 6; i++) puff(c, out, t + i * 0.055, { type: "highpass", f: 3200, d: 0.05, a: 0.01, v: 0.1 + 0.08 * ((i * 7) % 3) }); },
};
Object.assign(SOUNDS, {
  wood(c, out, t) { for (const [d, f] of [[0, 310], [0.07, 250], [0.16, 350]]) { tone(c, out, t + d, f, 0.07, 0.3, 0.002); puff(c, out, t + d, { f: f * 4, q: 1.2, d: 0.05, v: 0.35 }); } },
  /** 薪が火に入る: ごとん、ぼっ、ぱちぱち */
  flare(c, out, t) { tone(c, out, t, 165, 0.12, 0.4, 0.002); puff(c, out, t, { f: 700, q: 0.9, d: 0.08, v: 0.5 }); puff(c, out, t + 0.04, { type: "lowpass", f: 620, a: 0.12, d: 0.9, v: 0.55 }); for (let i = 0; i < 16; i++) puff(c, out, t + 0.12 + i * 0.07 + ((i * 0.37) % 1) * 0.06, { f: 2200 + ((i * 977) % 2600), q: 2, d: 0.018, a: 0.001, v: 0.5 * (1 - i / 18) }); },
  flare2(c, out, t) { puff(c, out, t, { type: "lowpass", f: 900, a: 0.05, d: 0.4, v: 0.4 }); },
  sizzle(c, out, t) { puff(c, out, t, { type: "highpass", f: 4200, a: 0.08, d: 0.5, v: 0.05 }); },
  star(c, out, t) { [1319, 1568, 2093, 2637].forEach((f, i) => tone(c, out, t + i * 0.07, f, 0.9, 0.07, 0.005)); },
});
/** 素材の音を、継ぎ目が分からないくり返しにする（おわりの 0.6 秒を、はじめに重ねる） */
export async function loadLoop(c, file) {
  const r = await fetch(new URL(`./${file}.m4a`, import.meta.url)); if (!r.ok) throw new Error(`${file}.m4a ${r.status}`);
  const a = await c.decodeAudioData(await r.arrayBuffer()), R = a.sampleRate, skip = Math.round(R * 0.06), X = Math.round(R * 0.6), N = a.length - skip * 2 - X, b = c.createBuffer(1, N, R), s = a.getChannelData(0), d = b.getChannelData(0); // 両はしは、圧縮のときの無音が入ることがあるので捨てる
  for (let i = 0; i < N; i++) d[i] = s[skip + i]; for (let i = 0; i < X; i++) { const k = (i / X) * Math.PI / 2; d[i] = s[skip + i] * Math.sin(k) + s[skip + N + i] * Math.cos(k); }
  return b;
}
export const LOOPS = { waves: 0.42, fire: 0.45 }; // 素材の名前と音の大きさ（素材は大きめなので下げる）
let playing = null; const files = {};
/** 素材をずっと鳴らす。素材が読めないときだけ、作った音 made で鳴らす。返す関数で止める */
function loop(c, out, file, made) {
  let end = () => {}, dead = false;
  (files[file] ??= loadLoop(c, file)).then((b) => { if (dead) return; const t = c.currentTime, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(LOOPS[file], t + 0.8); s.connect(g).connect(out); s.start(t); end = () => s.stop(); playing = file; }).catch((e) => { files[file] = null; if (!dead) end = made(c, out); console.warn(`${file}.m4a が読めないので、作った音で鳴らします`, e); });
  return () => { dead = true; playing = null; end(); };
}
/** 作った焚き火の音（低いごうごうと、ぱちぱち）。返す関数で止める */
export function crackle(c, out, t = c.currentTime) {
  const R = c.sampleRate, N = R * 11, b = (c._fire ??= (() => { const q = c.createBuffer(1, N, R), d = q.getChannelData(0); let s = 77; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647); for (let i = 0; i < 95; i++) { const at = Math.floor(r() * (N - R * 0.05)), v = Math.pow(r(), 3) * 0.85 + 0.05, len = R * (0.002 + r() * 0.009), f = 900 + r() * 3200; for (let k = 0; k < len * 5; k++) d[at + k] += v * Math.exp(-k / len) * (Math.sin((k / R) * f * 6.283) * 0.6 + (r() - 0.5) * 0.8); } return q; })());
  const p = c.createBufferSource(), pg = c.createGain(), s = c.createBufferSource(), h = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain(); p.buffer = b; p.loop = true; pg.gain.value = 0.55; p.connect(pg).connect(out); s.buffer = noise(c); s.loop = true; h.type = "lowpass"; h.frequency.value = 260; g.gain.value = 0.17; o.frequency.value = 0.31; og.gain.value = 0.05; o.connect(og).connect(g.gain); s.connect(h).connect(g).connect(out);
  for (const x of [p, s, o]) x.start(t); return () => [p, s, o].forEach((x) => x.stop());
}
const ALWAYS = { beach: (c, o) => loop(c, o, "waves", waves), camp: (c, o) => loop(c, o, "fire", crackle) }; // 場面ごとの、ずっと鳴る音
/** 作った波の音。返す関数で止める */
export function waves(c, out, t = c.currentTime) {
  const L = [[420, 0.1, 0.23, 0.16], [1400, 0.075, 0.035, 0.028]].map(([f, w, v, dv], i) => { const s = c.createBufferSource(), h = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain(); s.buffer = noise(c); s.loop = true; h.type = "lowpass"; h.frequency.value = f; g.gain.value = v; o.frequency.value = w + i * 0.02; og.gain.value = dv; o.connect(og).connect(g.gain); s.connect(h).connect(g).connect(out); s.start(t); o.start(t); return [s, o]; });
  return () => L.flat().forEach((x) => x.stop());
}
export const room = (c, out) => { const g = c.createGain(), cv = c.createConvolver(), wet = c.createGain(), b = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let s = 11 + k * 7; for (let i = 0; i < d.length; i++) { s = (s * 48271) % 2147483647; d[i] = ((s / 2147483647) * 2 - 1) * Math.exp((-i / c.sampleRate) * 2.4); } } cv.buffer = b; wet.gain.value = 0.22; g.connect(out); g.connect(cv).connect(wet).connect(out); return g; };

export function makeSound(vol = 0.7) {
  let c = null, out = null, stop = null, want = null, on1 = null; const log = [];
  const on = () => { if (!vol || typeof AudioContext === "undefined") return false; if (!c) { c = new AudioContext(); const g = c.createGain(); g.gain.value = vol; g.connect(c.destination); out = room(c, g); c.onstatechange = () => place(want); } return true; };
  const place = (name) => { want = name; if (!c) return; if (c.state !== "running") { c.resume().catch(() => {}); return; } // 動き出したら onstatechange がもう一度呼ぶ
    if (name === on1) return; stop?.(); stop = null; on1 = name; if (ALWAYS[name]) { const g = c.createGain(); g.gain.value = 0.5; g.connect(out); stop = ALWAYS[name](c, g); } };
  return {
    log, // 動画を作るときの、音のひかえ [時刻, 名前]
    start() { if (on() && c.state !== "running") c.resume().catch(() => {}); },
    place,
    get state() { return c?.state ?? "off"; }, get waves() { return !!stop; }, get file() { return playing; }, // 確かめ用
    play(name, t) { log.push([t, name]); if (log.length > 400) log.shift(); if (!c) return; if (c.state === "running") return SOUNDS[name](c, out, c.currentTime + 0.01); const at = performance.now(); c.resume().then(() => { if (performance.now() - at < 250) SOUNDS[name](c, out, c.currentTime + 0.01); }).catch(() => {}); },
  };
}
