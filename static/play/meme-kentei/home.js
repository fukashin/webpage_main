// 表紙: 学ぶ順にならんだ答案用紙。塗りつぶした丸で、どこまで来たかが分かる
import { h, loadData, rec, stepsOf, needOf, doneAll, nextKey, hasRef, reasons, canTry, resetAll, draftBar } from "./lib/common.js?v=36205f6e";
import { TYPES } from "./lib/rule.js?v=36205f6e";

const app = document.getElementById("app");
const { draft, site, all, course } = await loadData("./meme");
if (draft) document.body.prepend(draftBar("./koukai/"));

const link = (m, key) => key === "tamesu" ? `./asobu/?m=${m.id}` : `./manabu/?m=${m.id}#${key ?? "shiru"}`;
const STEP = { shiru: "まず読んでみる", kotsu: "コツを習う", tamesu: "声で試す" };

function ovals(m) {
  const need = needOf(m).map((s) => s.key);
  return h("span", { class: "ovals" }, stepsOf(m).map((s) => {
    const on = !!rec(m.id)[s.key], open = need.includes(s.key);
    return h("span", {}, h("span", { class: `oval${on ? " on" : ""}`, "aria-label": `${s.t}${on ? " すみ" : ""}` }, s.n), open ? s.t : "募集中");
  }));
}

function question(m, no) {
  const best = rec(m.id).best;
  const why = draft ? reasons(m) : [];
  return h("li", { class: "q" },
    h("a", { class: "go", href: link(m, nextKey(m)) },
      h("span", { class: "no" }, no),
      h("span", {},
        h("span", { class: "w" }, m.title),
        m.type !== "A" && h("span", { class: `badge ${m.type}` }, TYPES[m.type]?.name ?? "?"),
        why.length > 0 && h("span", { class: "badge draft" }, "下書き"),
        h("span", { class: "sub", style: "display:block" }, best ? h("span", { class: "best" }, `自己ベスト ${best.total} 点`) : rec(m.id).shiru ? m.imi : m.doko)),
      ovals(m)),
    why.length > 0 && h("p", { class: "whynot" }, `公開に出ない理由: ${why.join("、")}`));
}

function render() {
  const next = course.find((m) => !doneAll(m));
  const nk = next && nextKey(next);
  const learned = course.filter(doneAll).length;
  const groups = [];
  for (const m of course) { const g = groups.find((x) => x.kyu === m.kyu); g ? g.list.push(m) : groups.push({ kyu: m.kyu, list: [m] }); }
  let no = 0;
  app.replaceChildren(...[
    h("div", { class: "topline" }, h("a", { class: "name", href: "https://civildot.dev/" }, "ドットピア"), h("span", { class: "sp" }), h("span", { class: "sub" }, course.length ? `学びおわり ${learned} / ${course.length} 本` : "ミーム募集中")),
    h("section", { class: "hero" },
      h("div", {},
        h("h1", {}, "ミーム検定", h("small", {}, "（仮）")),
        h("p", {}, "元ネタはよく知らない。でも、ちょっと勉強してみたい。そんな人のための検定です。意味を知って、言い方を習って、最後は自分の声でどこまで似せられるかを試します。")),
      h("ol", { class: "how" },
        h("li", {}, h("span", { class: "oval on" }, "1"), h("span", {}, h("b", {}, "知る"), "元ネタと使いどころ")),
        h("li", {}, h("span", { class: "oval on" }, "2"), h("span", {}, h("b", {}, "コツ"), "高さ・間・声色の作り方")),
        h("li", {}, h("span", { class: "oval on" }, "3"), h("span", {}, h("b", {}, "試す"), "録音して、再現度を見る")))),
    course.length === 0
      ? [
        all.some((m) => m.id === "mihon") && h("section", { class: "nextup" },
          h("div", { class: "g" }, h("div", { class: "sub" }, "まずは、架空の見本で"), h("div", { class: "w" }, "はい、見本でーす！")),
          h("a", { class: "btn main", href: "./asobu/?m=mihon" }, "声で試す"), h("a", { class: "btn", href: "./manabu/?m=mihon" }, "知るところから")),
        h("section", { class: "wanted", style: "margin-top:28px" }, h("b", {}, "載せるミームを募集しています"), h("p", {}, "ご本人の許可をもらえたものから、順に出していきます。"), h("p", { style: "margin-top:12px" }, h("a", { class: "btn main", href: "./nosetai/" }, "自分のミームを載せたい方へ")))]
      : next
        ? h("section", { class: "nextup" },
          h("div", { class: "g" }, h("div", { class: "sub" }, learned || Object.keys(rec(next.id)).length ? "つづきはここから" : "まずはここから"), h("div", { class: "w" }, next.title)),
          h("a", { class: "btn main", href: link(next, nk) }, STEP[nk]))
        : h("section", { class: "nextup" }, h("div", { class: "g" }, h("div", { class: "w" }, "全問、学びおわりました"), h("div", { class: "sub" }, "気に入った 1 本で、自己ベストを伸ばしてみてください。"))),
    ...groups.map((g) => h("section", { class: "kyu" },
      h("header", {}, h("h2", {}, g.kyu), h("span", { class: "sub" }, site.kyu?.[g.kyu] ?? "")),
      g.list.every(doneAll) && h("div", { class: "hanko", "aria-label": `${g.kyu} 合格` }, "合格"),
      h("ol", { class: "qs" }, g.list.map((m) => question(m, ++no))))),
    course.length > 0 && h("section", { class: "wanted", style: "margin-top:32px" }, h("b", {}, "載せるミームを募集しています"), h("p", {}, "音声と、名前と、短い説明文だけで大丈夫です。"), h("p", { style: "margin-top:12px" }, h("a", { class: "btn main", href: "./nosetai/" }, "自分のミームを載せたい方へ"))),
    h("footer", { class: "foot" },
      h("p", {}, "録音した声は、このブラウザーの中だけで採点します。どこにも送りません。学んだ印と自己ベストも、この端末の中だけに残ります。"),
      h("p", {}, h("a", { href: "./nosetai/" }, "ミームの持ち主の方へ: 載せませんか・取り下げもできます")),
      draft && h("p", {}, h("a", { href: "./rokuon/" }, "お手本を録って遊ぶ"), "（作る人用・この PC の中だけ）"),
      h("p", {}, h("button", { class: "plain", onclick: () => { if (confirm("学んだ印と自己ベストを、全部消しますか？")) { resetAll(); render(); } } }, "学んだ印を全部消す"))),
  ].flat(9).filter(Boolean));
}
render();
window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
