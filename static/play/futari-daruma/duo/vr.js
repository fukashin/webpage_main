// ふたりでだるまさんの VR（WebXR）。手でボタンを押す。左スティック = 歩く、右スティック = 30 度ずつ向く、トリガー = 指さして「あっち！」、A・X = もう一回言って
import * as T from "three";
import { openXR } from "../xr.js"; import { panel, fill } from "./game.js";
export const vrReady = async () => { try { return !!(await navigator.xr?.isSessionSupported("immersive-vr")); } catch { return false; } };
/** 見つかる動きの大きさ: 頭 m/s・頭の回り rad/s・手 m/s（これをこえたら 1） */
export const STILL = { head: 0.24, turn: 0.95, hand: 0.5 }, WALK = 1.5;
export function makeDuoVR(P, { onEnd = () => {}, point = () => {}, again = () => {}, restart = () => {}, mic = null } = {}) {
  const { gl, g, dolly, S, me } = P, st = { on: false, homed: 0, down: {}, turn: false, last: null, mv: { head: 0, turn: 0, hand: 0 }, in: {} }, m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(); P.onWarp = () => { st.homed = 11; }; gl.xr.enabled = true; gl.xr.setReferenceSpaceType("local-floor");
  const glove = () => { const h = new T.Group(), M = new T.MeshStandardMaterial({ color: "#fff4e2", emissive: "#5a4a3a", roughness: 0.8 }), add = (r, l, p, x = 0) => { const o = new T.Mesh(new T.CapsuleGeometry(r, l, 4, 10), M); o.position.set(...p); o.rotation.x = Math.PI / 2 + x; h.add(o); }; add(0.036, 0.04, [0, 0, 0.01]); for (const i of [-1.5, -0.5, 0.5, 1.5]) add(0.0105, 0.045, [i * 0.02, 0, -0.065]); add(0.012, 0.03, [0.045, 0, -0.01]); h.visible = false; S.add(h); return h; }, hands = { left: glove(), right: glove() };
  const line = new T.Mesh(new T.CylinderGeometry(0.004, 0.004, 1, 6).translate(0, 0.5, 0).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: "#ffc53d", transparent: true, opacity: 0.8 })), ring = new T.Mesh(new T.RingGeometry(0.2, 0.28, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: "#ffc53d" })); line.visible = ring.visible = false; S.add(line, ring);
  // 左手の甲の札: マイクが入っているか・音の大きさ・最後に聞こえた言葉
  const tag = panel(0.21, 0.105, 640, 320); tag.m.position.set(0, 0.075, 0.03); tag.m.rotation.x = -0.95; hands.left.add(tag.m);
  const badge = () => { const s = mic?.(); tag.m.visible = !!s; if (!s) return; const fresh = performance.now() - s.at < 6000, lv = s.on ? Math.round(s.level * 12) : 0, t = !s.on ? (s.err ? "マイクが使えない" : "マイクは切れている") : s.err ? s.err : fresh ? `「${s.text}」` : "話してみて", k = [s.on, lv, t, fresh && s.final].join(); if (k === tag.key) return; tag.key = k; const c = tag.g; c.clearRect(0, 0, 640, 320); c.fillStyle = "#0d1118f2"; c.beginPath(); c.roundRect(6, 6, 628, 308, 30); c.fill(); c.lineWidth = 8; c.strokeStyle = !s.on || s.err ? "#ff6a5a" : fresh ? "#5fe39a" : "#2f9fb0"; c.stroke(); fill(c, s.on ? (fresh ? "聞こえた" : "聞いています") : "声が届かない", 40, 62, 48, 560, s.on ? "#8fdfe8" : "#ff9184", "left"); for (let i = 0; i < 12; i++) { c.fillStyle = i < lv ? "#5fe39a" : "#2a3444"; c.fillRect(40 + i * 47, 108, 38, 40); } fill(c, t, 320, 232, 72, 560, "#ffffff"); tag.t.needsUpdate = true; };
  const pose = (frame, sp) => { const r = sp && frame.getPose(sp, gl.xr.getReferenceSpace()); if (!r) return null; m.fromArray(r.transform.matrix); const raw = new T.Vector3().setFromMatrixPosition(m); m.premultiply(dolly.matrixWorld); return { raw, p: new T.Vector3().setFromMatrixPosition(m), q: new T.Quaternion().setFromRotationMatrix(m) }; };
  const local = (frame) => { const w = frame.getViewerPose(gl.xr.getReferenceSpace()); if (!w) return null; const p = w.transform.position, r = w.transform.orientation; e.setFromQuaternion(q.set(r.x, r.y, r.z, r.w), "YXZ"); return { x: p.x, y: p.y, z: p.z, yaw: e.y, q: q.clone() }; };
  /** 頭が x・z に来て yaw を向くように、世界の方を合わせる */
  function stand(frame, x, z, yaw) { const l = local(frame); if (!l) return false; const a = yaw - l.yaw, c = Math.cos(a), n = Math.sin(a); dolly.rotation.set(0, a, 0); dolly.position.set(x - (l.x * c + l.z * n), 0, z - (-l.x * n + l.z * c)); dolly.updateMatrixWorld(true); Object.assign(me, { x, z, yaw }); return true; }
  async function start() { if (st.on) return; let ses; try { ses = await openXR(gl, { foveation: 0.6 }); } catch (x) { onEnd(); throw x; } Object.assign(st, { on: true, homed: 0, down: {}, last: null }); g.kind = "vr"; P.sound.start(); ses.addEventListener("end", () => { st.on = false; g.kind = "pc"; g.move = 0; line.visible = ring.visible = false; for (const h of Object.values(hands)) h.visible = false; P.cam.position.set(0, 0, 0); onEnd(); }); }
  const hit = (s, i) => { const k = s.handedness + i, now = !!s.gamepad?.buttons[i]?.pressed, was = st.down[k]; st.down[k] = now; return { now, hit: now && !was, up: was && !now }; };
  /** 毎コマ、広場を進める前に呼ぶ */
  function read(frame, dt) {
    const ses = gl.xr.getSession(); if (!ses || !frame) return; if (st.homed < 12) { if (stand(frame, me.x, me.z, 0)) st.homed++; st.last = null; return; } const l = local(frame); if (!l) { st.last = null; return; }
    const c = Math.cos(dolly.rotation.y), n = Math.sin(dolly.rotation.y); me.x = dolly.position.x + l.x * c + l.z * n; me.z = dolly.position.z - l.x * n + l.z * c; me.yaw = l.yaw + dolly.rotation.y; let stick = 0; line.visible = ring.visible = false; const now = { h: new T.Vector3(l.x, l.y, l.z), q: l.q, left: null, right: null };
    for (const h of Object.values(hands)) h.visible = false;
    for (const s of ses.inputSources) {
      if (!s.gamepad || !hands[s.handedness]) continue; const a = pose(frame, s.gripSpace ?? s.targetRaySpace), h = hands[s.handedness], ax = s.gamepad.axes, x = ax[2] ?? ax[0] ?? 0, y = ax[3] ?? ax[1] ?? 0; if (!a) continue; h.visible = true; h.position.copy(a.p); h.quaternion.copy(a.q); now[s.handedness] = a.raw;
      if (s.handedness === "left" && Math.hypot(x, y) > 0.2 && g.G && !g.G.over && !g.G.flags) { stick = 2; const C = Math.cos(me.yaw), N = Math.sin(me.yaw), [nx, nz] = P.keep(me.x + (C * x + N * y) * WALK * dt, me.z + (-N * x + C * y) * WALK * dt); dolly.position.x += nx - me.x; dolly.position.z += nz - me.z; dolly.updateMatrixWorld(true); me.x = nx; me.z = nz; }
      if (s.handedness === "right") { if (Math.abs(x) > 0.65 && !st.turn) { st.turn = true; stand(frame, me.x, me.z, me.yaw - Math.sign(x) * (Math.PI / 6)); } else if (Math.abs(x) < 0.35) st.turn = false; }
      // ボタン: 手が上に来たら押す。はなれるまでは、もう一度は押さない
      const tip = new T.Vector3(0, 0, -0.06).applyQuaternion(a.q).add(a.p), b = P.under(tip) ?? P.under(a.p); if (b && st.in[s.handedness] !== b.no) { P.push(b.no); s.gamepad.hapticActuators?.[0]?.pulse?.(0.7, 60)?.catch?.(() => {}); } st.in[s.handedness] = b?.no ?? null;
      // 指さし: トリガーを引いているあいだ線が出て、はなすと「あっち！」
      const t = hit(s, 0), ray = (t.now || t.up) && pose(frame, s.targetRaySpace); if (ray) { const d = new T.Vector3(0, 0, -1).applyQuaternion(ray.q), at = P.ground(ray.p, d); line.visible = t.now && !g.G?.flags; line.position.copy(ray.p); line.quaternion.copy(ray.q); line.scale.z = at ? ray.p.distanceTo(new T.Vector3(at[0], 0, at[1])) : 6; if (at && t.now && !g.G?.flags) { ring.visible = true; ring.position.set(at[0], 0.03, at[1]); } if (t.up) { if (g.G?.over) restart(); else if (at && !g.G?.flags) point(...at); } }
      if (hit(s, 4).hit) again(g.G?.over);
    }
    badge();
    // 旗揚げ: 左手が赤・右手が白。目の高さより上へ上げると「上げた」（少し下げただけでは、下げたことにしない）
    if (g.G?.flags) { const U = g.G.up.me, F = P.set.mine, up = (s, was) => !!now[s] && now[s].y > l.y + (was ? -0.12 : 0.02); g.G.raise("me", { red: up("left", U.red), white: up("right", U.white) }); for (const [s, c] of [["left", "red"], ["right", "white"]]) { const f = F?.[c]; if (!f) continue; if (f.g.parent !== hands[s]) { hands[s].add(f.g); f.g.position.set(0, 0, 0); f.g.rotation.set(-Math.PI / 2 + 0.5, 0, 0); } } }
    // 動きの大きさ（スティックで動かした分は、別に数える）。1 コマごとのふらつきは、ならす
    const o = st.last; if (o && dt > 0) { const k = Math.min(1, dt / 0.12), ang = 2 * Math.acos(Math.min(1, Math.abs(now.q.dot(o.q)))), hv = Math.max(...["left", "right"].map((s) => (now[s] && o[s] ? now[s].distanceTo(o[s]) / dt : 0))); st.mv.head += (now.h.distanceTo(o.h) / dt - st.mv.head) * k; st.mv.turn += (ang / dt - st.mv.turn) * k; st.mv.hand += (Math.min(hv, 6) - st.mv.hand) * k; } st.last = now; g.move = Math.max(stick, (st.mv.head / STILL.head) * g.still, (st.mv.turn / STILL.turn) * g.still, (st.mv.hand / STILL.hand) * g.still);
  }
  return { st, tag, badge, start, read, stand, end: () => gl.xr.getSession()?.end() };
}
