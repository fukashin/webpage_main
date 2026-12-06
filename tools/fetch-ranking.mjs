// 毎日のビルド（.github/workflows/pages.yml）で、count.civildot.dev の順位を読んで src/_data/ranking.json に書く。
// 書くのはビルドの中だけで、リポジトリには残さない。読めなかったときは、いまのファイル（空なら PICK の並び）のまま。
// 決まりは docs/集計のしかた.md
import { readFileSync, writeFileSync } from "node:fs";

const API = "https://count.civildot.dev/v1/ranking";
const FILE = new URL("../src/_data/ranking.json", import.meta.url);
const SUB = { "1d": "昨日", "7d": "7日間", "30d": "30日間" };

try {
  const res = await fetch(API, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const [y, m, d] = String(data.updated || "").split("-").map(Number);
  const updated = data.updated ? `${m}月${d}日まで` : "";
  const periods = (data.periods || [])
    .filter((p) => p.items && p.items.length && SUB[p.key])
    .map((p) => ({ key: p.key, label: SUB[p.key], sub: SUB[p.key], updated, items: p.items }));
  const cur = JSON.parse(readFileSync(FILE, "utf8"));
  cur.periods = periods;
  writeFileSync(FILE, JSON.stringify(cur, null, 2) + "\n");
  console.log(`ranking: ${data.updated || "(まだ集計なし)"} / ${periods.map((p) => p.key + ":" + p.items.length).join(" ") || "PICK のまま"}`);
} catch (e) {
  console.log("ranking: 読めなかったので、いまのファイルのまま (" + e.message + ")");
}
