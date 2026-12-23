// 部屋の中で体を動かす係: 歩く・向きを変える・座る・しゃがむ、と、していること（本を読む など）の姿勢。
// 足は「床に置いた所」を覚えていて、すべらない。腰の高さと足首の場所から、ひざの曲げを計算する
import * as T from "three";
import { SPOTS, WALK, SIT_SEC, IN_SEC, clampFree, path } from "./plan.js";
import { REF, cyc, lin } from "./gait.js";
import { makeHands } from "./hands.js";
import { makeLap, LAP } from "./lap.js";

const D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (x) => ((x = clamp(x, 0, 1)), x * x * (3 - 2 * x));
const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2, to = (a, b, k) => a + (b - a) * Math.min(1, k);
const both = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (k.endsWith("_") ? [[k + "L", v], [k + "R", v]].map(([a, x]) => [a.replace("_", ""), x]) : [[k, v]])));

/** お参りの時刻 → 手を合わせる強さと、拍手で開く割合 */
const prayHands = (t) => [ease((t - 4) / 0.45) * ease((8.5 - t) / 0.4), (t > 4.55 && t < 4.95) || (t > 5.15 && t < 5.5) ? Math.sin(((t < 5 ? t - 4.55 : t - 5.15) / 0.38) * Math.PI) : 0];
/** していることの姿勢。pose: 保つ形（motions.mjs と同じ書き方）、live: 時刻 → 足す形、gaze: 目、face: 表情、lid: まぶた、hip: 座ったまま腰から前へ出る角度（背中を丸めずに前へ出るため）、prop: 持つ物、hands: 手がふさがっている、lap: hands でも、座っていればひざの上に置く手の場所 [左, 右]（0 = 置かない） */
export const POSES = {
  talk: { pose: {} },
  look: { pose: { sx: 4, hx: -5, sy: 6, hy: 17, fL: 26, rL: 6, eL: 34, tL: 14, wL: -18, fR: -6, eR: 8, cR: 12 }, live: (t) => ({ hy: Math.sin(t * 0.23) * 13, hz: Math.sin(t * 0.17 + 1) * 5 }), gaze: [0, -7], face: { relaxed_mouth: 0.6 } },
  shelf: { pose: { hx: -4, uR: 8, fR: 62, rR: 24, eR: 42, tR: -34, cR: 10 }, live: (t) => ({ hy: Math.sin(t * 2.1) * 10, fR: Math.sin(t * 2.6) * 7 }), gaze: [0, -8], hands: 1 },
  read: { pose: both({ f_: 25, y_: 3, e_: 70, t_: 16, w_: -14, c_: 32, hx: 22, sx: 5 }), live: (t) => { const p = t % 11, turn = p > 9.6 ? Math.sin(((p - 9.6) / 1.4) * Math.PI) : 0; return { hy: Math.sin(t * 0.9) * 3, yR: turn * 12, eR: turn * 16, hR: -turn * 18 }; }, gaze: [0, 15], prop: "book", hands: 1 },
  tea: { pose: { hx: 3, fR: 30, yR: 4, eR: 88, tR: 4, cR: 46, fL: 24, eL: 62, tL: 40, cL: 24 }, live: (t) => { const p = t % 9, s = ease((p - 4.4) / 1.1) * ease((8.2 - p) / 1.1); return { fR: s * 10, yR: s * 16, rR: s * 14, eR: s * 30, tR: -s * 4, hx: -s * 5 }; /* カップが口に届く形（計算で合わせた） */ }, lidLive: (t) => { const p = t % 9; return ease((p - 5.3) / 0.4) * ease((7.4 - p) / 0.5) * 0.9; }, face: { relaxed_mouth: 0.8 }, prop: "mug", hands: 1, lap: [LAP.f, 0] },
  nap: { pose: both({ hx: 19, hz: 13, sx: 8, sz: 4, f_: 20, e_: 62, t_: 46, c_: 34 }), live: (t) => { const p = t % 13, k = p > 10 ? Math.sin(((p - 10) / 3) * Math.PI) : 0; return { hx: Math.sin(t * 0.8) * 2 + k * 8, sx: Math.sin(t * 0.8) * 1.6 }; }, lid: 1, face: { relaxed_mouth: 0.5 }, hands: 1, lap: [LAP.f, LAP.f] },
  game: { hip: 5, pose: { sx: -4, hx: -2, hy: -5, fR: 29, yR: 12, rR: 13.5, eR: 78, tR: 10, wR: -10, cR: 44, fL: 34.5, yL: 1, rL: 6, eL: 76, tL: 17.5, wL: -10, cL: 44 }, live: (t) => { const b = Math.sin(t * 0.31) > 0.55 ? 1 : 0; return { hz: Math.sin(t * 1.1) * 3 + b * 6, sz: b * 4, sx: b * 3, iR: Math.sin(t * 13) * 9, iL: Math.sin(t * 9.3) * 8, eR: Math.sin(t * 2.2) * 1.5 }; }, gaze: [-3, 9], prop: "pad", hands: 1 },
  draw: { hip: 11, pose: { sx: -5, hx: 9, hz: -4, fR: 39, yR: 5.5, rR: 17, eR: 76, tR: 27.5, cR: 52, iR: -12, fL: 36.5, yL: 2, rL: 31, eL: 82.5, tL: 30, cL: 16 }, live: (t) => {
    // えんぴつの先を紙の上で動かす。x: 右左、z: 奥と手前、up: 紙から上げる（cm）。1cm 動かす角度は、計算で合わせた。ときどき手を止めて、顔を上げる
    const u = Math.sin(t * 0.5) > -0.6 ? 1 : 0, x = (Math.sin(t * 6.1) * 1.1 + Math.sin(t * 0.37) * 1.6) * u, z = (Math.sin(t * 4.3) * 0.9 + Math.sin(t * 0.53) * 1.2) * u, up = u ? 0 : 3;
    return { fR: 0.51 * x + 1.43 * z + 0.89 * up, yR: x + 0.79 * z, rR: -1.23 * x - 1.19 * z, eR: -0.3 * x - 2.91 * z + 0.89 * up, tR: 0.39 * x - 0.42 * z - 0.54 * up, hx: u ? 0 : -12, hz: u ? 0 : 11 };
  }, gaze: [0, 14], prop: "pencil", hands: 1 },
  water: { pose: { sx: 7, hx: 8, uR: 4, fR: 46, eR: 26, tR: 6, cR: 78, fL: 12, eL: 30, tL: 30 }, live: (t) => { const s = ease((t - 0.7) / 0.8); return { wR: -s * 24, hR: s * 12, tR: -s * 16, yR: Math.sin(t * 1.4) * 5 * s }; }, gaze: [0, 10], face: { happy_eye: 0.25, relaxed_mouth: 0.8 }, prop: "can", hands: 1 },
  tidy: { pose: both({ sx: 27, hx: 8, f_: 40, e_: 22, t_: 14, c_: 34 }), live: (t) => { const a = Math.sin(t * 1.5), l = Math.max(0, Math.sin(t * 0.42)) ** 4; return { fR: a * 11 + l * 16, eR: -a * 12 + l * 44, fL: -a * 11, eL: a * 12, sy: a * 5, hx: -l * 5, tR: -l * 22 }; }, gaze: [0, 14], hands: 1 },
  music: { pose: both({ f_: 10, e_: 52, t_: 14, c_: 40, hx: -2 }), live: (t) => { const b = t * Math.PI * 1.55, s = Math.sin(b / 2); return { px: s * 2.6, rz: s * 2.2, sz: -s * 4, hz: s * 7, py: -Math.abs(Math.cos(b / 2)) * 1.4, fL: s * 10, fR: -s * 10, eL: s * 8, eR: -s * 8, hx: Math.abs(s) * 4 }; }, lid: 0, face: { blink_smile: 0.85, happy_mouth: 0.45 } },
  // ---- 神社 ----
  warm: { pose: both({ sx: 7, hx: 7, f_: 46, y_: 4, e_: 34, t_: 26, w_: -38, c_: 8 }), live: (t) => { const p = t % 9, r = p > 6.4 ? Math.sin(((p - 6.4) / 2.6) * Math.PI) : 0, q = r * Math.sin(t * 13); return { fL: q * 7, fR: -q * 7, yL: r * 15, yR: r * 15, wL: r * 34, wR: r * 34, hx: Math.sin(t * 0.7) * 2 }; /* ときどき手をこする */ }, gaze: [0, 10], face: { relaxed_mouth: 0.7, happy_eye: 0.2 }, hands: 1 },
  // お参り: 二礼・二拍手・一礼
  pray: { pose: {}, live: (t) => { const bow = (a, l = 1.5) => { const k = (t - a) / l; return k > 0 && k < 1 ? Math.min(1, Math.sin(Math.PI * k) * 1.5) : 0; }, B = bow(0.4) + bow(2.1) + bow(8.6, 1.7), [j, c] = prayHands(t); return both({ sx: B * 36, hx: B * 12 + j * 9, f_: j * 37, y_: j * (15 - c * 17), r_: j * 5, e_: j * 78, t_: j * 22, w_: -j * 8, c_: -j * 16 }); }, lidLive: (t) => ease((t - 5.7) / 0.3) * ease((8.4 - t) / 0.3), hands: 1 },
  dip: { pose: both({ sx: 9, hx: 17, c_: 58 }), live: (t, b) => b.writer?.live() ?? {}, gaze: [0, 16], hands: 1 },
  write: { pose: both({ sx: 11, hx: 15, py: -3.4, c_: 58 }), live: (t, b) => b.writer?.live() ?? {}, gaze: [0, 14], face: { brow_down: 0.2 }, hands: 1 },
  show: { pose: { sx: -4, hx: -5, hy: -4, cR: 58, uL: 4, fL: -14, rL: 34, eL: 96, yL: 30, tL: 60, wL: 10, cL: 40 }, live: (t) => ({ hz: Math.sin(t * 0.9) * 4 }), gaze: [0, 0], face: { happy_eye: 0.5, happy_mouth: 0.5 }, hands: 1 },
  // おみくじ・鐘・日の出: 動きは、それぞれの係（kuji.mjs・bell.mjs・beach.mjs）が決める
  shake: { pose: {}, live: (t, b) => b.rigs.kuji?.live(t) ?? {}, gaze: [0, 12], face: (b) => b.rigs.kuji?.face(), hands: 1 },
  open: { pose: {}, live: (t, b) => b.rigs.kuji?.live(t) ?? {}, gaze: [0, 4], face: (b) => b.rigs.kuji?.face(), hands: 1 },
  tie: { pose: {}, live: (t, b) => b.rigs.kuji?.live(t) ?? {}, gaze: [0, 2], face: { relaxed_mouth: 0.7 }, hands: 1 },
  bell: { pose: {}, live: (t, b) => b.rigs.bell?.live(t) ?? {}, lidLive: (t, b) => b.rigs.bell?.lid() ?? 0, gaze: [0, 2], face: { brow_down: 0.15, relaxed_mouth: 0.3 }, hands: 1 },
  dawn: { pose: {}, live: (t, b) => b.rigs.sun?.live(t) ?? {}, lidLive: (t, b) => b.rigs.sun?.lid(t) ?? 0, gaze: [0, -3], face: (b) => b.rigs.sun?.face(), hands: 1 },
  // ---- 夜の森のキャンプ: 動きは camp.mjs が決める ----
  pick: { pose: both({ sx: 24, hx: 8, f_: 40, e_: 20 }), live: (t, b) => b.rigs.camp?.live(t) ?? {}, gaze: [0, 14], hands: 1 },
  toss: { pose: {}, live: (t, b) => b.rigs.camp?.live(t) ?? {}, gaze: [0, 8], face: (b) => b.rigs.camp?.face(), hands: 1 },
  roast: { pose: {}, live: (t, b) => b.rigs.camp?.live(t) ?? {}, gaze: [4, 8], face: (b) => b.rigs.camp?.face(), hands: 1 },
  stars: { pose: {}, live: (t, b) => b.rigs.camp?.live(t) ?? {}, gaze: [0, -9], face: (b) => b.rigs.camp?.face(), hands: 1 },
  // ---- 浜辺 ----
  rest: { pose: both({ sx: -3, hx: -2, f_: 26, e_: 46, t_: 20, c_: 22 }), live: (t) => ({ hy: 24 + Math.sin(t * 0.21) * 16, hz: Math.sin(t * 0.33) * 5 }), gaze: [6, 0], face: { relaxed_mouth: 0.7 }, hands: 1, lap: [LAP.f, LAP.f] },
  shell: { pose: both({ sx: 24, hx: 12, f_: 40, e_: 20, t_: 14, c_: 30 }), live: (t) => { const a = Math.sin(t * 1.1), p = t % 8, l = ease((p - 5) / 0.6) * ease((7.6 - p) / 0.6); return { fR: a * 9 * (1 - l) + l * 22, yR: a * 8 * (1 - l), eR: l * 66, tR: l * 16, cR: l * 24, hx: -l * 10, hy: a * 8 * (1 - l), fL: -a * 5 }; }, gaze: [0, 14], face: { relaxed_mouth: 0.7, happy_eye: 0.15 }, hands: 1 },
};

/** 歩きの形は、人の歩きを計った手本（gait.mjs）から取る。ここは、その使いぐあい。
 * lean: 腰からの前かたむき（度。背中はまっすぐのまま）、open: 胸を起こす角度（度。＋ で背すじがのびる）、chin: 首を後ろへ引く角度（度。顔の向きは変わらない）、back: 胸を起こした分、腕を後ろへもどす角度（度）、hair: 歩く体に髪がついてくる割合（0 = 風になびく、1 = まったく流れない）、arm: 腕のふりを手本の何倍にするか、sway: 腰の左右・前後・上下の動きを手本の何倍にするか、
 * turn: 曲がるときに足を速める割合、side: 足がこれより横（m）に残ったら、すぐ踏みかえる、sync: 拍子を足の場所に合わせる速さ */
let LEG = 0.869, ANKLE = 0.161; // ドットちゃんの、もも＋すねの長さと、足首の高さ（m）
/** ほかの体のとき（avatar.mjs が、読みこんだモデルから測って渡す） */ export const setLegs = (leg, ankle) => { LEG = leg; ANKLE = ankle; };
/** 向きの変え方。人が歩いて曲がる 38 回（100STYLE の Neutral_FW・Neutral_TR1。tools/turn_from_bvh.py）に合わせた。人は、行きたい方へ先に足を開いて着き、そこへ腰がついていく。
 * rate: 腰の回る速さの上限（rad/秒）、acc: 回りはじめ・終わりの加速（rad/秒²）、in・out: 曲がる内側・外側の足を、着いた何秒あとの腰の向きまで開いておくか、twist: 床の足と腰のねじれがこれを超えたら踏みかえる（rad）、hold: 1 歩のあいだに、床の足がねじれてよい大きさ（rad。小さいほど小またで速く踏みかえる）、crab: 体の向きと進む向きのずれの上限（rad） */
export const TURN = { rate: 1.8, acc: 3.7, in: 0.1, out: 0.15, twist: 0.6, hold: 0.6, crab: 0.6 };
export const GAIT = { lean: 2, open: 4, chin: 9, back: 7, hair: 0.7, arm: 1.5, sway: 1, turn: 0.2, side: 0.2, sync: 14 };

export function makeBody(rand = Math.random) {
  const b = { x: SPOTS.center.at[0], z: SPOTS.center.at[1], yaw: 0, v: 0, yawV: 0, sit: 0, low: 0, near: 0, hip: 0, doing: "talk", doT: 0, pose: "talk", poseK: 1, queue: [], target: null, walk: 0, big: 0, a: 0, phase: 0, seat: { h: 0.48, back: 0.42, lean: 11 }, writer: null, rigs: {}, mv: [0, 0], cam: [0, 1.6, 7], attend: 0, attendAt: -9, t: 0, place: "center", gaze: null, lid: 0, quiet: false, onAct: () => {},
    hurry: 0, hurryW: 0, brace: 0, braceW: 0, focus: 0, peek: 0, nod: 0, tuck: 0, bow: 0 }; // focus: していることに集中して、話していてもカメラを向かない（0〜1）、hurry: 焦って早足（0〜1。W は、なりたい値）、brace: 腰を落として身がまえる（0〜1）、tuck: すぐ前に物があるとき、その 2 つの腕を前へ出さない（0〜1）、bow: 手をのばすときに上体を前へたおす角度（度）、peek・nod: 顔を横・下へ向ける角度（度）
  const feet = [1, -1].map((s) => ({ s, x: b.x + 0.085 * s, z: b.z - 0.04, yaw: 0, k: -1, dur: 0.3, from: [0, 0, 0], pitch: 0, y: 0 }));
  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), hq = new T.Quaternion(), iq = new T.Quaternion(), qU = new T.Quaternion(), qL = new T.Quaternion(), qF = new T.Quaternion(), m4 = new T.Matrix4(), e = new T.Euler();
  const H = new T.Vector3(), A = new T.Vector3(), u = new T.Vector3(), k = new T.Vector3(), th = new T.Vector3(), sh = new T.Vector3(), sd = new T.Vector3(), zz = new T.Vector3(), yy = new T.Vector3();
  let root = null, drop = 0, dropV = 0, rest = null, bodyYawWant = null, sawAct = null;

  /** 何をするか。stops: 寄る所の並び [{ at, yaw, sit, low, pose, place, sec }] */
  b.go = (stops, doing) => { b.queue = stops.map((s) => ({ ...s })); b.doing = doing; b.target = null; b.doT = 0; b.pose = null; };
  /** いま向いている方のまま、その場で止まる（行き先を今の場所にすると、行きすぎた分をもどろうとして振り向いてしまう） */
  b.halt = () => { b.queue = []; b.pose = null; b.target = { at: [b.x, b.z], yaw: b.yaw / D, there: true, fix: true, sec: 999, place: b.place }; };
  b.put = (stop, doing) => { // 途中から開いた画面用: 歩かずに、その場所へ置く
    Object.assign(b, { x: stop.at[0], z: stop.at[1], yaw: stop.yaw * D, v: 0, queue: [], target: { ...stop, there: true }, doing, pose: stop.pose, doT: 1, place: stop.place, sit: stop.sit ? 1 : 0, low: stop.low ? 1 : 0 });
    b.near = 0; if (stop.sit) { b.seat = stop.sit; if (b.seat.in) slide(1); }
    for (const f of feet) { const h = home(f); Object.assign(f, { x: h[0], z: h[1], yaw: b.yaw, k: -1 }); }
  };
  /** いすごと、つくえへ寄る（0 = はなれた所、1 = 寄った所） */
  const slide = (n) => { const d = (ease(n) - ease(b.near)) * (b.seat.in ?? 0); b.near = n; b.x += Math.sin(b.yaw) * d; b.z += Math.cos(b.yaw) * d; };
  const home = (f, yaw = b.yaw, x = b.x, z = b.z) => {
    const w = 0.085 - 0.01 * b.walk + 0.03 * b.sit + 0.05 * b.low + (b.wide ?? 0), fw = -0.04 + 0.1 * b.sit;
    return [x + Math.cos(yaw) * w * f.s + Math.sin(yaw) * fw, z - Math.sin(yaw) * w * f.s + Math.cos(yaw) * fw];
  };

  /** 腰を回す速さの次の値。人と同じくらいの加速で回りはじめ、止まる所へなめらかに合わせる */
  const spin = (w, off, dt) => { const m = Math.abs(off), want = Math.sign(off) * Math.min(TURN.rate, Math.sqrt(1.5 * TURN.acc * m), m * 5); return w + clamp((want - w) * Math.min(1, dt * 12), -TURN.acc * 1.25 * dt, TURN.acc * 1.25 * dt); };
  /** 場所 s から見た、向きたい方と速さ。着いていれば [着いたときの向き, null]。i: 道の何番目へ向かっているか */
  const aim = (s, g, i) => {
    const last = i === g.way.length - 1, dx = g.way[i][0] - s.x, dz = g.way[i][1] - s.z, d = Math.hypot(dx, dz) + (last ? 0 : g.tight ? 0.25 : 0.6); if (d <= 0.07) return [g.yaw * D, null];
    const y = Math.atan2(dx, dz), off = Math.abs(wrap(y - s.yaw)); return [y, Math.min(g.speed ?? WALK, Math.sqrt(2 * 1.1 * (1 + 0.7 * b.hurry) * Math.max(0, d - 0.03)) + 0.1) * clamp(1.2 - off * 0.8, off > (g.tight ? 0.9 : 1.6) ? 0 : 0.14, 1)];
  };
  /** 進む向き。体の向きから大きくは外れない（横歩きにしない）。着くまぎわの小さな寄せだけは自由 */
  const heading = (s, g, i) => { if (!g?.way?.length || g.there || i < g.way.length - 1) return s.yaw; const dx = g.way[i][0] - s.x, dz = g.way[i][1] - s.z, m = TURN.crab + (Math.PI - TURN.crab) * clamp((0.3 - Math.hypot(dx, dz)) / 0.2, 0, 1); return s.yaw + clamp(wrap(Math.atan2(dx, dz) - s.yaw), -m, m); };
  /** 物の中へ入らない: b.solids（[x, z, 半径] の並びを返す）があれば、丸の外へ押しもどす */
  const keep = (s) => { if (b.solids) for (const [x, z, r] of b.solids()) { const dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz); if (d < r && d > 1e-4) { s.x = x + (dx / d) * r; s.z = z + (dz / d) * r; } } };
  /** t 秒後の、体の場所と向き（足を着く所を決めるため、動きを先に計算してみる） */
  const ahead = (t, g, hold) => {
    const s = { x: b.x, z: b.z, yaw: b.yaw, v: b.v, w: b.yawV }, n = Math.max(1, Math.ceil(t / 0.05)), h = t / n; let i = 0; const go = g && !g.there && g.way;
    for (let k = 0; k < n; k++) {
      let y = hold, v = 0; if (go) { while (i < g.way.length - 1 && Math.hypot(g.way[i][0] - s.x, g.way[i][1] - s.z) < (g.tight ? 0.16 : 0.34)) i++; [y, v] = aim(s, g, i); }
      s.v += clamp((v ?? 0) - s.v, -2.4 * (1 + 0.6 * b.hurry) * h, 1.7 * (1 + 0.8 * b.hurry) * h); s.w = spin(s.w, wrap(y - s.yaw), h); s.yaw += s.w * h; const d = heading(s, g, i); s.x += Math.sin(d) * s.v * h; s.z += Math.cos(d) * s.v * h; keep(s); s.dir = d;
    }
    return s;
  };

  function move(dt) {
    if (!b.target && b.queue.length) { b.target = b.queue.shift(); b.target.wait = 0; b.pose = null;
      const n = b.target; if (((n.sit && b.sit === 1) || n.fix) && n.place === b.place) { n.there = true; b.pose = n.pose ?? null; b.doT = 0; } } // 同じいす・同じ台で次のことをするなら、そのまま続ける
    const g = b.target;
    const want = g?.there ? 1 : 0, seated = b.sit > 0.001 || b.low > 0.001;
    // 座る・立つ・しゃがむ
    const sitW = (g?.there && g.sit) || b.near > 0 ? 1 : 0, lowW = g?.there && g.low ? 1 : 0;
    b.sit = clamp(b.sit + Math.sign(sitW - b.sit) * Math.min(Math.abs(sitW - b.sit), dt / SIT_SEC), 0, 1);
    b.low = clamp(b.low + Math.sign(lowW - b.low) * Math.min(Math.abs(lowW - b.low), dt / SIT_SEC), 0, 1);
    // いすごと寄るのは座りきってから。立つときは、先に下がる
    if (b.seat.in && b.sit === 1) { const n = g?.there && g.sit ? 1 : 0; if (n !== b.near) slide(clamp(b.near + Math.sign(n - b.near) * Math.min(Math.abs(n - b.near), dt / IN_SEC), 0, 1)); }
    let vw = 0, yawW = b.yaw;
    if (g && !g.there) {
      if (seated) g.way = null;
      g.way ??= path([b.x, b.z], g.at);
      while (g.way.length > 1 && Math.hypot(g.way[0][0] - b.x, g.way[0][1] - b.z) < (g.tight ? 0.16 : 0.34)) g.way.shift(); // 角は、手前から次へ向きはじめる
      const want = aim(b, g, 0);
      if (seated) { /* 立ち上がるまで待つ */ }
      else if (want[1] !== null) [yawW, vw] = want;
      else {
        yawW = want[0];
        if (Math.abs(wrap(yawW - b.yaw)) < 0.05 && b.v < 0.06 && feet.every((f) => f.k < 0)) {
          g.wait += dt;
          if (g.wait > 0.1) { g.there = true; b.pose = g.pose ?? null; b.doT = 0; b.place = g.place; if (g.sit) b.seat = g.sit; if (g.act) b.onAct(g.act); }
        }
      }
    } else if (g?.there) {
      // 立ってしていることの間は、話すときに体ごとカメラへ向く
      const camYaw = Math.atan2(b.cam[0] - b.x, b.cam[2] - b.z), face = !g.sit && !g.low && !g.write && !g.fix && b.attend > 0.5 && b.talkFor > 0.5;
      if (bodyYawWant == null ? face : b.attend > 0.2) bodyYawWant = camYaw + clamp(wrap(g.yaw * D - camYaw), -0.5, 0.5); else bodyYawWant = null;
      if (!g.sit && !g.low) yawW = bodyYawWant ?? g.yaw * D;
      const lead = g.write ? b.writer : g.track ? b.rigs[g.track] : null;
      if (lead) { // 筆の先やつなの動きを追って、向きを変えずに足を運ぶ
        const L = lead.place(b.doT), w = lead.quick; ["x", "z"].forEach((c, i) => { b.mv[i] += ((L[i] - b[c]) * w * w - 2 * w * b.mv[i]) * dt; }); const sp = Math.hypot(...b.mv), m = Math.min(1, (lead.max ?? 0.85) / (sp || 1)); b.mv[0] *= m; b.mv[1] *= m;
      }
      if (b.queue.length && b.doT > (g.sec ?? 2.2)) { b.target = null; }
    }
    if (!(g?.there && (g.write || g.track))) { const k = Math.max(0, 1 - dt * 6); b.mv[0] *= k; b.mv[1] *= k; } b.x += b.mv[0] * dt; b.z += b.mv[1] * dt; const slip = Math.hypot(...b.mv);
    const dv = clamp(vw - b.v, -2.4 * (1 + 0.6 * b.hurry) * dt, 1.7 * (1 + 0.8 * b.hurry) * dt); b.v += dv; b.a = to(b.a, dv / dt, dt * 14);
    b.yawV = spin(b.yawV, wrap(yawW - b.yaw), dt); b.yaw = wrap(b.yaw + b.yawV * dt);
    const dir = heading(b, g, 0); b.x += Math.sin(dir) * b.v * dt; b.z += Math.cos(dir) * b.v * dt; keep(b);
    if (want || b.doT) b.doT += dt;

    // --- 足 ---
    const walking = b.v > 0.14, begin = walking && !b.going; b.going = walking;
    b.walk = to(b.walk, walking ? 1 : 0, dt * 6);
    const full = REF.stride * LEG, step = full * (0.42 + 0.58 * clamp(b.v / WALK, 0, 1.2)) * (1 - 0.12 * b.hurry), Tc = clamp(step / Math.max(0.2, b.v), 0.9 - 0.3 * b.hurry, 1.35 - 0.35 * b.hurry) / (1 + GAIT.turn * Math.min(1, Math.abs(b.yawV) / 3)); // 1 周期で進む長さと時間。曲がるときは小またで早く踏みかえる
    /** t 秒後までに進む長さと、その時の歩幅（速さが変わっている途中も見こむ） */
    const soon = (t) => { const a = b.a, top = a > 0.05 ? Math.max(b.v, vw) : 0, t1 = Math.abs(a) > 0.05 ? Math.min(t, Math.max(0, (top - b.v) / a)) : 0, v1 = Math.abs(a) > 0.05 ? b.v + a * t1 : b.v; return [b.v * t1 + (a * t1 * t1) / 2 + v1 * (t - t1), clamp((v1 * Tc) / full, 0, 1.1)]; };
    b.big = to(b.big, clamp((b.v * Tc) / full, 0, 1.1), dt * 5); // 手本の歩幅の何倍か
    if (walking) {
      // その場の踏みかえから歩きだすときは、いま動かした足の反対から出す（同じ足が 2 回続くと、もう片方が置き去りになる）
      if (begin && b.last !== undefined && b.t - b.lastAt < 0.8) { const l = feet[b.last], n = 1 - b.last; b.phase = (n * 0.5 - (l.k >= 0 ? ((1 - l.k) * l.dur) / Tc : 0) + 2) % 1; feet[n].cyc = null; l.cyc = b.phase > 0.5 && !n ? (b.cyc ?? 0) + 1 : b.cyc; }
      // 拍子は、いちばん新しく着いた足の場所に合わせる（時計だけで進めると、足の進みとずれて、引きずったり早くはなしたりする）
      let err = 0; const sup = feet.reduce((m, f, i) => (f.k < 0 && (m < 0 || f.at > feet[m].at) ? i : m), -1);
      if (sup >= 0 && b.big > 0.3) { const f = feet[sup], z = ((f.x - b.x) * Math.sin(b.yaw) + (f.z - b.z) * Math.cos(b.yaw)) / (LEG * b.big); err = wrap((REF.swing + (REF.land - z) / REF.stride + sup * 0.5 - b.phase) * 2 * Math.PI) / (2 * Math.PI); }
      b.phase += Math.max(0, dt / Tc + clamp(err, -0.2, 0.2) * Math.min(1, dt * GAIT.sync)); if (b.phase >= 1) { b.phase -= 1; b.cyc = (b.cyc ?? 0) + 1; }
      feet.forEach((f, i) => {
        const w = b.phase - i * 0.5, side = Math.abs((f.x - b.x) * Math.cos(b.yaw) - (f.z - b.z) * Math.sin(b.yaw)), far = (Math.hypot(f.x - b.x, f.z - b.z) > 0.5 || side > GAIT.side) && feet[1 - i].k < 0, back = ((b.x - f.x) * Math.sin(b.yaw) + (b.z - f.z) * Math.cos(b.yaw)) / (LEG * Math.max(0.5, b.big)), down = feet[1 - i].k < 0 || feet[1 - i].k > 0.95, due = down && ((b.v > 0.4 && back > 0.4415) || wrap(b.yaw - f.yaw) * Math.sign(b.yawV) > TURN.twist); // due: 手本がはなれる所を過ぎた足は、すぐ出す。far: 置き去りになった足は、順番を待たずに出す
        if (f.k < 0 && ((w >= 0 && w < 0.3 && f.cyc !== b.cyc && down && (back > 0.437 || w > 0.06 || b.big < 0.6)) || far || due)) { f.cyc = b.cyc + (w > 0.6 ? 1 : 0); 
          const o = feet[1 - i], zo = ((o.x - b.x) * Math.sin(b.yaw) + (o.z - b.z) * Math.cos(b.yaw)) / (LEG * Math.max(0.5, b.big)), usual = REF.swing * (0.8 + 0.2 * Math.min(1, b.big)) * Tc;
          const left = Math.abs(b.yawV) > 0.5 ? Math.max(0.3, (TURN.hold - wrap(b.yaw - o.yaw) * Math.sign(b.yawV)) / Math.abs(b.yawV)) : 9; // 曲がるときは、床に残る反対の足がねじれきる前に着く
          lift(f, Math.min(left, far ? 0.32 * Tc : b.big < 0.6 ? usual : clamp(((zo - REF.land + REF.stride / 2) * LEG * b.big) / Math.max(0.3, b.v), usual * 0.78, usual * 1.2))); // 反対の足が、ちょうど半歩ぶん後ろへ来る時に着く
        }
      });
    } else {
      if (b.walk > 0.02) b.phase = (b.phase + dt / Tc) % 1; else b.phase = wrap(yawW - b.yaw) < -0.3 ? 0.499 : 0.999; // 曲がる内側の足から出る。止まりきるまでは拍子を続ける（急に戻すと、腰とひざが飛ぶ）
      const busy = feet.some((f) => f.k >= 0);
      if (!busy && ((b.sit < 0.02 && b.low < 0.02) || (b.seat.in && b.sit === 1))) {
        const L = feet.map((f) => { const h = home(f); return [f, Math.hypot(f.x - h[0], f.z - h[1]) + Math.abs(wrap(f.yaw - b.yaw)) * (Math.abs(b.yawV) > 0.15 ? 0.19 : 0.16)]; }).sort((p, q) => q[1] - p[1]);
        if (b.wide && slip > 0.08) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), lat = b.mv[0] * c - b.mv[1] * s, gap = (feet[0].x - feet[1].x) * c - (feet[0].z - feet[1].z) * s, first = feet[(lat > 0) === (gap < 0.36) ? 0 : 1]; if (Math.abs(lat) > 0.08 && L[0][0] !== first && L[1][1] > 0.07) L.reverse(); } // 横へ動く構え（卓球）: 進む側の足から出し、開いたら反対の足を寄せる
        if (L[0][1] > (slip > 0.08 ? 0.1 : Math.abs(b.yawV) > 0.2 ? 0.085 : 0.045)) lift(L[0][0], b.sit ? 0.26 : slip > 0.08 ? clamp(0.23 / slip, 0.15, 0.27) : 0.36);
      }
    }
    for (const f of feet) {
      if (f.k >= 0) {
        f.k += dt / f.dur;
        const left = Math.max(0, 1 - f.k) * f.dur, bigT = soon(left)[1], fwd = (REF.land * LEG + 0.04) * bigT, P = ahead(left, g, yawW), yw = b.yaw + wrap(ahead(left + (f.s * b.yawV > 0 ? TURN.in : TURN.out), g, yawW).yaw - b.yaw), lead = slip > 0.02 ? left + 0.14 : 0, g0 = home(f, P.yaw, P.x + Math.sin(P.dir) * fwd + b.mv[0] * lead, P.z + Math.cos(P.dir) * fwd + b.mv[1] * lead), k1 = clamp(f.k, 0, 1), wk = b.walk, q = ease(k1) + (lin("q", k1) - ease(k1)) * wk, h = aimFoot(f, [g0[0], g0[1], yw], dt);
        f.x = f.from[0] + (h[0] - f.from[0]) * q; f.z = f.from[1] + (h[1] - f.from[1]) * q; f.yaw = f.from[2] + wrap(h[2] - f.from[2]) * q;
        // 曲がりながら反対の足のそばを通るときは、少し外を回る
        const o = feet[f.s > 0 ? 1 : 0], cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), gapS = f.s * ((f.x - o.x) * cs - (f.z - o.z) * sn), round = f.s * Math.sin(Math.PI * k1) * clamp(0.17 - gapS, 0, 0.11) * Math.min(1, Math.abs(b.yawV) / 0.7);
        f.x += cs * round; f.z -= sn * round;
        if (b.wide) { const d = 0.19 - f.s * ((f.x - o.x) * cs - (f.z - o.z) * sn); if (d > 0) { f.x += cs * f.s * d; f.z -= sn * f.s * d; } } // 足どうしがぶつからない
        const amp = f.amp;
        f.y = Math.sin(Math.PI * k1) * 0.028 * (1 - amp) + lin("lift", k1) * LEG * amp;
        const pt = lin("pitch", k1); turnFoot(f, pt * (pt > 0 ? amp : bigT * wk), 1, dt);
        if (f.k >= 1) { f.k = -1; f.at = b.t; f.y = 0; f.to = null; }
      } else {
        const back = (b.x - f.x) * Math.sin(b.yaw) + (b.z - f.z) * Math.cos(b.yaw);
        turnFoot(f, lin("stance", (-back / (LEG * Math.max(0.6, b.big)) - REF.z0) / (REF.z1 - REF.z0)) * b.walk + 24 * ease(b.low), 0, dt);
      }
    }
  }
  /** 足首の角度は手本どおり。着く・はなれるの切りかわりで出た差だけ、勢いをつないだまま、なめらかに消す */
  const turnFoot = (f, want, air, dt) => {
    if (f.air !== air) { f.air = air; f.res = f.pitch + (f.pv ?? 0) * dt - want; f.rv = null; }
    else { f.rv ??= (f.pv ?? 0) - (want - f.was) / dt; f.rv -= (324 * f.res + 36 * f.rv) * dt; f.res += f.rv * dt; }
    f.pv = clamp((want + f.res - f.pitch) / dt, -600, 600); f.pitch = want + f.res; f.was = want;
  };
  /** 足を着く所（x・z・向き）。途中で行き先が変わっても、ばねで追って、足が飛ばないようにする */
  const aimFoot = (f, g, dt) => {
    if (!f.to) { f.to = [...g]; f.tv = [0, 0, 0]; return f.to; }
    for (let i = 0; i < 3; i++) { const d = i === 2 ? wrap(g[i] - f.to[i]) : g[i] - f.to[i]; f.tv[i] += (d * 484 - 44 * f.tv[i]) * dt; f.to[i] += f.tv[i] * dt; } return f.to;
  };
  const lift = (f, dur) => { b.last = feet.indexOf(f); b.lastAt = b.t; f.k = 0; f.amp = clamp(f.pitch / REF.pitch[0], 0, 1.05); /* 床をける形になっていた分だけ、かかとをはね上げる */ f.dur = dur; f.to = null; f.from = [f.x, f.z, f.yaw]; };

  // ---- avatar.mjs の差しこみ口 ----
  b.add = (add, dt, on, lv, beat) => { // on: 手を使う身ぶりの強さ、beat: 話しながらの小さな身ぶりで、使っている手 [左, 右]
    b.using = [Math.max(on, beat?.[0] ?? 0), Math.max(on, beat?.[1] ?? 0)];
    b.t += dt;
    b.talkFor = lv > 0.06 ? Math.min(3, (b.talkFor ?? 0) + dt) : Math.max(0, (b.talkFor ?? 0) - dt * 0.35);
    if (lv > 0.06) b.attendAt = b.t;
    const napping = b.pose === "nap", see = b.t - b.attendAt < 2.6 ? 1 : 0;
    b.attend = to(b.attend, see * (1 - b.focus), dt * (see ? 4 : 1.6));
    b.hurry = to(b.hurry, b.hurryW, dt * 3); b.brace = to(b.brace, b.braceW, dt * (b.braceW > b.brace ? 11 : 5));
    move(dt);
    const P = POSES[b.pose], ready = b.target?.there && (!b.target.sit || (b.sit > 0.75 && (!b.seat.in || b.near > 0.08))) && (!b.target.low || b.low > 0.6);
    b.poseK = to(b.poseK, (P && ready) || (b.seat.in && b.near > 0.25) ? 1 : 0, dt * 5); // つくえに寄っている間は、手を板の上に出しておく
    if (P && ready) sawAct = P;
    b.hip = to(b.hip, P && ready ? P.hip ?? 0 : 0, dt * 4);
    const Q = sawAct, K = b.poseK * (1 - on * (Q?.hands ? 0.55 : 0.85)), at = b.attend;
    b.quiet = !!(P?.hands && ready);
    if (Q) {
      add(Object.fromEntries(Object.entries(Q.pose).map(([c, v]) => [c, /^h[xyz]$/.test(c) ? v * (1 - at) : v])), K);
      if (Q.live) add(Q.live(b.doT, b), K * (Q.hands ? 1 - at * 0.5 : 1 - at * 0.8));
    }
    b.gaze = Q?.gaze && at < 0.5 && K > 0.5 ? Q.gaze : at > 0.5 ? [0, 0] : null;
    b.lid = Math.max(Q?.lid ?? 0, Q?.lidLive?.(b.doT, b) ?? 0) * K * (1 - at);
    // カメラ（見ている人）へ顔を向ける。遠い向きのときは、首と胸だけで届く所まで
    const ca = wrap(Math.atan2(b.cam[0] - b.x, b.cam[2] - b.z) - b.yaw) / D, w = b.target?.there ? Math.max(at, b.doing === "talk" || b.pose === "talk" ? 0.8 : 0) : 0.35 * at;
    const reach = clamp(ca, -78, 78);
    add({ hy: reach * 0.66, sy: reach * 0.3, hx: -2 }, w * (Math.abs(ca) > 150 ? 0.35 : 1));
    if (b.writer) { const q = b.writer.grip, k = b.pose ? 0 : 1; add({ cL: q.left * 58 * k, cR: q.right * 58 * k }); } // 筆を持って歩く間の、手のにぎり
    // 座る・立つ: 途中で前にかがむ。座ったら、もたれる
    const s = b.sit, bend = Math.sin(Math.PI * ease(s));
    add(both({ sx: bend * 26, hx: -bend * 10, f_: bend * 14 }));
    if (s > 0) { add({ sx: b.seat.lean * 0.5, hx: b.seat.lean * 0.4 }, s); if (!Q?.hands || !ready) add(both({ f_: 22, e_: 54, t_: 40, c_: 18 }), s * (1 - on) * (1 - (Q?.hands ? K : 0))); }
    if (b.low) add({ sx: Math.sin(Math.PI * ease(b.low)) * 8 });
    add({ nx: -GAIT.chin * (0.5 + 0.5 * b.walk) }); // 首を引く。止まっているときは半分
    // 歩き: 胴・頭・腕も手本どおり（胴は腰から見た角度、頭は胴から見た角度になおす）
    if (b.walk > 0.001) {
      const p = b.phase, g = (n) => cyc(n, p), o = GAIT.arm, aL = g("arm"), aR = cyc("arm", p + 0.5);
      add({ sx: -GAIT.open + g("torX") - g("pelX"), sy: g("torY") - g("pelY"), sz: g("torZ") - g("pelZ"), hx: GAIT.open - GAIT.lean * (0.45 + 0.55 * b.big) - g("torX") * 0.8, hy: g("headY") - g("torY"), hz: g("headZ") - g("torZ"),
        fL: aL * o - GAIT.back, fR: aR * o - GAIT.back, eL: 6 + g("elb") * o, eR: 6 + cyc("elb", p + 0.5) * o, rL: 3 + g("out") * 0.5, rR: 3 + cyc("out", p + 0.5) * 0.5 }, b.walk);
    }
    // 焦り: ひじを曲げて、前のめりで小またに。身がまえ: 背を丸めて、手を胸の前へ
    { const h = b.hurry * b.walk, r = b.brace, f = (1 - on * 0.85) * (1 - 0.75 * b.tuck); if (h > 0.001) { add({ sx: 5 * h, hx: -4 * h }); add(both({ e_: 52 * h, f_: 6 * h, r_: 4 * h, t_: 10 * h, c_: 40 * h }), f); }
      if (r > 0.001) { add({ sx: 11 * r, hx: -12 * r }); add(both({ f_: 16 * r, e_: 66 * r, r_: 8 * r, t_: 26 * r, c_: 34 * r }), f * (1 - 0.6 * h)); } if (b.bow > 0.01) add({ sx: b.bow, hx: -b.bow * 0.3 }); if (b.peek || b.nod) add({ hy: b.peek * 0.85, sy: b.peek * 0.2, hx: b.nod * 0.8, sx: b.nod * 0.18 }); }
    add({ sz: clamp(-b.yawV * 2.2, -5, 5), hy: clamp(b.yawV * 9, -24, 24) }); // 曲がる先へ、頭が先に向く
  };
  b.putFace = null;
  b.stage = {
    add: (...a) => b.add(...a),
    put: (put, k2, hush) => { const f = typeof sawAct?.face === "function" ? sawAct.face(b) : sawAct?.face; if (f) for (const n in f) put({ [n]: f[n] }, b.poseK * k2 * (1 - b.attend) * (n.endsWith("mouth") ? hush : 1)); },
    get gaze() { return b.gaze; }, get lid() { return b.lid; }, get quiet() { return b.quiet; },
    legs, guard, setLegs,
  };

  /** つくえに寄っている間、手と前腕が板の下へもぐらないように、肩から上げる（身ぶりの途中など） */
  const gp = new T.Vector3(), gs = new T.Vector3(), ge = new T.Vector3(), gw = new T.Vector3(), gq = new T.Quaternion(), gr = new T.Quaternion(), side = new T.Vector3(), q0 = new T.Quaternion(), G = { left: [0, 0], right: [0, 0] };
  function guard(B, dt) {
    for (const k in b.rigs) b.rigs[k].tick?.(B, dt);
    if (b.pose === "pray" && b.target?.there) { const [j, c] = prayHands(b.doT); if (j > 0.01) hands.pray(B, j, Math.max(0, c) * 0.2); }
    { const P = b.target?.there && b.pose ? POSES[b.pose] : null, own = Object.values(b.rigs).map((r) => r.grip).filter((g) => g && "left" in g); lap.tick(B, dt, P?.hands ? P.lap ?? [0, 0] : [LAP.f, LAP.f], b.using ?? [0, 0], ["left", "right"].map((n) => Math.max(0, ...own.map((g) => Math.min(1, g[n] || 0))))); }
    if (!b.seat.in || b.near <= 0) { G.left.fill(0); G.right.fill(0); return; }
    const edge = b.seat.edge - b.seat.in * ease(b.near), s = Math.sin(b.yaw), c = Math.cos(b.yaw), fz = (p) => (p.x - b.x) * s + (p.z - b.z) * c; side.set(c, 0, -s);
    const turn = (up, a) => up.quaternion.premultiply(gr.setFromAxisAngle(side, -a).premultiply(q0.copy(gq).invert()).multiply(gq));
    for (const n of ["left", "right"]) { const up = B[n + "UpperArm"], own = up.quaternion.clone(), g = G[n]; let sum = 0; up.parent.updateWorldMatrix(true, false); up.parent.getWorldQuaternion(gq); for (let k = 0; k < 6; k++) {
      up.updateWorldMatrix(true, true); gs.setFromMatrixPosition(up.matrixWorld); ge.setFromMatrixPosition(B[n + "LowerArm"].matrixWorld); gw.setFromMatrixPosition(B[n + "Hand"].matrixWorld);
      let a = 0; const z0 = fz(gs), see = (p) => { const z = fz(p), low = b.seat.top + 0.012 - Math.max(0, edge - z) * 2.5; /* 縁の手前は、坂にして少しずつ上げる */ if (z - z0 > 0.08 && p.y < low) a = Math.max(a, (low - p.y) / (z - z0)); };
      see(gp.lerpVectors(ge, gw, 0.35)); see(gp.lerpVectors(ge, gw, 0.7)); see(gw); see(gp.setFromMatrixPosition(B[n + "MiddleDistal"].matrixWorld)); see(gp.setFromMatrixPosition(B[n + "ThumbDistal"].matrixWorld));
      if (a < 0.002 || sum > 1.1) break;
      a = Math.min(a, 0.4); sum += a; turn(up, a);
    }
      const w = sum > g[0] ? 34 : 13; g[1] += ((sum - g[0]) * w * w - 2 * w * g[1]) * dt; g[0] += g[1] * dt; up.quaternion.copy(own); if (g[0] > 1e-4) turn(up, g[0]); // 上げるのは早く、もどすのはゆっくり
    }
  }

  function basis(q, dir, side) { zz.crossVectors(dir, side).normalize(); yy.copy(dir).negate(); return q.setFromRotationMatrix(m4.makeBasis(side, yy, zz)); }
  function legs(B, now, hip0, dt) {
    root ??= B.hips.parent; rest ??= ["left", "right"].map((n) => {
      const lo = B[n + "LowerLeg"].position.clone(), fo = B[n + "Foot"].position.clone(), mk = (v) => { const d = v.clone().normalize(), s = X.clone().addScaledVector(d, -X.dot(d)).normalize(); return basis(new T.Quaternion(), d, s.clone()).invert(); };
      return { up: B[n + "UpperLeg"], lo: B[n + "LowerLeg"], ft: B[n + "Foot"], toe: B[n + "Toes"], a: lo.length(), b: fo.length(), ru: mk(lo), rl: mk(fo), off: B[n + "UpperLeg"].position.clone(), y: 0 };
    });
    const sE = ease(b.sit), lE = ease(b.low), still = (1 - b.walk) * (1 - sE) * (1 - lE);
    const W = b.walk, g = (n) => cyc(n, b.phase) * W, way = LEG * GAIT.sway; // 腰のゆれと向きは、手本どおり
    const ankle = ANKLE, seatY = b.seat.h + 0.085, zBack = -b.seat.back * ease(b.sit * 1.15);
    let hx = hip0.x + (now.px / 100) * (still + 0.3 * lE) + g("hipX") * way, hz = hip0.z + (now.pz / 100) * still + zBack - 0.1 * lE + (g("hipZ") * way + 0.02 * W) * b.big;
    let hy = hip0.y + (now.py / 100) * still;
    hy += (ankle + REF.hipH * LEG - rest[0].off.y - hy) * W + g("hipY") * way * b.big;
    hy += (seatY - hy) * sE; hy += (0.5 - hy) * lE; hy -= 0.18 * b.brace * (1 - sE) * (1 - lE) + 0.025 * b.hurry * W; hz -= 0.05 * b.brace * (1 - sE) * (1 - lE);
    e.set(((b.hip - b.seat.lean) * sE + 10 * lE + GAIT.lean * (0.45 + 0.55 * b.big) * W + 5 * b.hurry * W + 9 * b.brace + g("pelX")) * D, (now.ry * (still + 0.2) + g("pelY")) * D, (now.rz * still + g("pelZ")) * D);
    hq.setFromEuler(e);
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), an = feet.map((f) => {
      // 足はつま先（かかとを上げるとき）か、かかと（つま先を上げるとき）を軸に回る。その分、足首の場所が動く
      const dx = f.x - b.x, dz = f.z - b.z, p = f.pitch * D, px = p > 0 ? 0.11 + 0.04 * ease((f.pitch - 10) / 25) : -0.06, jump = Math.max(0, now.py / 100) * still;
      const fw = px * (1 - Math.cos(p)) + ankle * Math.sin(p), r = px * Math.sin(p) - ankle * (1 - Math.cos(p)), yl = f.yaw - b.yaw;
      return [dx * c - dz * s + Math.sin(yl) * fw, ankle + f.y + r + jump * 0.8, dx * s + dz * c + Math.cos(yl) * fw, yl, p];
    });
    let cap = 0; // 足が届く高さまでしか、腰を上げない。急に落ちないように、ばねで下げる
    for (let i = 0; i < 2; i++) {
      const R = rest[i]; H.copy(R.off).applyQuaternion(hq);
      const d = Math.hypot(an[i][0] - hx - H.x, an[i][2] - hz - H.z), m = (R.a + R.b) * 0.997;
      cap = Math.min(cap, an[i][1] + Math.sqrt(Math.max(0.01, m * m - d * d)) - H.y - hy);
    }
    dropV += ((cap - drop) * 400 - 40 * dropV) * dt; drop += dropV * dt; hy += drop;
    B.hips.position.set(hx, hy, hz); B.hips.quaternion.copy(hq); iq.copy(hq).invert();
    for (let i = 0; i < 2; i++) {
      const R = rest[i], n = an[i], sg = i ? -1 : 1;
      H.copy(R.off).applyQuaternion(hq).add(B.hips.position); A.set(n[0], n[1], n[2]);
      u.subVectors(A, H); const L = R.a + R.b, s0 = L * 0.988, s1 = L * 0.9992, d0 = u.length(), d = d0 < s0 ? Math.max(0.12, d0) : s0 + (s1 - s0) * (1 - Math.exp(-(d0 - s0) / (s1 - s0))); u.normalize(); // 伸びきる手前で、やわらかく止める
      const out = n[3] + sg * (0.06 + 0.02 * sE + 0.3 * lE); k.set(Math.sin(out), 0.0, Math.cos(out)); if (sE > 0) k.y = 0.6 * sE;
      k.addScaledVector(u, -k.dot(u)).normalize();
      const ca = clamp((R.a * R.a + d * d - R.b * R.b) / (2 * R.a * d), -1, 1);
      th.copy(u).multiplyScalar(ca).addScaledVector(k, Math.sqrt(1 - ca * ca)); sh.copy(u).multiplyScalar(d).addScaledVector(th, -R.a).normalize();
      sd.crossVectors(k, u).normalize();
      basis(qU, th, sd).multiply(R.ru); basis(qL, sh, sd).multiply(R.rl);
      e.set(n[4], n[3] + sg * 0.1, 0, "YXZ"); qF.setFromEuler(e); e.order = "XYZ";
      R.up.quaternion.copy(iq).multiply(qU); R.lo.quaternion.copy(qU).invert().multiply(qL); R.ft.quaternion.copy(qL).invert().multiply(qF);
      R.toe?.rotation.set(-Math.max(0, n[4]) * 0.65 * (feet[i].k < 0 ? 1 : Math.max(0, 1 - feet[i].k * 3.5)), 0, 0); // 床をけり終わったら、つま先はもどる
    }
    b.hipY = hy; b.hipZ = hz;
    b.scene.position.set(b.x, 0, b.z); air.position.set(b.x * GAIT.hair, 0, b.z * GAIT.hair); air.updateMatrixWorld(); b.scene.rotation.y = b.yaw;
  }
  const air = b.air = new T.Object3D(); // 髪のゆれの基準。体の移動の一部をいっしょに動かして、歩くときに髪が真横へ流れすぎないようにする
  b.feet = feet; const hands = makeHands(b), lap = (b.lap = makeLap(b, hands));
  b.free = clampFree; b.rand = rand;
  return b;
}
