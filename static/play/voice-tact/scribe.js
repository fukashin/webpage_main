// 声を文字にする（ElevenLabs Scribe v3 Live）。押している間の声だけを送る。形は voice.mjs の makeHold と同じ（press / release / cancel）
// 鍵はサーバーだけが持つ。ここへは、1 回だけ使える引きかえ券（token）が来る。うまくいかないときは、state で知らせて down() を呼ぶ（ブラウザーの音声認識にもどす）
import { KINDS } from "./rules.js?v=d6dbbd23";
const RATE = 16000, PRE = 0.35, TAIL = 0.15, PAUSE = 0.4; // PAUSE: 押している間でも、声がこの秒 止まったら、そこまでの文を決めてもらう（途中の文はゆれる。長く押すほど、ゆれも増える）
// PRE: 押す少し前からの声も送る（出だしが切れないように）。TAIL: はなしたあとの少し
export const TERMS = [...Object.values(KINDS).map((k) => k.name), "大砲", "前衛", "後衛", "みんな", "攻撃", "基地", "回りこめ", "よけろ", "下がれ", "待て", "やぐら", ...[..."ABCDEFGHIJK"].map((c) => c + "の")]; // 盤で使う言葉を先に教えると、早口でも通る（tools/sttbench.mjs で 31/40 → 40/40）
const WORK = `registerProcessor("pcm", class extends AudioWorkletProcessor { constructor() { super(); this.b = new Int16Array(800); this.n = 0; } process(I) { const x = I[0][0]; if (x) for (let i = 0; i < x.length; i++) { this.b[this.n++] = Math.max(-1, Math.min(1, x[i])) * 32767; if (this.n === 800) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; } });`; // 0.05 秒ずつ
const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };

export function makeScribe({ token, done, half = () => {}, ready = () => {}, state = () => {}, down = () => {}, used = () => {} }) {
  let ctx = null, stream = null, node = null, ws = null, opening = null, cur = null, alive = false, sent = 0, idle = 0, floor = 60; // floor: まわりの音の大きさ
  const ring = [];
  /** マイクを開く（試合の始めに 1 回。押すたびに開くと、出だしが切れる） */
  async function open() {
    if (stream) return; stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    ctx = new AudioContext({ sampleRate: RATE }); const u = URL.createObjectURL(new Blob([WORK], { type: "text/javascript" })); await ctx.audioWorklet.addModule(u); URL.revokeObjectURL(u);
    if (!stream) return; node = new AudioWorkletNode(ctx, "pcm"); node.port.onmessage = (e) => frame(e.data); ctx.createMediaStreamSource(stream).connect(node); if (ctx.state === "suspended") await ctx.resume();
  }
  /** 声が出ているか（まわりの音の 3 倍より大きいか） */
  function loud(f) { let e = 0; for (let i = 0; i < f.length; i += 2) e += f[i] * f[i]; const r = Math.sqrt((e * 2) / f.length); floor = r < floor ? floor * 0.8 + r * 0.2 : Math.min(500, floor * 1.004); return r > Math.max(220, floor * 3); }
  function frame(f) { const on = loud(f); if (cur?.open) { if (on) { cur.voice = true; cur.quiet = 0; } else if (cur.voice && (cur.quiet += f.length / RATE) >= PAUSE) { put(f, true); cur.pend++; cur.voice = false; cur.quiet = 0; return; } }
    if (cur && (cur.open || cur.tail > 0)) { if (!cur.open) cur.tail -= f.length / RATE; put(f); if (!cur.open && cur.tail <= 0) commit(); } else { ring.push(f); while (ring.length > (PRE * RATE) / 800) ring.shift(); } }
  /** 線がまだつながっていなければ、ためておく */
  function put(f, end = false) { cur.wait.push([f, end]); flush(); }
  function flush() { if (ws?.readyState !== 1 || !cur) return; for (const [f, end] of cur.wait.splice(0)) { sent += f.length / RATE; ws.send(JSON.stringify({ message_type: "input_audio_chunk", audio_base_64: b64(f), commit: end, sample_rate: RATE })); } }
  const textOf = (s) => [...s.fin, s.mid].filter(Boolean).join(" ");
  function commit() { const s = cur; if (!s || s.asked) return; s.asked = true; if (s.voice || s.mid || !(s.pend || s.fin.length)) { put(new Int16Array(1600), true); s.pend++; } if (!s.pend) return settle(s, textOf(s)); s.timer = setTimeout(() => settle(s, textOf(s)), 1500); }
  function got(s, t) { if (!s || s.over) return; s.pend = Math.max(0, s.pend - 1); if (t || s.mid) s.fin.push(t || s.mid); s.mid = ""; half(textOf(s), true); if (s.asked && !s.pend) settle(s, textOf(s)); } // 答えが来なければ、途中の文で決める
  function settle(s, t) { if (!s || s.over) return; s.over = true; clearTimeout(s.timer); if (cur === s) cur = null; if (sent) { used(sent); sent = 0; } done((t ?? "").trim(), s.meta); }
  function line() {
    if (ws?.readyState === 1) return Promise.resolve(); if (opening) return opening;
    return (opening = (async () => {
      const tk = await token(), q = new URLSearchParams({ model_id: "scribe_v3_live", language_code: "ja", audio_format: "pcm_16000", commit_strategy: "manual", token: tk }); for (const t of TERMS) q.append("keyterms", t);
      const w = new WebSocket("wss://api.elevenlabs.io/v1/speech-to-text/realtime?" + q);
      w.onmessage = (e) => { const m = JSON.parse(e.data), s = cur; if (m.message_type === "partial_transcript") { if (s && !s.over) { s.mid = m.text ?? ""; half(textOf(s)); } } else if (m.message_type === "committed_transcript") got(s, (m.text ?? "").trim()); else if (/insufficient|throttled/.test(m.message_type)) { if (s?.pend) got(s, ""); } else if (/error|exceeded|limited|exhausted|overflow|invalid/.test(m.message_type)) state(`声の読み取り: ${String(m.error ?? m.message_type).slice(0, 80)}`); };
      await new Promise((ok, ng) => { const t = setTimeout(() => ng(new Error("つながりません")), 5000); w.onopen = () => { clearTimeout(t); ok(); }; w.onclose = () => { clearTimeout(t); ng(new Error("つながりません")); }; });
      if (!alive) { w.onclose = null; w.close(); return; } ws = w; w.onclose = () => { if (ws === w) ws = null; const s = cur; if (s?.asked) settle(s, textOf(s)); else if (s && alive) line().catch(fail); }; flush();
    })().finally(() => { opening = null; }));
  }
  function fail(e) { const s = cur; close(); down(e.name === "NotAllowedError" ? "マイクが許可されていません" : e.name === "NotFoundError" ? "マイクが見つかりません" : e.message); if (s && !s.over) settle(s, textOf(s)); }
  function close() { alive = false; clearTimeout(idle); const w = ws; ws = null; if (w) { w.onclose = null; w.close(); } stream?.getTracks().forEach((t) => t.stop()); stream = null; node = null; ring.length = 0; ctx?.close().catch(() => {}); ctx = null; }
  return {
    get open() { return !!cur?.open; }, get on() { return alive; },
    /** 試合の始めに呼ぶ: マイクと線を用意しておく */
    start() { if (alive) return; alive = true; Promise.all([open(), line()]).catch(fail); },
    stop: close,
    press(meta = {}) { if (cur?.open) return false; this.start(); if (cur) settle(cur, textOf(cur)); cur = { meta, open: true, over: false, fin: [], mid: "", pend: 0, voice: false, quiet: 0, wait: [], tail: TAIL, asked: false }; for (const f of ring.splice(0)) put(f); line().then(() => ready(), fail); return true; },
    release() { const s = cur; if (!s?.open) return; s.open = false; setTimeout(() => { if (cur === s) commit(); }, TAIL * 1000 + 150); },
    cancel() { if (cur) { const s = cur; cur = null; s.over = true; clearTimeout(s.timer); if (sent) { used(sent); sent = 0; } const w = ws; ws = null; if (w) { w.onclose = null; w.close(); } } }, // 言いかけの声が次の文に混ざらないように、線ごと切る（次に押したとき、つなぎ直す）
  };
}
