// 記録の板（作品ごと3つまで。面ごとの板は group を付けると、まとめて1つと数える）と、自動のあだ名の言葉。決まりは docs/スコアとランキングの決まり.md
// 受け口（index.js）と、サイトのビルド（src/_data/boards.js）が同じこの1つを読む。各ゲームの BOARDS と中身をそろえる。
// kind: count（個数）/ points（点）/ time（ミリ秒）。order: high（大きいほど上）/ low（小さいほど上）。1つ目の板を、トップに出す。
// sum: 足し算の板（これまでの合計を送る板）。アプリやほかのブラウザーとつなぐと、1台ずつの数を足す。アプリからは、勝ち1回につき受け口が1足す（docs/アプリの記録.md）。
// rate: アプリから受ける速さの板だけに付ける。ゲームの時計の、実際の時間に対するいちばん速い進み方。ゲームの速さの設定を変えたら、ここも直す。
// group: 同じ名前の板は、作品ページで1つの枠にまとめ、pick（「ステージ2」など）で選ばせる。
const count = (label, unit, max, min = 1) => ({ label, kind: "count", order: "high", unit, min, max });
const points = (label, max, min = 1) => ({ label, kind: "points", order: "high", unit: "点", min, max });
const time = (label, min, max) => ({ label, kind: "time", order: "low", unit: "", min, max });

// ボイスタクトの、面に勝つまでの速さ。[面, 制限時間（秒）]。7面は時間まで守る面なので無い
const VT_RATE = 1.015; // PACE 0.7 × 設定「とてもはやい」1.45（dotchan-duel の rules.mjs と index.html）
const VT_FAST = [[1, 600], [2, 360], [3, 420], [4, 480], [5, 600], [6, 480], [8, 540], [9, 210], [10, 600], [11, 480], [12, 420], [13, 600], [14, 540], [15, 600]];

export const BOARDS = {
  kawamuki: {
    day: count("1日にむいた個数", "個", 3000),
    trial: time("ためしむきの時間（りんご1個）", 3000, 600000),
    total: count("これまでにむいた個数", "個", 1000000),
  },
  "wanawana-run": {
    stage1: time("ステージ1のクリア時間", 5000, 30000),
    total: time("全ステージの合計時間", 30000, 180000),
    miss: { label: "全クリアまでの失敗", kind: "count", order: "low", unit: "回", min: 0, max: 999 },
  },
  "tokyo-rift": {
    kills: count("1回の出撃で倒した数", "体", 99999),
    wins: count("1キャラでの鎮圧回数", "回", 9999),
  },
  "voice-tact": {
    wins: { ...count("ひとりで勝った回数", "回", 9999), sum: true },
    ...Object.fromEntries(VT_FAST.map(([n, s]) => ["fast" + n, { ...time(`ステージ${n}に勝つまでの時間`, 5000, s * 1000), rate: VT_RATE, group: "勝つまでの時間", pick: "ステージ" + n }])),
  },
  "futari-daruma": {
    run: points("続けて遊んだ合計点", 20000),
    daruma: points("1面 ふたりでだるまさん", 20000),
    flags: points("2面 ふたりで旗揚げ", 20000),
  },
  zukan: {
    best: points("1枚の最高点", 100),
    hits: count("1日に当てた数", "枚", 300),
  },
  banzuke: { topics: count("つけた番付の数", "題", 500) },
  rasuichi: { wins: count("勝った回数", "回", 9999) },
  nurikae: { wins: count("1位になった回数", "回", 9999) },
  magire: { plays: count("遊んだ回数", "回", 9999) },
};

// あだ名は「様子＋生き物＋2けた」。ブラウザは番号だけを送り、言葉はここで付ける（自由な文字は受け取らない）
export const LOOKS = "あおい あかい きいろい しろい くろい みどりの むらさきの ももいろの きんいろの ぎんいろの ねむい げんきな のんびり いそがしい おだやかな まじめな きままな すばやい ゆっくりな ふわふわの もこもこの ぴかぴかの きらきらの つやつやの まんまる ちいさな おおきな ほがらかな しずかな にぎやかな やさしい ゆうかんな ふしぎな うきうきの わくわくの はらぺこ さむがりの あつがりの はやおきの よふかしの".split(" ");
export const ANIMALS = "キツネ タヌキ ペンギン ウサギ ネコ イヌ リス クマ パンダ コアラ カワウソ ラッコ アザラシ イルカ クジラ カメ カエル フクロウ スズメ ツバメ ハト アヒル ヒヨコ ニワトリ ヒツジ ヤギ ウマ シカ キリン ゾウ ライオン トラ カピバラ ハムスター ハリネズミ モグラ アルパカ ラクダ ペリカン フラミンゴ".split(" ");

/** n = [様子の番号, 生き物の番号, 10〜99]。外れていれば null */
export function nameOf(n) {
  if (!Array.isArray(n) || n.length !== 3 || !n.every(Number.isInteger)) return null;
  const [a, b, k] = n;
  if (!LOOKS[a] || !ANIMALS[b] || k < 10 || k > 99) return null;
  return LOOKS[a] + ANIMALS[b] + k;
}
