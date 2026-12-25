// 採点の結果から「次はここ」を 1 つだけ選ぶ（いちばん低い目のコツと、どうずれていたかを結びつける）
export const ME = { pitch: "声の高さ", timing: "間", timbre: "声色", ikioi: "勢い", shitsukan: "質感" };
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

// いちばん長い「声の切れ目」（秒）
export function longestGap(an) {
  let best = 0, run = 0;
  for (let i = 0; i < an.n; i++) { run = an.loud[i] < 0.25 ? run + 1 : 0; best = Math.max(best, run); }
  return best * 0.01;
}

function why(me, res) {
  const d = res.detail, R = res.ref, U = res.user;
  if (me === "timing") {
    const a = longestGap(R), b = longestGap(U);
    if (a >= 0.3 && b < a * 0.6) return `ためが短めでした（お手本 ${f1(a)} 秒、あなた ${f1(b)} 秒）。`;
    if (a >= 0.3 && b > a * 1.7) return `ためが長めでした（お手本 ${f1(a)} 秒、あなた ${f1(b)} 秒）。`;
    if (a < 0.2 && b >= 0.35) return `とちゅうで ${f1(b)} 秒ほど止まっていました。お手本はひと息です。`;
    if (d.tempo > 1.18) return `全体がゆっくりでした（お手本 ${f1(d.refDur)} 秒、あなた ${f1(d.userDur)} 秒）。`;
    if (d.tempo < 0.85) return `全体が早口でした（お手本 ${f1(d.refDur)} 秒、あなた ${f1(d.userDur)} 秒）。`;
    return "長さはだいたい合っています。どこを伸ばし、どこを切るかがずれていました。";
  }
  if (me === "pitch") {
    if (d.va < 0.5) return "声の高さが聞き取れない所が多めでした。ささやかずに、声を出してみましょう。";
    if (R.semiRange > 2.5 && U.semiRange < R.semiRange * 0.6) return "声が平らでした。お手本はもっと大きく上がり下がりします。";
    if (U.semiRange > Math.max(4, R.semiRange * 1.7)) return "上がり下がりが大きすぎました。お手本はもっと平らです。";
    return "動かす大きさは足りています。上げる所と下げる所の順番がずれていました。";
  }
  if (me === "ikioi") {
    const mid = (a) => a.reduce((s, v, i) => s + v * i, 0) / Math.max(1e-6, a.reduce((s, v) => s + v, 0)) / a.length, a = mid(d.loudR), b = mid(d.loudU);
    if (b < a - 0.06) return "前半に力が入りすぎました。お手本は、あとのほうが大きい声です。";
    if (b > a + 0.06) return "後半に力が入りすぎました。お手本は、はじめのほうが大きい声です。";
    return "声の大きい所と小さい所の場所が、お手本とずれていました。";
  }
  if (me === "shitsukan") {
    if (d.roughU < d.roughR - 0.05) return "声がきれいすぎました。お手本は、もっとざらついた声です。";
    if (d.roughU > d.roughR + 0.05) return "声がかすれすぎました。お手本は、もっと澄んだ声です。";
    return "口の開け閉めの順番が、お手本とちがいました。";
  }
  return "声の質がお手本とちがいました。口の形と、声の明るさを変えてみましょう。";
}
const GENERIC = {
  pitch: "声の譜面の線を、指でなぞりながら言ってみる。",
  timing: "お手本と同時に、小さく手をたたきながら言ってみる。",
  timbre: "口の開け方を大げさに変えて、いちばん近い声を探す。",
  ikioi: "お手本の大きい所だけ、手をふり上げながら言ってみる。",
  shitsukan: "はずかしさを捨てて、のどの力の入れ方を変えてみる。",
};

// keys: 採点に使った目（仮のお手本のときは声色を外す）
export function nextStep(res, m, keys = ["pitch", "timing", "timbre"]) {
  if (res.tooShort) return { me: null, index: -1, head: "まずは声を届ける", why: "声がほとんど聞こえませんでした。", todo: "マイクに近づいて、いつもより少し大きめに。" };
  const me = [...keys].sort((a, b) => res[a] - res[b])[0];
  if (res[me] >= 85) return { me: null, index: -1, clear: true, head: "直す所なし", why: "採点した目は、どれも 85 点以上でした。", todo: "次のミームへ進みましょう。" };
  // ためは合っていて全体の速さだけがちがうときは、「ため」のコツでなく速さを直す
  const w = why(me, res);
  if (w.startsWith("全体が")) {
    const slow = res.detail.tempo > 1;
    return { me, index: -1, head: slow ? "全体を、もう少し速く" : "全体を、もう少しゆっくり", why: w, todo: "「コツ」の画面の「線に合わせて練習」で、線と同時に言い終わるようにします。" };
  }
  const index = (m.kotsu ?? []).findIndex((k) => k.me === me);
  const k = m.kotsu?.[index];
  return { me, index, head: k?.t ?? `${ME[me]}をそろえる`, why: w, todo: k?.setsumei ?? GENERIC[me] };
}
