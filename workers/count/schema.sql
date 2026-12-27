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
-- ここから下は、アプリ（デスクトップ版）の記録とつながり（docs/アプリの記録.md）
CREATE TABLE IF NOT EXISTS links (   -- アプリの番号、または前に使っていたブラウザの番号 → いまの持ち主のブラウザの番号
  who TEXT PRIMARY KEY,
  bid TEXT NOT NULL,
  day TEXT NOT NULL,                 -- つないだ日
  off INTEGER NOT NULL DEFAULT 0     -- 1 = はずしたアプリ。勝った数は持ち主に残し、この番号からはもう受けない
);
CREATE INDEX IF NOT EXISTS links_bid ON links (bid);
CREATE TABLE IF NOT EXISTS link_codes ( -- つなぐときの8文字の番号（10分・1回限り）
  code  TEXT PRIMARY KEY,
  dev   TEXT NOT NULL,
  g     TEXT NOT NULL,
  n     TEXT NOT NULL,               -- アプリのあだ名の番号（JSON）
  until INTEGER NOT NULL,            -- UNIX 秒
  state TEXT NOT NULL                -- wait / linked
);
CREATE TABLE IF NOT EXISTS sums (    -- 足し算の板（boards.mjs の sum）の、1台ずつの元の数
  who TEXT NOT NULL,
  g   TEXT NOT NULL,
  b   TEXT NOT NULL,
  v   INTEGER NOT NULL,
  PRIMARY KEY (who, g, b)
);
CREATE TABLE IF NOT EXISTS used_tickets ( -- 使い終わった1回限りの番号
  nonce TEXT PRIMARY KEY,
  until INTEGER NOT NULL
);
