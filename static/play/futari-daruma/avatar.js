// ドットちゃんの体を動かす係。cmd(命令) で受けて、step(秒) で進め、render() で描く。
// stage: 部屋（web/room）で使うときの差しこみ口。R・S = 描く先、add = 姿勢を足す、legs = 腰と足、put = 表情を足す、lid・gaze・quiet
import * as T from "three";
import { GLTFLoader } from "./vendor/GLTFLoader.js";
import { VRMLoaderPlugin } from "./vendor/three-vrm.module.js";
import { ACTS, ACT_NAMES, BEATS, MOODS, MOOD_NAMES } from "./motions.js";

const D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (x) => x * x * (3 - 2 * x);
const ARM = ["f", "y", "r", "t", "e", "w", "h", "c", "i"];
const CH = ["px", "py", "pz", "ry", "rz", "sx", "sy", "sz", "hx", "hy", "hz", "nx", "uL", "uR", ...ARM.flatMap((a) => [a + "L", a + "R"])];
const REST = { rL: -71, rR: -71, fL: 3, fR: 3, eL: 13, eR: 13, tL: 12, tR: 12, cL: 22, cR: 22, hL: 4, hR: 4 };
// 通り道ごとのばねの速さ。体 → 頭 → 腕 → 手 の順に、少しずつ遅れて付いてくる
const speed = (k) => (k[0] === "p" ? 20 : /^[rs][xyz]$/.test(k) ? 13 : /^h[xyz]$/.test(k) ? 15 : /^[ewhci]/.test(k) ? 14 : 15);
const SHOTS = { standard: [1.27, 1.24], face: [1.5, 0.44], full: [0.9, 1.98] }; // [中心の高さ, 映す縦の幅]（m）
const LIPS = ["aa", "ih", "ou", "ee", "oh"], VOW = { a: 0, i: 1, u: 2, e: 3, o: 4 };
const LEG = 0.868;

/** 部品 a の、時刻 t の値を out に足す。点と点の間はなめらかに */
function track(a, t, out, amp = 1) {
  let p = [0, {}], n = null;
  for (const q of a.k) if (q[0] <= t) p = q; else { n = q; break; }
  n ??= [a.d, {}];
  const x = ease(clamp((t - p[0]) / Math.max(0.01, n[0] - p[0]), 0, 1));
  for (const k of new Set([...Object.keys(p[1]), ...Object.keys(n[1])])) out[k] = (out[k] ?? 0) + ((p[1][k] ?? 0) * (1 - x) + (n[1][k] ?? 0) * x) * amp;
}

export async function makeAvatar(canvas, { url, rand = Math.random, stage = null } = {}) {
  const R = stage?.R ?? new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  if (!stage) R.setClearColor(0, 0);
  const S = stage?.S ?? new T.Scene(), sun = new T.DirectionalLight(0xffffff, Math.PI * 0.9);
  sun.position.set(0.6, 1.6, 2.2);
  if (!stage) S.add(sun, new T.AmbientLight(0xffffff, 0.45));
  const cam = new T.PerspectiveCamera(14, 1, 0.1, 40), loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const v = (await loader.loadAsync(url)).userData.vrm;
  S.add(v.scene);
  // VRM 0.x（サンプルの相棒）: 正面は tools/vrm0-front.mjs で +Z に直してある。足の長さは、モデルに合わせる
  if (v.meta.metaVersion === "0") { v.lookAt.faceFront.set(0, 0, 1); v.lookAt.applier.faceFront.set(0, 0, 1); const p = (n) => v.humanoid.getRawBoneNode(n).getWorldPosition(new T.Vector3()); v.scene.updateMatrixWorld(true); stage?.setLegs?.(p("leftUpperLeg").distanceTo(p("leftLowerLeg")) + p("leftLowerLeg").distanceTo(p("leftFoot")), p("leftFoot").y); }
  v.scene.traverse((o) => (o.frustumCulled = false));
  const B = {};
  for (const n of Object.keys(v.humanoid.humanBones)) B[n] = v.humanoid.getNormalizedBoneNode(n);
  const E = v.expressionManager, hip0 = B.hips.position.clone(), q1 = new T.Quaternion();
  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);
  // VRM の「この表情の間は、口・まばたきを止める」の決まりは外す（少しでも残っていると母音が全部止まる。混ぜ方は tick で決めている）
  for (const e of E.expressions) e.overrideMouth = e.overrideBlink = e.overrideLookAt = "none";
  const st = { t: 0, mood: "ふつう", moodAct: null, act: null, actT: 0, amp: 1, beat: null, beatT: 0, beatAmp: 1, lastBeat: -1, sinceBeat: 9, gap: 0.6, shot: "standard", zoom: 1, idle: true, paused: false, look: [0, 0, 0], mouth: 0, mouthAt: -9, lips: null, talk: 0, wink: 0 };
  const now = {}, vel = {}, face = {}, mo = [0, 0, 0, 0, 0], view = { y: SHOTS.standard[0], h: SHOTS.standard[1] };
  for (const k of CH) { now[k] = REST[k] ?? 0; vel[k] = 0; }
  let blinkT = -1, nextBlink = 1.2, gaze = [0, 0], glance = [0, 0], nextGaze = 1, recent = [];
  const drift = (s, f) => Math.sin(st.t * f + s * 1.7) * 0.6 + Math.sin(st.t * f * 1.618 + s * 4.1) * 0.4; // 同じ形をくり返さない、ゆっくりのゆれ
  const start = (name, amp = 1) => { Object.assign(st, { act: name, actT: 0, amp, beat: null, moodAct: null }); recent = [name, ...recent].slice(0, 2); };

  function cmd(c) {
    switch (c.type) {
      case "face": {
        const m = MOODS[c.mood] ? c.mood : MOOD_NAMES[c.mood];
        if (m && m !== st.mood) { st.mood = m; st.moodAct = st.t + 0.12; }
        break;
      }
      case "act": { const n = ACTS[c.name] ? c.name : ACT_NAMES[c.name]; if (n) start(n, clamp(c.amp ?? 1, 0.2, 1.3)); break; }
      case "mouth":
        st.mouth = clamp(+(c.v ?? c.dot) || 0, 0, 1); st.mouthAt = st.t;
        st.lips = Array.isArray(c.lips) ? LIPS.map((_, i) => clamp(+c.lips[i] || 0, 0, 1)) : c.vowel in VOW ? LIPS.map((_, i) => +(i === VOW[c.vowel])) : null;
        break;
      case "camera": if (SHOTS[c.shot]) st.shot = c.shot; if (+c.zoom) st.zoom = clamp(+c.zoom, 0.5, 1.7); break;
      case "look": st.look = [clamp(+c.yaw || 0, -38, 38), clamp(+c.pitch || 0, -25, 25), clamp(+c.tilt || 0, -30, 30)]; break;
      case "idle": st.idle = c.on !== false; break;
      case "pause": st.paused = c.on !== false; break;
      case "green": if (c.on) R.setClearColor(0x00ff00, 1); else R.setClearColor(0, 0); break;
      case "reset": Object.assign(st, { mood: "ふつう", act: null, beat: null, moodAct: null, look: [0, 0, 0], shot: "standard", zoom: 1, mouth: 0, idle: true, paused: false }); break;
    }
  }

  /** 腕: 上げ下げ → 内外 → 前後。右は左の鏡 */
  function arm(s) {
    const m = s === "L" ? 1 : -1, b = s === "L" ? "left" : "right", p = (k) => now[k + s] * D, mul = (q, ax, a) => q.multiply(q1.setFromAxisAngle(ax, a));
    B[b + "Shoulder"]?.rotation.set(0, 0, m * p("u"));
    const up = B[b + "UpperArm"].quaternion.setFromAxisAngle(X, -p("f"));
    mul(mul(mul(up, Y, -m * p("y")), Z, m * p("r")), X, p("t"));
    mul(B[b + "LowerArm"].quaternion.setFromAxisAngle(Y, -m * p("e")), X, p("w") * 0.55);
    mul(B[b + "Hand"].quaternion.setFromAxisAngle(X, p("w") * 0.45), Z, -m * p("h"));
    const c = now["c" + s], i = c + now["i" + s];
    for (const [f, a, o] of [["Index", i, 0], ["Middle", c, 2], ["Ring", c, 4], ["Little", c, 6]])
      for (const [j, w] of [["Proximal", 0.95], ["Intermediate", 1.1], ["Distal", 0.75]]) B[b + f + j]?.rotation.set(0, 0, -m * (a + (j === "Proximal" ? o : 0)) * w * D);
    const th = clamp(c, 0, 90) * D;
    for (const [j, x, y] of [["Metacarpal", 0.55, 0.1], ["Proximal", 0.15, 0.45], ["Distal", 0, 0.6]]) B[b + "Thumb" + j]?.rotation.set(th * x, m * th * y, 0);
  }

  function tick(dt) {
    st.t += dt;
    const t = st.t, M = MOODS[st.mood], want = { ...REST };
    const add = (o, a = 1) => { for (const k in o) want[k] = (want[k] ?? 0) + o[k] * a; };
    const lv = t - st.mouthAt < 0.3 ? st.mouth : 0, open = lv > 0.06; // 口の知らせが 0.3 秒来なければ、閉じる
    st.talk += ((open ? 1 : 0) - st.talk) * Math.min(1, dt * (open ? 14 : 3.2));

    // --- 身ぶり ---
    // 気分が変わって、身ぶりの命令が来なければ、その気分の身ぶりを 1 回（同じ物は続けない）
    if (st.moodAct != null && t >= st.moodAct) {
      st.moodAct = null;
      const c = M.act.filter((a) => !recent.includes(a)), L = c.length ? c : M.act;
      if (L.length && (!st.act || st.actT > 0.5)) start(L[Math.floor(rand() * L.length)], 0.85);
    }
    let A = st.act && ACTS[st.act];
    if (A && (st.actT += dt) > A.d) { st.act = null; A = null; st.sinceBeat = 0; }
    const on = A ? ease(clamp(st.actT / 0.22, 0, 1)) * ease(clamp((A.d - st.actT) / 0.5, 0, 1)) : 0;
    add(M.pose, 1 - on * 0.7);
    if (A) track(A, st.actT, want, st.amp);
    // 話しながらの小さな身ぶり
    st.sinceBeat += dt;
    if (!st.act && !st.beat && st.talk > 0.6 && st.sinceBeat > 1.1 + st.gap) {
      let i; do i = Math.floor(rand() * BEATS.length); while (i === st.lastBeat || (stage?.quiet && BEATS[i].k.some(([, o]) => "eL" in o || "eR" in o))); // 手がふさがっている間は、手を使わない物だけ
      Object.assign(st, { lastBeat: i, beat: BEATS[i], beatT: 0, beatAmp: 0.7 + rand() * 0.45, gap: 0.2 + rand() * 1.9 });
    }
    let beat = null; // 小さな身ぶりで使っている手 [左, 右]
    if (st.beat) { const u = ease(clamp(st.beatT / 0.22, 0, 1)) * ease(clamp((st.beat.d - st.beatT) / 0.5, 0, 1)), has = (c) => (st.beat.k.some(([, o]) => c in o) ? u : 0); beat = [has("eL"), has("eR")]; }
    if (st.beat) { if ((st.beatT += dt) > st.beat.d) { st.beat = null; st.sinceBeat = 0; } else track(st.beat, st.beatT, want, st.beatAmp); }

    // --- 呼吸・重心・首のゆれ ---
    if (st.idle) {
      const h = M.hop, br = Math.sin(t * 1.75), q = 1 - on * 0.5, k = st.talk * (1 - on * 0.6);
      add({ py: br * 0.16, sx: -br * 0.9, uL: br * 1.1, uR: br * 1.1, hx: br * 0.5 });
      add({ px: drift(1, 0.52) * 1.5 * h, rz: drift(1, 0.52) * 1.1 * h, ry: drift(7, 0.37) * 2.2, sz: -drift(1, 0.49) * 1.5 * h, sy: drift(2, 0.41) * 2.2,
        hx: drift(3, 0.63) * 1.6, hy: drift(4, 0.47) * 3.6, hz: drift(5, 0.55) * 2.6 * h, fL: drift(8, 0.5) * 1.6, fR: drift(9, 0.5) * 1.6,
        eL: drift(10, 0.43) * 2.5, eR: drift(11, 0.43) * 2.5, cL: drift(12, 0.4) * 5, cR: drift(13, 0.4) * 5 }, q);
      add({ hx: lv * 3.6 + drift(20, 3.1) * 1.5, hy: drift(21, 1.7) * 3, hz: drift(22, 2.1) * 2, py: lv * 0.25, sx: drift(23, 1.6) * 0.9 }, k);
    }
    stage?.add(add, dt, A && !A.k.some(([, o]) => "eL" in o || "eR" in o) ? 0 : on, lv, beat); // 首だけの身ぶりなら、手はそのまま
    add({ hy: st.look[0], hx: st.look[1], hz: st.look[2] });
    for (const k of CH) { const w = speed(k), z = /^[ehwc]/.test(k) ? 0.82 : 0.9; vel[k] += (((want[k] ?? 0) - now[k]) * w * w - 2 * z * w * vel[k]) * dt; now[k] += vel[k] * dt; }

    // --- 骨へ。足は床に置いたまま、腰のずれをひざと足首で受ける ---
    const px = now.px / 100, py = now.py / 100, pz = now.pz / 100, up = Math.max(0, py), dn = Math.min(0, py);
    if (stage) stage.legs(B, now, hip0, dt);
    else {
    B.hips.position.set(hip0.x + px, hip0.y + py, hip0.z + pz);
    B.hips.rotation.set(0, now.ry * D, now.rz * D);
    const kn = Math.acos(clamp(1 + (dn - 0.0008 - Math.abs(px) * 0.06) / LEG, 0.8, 1)) + up * 2.2, lz = Math.atan2(px, LEG);
    for (const b of ["left", "right"]) {
      B[b + "UpperLeg"].rotation.set(-kn + pz / LEG, -now.ry * D, -now.rz * D - lz);
      B[b + "LowerLeg"].rotation.set(kn * 2, 0, 0);
      B[b + "Foot"].rotation.set(-kn + up * 4.5 - pz / LEG, 0, lz);
    }
    }
    for (const b of ["spine", "chest", "upperChest"]) B[b].rotation.set((now.sx * D) / 3, (now.sy * D) / 3, ((now.sz - now.rz * 0.6) * D) / 3);
    for (const [b, w] of [["neck", 0.38], ["head", 0.62]]) B[b].rotation.set((now.hx * w + (b === "neck" ? now.nx : -now.nx)) * D, now.hy * w * D, now.hz * w * D);
    arm("L"); arm("R"); stage?.guard?.(B, dt);
    sun.position.y = 1.6 - clamp((now.sx + now.hx - 8) * 0.07, 0, 1.6); // うつむいたとき、口もとが影にならないように、光を少し下げる

    // --- 視線: 頭が動く先へ、目が先に動く。ときどき、ぱっと別の所を見る ---
    if (t > nextGaze) {
      const far = rand() < (st.talk > 0.5 ? 0.25 : 0.4);
      glance = far ? [(rand() - 0.5) * 30, (rand() - 0.5) * 14] : [(rand() - 0.5) * 4, (rand() - 0.5) * 3];
      nextGaze = t + (far ? 0.5 + rand() : 1.3 + rand() * 2.4);
      if (far && rand() < 0.3 && blinkT < 0) blinkT = 0;
    }
    const G = A?.gaze && on > 0.4 ? A.gaze : stage?.gaze ?? M.gaze ?? [0, 0], lead = clamp(((want.hy ?? 0) - now.hy) * 1.4, -18, 18), g = st.idle ? glance : [0, 0];
    gaze[0] += (clamp(G[0] + g[0] + lead - now.hy * 0.35, -30, 30) - gaze[0]) * Math.min(1, dt * 26);
    gaze[1] += (clamp(G[1] + g[1] - now.hx * 0.4, -26, 26) - gaze[1]) * Math.min(1, dt * 26);
    v.lookAt.yaw = gaze[0]; v.lookAt.pitch = gaze[1];

    // --- まばたき（たまに 2 回続ける） ---
    let bl = 0;
    if (st.idle) nextBlink -= dt * (st.talk > 0.5 ? 1.25 : 1);
    if (nextBlink < 0 && blinkT < 0) { blinkT = 0; nextBlink = rand() < 0.16 ? 0.3 : 1.7 + rand() * 3.4; }
    if (blinkT >= 0) { blinkT += dt; const x = blinkT / 0.21; if (x > 1) blinkT = -1; else bl = x < 0.36 ? ease(x / 0.36) : x < 0.48 ? 1 : 1 - ease((x - 0.48) / 0.52); }

    // --- 表情。話している間は、気分の口を弱めて、母音を通す ---
    const F = {}, put = (o, a) => { for (const k in o ?? {}) F[k] = Math.max(F[k] ?? 0, o[k] * a); }, hush = 1 - Math.min(1, st.talk * 1.15);
    put(M.face, 1 - on); put(M.mouth, (1 - on) * hush); stage?.put(put, 1 - on, hush);
    for (const k in A?.face ?? {}) put({ [k]: A.face[k] }, on * (k.endsWith("mouth") ? hush : 1));
    if (st.mood === "ふつう") put({ relaxed_mouth: 0.3 }, hush * (1 - on));
    for (const k of new Set([...Object.keys(face), ...Object.keys(F)])) {
      const s = k.endsWith("mouth") ? 10 : k.startsWith("brow") ? 13 : 16; // 目 → 眉 → 口 の順に、少し遅れる
      face[k] = (face[k] ?? 0) + ((F[k] ?? 0) - (face[k] ?? 0)) * Math.min(1, dt * s);
      if (face[k] < 0.002 && !F[k]) delete face[k];
    }
    const wk = A?.wink && st.actT > A.wink[0] && st.actT < A.wink[1] ? 1 : 0;
    st.wink += (wk - st.wink) * Math.min(1, dt * 24);
    // 口: 母音が来ればその形。来なければ、声の大きさから「あ」を中心にほかの母音を少しずつまぜる
    const mix = st.lips ?? [0.72 + 0.28 * drift(30, 5), 0.16 + 0.16 * drift(31, 7.3), 0.1 + 0.12 * drift(32, 6.1), 0.25 + 0.25 * drift(33, 8.2), 0.25 + 0.25 * drift(34, 4.7)].map((x) => Math.max(0, x));
    const sum = Math.max(1, mix.reduce((a, b) => a + b, 0)), size = lv <= 0.03 ? 0 : st.lips ? 0.3 + 0.7 * Math.sqrt(lv) : lv ** 0.8 * 0.95;
    for (let i = 0; i < 5; i++) mo[i] += ((mix[i] / sum) * size - mo[i]) * Math.min(1, dt * 27);

    for (const e of E.expressions) e.weight = 0;
    const lid = Math.max((A?.lid ?? 0) * on, (stage?.lid ?? 0) * (1 - on)), shut = Math.max(bl, lid, api.force), smile = face.blink_smile ?? 0, keepEye = 1 - shut * shut, half = 1 - 0.25 * keepEye * Math.max(0, face.happy_eye ?? 0, face.angry_eye ?? 0, face.sad_eye ?? 0, face.relaxed_eye ?? 0);
    for (const k in face) { let a = face[k]; if (k.endsWith("_eye")) a *= (1 - smile) * keepEye; E.setValue(k, clamp(a, 0, 1)); } // 目を閉じる形と重ねない
    LIPS.forEach((k, i) => E.setValue(k, mo[i]));
    E.setValue("blink", shut * (1 - smile) * (1 - st.wink) * half);
    E.setValue("blink_smile_L", st.wink * (1 - smile)); // ウインクは笑って閉じる形（ふつうのまばたきの形だと、まつげが下がりすぎて二重線に見える）

    const s = SHOTS[st.shot], q = 1 - Math.exp(-dt * 5);
    view.y += (s[0] - view.y) * q; view.h += (s[1] * st.zoom - view.h) * q;
    v.update(dt);
  }

  const api = { v, st, now, cmd, R, S, B, E, force: 0, // force: 確認用に、まぶたを決まった所で止める
    step(dt) { if (st.paused) return; for (dt = Math.min(dt, 0.25); dt > 1e-5; ) { const h = Math.min(dt, 1 / 60); tick(h); dt -= h; } },
    size(w, h, p = 1) { R.setPixelRatio(p); R.setSize(w, h, false); cam.aspect = w / h; },
    render(yaw = 0) {
      const h = view.h * Math.max(1, 0.62 / cam.aspect), d = h / 2 / Math.tan((cam.fov * D) / 2); // 縦長の枠でも、腕が切れにくいように引く
      cam.position.set(Math.sin(yaw) * d, view.y, Math.cos(yaw) * d); cam.lookAt(0, view.y, 0); cam.updateProjectionMatrix();
      R.render(S, cam);
    },
    warm() { v.springBoneManager?.reset(); for (let i = 0; i < 90; i++) tick(1 / 60); },
  };
  return api;
}
