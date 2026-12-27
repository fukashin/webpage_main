// 声あわせ: 声で操るゲームの共通部品（この 1 ファイルだけで動く。画面は持たない。どこにも送らない）
//   1. whyMic … マイクを開けなかったわけを、直し方つきの文にする
//   2. pickedMic / pickMic / listMics … 使うマイクを選んで覚える（同じサイトのゲームどうしで共通）
//   3. loadVoice / saveVoice … その人の声の高さ・大きさを覚える（同じサイトのゲームどうしで共通）
//   4. stuck … 調整の途中で進まないとき、わけを 1 つに決める
//   5. Fit … 「高い声・低い声・強い声」を順に出してもらい、入らなければ境目のほうを声に合わせる。高い声と強い声の大きさも測る（base.top・topAt・shout）
//   6. Health … 遊んでいる間、声が操作になっているかを見張る
// 1 コマ f = { t 秒, hz 声の高さ（無ければ 0）, db 大きさ }（10 ms ごと）。base = { hz, db, floor, hi, lo, loud, top, topAt, shout }

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 覚えられなくても遊べる */ } };

// ---------------- マイク ----------------
export function whyMic(e) {
  const n = e?.name ?? "";
  if (n === "NotAllowedError" || n === "SecurityError") return "マイクが許可されていません。アドレス欄の左のマークからマイクを許可して、もう一度押してください。";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "マイクが見つかりません。マイクかヘッドセットをつないで、もう一度押してください。";
  if (n === "NotReadableError" || n === "AbortError") return "マイクを開けません。通話や録音など、マイクを使っているほかのアプリを閉じて、もう一度押してください。";
  return "ここではマイクが使えません。PC の Chrome か Edge で開いてください。";
}
const MIC = "mic.name", VOICE = "koe.voice.v1";
export const pickedMic = () => get(MIC) ?? "";
export const pickMic = (name) => put(MIC, name);
export async function listMics() {
  const a = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? [];
  return a.filter((d) => d.kind === "audioinput" && d.deviceId !== "communications" && d.label);
}

// ---------------- 覚えた声 ----------------
export function loadVoice(old) {                       // old = 前の版の置き場所
  try { const v = JSON.parse(get(VOICE) ?? (old && get(old)) ?? "null"); return v && v.hz > 0 && Number.isFinite(v.db) && Number.isFinite(v.floor) ? v : null; } catch { return null; }
}
export const saveVoice = (base) => put(VOICE, JSON.stringify(base));

// ---------------- 進まないわけ ----------------
export const TEXT = {
  mute: "マイクから音が来ていません。マイクのミュートを切るか、ほかのマイクを選んでください。",
  silent: "声が聞こえていません。マイクに近づくか、ほかのマイクを選んでください。",
  weak: "声が小さくて、操作になっていません。マイクに近づくか、もう少し大きな声で。",
  noisy: "まわりの音が大きくて、声を聞き分けられません。音楽や扇風機を止めるか、マイクに近づいてください。",
  pitch: "声の高さが聞き取れません。ささやかずに、「あー」とはっきり伸ばしてください。",
  noact: "声は聞こえていますが、技になっていません。今の声に合わせなおすと直ります。",
  lost: "マイクが外れました。つなぎなおすか、ほかのマイクを選んでください。",
};
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))]; };
// frames = 直近 3 秒ほど。声を待っているのに進まないときに呼ぶ
export function stuck(frames, floor) {
  const db = frames.map((f) => f.db), top = q(db, 0.98);
  if (top < -85) return "mute";
  if (floor > -38) return "noisy";
  if (top < Math.max(floor + 10, -58)) return "silent";
  return "pitch";
}

// ---------------- 声に境目を合わせる ----------------
const EDGE_MIN = 1.2, LOUD_MIN = 4, LOUD_MAX = 14;
export class Fit {
  constructor(base, loud = 7) { this.base = base; this.loud = base.loud ?? loud; this.done = new Set(); this.next(); }
  get step() { return ["high", "low", "loud"].find((k) => !this.done.has(k)) ?? null; }
  next() { this.s = []; this.d = []; this.seg = null; this.gap = 0; this.tries = 0; this.best = -99; this.one = null; }
  // semi = 真ん中から何半音か（声でなければ null）、ev = 出た操作の名前（"high" "low" "loud"）。返り値: 変えたこと・伝えることがあれば { text, changed }
  feed(f, semi, ev = []) {
    const st = this.step; if (!st) return null;
    if (st !== "low") { const r = this.measure(f, semi, ev, st); if (r) return r; if (this.one?.hit) return null; }
    else if (ev.includes(st)) {
      if (st !== "loud" && this.d.length) this.song = Math.max(this.song ?? -99, q(this.d, 0.9));
      this.done.add(st); this.next(); return { text: "", done: st };
    }
    return st === "loud" ? this.shout(f, semi) : this.pitch(f, semi, st);
  }
  // 高い声・強い声は、出し終わるまで（長くても 0.6 秒）聞いて、大きさを覚える。高い声の番に「強い声」と出ても、それは大きめの高い声
  measure(f, semi, ev, st) {
    const { base } = this, on = f.db > base.floor + 10; let o = this.one;
    if (!o) { if (!on) return null; o = this.one = { top: -99, s: [], gap: 0, n: 0, hit: false }; }
    o.top = Math.max(o.top, f.db); if (semi != null) o.s.push(semi); o.gap = on ? 0 : o.gap + 1;
    if (ev.includes("loud")) o.loud = true; if (ev.includes(st) || (st === "high" && o.loud && o.s.length > 5 && q(o.s, 0.5) >= base.hi)) o.hit = true;
    if (o.hit) o.n++;
    if (o.gap < 8 && o.n < 60) return null;
    this.one = null; if (!o.hit) return null;
    if (st === "high") { base.top = o.top - base.db; base.topAt = Math.max(base.hi, q(o.s, 0.5) ?? base.hi); this.song = o.top; base.shout = undefined; } else base.shout = o.top - base.db;
    this.done.add(st); this.next(); return { text: "", done: st, changed: true };
  }
  pitch(f, semi, st) {
    if (semi == null) return null;
    this.s.push(semi); this.d.push(f.db);
    if (this.s.length < 150) return null;             // 声を 1.5 秒ぶん聞いて、まだ入らないとき
    const { base } = this, k = st === "high" ? "hi" : "lo", far = st === "high" ? q(this.s, 0.85) : -q(this.s, 0.15), vol = q(this.d, 0.9);
    this.song = Math.max(this.song ?? -99, vol); this.s = []; this.d = [];
    if (st === "low" && vol >= base.db + this.loud - 1 && this.loud < LOUD_MAX) {   // 低い声が大きくて、強い声に取られている
      this.loud = base.loud = Math.min(LOUD_MAX, vol - base.db + 2.5); return { text: "声が大きめなので、強い声の線を上げました。もう一度どうぞ。", changed: true };
    }
    if (far >= EDGE_MIN + 0.5 && base[k] > EDGE_MIN) {
      base[k] = Math.max(EDGE_MIN, Math.min(base[k], far - 0.5)); return { text: `あなたの声に合わせて、${st === "high" ? "高い" : "低い"}声の線を近づけました。もう一度どうぞ。`, changed: true };
    }
    return { text: st === "high" ? "もう少し高く。裏声でもかまいません。" : "もう少し低く。ため息のように下げてみてください。" };
  }
  shout(f, semi) {
    if (f.db > this.base.floor + 10) { this.seg = Math.max(this.seg ?? -99, f.db); this.gap = 0; return null; }
    if (this.seg == null || ++this.gap < 12) return null;
    this.best = Math.max(this.best, this.seg); this.seg = null;
    if (++this.tries < 3) return null;                // 3 回出しても届かないとき
    const { base } = this, up = this.best - base.db - 0.8, over = up >= (base.top ?? 0) + 1.5, lower = up >= LOUD_MIN && up < this.loud;
    this.tries = 0; this.best = -99;
    if (!over || (!lower && base.shout != null && base.shout <= up + 0.8)) return { text: "もう少し強く、短く「ハッ！」。マイクから少し離れて、思いきって出してみてください。" };
    if (lower) this.loud = base.loud = up; base.shout = up + 0.8; return { text: "あなたの声に合わせて、強い声の線を下げました。もう一度どうぞ。", changed: true };
  }
}

// ---------------- 遊んでいる間の見張り ----------------
const SPAN = 8;                                       // この秒数、操作が 1 つも出なければ、わけを調べる
export class Health {
  constructor(base) { this.base = base; this.reset(); }
  reset() { this.f = []; }
  // on = 声として聞こえているか、acted = 操作が出たか、held = 伸ばしている（ガードなど）
  feed(f, { on, acted, held }) { this.f.push({ t: f.t, db: f.db, hz: f.hz, on, acted, held }); while (this.f[0].t < f.t - SPAN) this.f.shift(); }
  // wait = だまっているのも困りごととして扱うか（試合中は true、説明を読む画面では false）
  look(wait = true) {
    const a = this.f; if (a.length < SPAN * 95) return null;
    let on = 0, soft = 0, held = 0, top = -99; const { floor } = this.base;
    for (const x of a) { if (x.acted) return null; on += x.on; held += !!x.held; soft += !x.on && x.hz > 0 && x.db > floor + 3; top = Math.max(top, x.db); }
    if (on > a.length * 0.9) return "noisy";
    if (held > 20) return null;
    if (on > 200) return "noact";
    if (soft > 80) return "weak";
    if (!wait) return null;
    return top < -85 ? "mute" : on < 40 ? "silent" : null;
  }
}
