// 検査の練習: 1 つずつ、やってみて覚える。1 人めは手順どおり、2 人めは自分だけで決める
const $ = (i) => document.getElementById(i);
export function makeLesson(g) {
  const box = $("glesson"), w = (k) => `#gside [data-w="${k}"]`, tool = (k) => `#gtool [data-t="${k}"]`, bite = () => g.D.list[0].marks[1], one = () => g.D.list[0]; let i = -1, was = "", read = 0, ended = false, next = false;
  // text = する事・ok = できたか・hint = 光らせるボタン・mark = 輪で教えるしるし・done = できたあとの一言（次の説明の前に付く）
  const S = [
    { text: "<b>夕方。</b>銀行の前に、助けを求める人が来た。中に入れた人は、夜の仲間になる。<br>でも、<b>感染した人がまじっている</b>。まちがえて入れると、夜中に中であばれる。<br>まずは 2 人で、見分け方を練習しよう", go: "つぎへ", ok: () => next },
    { text: "<b>虫めがね</b>で体を見る。顔の<b>白い輪</b>の所に、少しの間、当ててみよう", mark: () => one().marks[0], ok: () => one().seen[0], done: "見つけた物は、右下の<b>手帳</b>に書かれる。これは、ただのほくろ。" },
    { text: "服の下は見えない。<b>「そでをまくって」</b>をおそう（声で言ってもよい）", hint: [w("arms")], ok: () => one().known.arms, done: "うでが見えた。" },
    { text: "左うでに、きずがありそうだ。白い輪に<b>虫めがね</b>を当てよう。引っぱると体の向きが変わる。ホイールで近づける", mark: bite, ok: () => one().seen[1], done: "丸く 2 列。黒い血管も見える。" },
    { text: "本人に聞いてみよう。<b>「それは何だ？」</b>をおす", hint: [w("what")], ok: () => one().asked[1], done: "「ころんだ」と言っている。本当かな？" },
    { text: "<b>見本帳</b>をひらいて、きずの形をくらべよう。読んだら、クリックでとじる", hint: ["#gbk"], ok: () => read, done: "ころんだあざは、丸くならばない。あやしい。" },
    { text: "つぎは目。<b>ライト</b>をえらんで、下の<b>「目」</b>をおす。白い輪の所に光を当てて、<b>まわりの線が緑になるまで</b>待とう", hint: [tool("light"), "#gcam button:nth-child(4)"], ok: () => one().known.eyes, done: "1.8 秒もかかった。かなりおそい。" },
    { text: "光は、<b>本当の顔色</b>も教えてくれる。<b>体温</b>もはかってみよう", hint: [w("temp")], ok: () => one().known.temp && one().known.face, done: "熱が高い。きず・うそ・目・熱。4 つも重なった。" },
    { text: "決めよう。<b>中に入れるか、断るか</b>", hint: ["#gin", "#gout"], ok: () => one().pass !== undefined, done: "" },
    { text: () => `${one().pass ? "入れてしまった。中村は感染していた。本番なら、夜中に中であばれる。" : "正解。中村は感染していた。"}<br><b>2 人めは、自分だけで調べて、決めよう。</b>うで・足・首・目・体温のどれから見てもよい`, ok: () => g.D.list[1].pass !== undefined }];
  function show(k) { i = k; const s = S[k]; if (!s) return; const t = typeof s.text === "function" ? s.text() : s.text; box.innerHTML = `<small>${k ? `練習 ${k} / ${S.length - 1}` : "検査の練習"}</small><p>${was ? `<em>${was}</em>` : ""}${t}</p>`; if (s.go) { const n = document.createElement("button"); n.textContent = s.go; n.className = "go"; n.onclick = () => (next = true); box.append(n); } const b = document.createElement("button"); b.textContent = "練習をやめる"; b.onclick = () => g.home(); box.append(b); lamp(s.hint ?? []); g.stage.target = s.mark?.() ?? null; }
  const lamp = (L) => { for (const e of document.querySelectorAll("#gate .hint")) e.classList.remove("hint"); for (const q of L) document.querySelector(q)?.classList.add("hint"); };
  box.hidden = false; box.className = "";
  return { read: () => (read = i >= 5 ? 1 : 0), tick() { if (ended) return; if (i < 0) return show(0); const s = S[i]; if (s && s.ok()) { was = s.done ?? ""; if (i && i < S.length - 1) g.beep(990, 0.1); show(i + 1); } },
    finish() { ended = true; lamp([]); g.stage.target = null; localStorage.setItem("night-lesson", "1"); const L = g.D.list, n = L.filter((v) => !!v.pass !== v.sick).length; box.className = "end"; box.innerHTML = `<h2>${n === 2 ? "2 人とも正解！" : `正解は ${n} 人`}</h2>${L.map((v) => `<p><b>${v.name}</b>: <b class="${v.sick ? "ng" : "good"}">${v.sick ? "感染していた" : "元気"}</b>・${v.pass ? "入れた" : "断った"}<br><small>${g.truth(v).join("・")}</small></p>`).join("")}<p>山本は、走ってきて熱かっただけ。かみあとも、はばが小さい子どもの物。「子どもにかまれた」も本当だった。<br>本番は 6 人。<b>5 分で日がくれる</b>ので、全部は調べきれない。</p>`; const a = document.createElement("button"), b = document.createElement("button"); a.textContent = "本番へ"; a.className = "go"; a.onclick = () => g.real(); b.textContent = "さいしょの画面へ"; b.onclick = () => g.home(); box.append(a, b); }, end() { box.hidden = true; lamp([]); g.stage && (g.stage.target = null); }, get step() { return i; } };
}
