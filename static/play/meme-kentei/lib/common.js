// どの画面でも使う物: データの読みこみ・学んだ印・部品づくり
import { isPublic, reasons, canTry } from "./rule.js?v=36205f6e";

// 文字はすべて textContent で入れる（JSON の中身を HTML として読まない）
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style") e.style.cssText = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c);
  return e;
}
// 外のページへのリンク（http・https だけ）
export function ext(s) {
  if (!/^https?:\/\//.test(s.url ?? "")) return h("span", {}, s.t);
  return h("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.t, h("small", {}, ` ${new URL(s.url).hostname}`));
}

// 撮影用の表示（PV 用）: ?pv=1 で始まり、このタブを閉じるか ?pv=0 で終わる。下書きも出るが、下書きの印や作る人用の案内を出さない
let shooting = false;
try {
  const pv = new URLSearchParams(location.search).get("pv");
  if (pv != null) sessionStorage.setItem("memekentei.pv", pv === "1" ? "1" : "");
  shooting = sessionStorage.getItem("memekentei.pv") === "1";
} catch { /* 使えない設定なら、ふつうの表示 */ }

// base: meme フォルダーへの道。下書きを見せるのは、手元のサーバーが mode: "draft" と書いたときだけ。
// まちがって下書き入りの JSON を外に置いても、ここでもう一度落とす
export async function loadData(base) {
  const d = await (await fetch(`${base}/meme.json`, { cache: "no-store" })).json();
  const draft = d.mode === "draft";
  // 公開用の JSON からは「許可の記録の場所」を抜いてあるので、その欄だけ補ってから判定する
  const ok = (m) => isPublic(d.mode === "public" ? { ...m, kyoka: { ...m.kyoka, kiroku: "-" } } : m);
  const all = draft ? d.memes : d.memes.filter(ok);
  // お手本のファイルが本当にあるかを、一覧のうちに確かめる（仮の音も無いものだけ）
  await Promise.all(all.filter((m) => canTry(m) && m.audio && !m.karioto?.length).map(async (m) => { try { if (!(await fetch(`${base}/${m.audio}`, { method: "HEAD", cache: "no-store" })).ok) m._ref = null; } catch { m._ref = null; } }));
  return { draft: draft && !shooting, site: d.site ?? {}, all, course: all.filter((m) => !m.mihon) };
}
export { reasons, canTry };

// ---- 学んだ印と自己ベスト（この端末の中だけ） ----
const KEY = "memekentei.v1";
let store = {};
try { store = JSON.parse(localStorage.getItem(KEY) || "{}") ?? {}; } catch { store = {}; }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* 残せない設定でも遊べる */ } };
export const rec = (id) => store[id] ?? {};
export function mark(id, key) { if (rec(id)[key]) return false; store[id] = { ...rec(id), [key]: 1 }; keep(); return true; }
// お手本が録り直されたら（src が変わったら）、前の点とはくらべない
export function saveBest(id, best) {
  const old = rec(id).best;
  if (old && old.src === best.src && old.total >= best.total) return false;
  store[id] = { ...rec(id), best }; keep();
  return true;
}
export function resetAll() { store = {}; keep(); }

// そのミームで踏む段階
export const STEPS = [
  { key: "shiru", n: "1", t: "知る" },
  { key: "kotsu", n: "2", t: "コツ" },
  { key: "tamesu", n: "3", t: "試す" },
];
// audio の名前だけ書いてあってファイルがまだ無いとき（_ref が null）も「募集中」にする
export const hasRef = (m) => m._ref !== undefined ? !!m._ref : !!(m.audio || m.karioto?.length);
export const stepsOf = (m) => (canTry(m) ? STEPS : STEPS.slice(0, 1));
// 印が全部そろうか（お手本がまだ無いものは、知る・コツまで）
export const needOf = (m) => (canTry(m) ? (hasRef(m) ? STEPS : STEPS.slice(0, 2)) : STEPS.slice(0, 1));
export const doneAll = (m) => needOf(m).every((s) => rec(m.id)[s.key]);
export const nextKey = (m) => needOf(m).find((s) => !rec(m.id)[s.key])?.key ?? null;

export function toast(msg) { const t = h("div", { class: "toast", role: "status" }, msg); document.body.append(t); setTimeout(() => t.remove(), 2400); }
export const draftBar = (link) => h("div", { class: "draftbar" }, "手元の表示です。下書きも見えています。", h("a", { href: link }, "公開したときの見え方"), h("a", { href: `?${new URLSearchParams([...new URLSearchParams(location.search)].filter(([k]) => k !== "pv").concat([["pv", "1"]]))}${location.hash}` }, "撮影用の表示"));
