import { h, loadData, draftBar } from "../lib/common.js?v=36205f6e";
const { draft, site } = await loadData("../meme");
if (draft) document.body.prepend(draftBar("../koukai/nosetai/"));
const r = site.renraku ?? {};
document.getElementById("contact").append(r.url ? h("a", { class: "btn main", href: r.url, target: "_blank", rel: "noopener" }, r.t || "連絡する") : h("span", {}, "連絡先は準備中です。決まりしだい、ここに出します。"));

const copy = document.getElementById("copy"), rei = document.getElementById("rei");
copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(rei.textContent); copy.textContent = "コピーしました"; }
  catch { getSelection().selectAllChildren(rei); copy.textContent = "選びました。コピーしてください"; }
  setTimeout(() => (copy.textContent = "この文をコピー"), 2500);
});
