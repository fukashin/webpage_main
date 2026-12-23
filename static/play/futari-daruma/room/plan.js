// 部屋の地図と、できること。サーバー（何をするかを決める）と画面（動かす）の両方が読む。three は使わない。
// 向き yaw は度。0 = カメラの方（手前）、90 = 画面の右、180 = 奥、-90 = 画面の左。座標は m で、x は右、z は手前

// 場面（SCENES）ごとに地図を持ち、useScene(名前) で、下の ROOM・SPOTS・THINGS・DOS などの中身を入れ替える

/** 部屋の広さ（壁の内側）と、歩いてよい外枠 */
const rROOM = { x: 3.6, z0: -2.4, z1: 2.7, wall: 1.75, top: 3.95 };
const rFREE = { x0: -3, x1: 3, z0: -1.8, z1: 2.1 };

/** 場所。at: 立つ所、yaw: 着いたときの向き、sit: いすの高さ h と、後ろへ下がる長さ back、lean: 背もたれへのもたれ（度）、in: 座ったあと、いすごと前へ寄る長さ、edge・top: 立つ所からつくえの縁までの長さと、板の高さ、near: 家具の間へ入る手前の所 */
const rSPOTS = {
  center: { ja: "部屋のまん中", at: [0.05, 0.75], yaw: 0 },
  window: { ja: "窓のそば", at: [0.3, -1.78], yaw: 80 },
  shelf: { ja: "本だなの前", at: [-1.75, -1.45], yaw: 168 },
  record: { ja: "レコードの前", at: [-0.5, -1.4], yaw: 170 },
  plant: { ja: "植木のそば", at: [1.82, -1.62], yaw: 110 },
  box: { ja: "がらくた箱の前", at: [-1.85, 1.45], yaw: -62, low: 1 },
  desk: { ja: "つくえ", at: [-2.1, -0.2], yaw: -68, near: [-1.45, 0.5], sit: { h: 0.53, back: 0.32, lean: 2, in: 0.3, edge: 0.21, top: 0.783 } },
  sofa: { ja: "ソファー", at: [1.9, 0.25], yaw: -32, near: [1.4, 0.95], sit: { h: 0.48, back: 0.42, lean: 11 } },
};
/** 家具の置き場（中心 x z・幅 w・奥行き d・向き yaw・高さ h） */
const rTHINGS = {
  desk: { x: -2.6, z: 0, w: 1.5, d: 0.66, yaw: -68, h: 0.78 },
  chair: { x: -1.82, z: -0.31, w: 0.46, d: 0.46, yaw: -68, h: 0.53 },
  sofa: { x: 2.19, z: -0.21, w: 1.45, d: 0.82, yaw: -32, h: 0.48 },
  side: { x: 2.99, z: 0.42, w: 0.44, d: 0.44, yaw: -32, h: 0.46 },
  shelf: { x: -1.9, z: -2.18, w: 1.3, d: 0.34, yaw: 0, h: 1.62 },
  record: { x: -0.5, z: -2.12, w: 0.86, d: 0.42, yaw: 0, h: 0.62 },
  plant: { x: 2.5, z: -1.88, w: 0.44, d: 0.44, yaw: 0, h: 0.4 },
  box: { x: -2.36, z: 1.72, w: 0.74, d: 0.5, yaw: -62, h: 0.4 },
};

/** できること。spot: する場所（無ければ、いまいる所）、then: そこで支度をしてから向き直る向き、via: 先に寄る場所、sec: ふだん続ける長さ（秒の幅）、text: いまの様子の言い方、w: 気ままに選ぶときの出やすさ */
const rDOS = {
  talk: { ja: "おしゃべりをする", spot: "center", sec: [18, 40], text: "部屋のまん中で、こっちを見ている", w: 3 },
  look: { ja: "窓の外を見る", spot: "window", sec: [18, 45], text: "窓の外をながめている", w: 3 },
  read: { ja: "本を読む", spot: "sofa", via: "shelf", sec: [50, 120], text: "ソファーで本を読んでいる", w: 3 },
  tea: { ja: "お茶を飲む", spot: "sofa", sec: [30, 70], text: "ソファーでお茶を飲んでいる", w: 2.5 },
  nap: { ja: "うとうとする", spot: "sofa", sec: [30, 80], text: "ソファーでうとうとしている", w: 0.8, night: 3 },
  game: { ja: "ゲームをする", spot: "desk", sec: [50, 120], text: "つくえでゲームをしている", w: 3 },
  draw: { ja: "らくがきをする", spot: "desk", sec: [45, 100], text: "つくえでらくがきをしている", w: 2.5 },
  water: { ja: "水やりをする", spot: "plant", sec: [9, 14], text: "植木に水をやっている", w: 1.6, night: 0.2 },
  tidy: { ja: "がらくたを片付ける", spot: "box", sec: [18, 40], text: "がらくた箱の中を片付けている", w: 1.8 },
  music: { ja: "レコードを聞く", spot: "record", then: 14, sec: [25, 50], text: "レコードをかけて、ゆれている", w: 2 },
  stretch: { ja: "のびをする", sec: [4, 5], text: "のびをしている", w: 1.2 },
  stroll: { ja: "ぶらぶらする", sec: [2, 6], text: "部屋をぶらぶらしている", w: 1.6 },
};
const ALIAS = { 話す: "talk", おしゃべり: "talk", 窓: "look", 外を見る: "look", 読書: "read", 読む: "read", お茶: "tea", 昼寝: "nap", 寝る: "nap", ゲーム: "game", 落書き: "draw", らくがき: "draw", 絵を描く: "draw", 水やり: "water", 片付け: "tidy", 音楽: "music", レコード: "music", のび: "stretch", 散歩: "stroll", 歩く: "stroll", お参り: "pray", 焚き火: "warm", たき火: "warm", 空を見る: "look", 字を書く: "write", 書道: "write", 書き初め: "write", 大筆: "write", おみくじ: "omikuji", くじ: "omikuji", 除夜の鐘: "bell", 鐘: "bell", 初日の出: "hinode", 日の出: "hinode", 海を見る: "look", 貝がら: "shell", 薪: "wood", まき: "wood", 薪をくべる: "wood", マシュマロ: "marshmallow", 焼きマシュマロ: "marshmallow", 星: "stars", 星空: "stars", 流れ星: "stars", 火にあたる: "warm" };

// ---- 神社の境内。奥（z が小さい方）に鳥居と拝殿、手前の赤い敷物の上で大筆の字を書く ----
/** 字を書く紙: まん中 x・z、1 辺 l。mat: 敷物の 1 辺。up: 書きあげた紙を立てる所。pot: 墨のおけ */
export const PAPER = { x: 0, z: 0.5, l: 2.4, mat: 3.1, up: [-0.35, 1.62, -2.35], pot: [-1.95, 0.75] };
/** おみくじ: 台 x・z・高さ h、結ぶ所 rack（まん中と向き）。時刻（秒）: shake 箱をふる長さ、pop 棒が出る、open 紙を見せている長さ、reveal 結果を見せる、tie 結ぶ長さ */
export const KUJI = { x: -2.45, z: -0.35, h: 0.66, rack: [-2.2, -2.75, 35], shake: 5.9, pop: 3.7, open: 10.2, reveal: 3.7, tie: 4.6 };
/** 除夜の鐘: 鐘のまん中 x・z、first はじめの一打まで、every 次の一打まで（秒） */
export const BELL = { x: 5.0, z: -2.65, first: 3.6, every: 10 };
/** 初日の出: sec 見ている長さ、peek 太陽が顔を出す時刻（秒） */
export const SUN = { sec: 44, peek: 13 };
const shrine = {
  ja: "神社の境内",
  ROOM: { x: 6.2, z0: -30, z1: 6, wall: 6, top: 8, out: 1 }, FREE: { x0: -2.9, x1: 2.9, z0: -1.9, z1: 2.1 },
  SPOTS: {
    center: { ja: "境内のまん中", at: [0.05, 0.35], yaw: 0 },
    front: { ja: "拝殿の前", at: [0, -1.8], yaw: 180 },
    sky: { ja: "灯籠のそば", at: [-1.75, -1.15], yaw: -34 },
    fire: { ja: "焚き火のそば", at: [1.62, 0.1], yaw: 50 },
    pot: { ja: "墨のおけの前", at: [PAPER.pot[0], PAPER.pot[1] - 0.6], yaw: 0 },
    paper: { ja: "紙の上", at: [0, PAPER.z + 0.3], yaw: 0 },
    show: { ja: "書いた字の横", at: [1.3, -1.35], yaw: -8 },
    kuji: { ja: "おみくじの台", at: [KUJI.x, KUJI.z - 0.45], yaw: 8 },
    tie: { ja: "おみくじを結ぶ所", at: [-1.96, -2.41], yaw: -145 },
    bell: { ja: "鐘楼の前", at: [2.62, -2.65], yaw: 90 },
  },
  THINGS: { pot: { x: PAPER.pot[0], z: PAPER.pot[1], w: 0.36, d: 0.36, yaw: 0, h: 0.3 }, fire: { x: 2.3, z: 0.72, w: 0.62, d: 0.62, yaw: 0, h: 0.4 }, lampL: { x: -2.75, z: -1.75, w: 0.5, d: 0.5, yaw: 0, h: 1.7 }, lampR: { x: 2.75, z: -1.75, w: 0.5, d: 0.5, yaw: 0, h: 1.7 }, kuji: { x: KUJI.x, z: KUJI.z, w: 0.72, d: 0.36, yaw: 0, h: KUJI.h }, rack: { x: KUJI.rack[0], z: KUJI.rack[1], w: 1.24, d: 0.12, yaw: KUJI.rack[2], h: 1.5 }, kadoR: { x: 2.72, z: -3.55, w: 0.4, d: 0.4, yaw: 0, h: 1.3 } },
  DOS: {
    talk: { ja: "おしゃべりをする", spot: "center", sec: [18, 40], text: "神社の境内で、こっちを見ている", w: 3 },
    pray: { ja: "お参りをする", spot: "front", sec: [11, 12], text: "拝殿の前で、お参りをしている", w: 1.4 },
    warm: { ja: "焚き火にあたる", spot: "fire", sec: [25, 60], text: "焚き火にあたっている", w: 3 },
    look: { ja: "空をながめる", spot: "sky", sec: [14, 30], text: "灯籠のそばで、空をながめている", w: 2 },
    write: { ja: "大筆で字を書く", spot: "show", sec: [16, 26], text: "大きな筆で字を書いている", w: 1.2 },
    omikuji: { ja: "おみくじをひく", spot: "kuji", sec: [6, 10], text: "おみくじをひいている", w: 1.2 },
    bell: { ja: "除夜の鐘をつく", spot: "bell", sec: [32, 52], text: "鐘をついている", w: 0, night: 0.8 },
    stretch: { ja: "のびをする", sec: [4, 5], text: "のびをしている", w: 1 },
    stroll: { ja: "ぶらぶらする", sec: [2, 6], text: "境内をぶらぶらしている", w: 1.6 },
  },
  NODES: [[0.05, 0.6], [0.95, 0.75], [0.75, -0.6], [1.15, -1.15], [-0.75, 0.75], [-1.2, -0.4], [-1.0, 1.45], [0.6, 1.7], [-1.1, -1.1], [0, -1.5], [-2.5, 0.2], [-2.5, 1.6], [1.6, 1.75], [1.7, -2.6], [-1.2, -2.2], [-1.5, -0.85]],
};

// ---- 浜辺。奥（z が小さい方）が海で、沖の岩に鳥居が立つ。太陽は、鳥居の間から昇る ----
const beach = {
  ja: "鳥居の見える浜辺",
  ROOM: { x: 6.2, z0: -30, z1: 6, wall: 6, top: 8, out: 1 }, FREE: { x0: -2.9, x1: 2.9, z0: -1.9, z1: 2.1 },
  SPOTS: {
    center: { ja: "浜のまん中", at: [-0.3, 0.2], yaw: 0 },
    shore: { ja: "波うちぎわ", at: [-0.55, -1.9], yaw: 180 },
    sea: { ja: "海のよく見える所", at: [1.1, -1.5], yaw: 150 },
    shell: { ja: "貝がらの落ちている所", at: [-2.1, 0.78], yaw: 84, low: 1 },
    log: { ja: "流木", at: [1.56, 0.82], yaw: -58, near: [1.05, 1.15], sit: { h: 0.36, back: 0.4, lean: 2 } },
  },
  THINGS: { log: { x: 1.92, z: 0.6, w: 1.5, d: 0.34, yaw: -58, h: 0.36 } },
  DOS: {
    talk: { ja: "おしゃべりをする", spot: "center", sec: [18, 40], text: "浜辺で、こっちを見ている", w: 3 },
    look: { ja: "海をながめる", spot: "sea", sec: [16, 36], text: "海をながめている", w: 3 },
    rest: { ja: "流木にすわる", spot: "log", sec: [30, 70], text: "流木にすわって、波の音を聞いている", w: 2.5 },
    shell: { ja: "貝がらをさがす", spot: "shell", sec: [16, 34], text: "しゃがんで、貝がらをさがしている", w: 2 },
    hinode: { ja: "初日の出を見る", spot: "shore", sec: [12, 18], text: "日の出を見ている", w: 0, night: 1 },
    stretch: { ja: "のびをする", sec: [4, 5], text: "のびをしている", w: 1.2 },
    stroll: { ja: "ぶらぶらする", sec: [2, 6], text: "波うちぎわをぶらぶらしている", w: 1.8 },
  },
  NODES: [[0.05, 0.6], [0.6, 1.5], [0.75, -0.6], [-0.75, 0.75], [-1.2, -0.4], [-1.0, 1.45], [2.4, -0.5], [1.0, 1.9]],
};
// ---- 夜の森のキャンプ。まん中の焚き火を、丸太にすわって囲む。奥の左にテント ----
/** pick 薪をひろう長さ、toss 薪をほうる時刻、land 火に届くまで、cool 火が 1 段小さくなるまで（秒）、max 火の大きさの上限、stars 流れ星の時刻。roast: back 火から上げる、show 焼けぐあいを見せる、eat 食べる、sec 全部の長さ */
export const CAMP = { pick: 2.3, toss: 1.25, land: 0.46, cool: 90, max: 5, stars: [5, 12, 13.4, 22, 31], roast: { back: 12.6, show: 13.5, eat: 17.4, sec: 24 } };
/** マシュマロの焼けぐあいと、おまかせのときの出やすさ */
export const BAKES = { こんがり: 6, まっくろ: 2, まだ白い: 2 };
const camp = {
  ja: "夜の森のキャンプ", light: "night", // light: 「時計に合わせる」のときも、この明るさにする
  ROOM: { x: 6.2, z0: -30, z1: 6, wall: 6, top: 8, out: 1 }, FREE: { x0: -2.6, x1: 2.6, z0: -1.4, z1: 2.1 },
  SPOTS: {
    center: { ja: "焚き火の前の丸太", at: [-0.35, 0.02], yaw: 22, near: [-0.3, 0.42], sit: { h: 0.45, back: 0.42, lean: 2 } },
    fire: { ja: "焚き火のそば", at: [0.95, -0.12], yaw: -15 },
    pile: { ja: "薪の山の前", at: [1.6, -0.58], yaw: 74, low: 1 },
    field: { ja: "星のよく見える所", at: [-1.75, 1.15], yaw: 172 },
    tent: { ja: "テントの前", at: [-1.5, -1.05], yaw: 20 },
  },
  THINGS: { fire: { x: 0.72, z: 0.7, w: 0.84, d: 0.84, yaw: 0, h: 0.4 }, log: { x: -0.51, z: -0.37, w: 1.5, d: 0.36, yaw: 22, h: 0.45 }, pile: { x: 2.36, z: -0.36, w: 0.9, d: 0.56, yaw: -14, h: 0.6 }, crate: { x: -1.62, z: 0.12, w: 0.42, d: 0.34, yaw: 30, h: 0.34 }, tent: { x: -2.5, z: -2.7, w: 2.1, d: 2.4, yaw: 30, h: 1.4 } },
  DOS: {
    talk: { ja: "おしゃべりをする", spot: "center", sec: [18, 40], text: "焚き火の前にすわって、こっちを見ている", w: 3 },
    warm: { ja: "焚き火にあたる", spot: "fire", sec: [22, 50], text: "焚き火にあたっている", w: 2 },
    wood: { ja: "薪をくべる", spot: "fire", sec: [10, 18], text: "薪をくべている", w: 1.5 },
    marshmallow: { ja: "マシュマロを焼く", spot: "center", sec: [6, 12], text: "焚き火でマシュマロを焼いている", w: 1.5 },
    stars: { ja: "星をながめる", spot: "field", sec: [26, 38], text: "星空をながめている", w: 1.6 },
    stretch: { ja: "のびをする", sec: [4, 5], text: "のびをしている", w: 0.8 },
    stroll: { ja: "ぶらぶらする", sec: [2, 6], text: "焚き火のまわりをぶらぶらしている", w: 1 },
  },
  NODES: [[-0.25, 0.42], [-0.35, 1.2], [0.3, 1.75], [1.3, 1.75], [1.65, 0.75], [1.5, 0.1], [0.75, -0.35], [0.75, -0.95], [0.1, -1.25], [-0.7, -1.2], [-1.2, 1.0], [-0.85, 0.5]],
};
const rNODES = [[0.05, 0.6], [0.95, 0.75], [0.75, -0.6], [1.15, -1.15], [-0.75, 0.75], [-0.9, -0.55], [-1.0, 1.45], [0.6, 1.7], [-1.1, -1.1], [2.2, 1.55]];
export const SCENES = { room: { ja: "ドットちゃんの部屋", ROOM: rROOM, FREE: rFREE, SPOTS: rSPOTS, THINGS: rTHINGS, DOS: rDOS, NODES: rNODES }, shrine, beach, camp };
export const SCENE_NAMES = { 部屋: "room", 神社: "shrine", 浜辺: "beach", 海: "beach", キャンプ: "camp", 森: "camp", 夜の森: "camp", 焚き火: "camp" };
for (const k in SCENES) SCENE_NAMES[SCENES[k].ja] = k;

/** いまの場面の中身（useScene で入れ替わる） */
export const ROOM = {}, SPOTS = {}, THINGS = {}, DOS = {}, DO_NAMES = {}, SPOT_NAMES = {};
const FREE = {}; let NODES = rNODES;
export const now = { scene: null };
export function useScene(name) {
  const c = SCENES[name], fill = (o, v) => { for (const k in o) delete o[k]; Object.assign(o, v); };
  fill(ROOM, c.ROOM); fill(FREE, c.FREE); fill(SPOTS, c.SPOTS); fill(THINGS, c.THINGS); fill(DOS, c.DOS); NODES = c.NODES; now.scene = name;
  fill(DO_NAMES, Object.fromEntries([...Object.entries(ALIAS).filter(([, k]) => DOS[k]), ...Object.entries(DOS).map(([k, d]) => [d.ja, k])]));
  fill(SPOT_NAMES, Object.fromEntries(Object.entries(SPOTS).map(([k, p]) => [p.ja, k])));
}
useScene("room");
export const LIGHTS = { morning: "朝", day: "昼", evening: "夕方", night: "夜" };

export const WALK = 0.92; // 歩く速さ（m/秒）
export const SIT_SEC = 1.15; // 座る・立つのにかかる時間
export const IN_SEC = 1.1; // いすごと、つくえへ寄る・はなれるのにかかる時間
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---- 道さがし: 家具を体の分だけふくらませて、まっすぐ行けなければ、目印の点をつないでよけて行く ----
const local = (t, p) => { const a = (t.yaw * Math.PI) / 180, x = p[0] - t.x, z = p[1] - t.z; return [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)]; };
/** 点から家具までの近さ（いちばん近い物。中なら 0） */
export const gapAt = (p, skip = []) => Math.min(...Object.entries(THINGS).filter(([k]) => !skip.includes(k)).map(([, t]) => { const q = local(t, p); return Math.hypot(Math.max(0, Math.abs(q[0]) - t.w / 2), Math.max(0, Math.abs(q[1]) - t.d / 2)); }));
const BODY = 0.24;
const clear = (a, b) => { const n = Math.ceil(dist(a, b) / 0.06); for (let i = 1; i < n; i++) if (gapAt([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]) < BODY) return false; return true; };
/** 好きな所を、歩いて行ける所に直す。名前のある場所は、外枠の外でもそのまま */
export function clampFree([x, z]) {
  if (Object.values(SPOTS).some((s) => dist(s.at, [x, z]) < 0.02)) return [x, z];
  const p = [Math.max(FREE.x0, Math.min(FREE.x1, +x || 0)), Math.max(FREE.z0, Math.min(FREE.z1, +z || 0))];
  return gapAt(p) >= BODY ? p : NODES.reduce((a, b) => (dist(b, p) < dist(a, p) ? b : a));
}
const nearOf = (p) => Object.values(SPOTS).find((s) => s.near && dist(s.at, p) < 0.3)?.near ?? null;
/** a から b までの、通る点の並び（a は入れない、b は入れる） */
export function path(a, b) {
  if (dist(a, b) < 0.12) return [b];
  const na = nearOf(a), nb = nearOf(b), s = na ?? a, g = nb ?? b, head = na ? [na] : [], tail = nb ? [nb, b] : [b];
  if (clear(s, g)) return [...head, ...tail];
  const P = [s, ...NODES, g], D = P.map(() => Infinity), from = [], done = new Set(); D[0] = 0;
  for (;;) {
    let i = -1; P.forEach((_, j) => { if (!done.has(j) && D[j] < (i < 0 ? Infinity : D[i])) i = j; });
    if (i < 0 || i === P.length - 1) break;
    done.add(i);
    P.forEach((q, j) => { if (!done.has(j) && D[i] + dist(P[i], q) < D[j] && clear(P[i], q)) { D[j] = D[i] + dist(P[i], q); from[j] = i; } });
  }
  const mid = []; for (let j = from[P.length - 1]; j > 0; j = from[j]) mid.unshift(P[j]);
  return [...head, ...mid, ...tail];
}

const turned = (a, b) => Math.abs((a - b) - Math.round((a - b) / 360) * 360), over = (a, n) => Math.max(0, a - n) / 90;
/** 着くまでの見こみの秒数。大きく向きを変えるほど、ゆっくりになる（歩きはじめ 100 度・着いたあと 80 度を超えた分。部屋で計って合わせた）。from: { at, sit, yaw }（いまいる所）、stops: 寄る所の並び */
export function trip(from, stops) {
  let t = (from.sit ? SIT_SEC : 0) + (from.in ? IN_SEC : 0), p = from.at, yaw = from.yaw ?? 0;
  if (from.sit && stops.length === 1 && stops[0].sit && dist(p, stops[0].at) < 0.01) return 0.5; // 同じいすのまま
  stops.forEach((s, i) => {
    const L = path(p, s.at); let d = 0, q = p, y = yaw, first = null; for (const n of L) { const l = dist(q, n); if (l > 0.05) { y = (Math.atan2(n[0] - q[0], n[1] - q[1]) * 180) / Math.PI; first ??= turned(y, yaw); } d += l; q = n; }
    const end = s.yaw ?? y;
    t += d / WALK + (d > 0.12 ? 1.6 + 1.2 * over(first ?? 0, 100) + 1.45 * over(turned(end, y), 80) : 0.5 + turned(end, yaw) / 100) + (i < stops.length - 1 ? s.sec ?? 2.2 : 0) + (s.sit || s.low ? SIT_SEC : 0) + (s.sit?.in ? IN_SEC : 0);
    p = s.at; yaw = end;
  });
  return t;
}
