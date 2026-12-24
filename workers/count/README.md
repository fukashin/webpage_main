# count.civildot.dev

各ゲーム共通の「遊ばれた回数」と「いま◯人」の受け口（Cloudflare Workers + D1）。決まりは [docs/集計のしかた.md](../../docs/集計のしかた.md)。

- `src/index.js` … 受け口（`/v1/c.js`・`/v1/play`・`/v1/beat`・`/v1/leave`・`/v1/live`・`/v1/ranking`・`/v1/daily`）と毎時の掃除・毎日 0:05（日本時間）の順位づくり
- `src/boards.mjs` … 人の記録（スコア）の板と、あだ名の言葉。サイトのビルドも読む
- `src/client/c.js` … ゲームに入れる1行が読むスクリプト（文字列として埋め込んで返す）
- `schema.sql` … D1（`civildot-count`）の表

## 反映

```
cd workers/count
wrangler d1 execute civildot-count --remote --file schema.sql   # 表を足したときだけ
wrangler deploy
```

## 手元で試す

```
wrangler d1 execute civildot-count --local --file schema.sql
wrangler dev --port 8790 --test-scheduled
```

c.js は https のページでしか数えない（localhost では何もしない）。
