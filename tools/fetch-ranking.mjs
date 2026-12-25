// 毎日のビルド（.github/workflows/pages.yml）で、count.civildot.dev の順位を読んで src/_data/ranking.json に書く。
// 書くのはビルドの中だけで、リポジトリには残さない。読めなかったときは、いまのファイル（空ならおすすめの並び）のまま。
// 決まりは docs/集計のしかた.md
import { readFileSync, writeFileSync } from "node:fs";

const API = "https://count.civildot.dev/v1/ranking";
const FILE = new URL("../src/_data/ranking.json", import.meta.url);
const START = "2026-12-31"; // 全部のゲームを数え始めた 12/25 から7日分がそろう日。それまでは順位を出さず、おすすめの並びのまま
const PERIOD = "7d"; // サイトに出すのは、昨日までの7日間だけ（2026-12-24 ユーザー「1週間ごとにしよう」）

try {
  const res = await fetch(API, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const md = (day) => String(day).split("-").slice(1).map(Number).join("/");
  const periods = (data.periods || [])
    .filter((p) => p.key === PERIOD && data.updated >= START && p.items && p.items.length)
    .map((p) => ({ key: p.key, label: "今週", updated: p.from ? `${md(p.from)}〜${md(data.updated)}` : `${md(data.updated)}まで`, items: p.items }));
  const cur = JSON.parse(readFileSync(FILE, "utf8"));
  cur.periods = periods;
  writeFileSync(FILE, JSON.stringify(cur, null, 2) + "\n");
  console.log(`ranking: ${data.updated || "(まだ集計なし)"} / ${periods.map((p) => p.key + ":" + p.items.length).join(" ") || "おすすめの並びのまま"}`);
} catch (e) {
  console.log("ranking: 読めなかったので、いまのファイルのまま (" + e.message + ")");
}
