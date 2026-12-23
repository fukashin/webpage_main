// ふたりでだるまさん: 人と AI が同じ部屋に入り、赤と青の 2 つ 1 組を、ふたりで押していく（両方押せたら、次の組）。決まりは daruma/core.mjs に足した物
//   AI だけ: 計算の問題。人だけ: 遠くの番号が見える。歌（だるまさんがころんだ）は、機械が読み上げて、ふたりとも聞こえる。赤いボタンは人、青いボタンは AI しか押せない
import { Daruma, rng, dirOf, DIRS, spot } from "../daruma/core.js"; import { SONGS } from "./song.js";
/** むずかしさ */
export const LEVELS = { easy: { ja: "やさしい", TIME: 240, LIFE: 5, still: 0.6, songs: ["even", "slow", "late", "early", "stop", "tail", "rush", "brake"], rate: [0.82, 1] }, normal: { ja: "ふつう", TIME: 180, LIFE: 3, still: 1, songs: Object.keys(SONGS), rate: [0.95, 1.2] } };
export const RULE = { HALF: 4.2, DEEP: 9.5, SENSE: 1.4, NEED: 5, LIFE: 5, TIME: 240 }, POSTS = 20, CALL = 0.75, MISS = 8;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 答えが n になる計算の問題 */
export function quiz(n, R) { const I = (a, b) => a + Math.floor(R() * (b - a + 1)), k = R(), M = []; for (let a = 2; a <= 9; a++) if (n % a === 0 && n / a >= 2 && n / a <= 12) M.push([a, n / a]); if (M.length && k < 0.5) { const [a, b] = M[I(0, M.length - 1)]; return `${a} × ${b}`; } if (k < 0.75) { const a = I(3, n - 3); return `${a} + ${n - a}`; } const a = I(3, 39); return `${n + a} - ${a}`; }
/** 番号の柱（who: me = 赤・ai = 青）と、組の順。order: [{ me, ai }]・ask: 同じ形の問題。seed が同じなら、いつも同じ */
export function makeField(seed, level = "easy") {
  const R = rng(seed + 500), P = []; let gap = 1.75; for (let n = 0; P.length < POSTS; n++) { if (n % 400 === 399) gap *= 0.95; const p = { x: (R() * 2 - 1) * (RULE.HALF - 0.4), z: -1.7 - R() * (RULE.DEEP - 2.6) }; if (P.every((q) => dist(p, q) > gap)) P.push(p); }
  const no = new Set(); while (no.size < POSTS) no.add(10 + Math.floor(R() * 89)); [...no].forEach((n, i) => { P[i].no = n; P[i].who = i % 2 ? "ai" : "me"; }); const by = new Map(P.map((p) => [p.no, p])), order = [], used = new Set();
  let at = { me: { x: 0, z: 0 }, ai: { x: 0, z: 0 } }; for (let g = 0; order.length < RULE.NEED; g++) { const [a, b] = ["me", "ai"].map((w) => { const L = P.filter((p) => p.who === w && !used.has(p.no)); return L[Math.floor(R() * L.length)]; }); if (g < 400 && (dist(a, at.me) < 2.2 || dist(b, at.ai) < 2.2 || dist(a, b) < 2)) continue; order.push({ me: a.no, ai: b.no }); used.add(a.no).add(b.no); at = { me: a, ai: b }; } return { seed, posts: P, by, order, ask: order.map((o) => ({ me: quiz(o.me, R), ai: quiz(o.ai, R) })), rule: { ...RULE, TIME: LEVELS[level].TIME, LIFE: LEVELS[level].LIFE, songs: LEVELS[level].songs, rate: LEVELS[level].rate } };
}
/** 方角などの、体を動かす言葉だけでできているか（ほかの話がまざっていたら、AI にも聞かせる） */
const WORDS = /(きみ|君|そっち|あなた|わたし|ぼく|僕|私|俺)(から見て|から|の)|だるまさん|だるま|右|みぎ|左|ひだり|奥|おく|手前|てまえ|後ろ|うしろ|前|まえ|まっすぐ|真っ直ぐ|斜め|ななめ|こっち|ここ|そっち|そこ|あっち|止まって|とまって|止まれ|ストップ|待って|まって|そのまま|\d+|[一二三四五六七八九十]|番|歩|メートル|くらい|ぐらい|少し|すこし|ちょっと|もうちょい|もっと|まだまだ|ずっと|続けて|遠い|近い|近く|あと|もう|行って|いって|行く|行こう|進んで|歩いて|来て|きて|おいで|動いて|橋|はし|渡って|わたって|渡ろう|渡れる|渡ったら|乗って|のって|踏んで|ふんで|だよ|だね|です|ます|ください|お願い|じゃなくて|って|方|ほう|[のへにをはがとよねなてだ、。！!ー〜\s]/g;
export const plain = (t) => String(t).normalize("NFKC").replace(WORDS, "").length <= 2;
/** 人にたずねられている（「左に何かある？」で、左へ歩きださない）。「左の奥に見えるよ」は、教えている */
const ASK = /どこ|どっち|どれ|何(?!番)|なに|だれ|誰|いつ|どう(?!ぞ)|なぜ|なんで|知ら|知って|見えな|(見える|ある|いる|行ける|思う|分かる|わかる)(の|か|かな)?[??]|かな[??]?$/;
/** 人の言葉 → 向き・長さ。左右は、言った人から見た向き（「きみの右」は AI から見た向き、「だるまの方」「ロボの方」は奥） */
export function hear(text, me, ai) {
  const raw = text.normalize("NFKC"), s = raw.replace(/(右|左|奥|手前|前|後ろ|うしろ|そっち|こっち|ここ|そこ)(の方|の奥|の手前)?(じゃ|では)(なくて|なく|ない|ねえ)/g, ""), no = s !== raw, back = /後ろ|うしろ|手前|てまえ|戻|もどっ|行き過ぎ|いきすぎ|行きすぎ/.test(s), front = !back && /奥|おく|前(?!に)|まえ|まっすぐ|真っ直ぐ|正面|向こう|むこう|もっと先|その先|突き当たり|つきあたり/.test(s), r = /右|みぎ/.test(s), l = !r && /左|ひだり/.test(s), dar = /だるま|ダルマ|達磨|ロボ|ろぼ|見張り|みはり|とびら|扉/.test(s), n = s.match(/(\d+(?:\.\d+)?)\s*(?:m|歩|メートル|ほ)/i), w = s.match(/([一二三四五六七八九十])\s*(?:歩|メートル)/), few = /少し|すこし|ちょっと|ちょい|もうちょい|近い|あと/.test(s), far = /遠|ずっと|いちばん|一番|端|はし|とおい/.test(s), way = r || l || front || back || dar;
  const o = { text, m: n ? clamp(+n[1], 1, 8) : w ? "一二三四五六七八九十".indexOf(w[1]) + 1 : few ? 1.5 : far ? 6 : 3 }; if (/聞こえて|きこえて|聞こえる|きこえる|もしもし|テスト|おーい/.test(s)) return { ...o, kind: "hello" }; if (!/もう一歩|もういっぽ/.test(s) && /もう一|もういち|なんて(?!言)|何て|何番|なんばん|聞こえな|きこえな|聞こえ|きこえ|もっかい/.test(s) && !way) return { ...o, kind: "repeat" };
  if (ASK.test(s)) return { ...o, kind: "talk", ask: true }; if (/渡(?!した)|わた(って|ろう|れる)/.test(s) && !(way && /ったら|ってから|った後|ったあと/.test(s))) return { ...o, kind: "cross" }; if (/止ま|とま|ストップ|待って|まって|動かないで|うごかないで/.test(s)) return { ...o, kind: "stop" };
  if (way) { let x = r ? 1 : l ? -1 : 0, z = front ? -1 : back ? 1 : 0; const own = /(きみ|君|そっち|あなた|ドットちゃん|どっとちゃん|朝顔|あさがお|すみれ|蓮|れん|自分)(から|の)/.test(s); if (dar) [x, z] = [x, -1]; else [x, z] = turn(x, z, own ? ai.yaw + Math.PI : me.yaw); return { ...o, kind: "dir", own, dir: dirOf(x, z), said: dar ? "奥" : dirOf(r ? 1 : l ? -1 : 0, front ? -1 : back ? 1 : 0) }; }
  if (/こっち|ここ|(?<!見て|みて|探して|さがして|押して|行って)(きて|来て)|おいで|そば|となり|隣|目の前/.test(s)) return { ...o, kind: "here" }; if (/もっと|そのまま|まだまだ|続け|もうちょ|もう少し|もうすこし|もう一歩|もういっぽ|あと少し|あとすこし/.test(s)) return { ...o, kind: "more" };
  if (/違う|違い|違った|ちがう|ちがった|まちが|間違|((番|番号|数字|柱|ボタン|それ|そんなの?|\d\d).{0,6}|^)(ない|無い|見つから)/.test(s)) return { ...o, kind: "wrong" }; if (no) return { ...o, kind: "talk" }; if (/そこ|それ|近く/.test(s)) return { ...o, kind: "there" }; if (/ありがと|さすが|すごい|えらい|ナイス|うまい|いいね/.test(s)) return { ...o, kind: "thanks" }; if (/がんば|頑張|いこう|行こう|よし/.test(s)) return { ...o, kind: "cheer" }; return { ...o, kind: "talk" };
}
/** 向き yaw の人から見た x・z → 部屋の x・z */
const turn = (x, z, yaw) => { const c = Math.cos(yaw), q = Math.sin(yaw); return [c * x + q * z, -q * x + c * z]; };
/** 人から見た場所の言い方。{ dir: "右の前", m: 歩数 } */
const HUM = { 奥: "前", 右奥: "右の前", 右: "右", 右手前: "右の後ろ", 手前: "後ろ", 左手前: "左の後ろ", 左: "左", 左奥: "左の前" };
export const fromMe = (me, p) => { const dx = p.x - me.x, dz = p.z - me.z, [x, z] = turn(dx, dz, -me.yaw); return { dir: HUM[dirOf(x, z)], m: Math.max(1, Math.round(Math.hypot(dx, dz))) }; };
export class Duo extends Daruma {
  reset() { this.fresh(); this.mora = this.miss = 0; this.was = null; this.meCaught = false; this.voice = null; this.avoid = this.pause = 0; this.px = this.pz = null; this.me ??= { x: 0, z: 1, yaw: 0 }; this.song = null; super.reset(); Object.assign(this, { song: "even", rate: 0.85, len: SONGS.even.sec / 0.85 }); this.b.put(-0.8, 0); return this; }
  /** 新しい組。ans: AI が出した答え・hint: ちがっていた答え・done: 押し終わったか */
  fresh() { this.ans = { me: null, ai: null }; this.hint = { me: null, ai: null }; this.done = { me: false, ai: false }; }
  get quiz() { return this.f.ask[this.n]; }
  /** まだ答えを出していない方（赤から先） */ get todo() { return ["me", "ai"].find((w) => !this.done[w] && this.ans[w] === null) ?? null; }
  get aim() { return this.done.ai ? null : this.ans.ai; }
  /** 押せて、相棒を待って光っているか */ lit(no) { return !this.over && ((this.done.me && no === this.goal.me) || (this.done.ai && no === this.goal.ai)); }
  /** 歩くときによける物: 柱と、人 */ get blocks() { return this.me ? [...this.f.posts, this.me] : this.f.posts; }
  /** AI が出した答え。合っているかは、AI にも人にも教えない */
  answer(who, n) { if (!Object.hasOwn(this.ans, who) || this.done[who]) return false; this.ans[who] = Number.isInteger(n) ? n : null; if (this.ans[who] !== null) this.say("answer", { no: this.ans[who], who }); return this.ans[who] !== null; }
  /** 人に「ちがう」と言われた。まだ押していない方の計算を、やりなおす */ redo() { let k = false; for (const w of ["me", "ai"]) if (!this.done[w] && this.ans[w] !== null) { this.hint[w] = this.ans[w]; this.ans[w] = null; k = true; } if (k) { this.cmd = null; this.b.stop(); } return k; }
  /** 片方が押せた。両方そろったら、次の組へ */
  half(who) { this.done[who] = true; this.log.push(`${this.goal[who]} 番を押した`); if (!this.done.me || !this.done.ai) { this.say("half", { who, no: this.goal[who] }); return; } this.voice = null; this.n++; this.best = Math.max(this.best, this.n); this.say("pair", { n: this.n }); if (this.n >= this.R.NEED) { this.end("goal"); return; } this.goal = this.f.order[this.n]; this.fresh(); this.say("call", {}); }
  wrong(who, no) { this.miss++; this.left = Math.max(0, this.left - MISS); this.log.push(`${no} 番は、ちがった`); this.say("wrong", { who, no }); }
  pressed(P) { if (P.no === this.goal.ai && !this.done.ai) this.half("ai"); else { this.hint.ai = P.no; this.ans.ai = null; this.wrong("ai", P.no); } }
  /** 人がボタンにさわった */
  touch(no) { const P = this.f.by.get(no); if (this.over || !P) return null; if (P.who === "ai") { this.say("blue", { no }); return "blue"; } if (this.done.me) { this.say("wait", { no }); return "wait"; } if (no === this.goal.me) { this.say("mine", { p: P }); this.half("me"); return "ok"; } if (no === this.ans.me) { this.hint.me = no; this.ans.me = null; } this.wrong("me", no); return "wrong"; }
  /** 人が話した・指さした。助言にして返す */
  told(text, o = hear(text, this.me, { yaw: this.b.yaw ?? 0 })) {
    // 「30 の左」: 目印の柱からの場所。「右の奥」: 歩く向きにも、人から見た場所にもとれるので、押すボタンに合う方で受けとる（どちらも違えば、歩く向き）
    const aim = this.aim, A = aim !== null && this.f.by.get(aim), seen = (x, z, m) => ({ ...o, kind: "dir", dir: dirOf(x - this.b.x, z - this.b.z), m: clamp(Math.round(Math.hypot(x - this.b.x, z - this.b.z)), 1, m) }), off = (p) => { const [dx, dz] = DIRS[o.dir] ?? [0, 0]; return [p.x + dx * 1.7, p.z + dz * 1.7]; };
    const mk = [...String(text).normalize("NFKC").matchAll(/(\d\d)\s*(?:番)?\s*の(?!方向)/g)].map((q) => this.f.by.get(+q[1])).find((p) => p && p.no !== aim && p.no !== this.ans.ai);
    if (mk && (o.kind === "dir" || o.kind === "here" || /近|横|よこ|そば|隣|となり/.test(text))) o = { ...seen(...off(mk), 8), said: o.said, mark: mk.no };
    else if (o.kind === "dir" && A && o.said && !/\d|歩/.test(text)) { const [dx, dz] = DIRS[o.dir], q = seen(this.me.x + dx * o.m, this.me.z + dz * o.m, 6), miss = (d) => { const [x, z] = DIRS[d], l = Math.hypot(A.x - this.b.x, A.z - this.b.z) || 1; return (x * (A.x - this.b.x) + z * (A.z - this.b.z)) / l / Math.hypot(x, z); }, a = { x: A.x - this.me.x, z: A.z - this.me.z }, al = Math.hypot(a.x, a.z) || 1; if (miss(o.dir) < 0.6 && (dx * a.x + dz * a.z) / al / Math.hypot(dx, dz) > 0.7) o = { ...seen(A.x, A.z, 6), m: q.m > 4 || dist(A, this.b) > 4 ? 6 : 3 };
      else if (!o.own && miss(o.dir) < 0 && /右|左|みぎ|ひだり/.test(o.said)) { const [x, z] = turn(...DIRS[o.said], (this.b.yaw ?? Math.PI) + Math.PI), d = dirOf(x, z); if (miss(d) > 0.7) o = { ...o, dir: d }; } /* 向かい合って「左」: AI から見た左のつもりだった */ }
    if (o.kind === "more" && this.way) o = { ...o, kind: "dir", dir: this.way.dir, said: this.way.said, more: true }; if (o.kind === "dir") this.way = { dir: o.dir, said: o.said };
    if (o.kind === "here" || o.kind === "talk" || o.kind === "dir") this.voice = { x: this.me.x, z: this.me.z }; return { ...o, at: this.t, call: this.aim, voice: this.rel({ no: 0, x: this.me.x, z: this.me.z }) }; }
  /** 指さした床の場所 → AI から見た向き */
  pointed(x, z) { const dx = x - this.b.x, dz = z - this.b.z; return this.told("あっち！（指さし）", { text: "あっち！（指さし）", kind: "dir", dir: dirOf(dx, dz), m: clamp(Math.hypot(dx, dz), 1, 8) }); }
  /** 止まって、次の言葉を待つ */
  halt() { if (this.press) return false; this.cmd = null; this.held = false; this.b.stop(); return true; }
  /** ボタンは、どの向きからでも押せる。いる所から近くて、ほかの柱・人・壁にぶつからない側を選ぶ */
  side(P) { let best = null, bs = 1e9; for (let i = 0; i < 16; i++) { const yaw = 180 + i * 22.5, at = spot(P, yaw), [x, z] = at; if (Math.abs(x) > this.R.HALF + 0.2 || z > 0.9 || z < -this.R.DEEP + 0.4 || this.f.posts.some((q) => q.no !== P.no && Math.hypot(q.x - x, q.z - z) < 0.6)) continue; const m = this.me ? Math.hypot(this.me.x - x, this.me.z - z) : 9, s = Math.hypot(this.b.x - x, this.b.z - z) + (m < 0.75 ? 5 : 0); if (s < bs - 1e-6) { bs = s; best = { at, yaw }; } } return best ?? { at: spot(P), yaw: 180 }; }
  /** そこの通りにくさ（0 = 通れる）。面ごとに替える */
  rough(x, z, at) { const me = this.me; return this.f.posts.some((p) => Math.hypot(p.x - x, p.z - z) < 0.5) ? 6 : me && Math.hypot(me.x - x, me.z - z) < Math.min(0.72, Math.hypot(me.x - at[0], me.z - at[1]) - 0.02) ? 9 + (0.72 - Math.hypot(me.x - x, me.z - z)) * 60 : 0; } // 人に近いほど通りにくい（重なっていても、外へ抜ける）
  /** 柱と人をよける道（0.2m のます目でさがして、まっすぐ行ける所はつなぐ）。すき間が無いときだけ、近くを通る */
  path(at) { const S = 0.2, x0 = -this.R.HALF - 0.2, z0 = -this.R.DEEP + 0.4, W = Math.round((this.R.HALF * 2 + 0.4) / S) + 1, H = Math.round((1.4 - z0) / S) + 1, B = [this.b.x, this.b.z], bad = (x, z) => this.rough(x, z, at);
    const see = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1); for (let i = 1; i < n; i++) if (bad(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) return false; return true; }; if (see(B, at)) return [at];
    const cell = ([x, z]) => clamp(Math.round((x - x0) / S), 0, W - 1) + W * clamp(Math.round((z - z0) / S), 0, H - 1), pos = (i) => [x0 + (i % W) * S, z0 + Math.floor(i / W) * S], from = cell(B), to = cell(at), D = new Float64Array(W * H).fill(Infinity), back = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H), cost = new Float64Array(W * H).fill(-1), Q = [[0, from]]; D[from] = 0;
    while (Q.length) { let k = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[k][0]) k = i; const [, i] = Q[k]; Q[k] = Q.at(-1); Q.pop(); if (done[i]) continue; done[i] = 1; if (i === to) break; const cx = i % W, cz = Math.floor(i / W); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const nx = cx + a, nz = cz + b, j = nx + nz * W; if ((!a && !b) || nx < 0 || nz < 0 || nx >= W || nz >= H || done[j]) continue; if (cost[j] < 0) cost[j] = bad(...pos(j)); const d = D[i] + Math.hypot(a, b) * S * (1 + cost[j]); if (d < D[j]) { D[j] = d; back[j] = i; Q.push([d + Math.hypot(nx - (to % W), nz - Math.floor(to / W)) * S, j]); } } }
    const L = [at]; for (let i = back[to]; i >= 0 && i !== from; i = back[i]) L.unshift(pos(i)); const P = []; let a = B; for (let i = 0; i < L.length; ) { let k = L.length - 1; while (k > i && !see(a, L[k])) k--; P.push(L[k]); a = L[k]; i = k + 1; } return P; }
  /** 歩いてよい時: 機械が向こうを向きはじめてから、言い終わる直前まで。早い歌でも進めるように、音の数ではなく、残りの時間で止まる（体が止まりきるのに 0.5 秒、見つかるのは言い終わって 0.4 秒から）。止まっていた体は、残りが短ければ歩きださない */
  get may() { const k = this.stopAt <= 6 ? 0.7 : 0.32; return this.phase === "back" || (this.phase === "call" && this.pt >= 0 && this.len - this.pt > (this.held && this.b.v < 0.2 ? k + 0.45 : k)); }
  resume() { if (this.t >= (this.pause ?? 0) || this.phase !== "call") super.resume(); }
  /** 歩いている最中に次の指示が来て、もう歩きだせない時は、前の歩きを止める */
  order(o) { const going = this.cmd && !this.held, r = this.order_(o); if (r && going && this.held) this.b.stop(); return r; }
  order_(o) { if (o?.voice) { if (this.over || this.press || !this.voice) return false; const v = this.voice, d = dist(v, this.b), k = Math.max(0, d - 0.55) / (d || 1); if (d < CALL) return false; this.cmd = { at: this.clear([this.b.x + (v.x - this.b.x) * k, this.b.z + (v.z - this.b.z) * k]), text: "声の方へ" }; this.held = true; this.resume(); return true; } return super.order(o); }
  /** 次の歌を、毎回ばらばらに選ぶ（同じパターンは続けない）。rate: 速さのゆれ */
  tempo(R) { const L = (this.R.songs ?? Object.keys(SONGS)).filter((k) => k !== this.song), k = L[Math.floor(R() * L.length)], [a, b] = this.R.rate ?? [0.92, 1.12], rate = Math.min(a + R() * (b - a), SONGS[k].sec / 1.7); this.song = k; /* 早口でも、1.7 秒より短くしない */ return { len: SONGS[k].sec / rate, rate, look: 1.1 + R() * 1.3 }; }
  /** 言いはじめた音の数（1〜10）。0 はまだ */ get voiced() { const t = this.pt * this.rate; return this.phase !== "call" || this.pt < 0 ? 0 : SONGS[this.song].at.filter((x) => x <= t + 1e-6).length; }
  sung() { if (this.pt < 0) return 0; if (this.pt >= this.len) return 10; const A = SONGS[this.song].at, n = this.voiced, t = this.pt * this.rate; return Math.max(0, n - (n < 10 && t > A[n - 1] + 0.5 && A[n] - A[n - 1] > 0.6 ? 0 : 1)); }
  /** 人が目の前に来たら、止まって、よける道を選びなおす */
  dodge() { const b = this.b, px = this.px ?? b.x, pz = this.pz ?? b.z, vx = b.x - px, vz = b.z - pz, d = dist(this.me, b); this.px = b.x; this.pz = b.z;
    if (this.cmd && !this.held && d < (Math.hypot(this.me.x - this.cmd.at[0], this.me.z - this.cmd.at[1]) < 0.85 ? 0.48 : 0.68) && ((this.me.x - b.x) * vx + (this.me.z - b.z) * vz) / (d * Math.hypot(vx, vz) || 1) > 0.72) { this.pause = this.t + 0.6; this.held = true; b.stop(); if (this.cmd.to) Object.assign(this.cmd, this.side(this.cmd.to)); if (this.t > this.avoid) { this.avoid = this.t + 5; this.say("excuse"); } } }
  /** still: 人の動きの大きさ（1 をこえると、見つかる） */
  step(dt, move = 0) { if (this.over) return; super.step(dt); if (this.over) return; this.free = this.phase === "call" && this.len - this.pt > 2;
    this.dodge();
    if (this.phase === "call") { this.meCaught = false; const s = this.voiced; if (s !== this.mora) { this.mora = s; if (s) this.say("mora", { s }); } } else if (this.phase === "back") this.mora = 0; else if (this.phase === "look" && !this.meCaught && this.pt > 0.3 && move > 1) { this.meCaught = true; this.life--; this.say("caught", { who: "me" }); if (this.life <= 0) this.end("out"); } }
}
