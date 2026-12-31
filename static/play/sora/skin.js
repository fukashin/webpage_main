// 自分の見た目の切り替え: もとのアバター・自分の VRM（自分だけに見える）・簡略版（相手から見える姿）
import * as T from "three"; import { makeToon } from "./toon.js?v=42d8e4e1";
export function makeSkin(base) {
  const g = new T.Group(); g.add(base.g); let body = null, light = null, wear = null, side = "me", wave = 0;
  const now = () => (body ? (side === "me" ? body : light) : base), show = () => { base.g.visible = !body; if (body) body.g.visible = side === "me"; if (light) light.g.visible = !!body && side !== "me"; }, off = () => { body?.dispose(); if (light) { light.g.removeFromParent(); light.dispose(); } body = light = null; };
  return { g, mood: "", get base() { return base; }, get body() { return body; }, get light() { return light; }, get side() { return side; }, get wave() { return wave; }, set wave(v) { wave = v; base.wave = v; if (light) light.wave = v; }, get look() { return base.look; },
    /** 服と小物。VRM のときは、簡略版のほうが着る */ dress(k) { base.dress(k); wear = k.wear ?? null; if (light) light.dress({ ...light.look, goods: wear }); show(); },
    use(b, L) { off(); body = b; if (b) { g.add(b.g); light = makeToon({ ...L, goods: wear }); g.add(light.g); } show(); }, relook(L) { if (light) light.dress({ ...L, goods: wear }); }, view(s) { side = s; body?.reset(); show(); }, off() { off(); show(); },
    step(dt, v, t, air, me) { const a = now(); wave = Math.max(0, wave - dt); g.userData.h = a === body ? body.h : a.g.userData.h; a.step(dt, v, t, air, me, this); } };
}
