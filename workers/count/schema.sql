-- count.civildot.dev の表（名前・IP・Cookie は持たない）
CREATE TABLE IF NOT EXISTS plays (   -- 日ごと・作品ごとの「遊ばれた回数」
  day TEXT NOT NULL,                 -- 日本時間の日付 YYYY-MM-DD
  g   TEXT NOT NULL,                 -- 作品名（works.json の slug）
  n   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, g)
);
CREATE TABLE IF NOT EXISTS totals (  -- 作品ごとの「これまでの合計」（plays と違って消さない。数だけ）
  g TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS live (    -- 「いま◯人」: タブの使い捨て番号と最後の合図の時刻
  g  TEXT NOT NULL,
  id TEXT NOT NULL,
  t  INTEGER NOT NULL,               -- UNIX 秒
  PRIMARY KEY (g, id)
);
CREATE INDEX IF NOT EXISTS live_t ON live (t);
CREATE TABLE IF NOT EXISTS ranks (   -- 毎日の順位（前の日と比べて ▲▼ を出すため）
  day    TEXT NOT NULL,              -- この日までで集計
  period TEXT NOT NULL,              -- 1d / 7d / 30d
  g      TEXT NOT NULL,
  rank   INTEGER NOT NULL,
  prev   INTEGER,                    -- 前の日の順位（なければ NULL = NEW）
  PRIMARY KEY (day, period, g)
);
CREATE TABLE IF NOT EXISTS scores (  -- 人の記録: 同じブラウザ・同じ板は、1日にいちばんよい値を1つだけ
  g   TEXT NOT NULL,
  b   TEXT NOT NULL,                 -- 板の名前（src/boards.mjs）
  day TEXT NOT NULL,                 -- 日本時間の日付
  bid TEXT NOT NULL,                 -- ブラウザの番号（でたらめな16けた。外には出さない）
  v   INTEGER NOT NULL,              -- 時間はミリ秒
  PRIMARY KEY (g, b, day, bid)
);
CREATE INDEX IF NOT EXISTS scores_day ON scores (day);
CREATE INDEX IF NOT EXISTS scores_bid ON scores (bid);
CREATE TABLE IF NOT EXISTS players ( -- ブラウザの番号と、自動で作ったあだ名
  bid  TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
