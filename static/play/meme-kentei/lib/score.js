// まね採点: お手本と自分の声を 3 つの目でくらべる（声の高さの動き・間・声色）
// すべてブラウザーの中で計算する。外へは何も送らない
import { analyze, analyzeWide, dtw, median, HOP, SR } from "./dsp.js?v=36205f6e";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r0 = (v) => Math.round(clamp(v, 0, 100));

// MFCC を「その音の中での平均と散らばり」でならしたもの（並べ合わせ用）
function normCeps(an) {
  const n = an.n, K = 12;
  const mean = new Float32Array(K), sd = new Float32Array(K);
  for (const c of an.mfcc) for (let k = 0; k < K; k++) mean[k] += c[k + 1] / n;
  for (const c of an.mfcc) for (let k = 0; k < K; k++) sd[k] += (c[k + 1] - mean[k]) ** 2 / n;
  for (let k = 0; k < K; k++) sd[k] = Math.sqrt(sd[k]) + 1e-3;
  return an.mfcc.map((c) => { const v = new Float32Array(K); for (let k = 0; k < K; k++) v[k] = (c[k + 1] - mean[k]) / sd[k]; return v; });
}

// 並べ合わせ（DTW）に使う 1 コマの中身: 大きさ・大きさの変わり方・ならした声色
function alignFeats(an) {
  const nc = normCeps(an);
  const out = [];
  for (let i = 0; i < an.n; i++) {
    const dl = (an.loud[Math.min(an.n - 1, i + 2)] - an.loud[Math.max(0, i - 2)]);
    out.push({ l: an.loud[i], d: dl, c: nc[i] });
  }
  return out;
}
function alignDist(a, b) {
  let s = 0;
  for (let k = 0; k < 12; k++) s += (a.c[k] - b.c[k]) ** 2;
  return Math.abs(a.l - b.l) * 1.0 + Math.abs(a.d - b.d) * 0.8 + Math.sqrt(s / 12) * 0.12;
}

// 声の大きさの目盛り（いちばん大きい所から何 dB 下までを見るか）は、まわりの静けさで変わる。くらべる 2 つは、せまいほうにそろえる
function sameScale(a, b) {
  const range = Math.min(a.range, b.range), f = (an) => ({ ...an, range, loud: an.db.map((v) => clamp((v - an.peak + range) / range, 0, 1)) });
  return [f(a), f(b)];
}

export function compare(refX, userX) {
  const [R, U] = sameScale(refX.semi ? refX : analyze(refX), userX.semi ? userX : analyze(userX));
  const tooShort = U.n < 15 || Math.max(...U.db) < -55;
  const { path } = dtw(alignFeats(R), alignFeats(U), alignDist);

  // ---------- 間（タイミング） ----------
  // ref の各コマに、対応する user のコマ（平均）
  const map = new Float32Array(R.n).fill(-1), cnt = new Float32Array(R.n);
  for (const [i, j] of path) { if (map[i] < 0) map[i] = 0; map[i] += j; cnt[i]++; }
  for (let i = 0; i < R.n; i++) map[i] = cnt[i] ? map[i] / cnt[i] : (i ? map[i - 1] : 0);
  const tempo = U.n / R.n;
  const tempoPen = Math.abs(Math.log(tempo));                    // 全体の速さのずれ
  let dev = 0, devAbs = 0, env = 0;
  for (let i = 0; i < R.n; i++) {
    dev += Math.abs(map[i] / U.n - i / R.n);                      // 速さをそろえたあとの「間」のずれ（割合）
    devAbs += Math.abs(map[i] - i) * HOP / SR;                    // そのままの秒のずれ
  }
  dev /= R.n; devAbs /= R.n;
  for (const [i, j] of path) env += Math.abs(R.loud[i] - U.loud[j]);
  env /= path.length;
  // 音のかたまり（音節のような山）の数のちがい
  const segR = countSegments(R), segU = countSegments(U);
  const segPen = Math.abs(segR - segU) / Math.max(segR, segU, 1);
  const timingBad = Math.max(0, tempoPen - 0.06) * 1.0 + dev * 7 + env * 1.0 + segPen * 0.6 + Math.min(devAbs, 1.5) * 0.2;
  const timing = 100 * Math.exp(-timingBad * 1.2);

  // ---------- 声の高さの動き ----------
  let pd = 0, pn = 0, refV = 0, both = 0;
  const xs = [], ys = [];
  // 声の低い人・高い人の差は、重ね合わせた所どうしの差の真ん中で消す（それぞれの真ん中を引くと、高低が半々の言い方でぶれる）
  const gaps = [];
  for (const [i, j] of path) if (R.voiced[i] && U.voiced[j]) gaps.push(R.semi[i] - U.semi[j]);
  const offset = gaps.length ? median(gaps) : R.semiMed - U.semiMed;
  for (const [i, j] of path) {
    if (!R.voiced[i]) continue;
    refV++;
    if (!U.voiced[j]) continue;
    both++;
    const a = R.semi[i] - R.semiMed, b = U.semi[j] + offset - R.semiMed;
    let d = Math.abs(a - b);
    d = Math.min(d, 12);
    pd += d; pn++;
    xs.push(a); ys.push(b);
  }
  let pitch, pitchNote = "";
  const va = refV ? both / refV : 0;                              // お手本が声のところで、自分も声だった割合
  if (R.voicedRatio < 0.08 || refV < 8) {
    // お手本に音の高さがほとんど無い（ノイズのような音）: 自分も高さを出さなければ良し
    pitch = 100 * (1 - clamp(U.voicedRatio * 1.5, 0, 0.6)); pitchNote = "noise";
  } else if (pn < 5) {
    pitch = 8;
  } else {
    const md = pd / pn;
    const diffScore = 100 / (1 + (md / 2.6) ** 2);
    let corrScore = diffScore;
    if (R.semiRange > 2.5) {
      const c = corr(xs, ys);
      corrScore = 100 * clamp(c, 0, 1) ** 0.8;
    }
    pitch = (0.6 * diffScore + 0.4 * corrScore) * (0.45 + 0.55 * va);
  }

  // ---------- 声色 ----------
  let td = 0, tn = 0;
  const mR = new Float32Array(12), mU = new Float32Array(12);
  let nR = 0, nU = 0;
  for (const [i, j] of path) {
    if (R.loud[i] < 0.35 || U.loud[j] < 0.35) continue;
    let s = 0;
    for (let k = 1; k <= 12; k++) s += (R.mfcc[i][k] - U.mfcc[j][k]) ** 2;
    td += Math.sqrt(s); tn++;
  }
  for (let i = 0; i < R.n; i++) if (R.loud[i] >= 0.35) { for (let k = 0; k < 12; k++) mR[k] += R.mfcc[i][k + 1]; nR++; }
  for (let j = 0; j < U.n; j++) if (U.loud[j] >= 0.35) { for (let k = 0; k < 12; k++) mU[k] += U.mfcc[j][k + 1]; nU++; }
  let lt = 0;
  for (let k = 0; k < 12; k++) lt += (mR[k] / Math.max(1, nR) - mU[k] / Math.max(1, nU)) ** 2;
  lt = Math.sqrt(lt);
  const frameD = tn ? td / tn : 40;
  // 1 コマずつの差は「言っている音」の違いも拾うので軽め、全体の平均の差（声の質）を重く
  const timbreBad = 0.3 * frameD + 1.5 * lt;
  const timbre = 100 / (1 + Math.max(0, (timbreBad - 3) / 6) ** 2);

  let scores = { pitch: r0(pitch), timing: r0(timing), timbre: r0(timbre) };
  if (tooShort) scores = { pitch: 0, timing: 0, timbre: 0 };
  const total = r0(scores.pitch * 0.36 + scores.timing * 0.36 + scores.timbre * 0.28);
  return {
    ...scores, total, tooShort, pitchNote, offset,
    detail: { tempo, dev, devAbs, env, segR, segU, va, frameD, lt, refDur: R.dur, userDur: U.dur },
    ref: R, user: U, path,
  };
}

// 動物の声の採点。人と動物では声の高さも声色も体の大きさもちがうので、「どう動いたか」でくらべる
//   pitch 高さの動き（動く幅の大小は大目に見て、上がり下がりの形を見る）／ timing 間・リズム ／ ikioi 勢い（大きさの波）／ shitsukan 質感（ざらつきと、明るさの動き）
export function compareAnimal(refX, userX) {
  const [R, U] = sameScale(refX.semi ? refX : analyzeWide(refX), userX.semi ? userX : analyzeWide(userX));
  const res = compare(R, U);
  if (res.tooShort) return { ...res, ikioi: 0, shitsukan: 0 };
  const { path } = res;

  // 高さ: 動く幅を 0.55〜1.6 倍の中で合わせてから、残った差と形の似かたを見る
  if (!res.pitchNote) {
    const a = [], b = [];
    for (const [i, j] of path) if (R.voiced[i] && U.voiced[j]) { a.push(R.semi[i]); b.push(U.semi[j]); }
    if (a.length >= 5) {
      const ma = mean(a), mb = mean(b);
      let sab = 0, sbb = 0, saa = 0;
      for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); sbb += (b[i] - mb) ** 2; saa += (a[i] - ma) ** 2; }
      const k = clamp(sbb > 1e-6 ? sab / sbb : 1, 0.625, 1.8);
      const d = mean(a.map((v, i) => Math.min(12, Math.abs(v - ma - k * (b[i] - mb)))));
      const fit = 100 / (1 + (d / 2.6) ** 2), c = R.semiRange > 2.5 ? 100 * clamp(corr(a, b), 0, 1) ** 0.8 : fit;
      res.pitch = r0((0.5 * fit + 0.5 * c) * (0.55 + 0.45 * res.detail.va));
    }
  }

  // 勢い: 全体の長さだけそろえて、大きさの波をくらべる。音の粒 1 つずつではなく、前後 0.08 秒ならした形で見て、少しのずれ（全体の 4% まで）は許す
  const N = 120, wave = (an) => Array.from({ length: N }, (_, k) => { const c = Math.round((k + 0.5) / N * an.n); let v = 0, m = 0; for (let i = c - 8; i <= c + 8; i++) if (i >= 0 && i < an.n) { v += an.loud[i]; m++; } return v / m; });
  const lr = wave(R), lu = wave(U);
  let gap = 1;
  for (let sh = -5; sh <= 5; sh++) { const g = []; for (let k = 0; k < N; k++) if (k + sh >= 0 && k + sh < N) g.push(Math.abs(lr[k] - lu[k + sh])); gap = Math.min(gap, mean(g)); }
  res.ikioi = r0(100 * Math.exp(-Math.max(0, gap - 0.03) * 6));

  // 質感: ざらつきの量の差と、明るさの動き（こもった音 ⇔ 開いた音）の形
  const rr = [], ru = [], br = [], bu = [];
  for (const [i, j] of path) { if (R.loud[i] < 0.35 || U.loud[j] < 0.35) continue; rr.push(R.rough[i]); ru.push(U.rough[j]); br.push(R.mfcc[i][1]); bu.push(U.mfcc[j][1]); }
  const roughR = mean(rr), roughU = mean(ru), rd = Math.abs(roughR - roughU);
  const sd = Math.sqrt(mean(br.map((v) => (v - mean(br)) ** 2)));
  const rough = 100 * Math.exp(-Math.max(0, rd - 0.03) * 5), bright = sd > 1.5 ? 100 * clamp((corr(br, bu) + 0.25) / 1.1, 0, 1) : rough;
  res.shitsukan = r0(0.6 * rough + 0.4 * bright);
  Object.assign(res.detail, { roughR, roughU, loudR: lr, loudU: lu });
  return res;
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function corr(x, y) {
  const n = x.length; if (n < 3) return 0;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxy = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sx += a * a; sy += b * b; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : 0;
}

function countSegments(an) {
  // 大きさの山: 0.45 を越えて、0.25 を下回るまでを 1 つ。短すぎる谷は無視
  let c = 0, on = false, low = 0;
  for (let i = 0; i < an.n; i++) {
    const l = an.loud[i];
    if (!on && l > 0.45) { on = true; c++; low = 0; }
    else if (on && l < 0.25) { low++; if (low >= 4) on = false; }
    else if (on) low = 0;
  }
  return c;
}

// ---------- 講評 ----------
const WORDS = {
  pitch: { hi: ["抑揚はそっくり", "節回しはご本人", "音の上がり下がりは完コピ"], mid: ["抑揚はだいたい合ってる", "節回しはおしい"], lo: ["抑揚は別の歌", "音の高さは迷子", "節回しはオリジナル"] },
  timing: { hi: ["間は完璧", "タイミングは神", "ためは完璧"], mid: ["間はおしい", "タイミングは少しずれ"], lo: ["間は事故", "タイミングは大渋滞", "ためが行方不明"] },
  timbre: { hi: ["声はご本人", "声色は生き写し"], mid: ["声は親戚", "声色はいとこくらい"], lo: ["声は別人", "声色は別の生き物", "声は他人のそら似ですらない"] },
  ikioi: { hi: ["勢いは満点", "声の波は野生そのもの"], mid: ["勢いはもう一歩", "声の波はまあまあ"], lo: ["勢いはお留守番", "声の波は凪"] },
  shitsukan: { hi: ["質感は野生", "のどの使い方は本物"], mid: ["質感は半分くらい動物"], lo: ["質感はまだ人間", "のどがお行儀よすぎ"] },
};
const band = (v) => (v >= 75 ? "hi" : v >= 50 ? "mid" : "lo");
const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];

export function rankName(total) {
  if (total >= 92) return "本人登場";
  if (total >= 82) return "そっくりさん";
  if (total >= 70) return "ものまね上手";
  if (total >= 55) return "なかなかの再現";
  if (total >= 40) return "雰囲気は伝わった";
  if (total >= 25) return "新解釈";
  return "新しい生き物";
}

// keys: 講評に使う目（お手本が仮の合成音のときは、声色を外す）
export function critique(res, seed = Date.now(), keys = ["pitch", "timing", "timbre"]) {
  if (res.tooShort) return "声がほとんど聞こえませんでした。マイクに近づいて、もう一回！";
  const all = keys.map((k) => ({ k, v: res[k], b: band(res[k]) }));
  if (keys.includes("ikioi") && all.every((a) => a.b === "hi")) return "ほぼ動物。仲間が返事をしそう。";
  if (all.every((a) => a.b === "hi")) return keys.length === 3 ? "抑揚も間も声色も、ほぼ本人。ちょっとこわい。" : "抑揚も間も、お手本どおり。";
  if (all.every((a) => a.b === "lo")) return pick(["全部ちがう。でも勢いはあった。", "お手本とは別の作品が生まれました。"], seed);
  // いちばん良い所と、いちばん悪い所を並べる（差が大きいほど面白い）
  const s = [...all].sort((a, b) => b.v - a.v);
  const top = s[0], bot = s[s.length - 1];
  const a = pick(WORDS[top.k][top.b], seed), b = pick(WORDS[bot.k][bot.b], seed >> 3);
  if (top.b === bot.b) return `${a}、${b}。`;
  return top.b === "hi" && bot.b === "lo" ? `${a}、${b}。` : `${a}、でも${b}。`;
}
