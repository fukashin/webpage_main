// 夜の案内: はじめの守りは時間を止めて 1 つずつ。そのあとは、その場面が来たときだけ、短く教える
import { BASE, men, civs, wall } from "./rules.js?v=52e1ed76"; const $ = (i) => document.getElementById(i);
/** g = { G, sel, end(さいごまで終わったか) } */
export function makeGuide(g) {
  const box = $("nguide"), G = g.G, card = (n) => `.card[data-n="${n}"]`, tool = (t) => `#tools [data-t="${t}"]`, blocked = (f) => !!wall(G, BASE, f) || G.units.some((u) => u.job?.k === "block" && u.job.b === BASE && u.job.f === f), fire0 = G.fire; let i = -1, next = false, tip = null, coughed = false, replied = false, over = false;
  const S = [
    { text: "<b>夜になった。</b>夜明けに迎えの車が来るまで、避難民 6 人を守ろう。群れは 3 回来る。<br>まずは守りをかためる。<b>時間は止めてある</b>ので、ゆっくりでいい", go: "つぎへ" },
    { text: "左の札の<b>高橋</b>をクリックして、えらぼう", hint: () => [card(1)], ok: () => g.sel.who.has(1) || blocked(1) },
    { text: "右の断面図で、いちばん下の<b>入口</b>の「ふさぐ」をおそう", hint: () => ['#cut [data-w="1"]'], ok: () => blocked(1) },
    { text: "声でも動かせる。<b>スペースをおしたまま</b><br><b class=\"say\">「渡辺、2階の階段をふさげ」</b><br>と言って、はなそう。下の欄に打っても、「ふさぐ」をおしてもよい", hint: () => ["#talk", '#cut [data-w="2"]'], ok: () => blocked(2) },
    { text: "避難民は上へにがす。札の<b>避難民</b>をえらんで、断面図の<b>4階</b>をクリック", hint: () => [g.sel.civ ? '#cut [data-f="4"]' : card(9)], ok: () => civs(G).every((u) => u.post.f >= 4) },
    { text: "弾は少なく、夜は遠いと当たらない。<b>撃ち方</b>をおして、「引きつけて撃つ」にしよう", hint: () => [tool("mode")], ok: () => men(G).every((u) => u.fire === "close") },
    { text: "用意ができた。最初の群れは <b>35 秒後</b>。ふさいだ所が破られそうになったら、<b>1 つ上の階へ</b>下がろう", go: "夜を始める" }];
  // その場面が来たら出す。ok = できた・max = 出しておく秒（ゲームの中の時間）
  const T = [
    { when: () => coughed, text: "だれかが、せきをした。感染した人かもしれない。<b>点呼</b>をおして、返事のおかしい人をさがそう。おかしければ、札の「追い出す」", hint: [tool("call")], ok: () => replied, max: 25 },
    { when: () => G.car.told, text: "車の来る場所が決まった。来たら<b>「全員、車へ」</b>（C）。上の階からは、はしごで一気に降りられる", hint: [tool("car")], ok: () => G.car.here && civs(G).some((u) => !u.at.b), max: 45 },
    { when: () => G.told >= 0, text: () => `群れは <b>${G.waves[0].from.join("と")}</b> から来る。破られたら、<b>U</b> か「みんな、上がれ」で上へ。弾が切れても、階段の上なら、なぐって戦える`, max: 20 },
    { when: () => G.told >= 1 && G.fire && G.foes.length >= 8, text: "群れがたまっている所に、<b>焼夷弾</b>を落とそう。おしてから、地図をクリック。味方の近くはだめ。屋上に<b>登る者</b>にも注意", hint: [tool("fire")], ok: () => G.fire < fire0, max: 20 },
    { when: () => G.wave === 0 && G.told < 1 && G.t > G.waves[0].at + G.waves[0].over && G.foes.length < 4, text: "静かになった。今のうちに物資を取ろう。1 人えらんで、地図の<b>緑の箱</b>をクリック。もう 1 人えらんで同じ箱をクリックすると <b>2 人組</b>。1 人だと、ひそむ者につかまったとき、助けがない", ok: () => G.units.some((u) => u.job?.k === "fetch"), max: 30 }];
  const lamp = (L = []) => { const want = new Set(L.map((q) => document.querySelector(q)).filter(Boolean)); for (const e of document.querySelectorAll(".hint")) if (!want.has(e)) e.classList.remove("hint"); for (const e of want) e.classList.add("hint"); };
  function show(t, head, L) { box.innerHTML = `<small>${head}</small><p>${typeof t === "function" ? t() : t}</p>`; for (const [n, f, c] of L) { const b = document.createElement("button"); b.textContent = n; b.className = c ?? ""; b.onclick = () => { b.blur(); f(); }; box.append(b); } box.hidden = false; }
  function step(k) { i = k; next = false; const s = S[k]; if (!s) { box.hidden = true; g.end(); lamp(); return; } show(s.text, `夜の守り方 ${k + 1} / ${S.length}　時間は止まっている`, [s.go ? [s.go, () => (next = true), "go"] : ["とばす", () => (next = true)], ["案内をやめる", stop]]); }
  function stop() { if (over) return; over = true; box.hidden = true; lamp(); g.end(); }
  step(0);
  return { get hold() { return !over && i < S.length; }, get step() { return i; }, get tip() { return tip; }, event(e) { if (e.k === "cough") coughed = true; if (e.k === "reply") replied = true; }, stop, /** とちゅうで画面を変えるとき（終わったことにはしない） */ drop() { over = true; box.hidden = true; lamp(); },
    tick() { if (over) return; if (G.over) return stop(); if (i < S.length) { if (next || S[i].ok?.()) step(i + 1); return lamp(S[i]?.hint?.()); }
      if (tip) { if (tip.ok?.() || G.t > tip.till) { tip = null; box.hidden = true; if (T.every((x) => x.used)) return stop(); } return lamp(tip?.hint); }
      tip = T.find((x) => !x.used && x.when()) ?? null; if (tip) { const x = tip; x.used = true; x.till = G.t + x.max; if (x.when === T[0].when) replied = false; show(x.text, "ヒント", [["わかった", () => (x.till = -1)], ["案内をやめる", stop]]); } } };
}
