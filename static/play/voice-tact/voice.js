// 声を文字にする（ブラウザーの音声認識）と、声を出す（パソコンの読み上げ）。どちらもお金はかからない。
// 音声認識は、ブラウザーの会社（Google・Microsoft など）へ音声が送られることがある
import { speakable } from "./personas.js?v=ba472f39";
import { loadPack, playClips } from "./voicepack.js?v=ba472f39";
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !!SR();

/** on(文, 話し始めた時刻): ひと区切り、half(文): 話している途中、state(文): 知らせ、pick(候補の文のならび) → 使う文 */
// 「来やすい言葉の一覧」（phrases）は、Chrome のふつうの音声認識では受けつけられず、毎回止まって点滅をくり返したので使わない（2026-12-23）
export function makeEar({ on, half = () => {}, state = () => {}, skip = () => false, pick = (L) => L[0] }) {
  let rec = null, want = false, bad = 0, began = 0, last = "", quick = 0, t0 = 0;
  const why = { "no-speech": "", aborted: "ほかのタブやアプリが音声認識を使っているかもしれません", network: "声を文字にするサービスにつながりません", "language-not-supported": "日本語の音声認識が使えません" };
  function go() {
    const r = (rec = new (SR())());
    r.lang = "ja-JP"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 5;
    r.onstart = () => { t0 = performance.now(); };
    r.onresult = (e) => { bad = 0; quick = 0; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i], alts = Array.from({ length: x.length }, (_, k) => x[k].transcript.trim()).filter(Boolean), t = alts.length ? pick(alts) : ""; if (!t) continue; if (!began) began = performance.now(); if (skip(t, x.isFinal)) { if (x.isFinal) began = 0; continue; } if (x.isFinal) { on(t, began); began = 0; } else half(t); } };
    r.onerror = (e) => { last = e.error; if (["not-allowed", "service-not-allowed"].includes(e.error)) { want = false; state("マイクが許可されていません。アドレスの左の印から許可してください"); } else if (e.error === "audio-capture") { want = false; state("マイクが見つかりません（ほかのアプリが使っていないか、見てください）"); } else if (e.error === "network") bad++; };
    // 終わったら、新しく作り直して聞き直す。すぐ終わるのが続くときは、間をあけて、わけを知らせる（赤い丸の点滅が続かないように）
    r.onend = () => {
      if (rec !== r || !want) return;
      quick = performance.now() - t0 < 1500 ? quick + 1 : 0;
      if (quick === 3) state(`音声認識がすぐ止まります（${last || "わけ不明"}）。${why[last] ?? "マイクの許可・ほかのタブを見てください"}`);
      setTimeout(() => { if (rec === r && want) go(); }, quick >= 3 ? 3000 : Math.min(4000, 150 + bad * 700));
    };
    try { r.start(); } catch { state("音声認識を始められませんでした"); }
  }
  return {
    get on() { return want; },
    start() { if (want) return true; if (!SR()) { state("このブラウザーでは声が使えません。Chrome か Edge で開いてください"); return false; } want = true; quick = 0; go(); state("聞いています"); return true; },
    stop() { want = false; const r = rec; rec = null; try { r?.abort(); } catch {} state("マイクは止まっています"); },
  };
}

/**
 * 押して話す: press で聞き始め、release で言い終わり。区切りを人が決めるので、雑談や AI の声が混ざらない
 * done(文, meta): 言い終わった（何も聞こえなければ ""）、ready(): マイクが開いた、half(文): 途中、pick(候補): 使う文
 */
export function makeHold({ done, half = () => {}, ready = () => {}, state = () => {}, pick = (L) => L[0] }) {
  let cur = null;
  const why = { "not-allowed": "マイクが許可されていません。アドレスの左の印から許可してください", "service-not-allowed": "マイクが許可されていません", "audio-capture": "マイクが見つかりません", network: "声を文字にするサービスにつながりません", aborted: "ほかのタブやアプリが音声認識を使っているかもしれません" };
  function listen(s) {
    const r = (s.rec = new (SR())()), base = s.fin.length; Object.assign(r, { lang: "ja-JP", continuous: true, interimResults: true, maxAlternatives: 5 });
    r.onaudiostart = () => { if (s === cur && s.open) ready(); };
    r.onresult = (e) => { if (s.over) return; s.mid = ""; for (let i = 0; i < e.results.length; i++) { const x = e.results[i], alts = Array.from({ length: x.length }, (_, k) => x[k].transcript.trim()).filter(Boolean); if (!alts.length) continue; if (x.isFinal) s.fin[base + i] = pick(alts); else s.mid += alts[0]; } half(textOf(s)); if (!s.open && !s.mid) settle(s); };
    r.onerror = (e) => { if (e.error !== "no-speech" && s === cur && s.open) { state(why[e.error] ?? `音声認識: ${e.error}`); s.dead = true; } };
    r.onend = () => { if (s.over || s.rec !== r) return; if (s.open && !s.dead) setTimeout(() => { if (s.open && !s.over) listen(s); }, 60); else settle(s); }; // 押している間に切れたら、つづきを聞く
    try { r.start(); } catch { s.dead = true; state("音声認識を始められませんでした"); }
  }
  const textOf = (s) => [...s.fin.filter(Boolean), s.mid].join(" ").trim();
  function settle(s) { if (s.over) return; s.over = true; s.open = false; clearTimeout(s.timer); const t = textOf(s); try { s.rec.abort(); } catch {} if (cur === s) cur = null; done(t, s.meta); }
  return {
    get open() { return !!cur?.open; },
    press(meta = {}) { if (cur?.open) return false; if (!SR()) { state("このブラウザーでは声が使えません。Chrome か Edge で開いてください"); return false; } if (cur) settle(cur); /* 前の文が決まる前に次を押したら、そこまでで決める */ cur = { fin: [], mid: "", meta, open: true, over: false }; listen(cur); return true; },
    release() { const s = cur; if (!s?.open) return; s.open = false; try { s.rec.stop(); } catch {} s.timer = setTimeout(() => settle(s), 900); }, // 言い終わりの知らせが来なければ、途中の文で決める
    cancel() { if (cur) { cur.over = true; cur.open = false; clearTimeout(cur.timer); try { cur.rec.abort(); } catch {} cur = null; } },
  };
}

/** 声を出す。人ごとに高さ・大きさを変える。mine(文): 聞こえた文が、自分たちの出した声の回りこみか */
export function makeMouth({ muted = false, state = () => {} } = {}) {
  let cloud = null, audio = null, fails = 0; // cloud: { voice, speed, how } のとき、バディの声は ElevenLabs（サーバーの /api/tts）で出す。{ pack: 性格 } なら、先に作った音のファイル（サイト版）
  const syn = window.speechSynthesis, said = []; let tone = null, voices = []; // tone: パソコンの読み上げのときの、相棒の声の高さと速さ（性格ごと）
  const pick = () => { voices = syn?.getVoices().filter((v) => /^ja/i.test(v.lang)) ?? []; }; pick(); syn?.addEventListener?.("voiceschanged", pick);
  const VO = { buddy: { pitch: 1.15, rate: 1.2, volume: 1, n: 0 }, rh: { pitch: 0.9, rate: 1.15, volume: 0.35, n: 1 }, ra: { pitch: 1.2, rate: 1.2, volume: 0.35, n: 0 } };
  const norm = (s) => String(s).normalize("NFKC").replace(/[\s、。！？!?「」『』…]/g, "").replace(/([A-K])の(?=[0-9])/gi, "$1");
  // 自分で順番を持つ（ブラウザーの読み上げに積みっぱなしにしない）。
  // epoch: 場面が変わる（作戦会議 → 試合 → 結果 → 次の試合）たびに増やし、前の場面の声は捨てる。ttl: これより古くなった声は言わない
  /** パソコンの読み上げ（お金はかからない）。相手の声と、クラウドの声が使えないとき */
  const Q = []; let cur = null, epoch = 0, watch = 0;
  function pump() {
    if (cur || muted) return;
    const now = performance.now();
    while (Q.length && (Q[0].epoch !== epoch || now - Q[0].at > Q[0].ttl)) Q.shift();
    const it = Q.shift(); if (!it) return;
    if (it.who === "buddy" && cloud) return cloud.pack ? packed(it) : play(it);
    if (!syn) return;
    local(it);
  }
  async function play(it) {
    const my = (cur = { cloud: true, who: it.who }), v = cloud, end = () => { if (cur !== my) return; cur = null; audio = null; clearTimeout(watch); setTimeout(pump, 30); };
    watch = setTimeout(() => { audio?.pause(); end(); }, 9000 + it.text.length * 260);
    try {
      const r = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voice: v.voice, speed: v.speed, how: v.how, text: speakable(it.text) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? r.status);
      const url = URL.createObjectURL(await r.blob());
      if (cur !== my || performance.now() - it.at > it.ttl + 1500) { URL.revokeObjectURL(url); return end(); } // 待つ間に場面が変わった・古くなった
      const a = (audio = new Audio(url)); a.onended = () => { URL.revokeObjectURL(url); end(); }; a.onerror = end; await a.play(); fails = 0;
    } catch (e) {
      if (cur !== my) return; clearTimeout(watch); cur = null;
      if (e.name !== "NotAllowedError" && ++fails >= 2) { cloud = null; state(`声をパソコンの読み上げに切り替えます（${e.message}）`); }
      if (syn) local(it); else setTimeout(pump, 30);
    }
  }
  /** 先に作った音で言う。1 つも言えない文（人の合言葉の一覧など）は、パソコンの読み上げ */
  async function packed(it) {
    const my = (cur = { cloud: true, who: it.who, on: false }), end = () => { if (cur !== my) return; cur = null; clearTimeout(watch); setTimeout(pump, 30); };
    watch = setTimeout(end, 9000 + it.text.length * 260);
    try {
      const p = await loadPack(cloud.pack), keys = p.plan(it.text); if (cur !== my) return; if (performance.now() - it.at > it.ttl + 1500) return end();
      if (!keys.length) { clearTimeout(watch); cur = null; return syn ? local(it) : void setTimeout(pump, 30); }
      const h = await playClips(p, keys); if (cur !== my) return h.stop();
      my.on = true; my.stop = h.stop; await h.end; end();
    } catch (e) { if (cur !== my) return; clearTimeout(watch); cur = null; if (++fails >= 2) cloud = null; if (syn) local(it); else setTimeout(pump, 30); }
  }
  function local(it) {
    const o = it.who === "buddy" ? { ...VO.buddy, ...tone } : VO[it.who], u = new SpeechSynthesisUtterance(speakable(it.text));
    Object.assign(u, { lang: "ja-JP", pitch: o.pitch, rate: o.rate * it.speed, volume: o.volume }); const v = voices[o.n % Math.max(1, voices.length)]; if (v) u.voice = v;
    cur = u; u.who = it.who;
    const done = () => { if (cur !== u) return; cur = null; clearTimeout(watch); setTimeout(pump, 30); };
    watch = setTimeout(() => { syn.cancel(); done(); }, 2500 + it.text.length * 260); // 終わりの知らせが来ないブラウザーのため
    u.onend = done; u.onerror = done; syn.speak(u);
  }
  return {
    get muted() { return muted; }, set muted(v) { muted = v; if (v) this.hush(); },
    /** 場面の切りかえ: 言いかけの声も、待っている声も、全部止める */
    hush() { epoch++; Q.length = 0; cur?.stop?.(); cur = null; clearTimeout(watch); syn?.cancel(); audio?.pause(); audio = null; },
    /** 先に作っておく（1 つずつ。サーバーにしまわれる） */
    async warm(L) { const v = cloud; if (v?.pack) return void loadPack(v.pack).catch(() => {}); for (const t of new Set(L)) { if (!v || cloud !== v) return; try { const r = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voice: v.voice, speed: v.speed, how: v.how, text: speakable(t) }) }); if (!r.ok) return; await r.blob(); } catch { return; } } },
    /** バディの声を決める（null ならパソコンの読み上げ） */
    use(c, t = null) { cloud = c; tone = t; fails = 0; },
    /** いま声を出しているか（ドット絵の口を動かす） */
    get talking() { return cur?.cloud ? (cur.on || (audio && !audio.paused) ? cur.who : null) : cur?.who ?? null; },
    get busy() { return !!cur || Q.length > 0; },
    /**
     * who: buddy | rh | ra。ttl: 何秒まで待てるか。urgent: 待っている声を飛ばして次に言う。
     * 相手の声は、ほかの声が鳴っていたら言わない（字幕だけ）。バディの声が来たら、待っている相手の声は捨てる
     */
    say(who, text, { ttl = 4, urgent = false, speed = 1 } = {}) {
      said.push({ t: norm(text), till: performance.now() + 4000 + text.length * 200 }); while (said.length > 12) said.shift();
      if (muted) return;
      const rival = who !== "buddy";
      if (rival && (cur || Q.length)) return;
      if (!rival) for (let i = Q.length - 1; i >= 0; i--) if (Q[i].who !== "buddy" || (urgent && !Q[i].urgent)) Q.splice(i, 1);
      if (!rival && !urgent && text.length < 8 && (cur || Q.length)) return; // みじかい返事は、話している途中なら言わない
      const it = { who, text, at: performance.now(), ttl: ttl * 1000, urgent, speed, epoch };
      if (urgent) Q.unshift(it); else Q.push(it);
      while (Q.length > 2) Q.splice(Q.findIndex((x) => !x.urgent) >= 0 ? Q.findIndex((x) => !x.urgent) : 0, 1);
      pump();
    },
    /** loose: 話している途中の切れはし用（少しでも重なれば、回りこみとみなす）。言い終わった文は、ほぼ同じときだけ（人の「D6」を、AI の「D6に足音」の回りこみと取りちがえない） */
    mine(text, { loose = false } = {}) { const t = norm(text), now = performance.now(), L = said.filter((s) => s.till > now);
      if (loose) return t.length > 1 && L.some((s) => s.t.includes(t) || (t.includes(s.t) && s.t.length > t.length * 0.6));
      return t.length > 2 && L.some((s) => s.t === t || (s.t.includes(t) && t.length > s.t.length * 0.7) || (t.includes(s.t) && s.t.length > t.length * 0.7)); },
  };
}
