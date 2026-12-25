import { h, ext, loadData, draftBar } from "../lib/common.js";
const { draft, site } = await loadData("../meme");
if (draft) document.body.prepend(draftBar("../koukai/nosetai/"));
const r = site.renraku ?? {};
document.getElementById("contact").append(r.url ? ext({ t: r.t || "連絡用のページ", url: r.url }) : h("span", {}, "連絡先は準備中です。決まりしだい、ここに出します。"));

const frame = document.getElementById("frame"), tabs = [...document.querySelectorAll(".tabs button")];
const show = (k) => tabs.forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === k));
tabs.forEach((b) => b.addEventListener("click", () => { frame.src = b.dataset.k === "tamesu" ? "../asobu/?m=mihon&embed=1" : `../manabu/?m=mihon&embed=1&k=${b.dataset.k}#${b.dataset.k}`; show(b.dataset.k); }));
// 枠の中で進んだときも、左の印を合わせる
const follow = () => { const w = frame.contentWindow; const sync = () => show(w.location.pathname.includes("/asobu/") ? "tamesu" : w.location.hash.slice(1) || "shiru"); w.addEventListener("hashchange", sync); sync(); };
frame.addEventListener("load", follow);
if (frame.contentDocument?.readyState === "complete") follow();
