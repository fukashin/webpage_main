// 身ぶりの部品。数字は「ふだんの立ち方」からのずれ（度。px・py・pz は cm）。
// 通り道: 体 px py pz ry rz / 背 sx sy sz / 首と頭 hx（うなずき+）hy（左向き+）hz（かしげ）/ 肩 uL uR
// 腕 L と R は鏡: f 前へ・y 内へ・r 上へ（-71 が下ろした形。ここは足す量）・t 内ひねり・e ひじ・w 手首ひねり・h 手首・c 指のまげ・i 人さし指だけのまげ
// face: その間だけ重ねる表情。d: 全体の長さ（秒）。k: [時刻, {通り道: 値}]。書いていない通り道は 0 へもどる
const both = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (k.endsWith("_") ? [[k.slice(0, -1) + "L", v], [k.slice(0, -1) + "R", v]] : [[k, v]])));
const K = (list) => list.map(([t, o]) => [t, both(o)]); // "f_" のように書くと、左右の両方

const THINK = { sz: -2, sx: 2, hy: -8, hz: -10, px: 1, uR: 3, fR: 38, yR: 8, rR: 2, eR: 128, tR: 22, wR: -30, cR: 45, iR: -35, fL: 26, yL: 10, eL: 88, tL: 52, cL: 25 };
const TEASE = { sx: 7, sy: -6, hx: -4, hz: -11, hy: 4, px: -1, uR: 3, fR: 34, rR: 10, eR: 104, tR: -34, cR: 78, iR: -78, fL: -10, rL: 20, eL: 72, tL: 42, cL: 72, uL: 5 };
const HIPS = { f_: -10, r_: 20, e_: 72, t_: 42, c_: 72, u_: 7 };
const SHY = { f_: 24, y_: 8, e_: 62, t_: 46, c_: 40, u_: 6 };
const WAVE = { sz: 3, hz: 7, px: -1, uR: 5, rR: 18, fR: 26, eR: 112, tR: -90, wR: 8 };
const BELLY = { f_: 22, e_: 72, t_: 38, c_: 35 };
const BANZAI = { t_: -84, c_: 78 };

export const ACTS = {
  // --- Motion17 と同じ名前（配信側がすでに送っている） ---
  surprise: { ja: "おどろく", d: 1.7, face: { surprised_eye: 1, brow_surprised: 1, surprised_mouth: 0.8 }, k: K([
    [0.1, { py: -2.5, sx: 4, hx: 5 }],
    [0.26, { py: 3, sx: -8, hx: -9, pz: -2, u_: 9, f_: 22, r_: 8, e_: 88, t_: -8, w_: -40, c_: -10 }],
    [1.05, { sx: -5, hx: -5, pz: -1.5, u_: 6, f_: 20, r_: 6, e_: 82, t_: -6, w_: -40 }]]) },
  disappointed: { ja: "がっかり", d: 2.8, face: { sad_eye: 0.8, brow_sad: 1, sad_mouth: 0.9 }, k: K([
    [0.25, { py: 0.6, sx: -3, hx: -5, u_: 5 }],
    [0.8, { py: -2.4, sx: 15, hx: 11, u_: -5, f_: 17, hz: 4 }],
    [1.3, { py: -2.4, sx: 15, hx: 12, hy: 8, u_: -5, f_: 17 }],
    [1.8, { py: -2.2, sx: 14, hx: 11, hy: -7, u_: -5, f_: 16 }]]) },
  stretch: { ja: "のび", d: 3.2, face: { blink_smile: 0.9, relaxed_mouth: 0.8 }, k: K([
    [0.7, { py: 1.5, sx: -6, hx: -8, u_: 14, r_: 125, y_: 14, e_: 38, t_: -70 }],
    [1.6, { py: 2.2, sx: -9, sz: 5, hx: -10, hz: 5, u_: 16, r_: 130, y_: 14, e_: 30, t_: -70 }],
    [2.2, { py: 1.6, sx: -6, sz: -4, hx: -7, u_: 14, r_: 122, y_: 14, e_: 38, t_: -70 }]]) },
  shock: { ja: "大びっくり", d: 2.2, face: { surprised_eye: 1, brow_surprised: 1, surprised_mouth: 1 }, k: K([
    [0.14, { py: -6, sx: 8, hx: 8, f_: -12 }],
    [0.34, { py: 9, sx: -9, hx: -10, u_: 12, r_: 62, e_: 70, t_: -78, c_: -15 }],
    [0.56, { py: -4, sx: 2, hx: 2, u_: 8, r_: 54, e_: 74, t_: -74, c_: -15 }],
    [1.4, { sx: -5, hx: -5, u_: 8, r_: 46, e_: 78, t_: -70 }]]) },
  puff: { ja: "ぷんぷん", d: 2.6, face: { angry_eye: 0.9, brow_angry: 1, sad_mouth: 0.8 }, k: K([
    [0.3, { ...HIPS, sx: 3, hx: 6 }],
    [0.6, { ...HIPS, py: -1.2, sx: 4, hx: 9, r_: 24 }],
    [0.85, { ...HIPS, py: 0.8, sx: 2, hx: 4 }],
    [1.1, { ...HIPS, py: -1.2, sx: 4, hx: 8, r_: 24 }],
    [1.9, { ...HIPS, sx: 1, sy: 10, hx: -4, hy: 24, hz: -4 }]]) },
  // --- 新しく足した物 ---
  wave: { ja: "手をふる", d: 2.9, face: { happy_eye: 0.7, brow_happy: 1, happy_mouth: 0.75 }, k: K([
    [0.45, { ...WAVE }],
    [0.75, { ...WAVE, eR: 98, hR: -14 }], [1.05, { ...WAVE, eR: 126, hR: 14, hz: 5 }],
    [1.35, { ...WAVE, eR: 98, hR: -14 }], [1.65, { ...WAVE, eR: 126, hR: 14, hz: 5 }],
    [2.0, { ...WAVE, eR: 108 }]]) },
  nod: { ja: "うなずく", d: 1.3, k: K([[0.2, { hx: 14, sx: 2 }], [0.42, { hx: -2 }], [0.66, { hx: 11, sx: 1.5 }], [0.9, { hx: 0 }]]) },
  shake: { ja: "首を横にふる", d: 1.5, k: K([[0.2, { hy: 17 }], [0.48, { hy: -17 }], [0.76, { hy: 13 }], [1.02, { hy: -8 }]]) },
  think: { ja: "考える", d: 3.4, face: { relaxed_eye: 0.25, brow_sad: 0.4 }, gaze: [-14, -16], k: K([
    [0.55, { ...THINK, hx: -2 }], [1.6, { ...THINK, hx: 1, hz: -12 }], [2.6, { ...THINK, hx: -3, hz: -8 }]]) },
  laugh: { ja: "わらう", d: 2.4, face: { blink_smile: 1, happy_mouth: 0.9, brow_happy: 1 }, k: K([
    [0.22, { ...BELLY, sx: -4, hx: -7, u_: 5 }],
    [0.45, { ...BELLY, py: -1.2, sx: 6, hx: 8, u_: 8 }], [0.66, { ...BELLY, py: 0.2, sx: 4, hx: 4, u_: 4 }],
    [0.88, { ...BELLY, py: -1.2, sx: 7, hx: 9, u_: 8 }], [1.1, { ...BELLY, py: 0.2, sx: 5, hx: 5, u_: 4 }],
    [1.35, { ...BELLY, py: -1, sx: 6, hx: 8, u_: 7 }], [1.7, { sx: 2, hx: 2, f_: 12, e_: 46, t_: 25, c_: 20 }]]) },
  cheer: { ja: "やったー", d: 2.4, face: { happy_eye: 0.6, brow_happy: 1, happy_mouth: 1 }, k: K([
    [0.18, { py: -5, sx: 7, hx: 6, f_: -14, e_: 30, c_: 70 }],
    [0.42, { ...BANZAI, py: 8, sx: -6, hx: -8, u_: 14, r_: 112, e_: 34 }],
    [0.68, { ...BANZAI, py: -3, sx: 2, u_: 10, r_: 92, e_: 62 }],
    [0.94, { ...BANZAI, py: 5, sx: -5, hx: -7, u_: 14, r_: 112, e_: 34 }],
    [1.25, { ...BANZAI, py: -1, sx: -3, hx: -4, u_: 12, r_: 104, e_: 44 }],
    [1.6, { ...BANZAI, sx: -3, hz: 5, hx: -4, u_: 12, r_: 102, e_: 46 }]]) },
  fist: { ja: "よし！", d: 1.8, face: { brow_angry: 0.35, happy_mouth: 0.5, happy_eye: 0.3 }, k: K([
    [0.22, { sx: -2, sy: -6, hx: -3, uR: 4, fR: 30, rR: 8, eR: 72, tR: -18, cR: 80 }],
    [0.42, { py: -1.6, sx: 5, sy: 6, hx: 7, uR: 5, fR: 22, rR: 4, eR: 122, tR: -22, wR: 50, cR: 85 }],
    [1.1, { py: -0.8, sx: 3, sy: 4, hx: 2, uR: 4, fR: 22, rR: 4, eR: 118, tR: -22, wR: 50, cR: 85 }]]) },
  point: { ja: "指さす", d: 2.0, face: { happy_eye: 0.3, brow_happy: 0.6 }, k: K([
    [0.25, { sy: -7, hx: -2, fR: 30, eR: 96, cR: 80, iR: -10, tR: 4 }],
    [0.46, { sy: 9, sx: 4, hy: -4, hx: 2, uR: 5, fR: 72, yR: 4, rR: 2, eR: 4, cR: 82, iR: -82 }],
    [1.3, { sy: 8, sx: 3, hy: -4, hz: 5, uR: 4, fR: 70, yR: 4, rR: 2, eR: 7, cR: 82, iR: -82 }]]) },
  bow: { ja: "おじぎ", d: 2.4, lid: 0.9, face: { relaxed_mouth: 0.7 }, k: K([
    [0.6, { sx: 30, hx: 10, f_: 30, y_: 4, e_: 28, t_: 34, pz: -5 }], [1.2, { sx: 31, hx: 11, f_: 30, y_: 4, e_: 28, t_: 34, pz: -5 }]]) },
  tilt: { ja: "首をかしげる", d: 1.9, face: { brow_surprised: 0.5 }, k: K([[0.35, { hz: 16, hy: 5, sz: 2, px: 0.6 }], [1.2, { hz: 17, hy: 6, sz: 2, px: 0.6 }]]) },
  shy: { ja: "てれる", d: 3.0, face: { brow_sad: 0.5, relaxed_eye: 0.3, relaxed_mouth: 0.8 }, gaze: [16, 18], k: K([
    [0.45, { ...SHY, ry: 6, sy: 6, hy: 15, hx: 9, hz: 6 }], [1.1, { ...SHY, ry: -3, sy: -3, hy: 11, hx: 11, hz: 8 }],
    [1.75, { ...SHY, ry: 4, sy: 5, hy: 14, hx: 9, hz: 6 }], [2.2, { hy: 5, hx: 4, u_: 2, f_: 14, e_: 38, t_: 28, c_: 25 }]]) },
  tease: { ja: "からかう", d: 2.4, face: { relaxed_eye: 0.35, relaxed_mouth: 1 }, wink: [0.5, 1.2], k: K([
    [0.4, TEASE], [0.8, { ...TEASE, eR: 96, tR: -28, hz: -13 }], [1.2, { ...TEASE, eR: 108, tR: -38 }], [1.7, { ...TEASE, eR: 100, tR: -32 }]]) },
};
export const ACT_NAMES = { 驚く: "surprise", 驚き: "surprise", 落胆: "disappointed", 伸縮: "stretch", 口の伸縮: "stretch", ぷくっと: "puff", 頬: "puff", 頬を膨らます: "puff" };
for (const k in ACTS) ACT_NAMES[ACTS[k].ja] = k;

// 話している間に、はさむ小さな身ぶり（同じ物は続けない）
export const BEATS = [
  { d: 1.3, k: K([[0.3, { fR: 20, eR: 66, tR: 2, wR: -35, cR: -5, hx: 3 }], [0.75, { fR: 18, eR: 58, tR: -6, wR: -45, cR: -8 }]]) },
  { d: 1.3, k: K([[0.3, { fL: 20, eL: 66, tL: 2, wL: -35, cL: -5, hx: 3 }], [0.75, { fL: 18, eL: 58, tL: -6, wL: -45, cL: -8 }]]) },
  { d: 1.5, k: K([[0.35, { f_: 18, e_: 62, t_: -8, w_: -45, u_: 2, sx: -1 }], [0.85, { f_: 16, e_: 54, t_: -14, w_: -50 }]]) },
  { d: 1.1, k: K([[0.3, { hz: 7, sz: 1.5 }], [0.7, { hz: 6 }]]) },
  { d: 1.1, k: K([[0.3, { hz: -7, sz: -1.5 }], [0.7, { hz: -6 }]]) },
  { d: 0.9, k: K([[0.2, { hx: 7, sx: 2 }], [0.45, { hx: -1 }]]) },
  { d: 1.4, k: K([[0.35, { sx: 4, pz: 1, hx: -2, fR: 24, eR: 78, tR: 8, cR: 60, iR: -55 }], [0.8, { sx: 3, fR: 22, eR: 70, tR: 6, cR: 60, iR: -55 }]]) },
];

// 気分 8 つ: face = 保つ表情（mouth は黙っている間だけ）、pose = 保つ姿勢、act = 気分が変わったときに 1 回だけする身ぶり（候補）、hop = ゆれの元気さ
export const MOODS = {
  ふつう: { face: {}, pose: {}, act: [], hop: 1 },
  うれしい: { face: { happy_eye: 0.45, brow_happy: 1 }, mouth: { happy_mouth: 0.55 }, pose: both({ sx: -2, hx: -2, u_: 1 }), act: ["cheer", "laugh", "fist"], hop: 1.5 },
  くやしい: { face: { angry_eye: 0.45, brow_sad: 0.8 }, mouth: { sad_mouth: 1 }, pose: both({ sx: 3, hx: 6, u_: 4, c_: 60, e_: 10 }), act: ["disappointed"], hop: 0.7 },
  おこ: { face: { angry_eye: 0.9, brow_angry: 1 }, mouth: { sad_mouth: 0.7 }, pose: both({ sx: 3, hx: 5, u_: 4, c_: 60, e_: 8 }), act: ["puff"], hop: 0.9 },
  かなしい: { face: { sad_eye: 0.9, brow_sad: 1 }, mouth: { sad_mouth: 0.8 }, pose: both({ sx: 5, hx: 9, hz: 3, u_: -3, f_: 5 }), gaze: [0, 8], act: ["disappointed"], hop: 0.5 },
  びっくり: { face: { surprised_eye: 0.9, brow_surprised: 1 }, mouth: { surprised_mouth: 0.5 }, pose: both({ sx: -3, hx: -3, u_: 3 }), act: ["surprise"], hop: 1 },
  てれ: { face: { relaxed_eye: 0.25, brow_sad: 0.5 }, mouth: { relaxed_mouth: 0.9 }, pose: both({ hx: 5, hy: 7, hz: 5, u_: 3, f_: 8, e_: 14, t_: 18 }), gaze: [10, 8], act: ["shy"], hop: 0.9 },
  からかい: { face: { relaxed_eye: 0.3, brow_happy: 0.5 }, mouth: { relaxed_mouth: 1 }, pose: { sx: 3, hz: -5, hx: -2 }, act: ["tease"], hop: 1.1 },
};
export const MOOD_NAMES = { neutral: "ふつう", happy: "うれしい", frustrated: "くやしい", angry: "おこ", sad: "かなしい", surprised: "びっくり", shy: "てれ", tease: "からかい", 通常: "ふつう", 笑顔: "うれしい", 驚き: "びっくり", がっかり: "かなしい", ぷく顔: "おこ" };
