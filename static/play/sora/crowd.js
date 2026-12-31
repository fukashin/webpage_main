// たくさんの人を、1 回でまとめて描く。全員ちがう姿のまま（形は toon.mjs）。近くは「まるい形＋線」、遠くは「ブロック」に切り替える
import * as T from "three"; import { mergeGeometries, mergeVertices } from "./vendor/BufferGeometryUtils.js?v=42d8e4e1"; import { makeToon } from "./toon.js?v=42d8e4e1"; import { NIGHT } from "./kit.js?v=42d8e4e1";
const KIND = { body: 0, al: 1, ar: 2, ll: 3, lr: 4, head: 5, tail: 6, wl: 7, wr: 8, cape: 9, aura: 0 }, M4 = 4, col = new T.Color();
const pack = (g) => { const n = g.attributes.position.count, A = (name, Ty, k, size, f) => { const a = new Ty(n * size); for (let i = 0; i < n; i++) f(i, a, i * size); g.setAttribute(name, new T.BufferAttribute(a, size, true)); }, s8 = (src) => (i, a, o) => { a[o] = src.getX(i) * 127; a[o + 1] = src.getY(i) * 127; a[o + 2] = src.getZ(i) * 127; }, c = g.attributes.color, p = g.attributes.aP, u = g.attributes.uv; A("aR", Int8Array, 0, 4, s8(g.attributes.normal)); A("aL", Int8Array, 0, 4, s8(g.attributes.aN)); A("aC", Uint8Array, 0, 4, (i, a, o) => { a[o] = Math.sqrt(c.getX(i)) * 255; a[o + 1] = Math.sqrt(c.getY(i)) * 255; a[o + 2] = Math.sqrt(c.getZ(i)) * 255; }); A("aQ", Int16Array, 0, 4, (i, a, o) => { a[o] = (p.getX(i) / M4) * 32767; a[o + 1] = (p.getY(i) / M4) * 32767; a[o + 2] = (p.getZ(i) / M4) * 32767; a[o + 3] = (p.getW(i) / 32) * 32767; }); A("aU", Uint16Array, 0, 2, (i, a, o) => { a[o] = u.getX(i) * 65535; a[o + 1] = u.getY(i) * 65535; }); for (const k of ["normal", "aN", "color", "aP", "uv"]) g.deleteAttribute(k); return g; };
const fill = (g, name, size, v) => { const n = g.attributes.position.count, a = new Float32Array(n * size); for (let i = 0; i < n; i++) a.set(v, i * size); g.setAttribute(name, new T.BufferAttribute(a, size)); };
/** 1 人分の形を 1 つに。顔とおなかの絵は、大きな 1 枚の紙 (ink) の自分のマスに写す */
function round(av, ink, cx, cy, W, H, F) {
  const L = []; let slot = 0; for (const [k, kind] of Object.entries(KIND)) { const q = av.part(k); if (!q) continue; q.children.forEach((m, i) => { if (m.material.side === T.BackSide || !m.visible) return; const map = m.material.map; let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); if (map) { const big = m === av.part("face"), x = big ? cx : cx + F, y = big ? cy : cy + (F / 2) * slot++, w = big ? F : F / 2; ink.drawImage(map.image, x + 1, y + 1, w - 2, w - 2); const u = g.attributes.uv; for (let j = 0; j < u.count; j++) u.setXY(j, (x + 1 + u.getX(j) * (w - 2)) / W, 1 - (y + 1 + (1 - u.getY(j)) * (w - 2)) / H); fill(g, "color", 3, [1, 1, 1]); fill(g, "aN", 3, [0, 0, 0]); } else fill(g, "uv", 2, [1, 1]); g.translate(m.position.x + q.position.x, m.position.y + q.position.y, m.position.z + q.position.z); fill(g, "aP", 4, [q.position.x, q.position.y, q.position.z, kind]); L.push(g); }); }
  const g = mergeGeometries(L.map((x) => { for (const k of Object.keys(x.attributes)) if (!["position", "normal", "color", "aN", "aP", "uv"].includes(k)) x.deleteAttribute(k); return x; })), r = pack(mergeVertices(g, 1e-3)); L.forEach((x) => x.dispose()); return r; }
/** ブロックの形。大きさと色は、その人の姿から */
function block(L, av) {
  const O = [], hp = av.part("head").position, k = L.big, put = (kind, c, x, y, z, w, h, d, pv = [0, 0, 0]) => { col.set(c); O.push([kind, x, y, z, w, h, d, col.r, col.g, col.b, ...pv]); }, P = (n) => av.part(n)?.position, dar = L.type === "daruma", red = "#e8402e", skin = dar ? red : L.skin, top = dar ? red : L.wear ? L.c1 : L.skin, leg = P("ll"), y0 = leg ? leg.y : L.type === "obake" ? 0.24 : 0.04, y1 = hp.y - k * 0.86;
  put(0, top, 0, (y0 + y1) / 2 + 0.02, 0, L.fat * 1.8, y1 - y0 + 0.08, L.fat * 1.5); if (leg) for (const [n, s] of [["ll", 3], ["lr", 4]]) { const p = P(n); put(s, L.wear && !["dress", "kimono"].includes(L.wear) ? L.c2 : L.skin, p.x, p.y / 2 + 0.03, 0, 0.125, p.y - 0.02, 0.13, p.toArray()); put(s, L.wear ? L.c3 : L.skin, p.x, 0.055, 0.03, 0.14, 0.1, 0.2, p.toArray()); }
  if (P("al")) for (const [n, s] of [["al", 1], ["ar", 2]]) { const p = P(n), al = 0.1 + L.tall * 0.32; put(s, top, p.x, p.y - al * 0.45, 0, 0.11, al, 0.12, p.toArray()); put(s, L.skin, p.x, p.y - al, 0, 0.12, 0.11, 0.13, p.toArray()); }
  const H = [hp.x, hp.y, hp.z], q = (c, x, y, z, w, h, d) => put(5, c, x * k, hp.y + y * k, z * k, w * k, h * k, d * k, H), hat = L.hat && L.hat !== "leaf" && L.hat !== "goggle"; q(skin, 0, 0, 0, 1.86, 1.66, 1.7); if (dar) q("#ffeeda", 0, -0.05, 0.86, 1.4, 1.1, 0.06); for (const s of [-1, 1]) q(L.eye === "led" ? L.ec : "#1d2140", s * 0.42, -0.02, dar ? 0.9 : 0.86, 0.2, 0.34, 0.05);
  if (L.hair) { q(L.hc, 0, 0.72, -0.06, 2.02, 0.5, 1.9); q(L.hc, 0, L.hair === "long" ? -0.35 : 0.1, -0.72, 2.02, L.hair === "long" ? 2.1 : 1.3, 0.5); if (L.hair === "twin") for (const s of [-1, 1]) q(L.hc, s * 1.3, -0.1, -0.2, 0.42, 1.2, 0.42); } if (hat) { const c = L.hat === "crown" ? L.c3 : L.hat === "ring" ? red : L.c1; q(c, 0, 1.02, -0.04, L.hat === "crown" ? 1.1 : 2.06, 0.5, L.hat === "crown" ? 1.1 : 1.96); if (L.hat === "witch") { q(c, 0, 0.8, 0, 2.8, 0.1, 2.8); q(c, 0, 1.7, -0.1, 0.9, 1.1, 0.9); } }
  if (L.ear) for (const s of [-1, 1]) { const c = ["tsuno", "ant"].includes(L.ear) ? L.c3 : L.ear === "biru" ? "#3c4a9a" : L.hair && L.ear !== "hire" ? L.hc : L.skin; L.ear === "usagi" ? q(c, s * 0.42, 1.55, 0, 0.36, 1.5, 0.26) : ["tare", "hire"].includes(L.ear) ? q(c, s * 1.08, 0.05, 0, 0.3, 1.0, 0.5) : q(c, s * 0.6, 1.05, 0, 0.42, 0.7, 0.26); } if (P("tail")) { const p = P("tail"); put(6, L.tail === "enpitsu" ? "#ffc53d" : L.hair && L.type === "hito" ? L.hc : L.skin, p.x, p.y + 0.1, p.z - 0.18, 0.13, 0.34, 0.2, p.toArray()); } if (P("wl")) for (const [n, s, kd] of [["wl", -1, 7], ["wr", 1, 8]]) if (av.part(n).children.length) { const p = P(n); put(kd, L.back === "koumori" ? L.c2 : "#dfe9ff", s * 0.24, p.y + 0.08, p.z - 0.03, 0.4, 0.3, 0.05, p.toArray()); }
  if (P("cape")) { const p = P("cape"); put(9, L.c3, 0, p.y * 0.55, p.z - 0.03, L.fat * 2, p.y * 0.85, 0.04, p.toArray()); } return O; }
const VS = `#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#ifdef BLOCK
attribute vec4 iO,iP;attribute vec3 iD,iC;
#else
attribute vec4 aR,aL,aC,aQ;attribute vec2 aU;
#endif
uniform sampler2D uI;uniform float uT,uW;varying vec3 vC,vN;varying vec2 vU;
void rx(inout vec3 p,float a){float c=cos(a),s=sin(a);p.yz=vec2(c*p.y-s*p.z,s*p.y+c*p.z);}
void ry(inout vec3 p,float a){float c=cos(a),s=sin(a);p.xz=vec2(c*p.x+s*p.z,c*p.z-s*p.x);}
void rz(inout vec3 p,float a){float c=cos(a),s=sin(a);p.xy=vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
void main(){
#ifdef BLOCK
float id=iO.w;
#else
float id=getIndirectIndex(gl_DrawID);
#endif
int S=textureSize(uI,0).x,j=int(id)*2;vec4 I=texelFetch(uI,ivec2(j%S,j/S),0),W=texelFetch(uI,ivec2(j%S+1,j/S),0);
#ifdef BLOCK
if(I.w<0.){gl_Position=vec4(2.,2.,2.,1.);return;}
float k=iP.w;vec3 pv=iP.xyz,p=position*iD+iO.xyz-pv,n=normal,o=vec3(0.);
#else
float k=floor(aQ.w*32.+.5);vec3 pv=aQ.xyz*${M4}.,p=position-pv,n=aR.xyz,o=aL.xyz;
#endif
float s=sin(I.x)*I.y,t=uT+I.z,a=0.;
#define TURN(f,v) {a=v;f(p,a);f(n,a);f(o,a);}
if(k==1.){TURN(rx,-s*.8);TURN(rz,-.2)}else if(k==2.){float u=min(1.,abs(I.w)-1.);TURN(rx,s*.8*(1.-u));TURN(rz,mix(.2,2.6+sin(t*13.)*.35,u))}else if(k==3.)TURN(rx,s*.85) else if(k==4.)TURN(rx,-s*.85) else if(k==5.)TURN(rz,sin(t*1.1)*.03) else if(k==6.)TURN(ry,sin(t*2.6)*.35) else if(k==7.)TURN(ry,-sin(t*(3.+I.y*5.))*.35) else if(k==8.)TURN(ry,sin(t*(3.+I.y*5.))*.35) else if(k==9.)TURN(rx,.1+I.y*.5+sin(t*3.)*.04)
p+=pv;p.y+=abs(cos(I.x))*.05*I.y;p+=o*uW;
#ifdef HULL
if(aU.x<.999)p=vec3(0.,-9.,0.);
#endif
ry(p,W.z);ry(n,W.z);p.xz+=W.xy;p.y+=W.w;
#ifdef BLOCK
vC=iC;vU=vec2(1.);
#else
vC=aC.rgb*aC.rgb;vU=aU;
#endif
vN=mat3(viewMatrix)*n;vec4 mvPosition=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`, FS = `#include <common>
#include <fog_pars_fragment>
uniform sampler2D uP;uniform float uNt;varying vec3 vC,vN;varying vec2 vU;
void main(){vec3 c=vC;
#ifdef HULL
c=mix(vec3(.010,.012,.040),vC*.16,.35);
#else
if(vU.x<.999){vec4 q=texture2D(uP,vU);if(q.a<.4)discard;c=q.rgb/max(q.a,.4);}
float d=dot(normalize(vN),normalize(vec3(-.45,.75,.62)));c*=mix(vec3(.70,.68,.86),vec3(1.),smoothstep(-.02,.06,d));
#endif
c*=mix(1.,.9,uNt);gl_FragColor=vec4(c,1.);
#include <fog_fragment>
#include <colorspace_fragment>
}`;
export async function makeCrowd(looks, { q = 0.5, face, tell, stop, slice = 12 } = {}) {
  const n = looks.length, F = face ?? (n <= 300 ? 128 : 64), CW = F * 1.5, CH = F, cols = Math.min(n, Math.floor(4096 / CW)), W = cols * CW, H = Math.ceil(n / cols) * CH, cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), ink = cv.getContext("2d"), av = makeToon({ ...looks[0], q }), R = [], B = [], hs = []; let t0 = performance.now();
  for (let i = 0; i < n; i++) { av.dress({ ...looks[i], style: "flat", q }); R.push(round(av, ink, (i % cols) * CW, Math.floor(i / cols) * CH, W, H, F)); B.push(block(av.look, av)); hs.push(av.g.userData.h); if (performance.now() - t0 > slice) { tell?.(i / n); await new Promise((f) => setTimeout(f, 0)); t0 = performance.now(); if (stop?.()) { av.dispose(); R.forEach((g) => g.dispose()); return null; } } }
  const sum = (A, f) => A.reduce((s, g) => s + f(g), 0), nv = (g) => g.attributes.position.count, ni = (g) => g.index.count, pic = new T.CanvasTexture(cv); pic.colorSpace = T.SRGBColorSpace; pic.generateMipmaps = false; pic.minFilter = T.LinearFilter; const S = Math.ceil(Math.sqrt(n * 2) / 2) * 2, data = new Float32Array(S * S * 4), uI = new T.DataTexture(data, S, S, T.RGBAFormat, T.FloatType), uni = { ...T.UniformsUtils.clone(T.UniformsLib.fog), uP: { value: pic }, uI: { value: uI }, uT: { value: 0 }, uW: { value: 0 }, uNt: NIGHT }, mat = (hull, block) => new T.ShaderMaterial({ uniforms: hull ? { ...uni, uW: { value: 0.015 } } : uni, vertexShader: VS, fragmentShader: FS, fog: true, side: hull ? T.BackSide : T.FrontSide, defines: hull ? { HULL: 1 } : block ? { BLOCK: 1 } : {} }), body = mat(false), hull = mat(true), V = sum(R, nv), X = sum(R, ni), m = new T.BatchedMesh(n, V, X, body); m.sortObjects = false; m.frustumCulled = false;
  const gr = R.map((g) => m.addGeometry(g)), bytes = Object.values(m.geometry.attributes).reduce((s, a) => s + a.array.byteLength, 0) + m.geometry.index.array.byteLength, tr = [sum(R, ni) / 3 / n, sum(B, (b) => b.length * 12) / n]; av.dispose(); for (let i = 0; i < n; i++) m.addInstance(gr[i]); R.forEach((g) => g.dispose());
  // 遠い人: 箱 1 つの形を、全員の全部の箱ぶん、1 回で描く
  const nb = sum(B, (b) => b.length), bg = new T.InstancedBufferGeometry(), bx = new T.BoxGeometry(1, 1, 1); bg.index = bx.index; bg.setAttribute("position", bx.attributes.position); bg.setAttribute("normal", bx.attributes.normal); bg.instanceCount = nb; const ia = (name, k, f) => { const a = new Float32Array(nb * k); let o = 0; B.forEach((b, i) => b.forEach((r) => { a.set(f(r, i), o); o += k; })); bg.setAttribute(name, new T.InstancedBufferAttribute(a, k)); }; ia("iO", 4, (r, i) => [r[1], r[2], r[3], i]); ia("iP", 4, (r) => [r[10], r[11], r[12], r[0]]); ia("iD", 3, (r) => r.slice(4, 7)); ia("iC", 3, (r) => r.slice(7, 10)); const blocks = new T.Mesh(bg, mat(false, true)); blocks.frustumCulled = false; const root = new T.Group(), sh = new T.InstancedMesh(new T.CircleGeometry(0.33, 12).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: "#0c1030", transparent: true, opacity: 0.3, depthWrite: false }), n); sh.frustumCulled = false; root.add(m, blocks, sh);
  const mx = new T.Matrix4(), at = new Uint8Array(n).fill(2), D = new Float32Array(n), ord = Array.from({ length: n }, (_, i) => i), was = new Uint8Array(n);
  /** P: [{x,y,z,yaw,ph,w,wave,on}]。on が false の人は描かない。near: まるい形で描く人の数の上限、far: その距離 */
  return { m: root, h: hs, hull, tris: tr, bytes: bytes + W * H * 4, count: n, shown: [0, 0], step(P, t, eye, { near = 1e9, far = 1e9 } = {}) { for (const u of [body, hull, blocks.material]) u.uniforms.uT.value = t; let lim = far * far; for (let i = 0; i < n; i++) { const p = P[i]; D[i] = p.on === false ? 1e12 : ((p.x - eye.x) ** 2 + (p.z - eye.z) ** 2) * (was[i] ? 0.75 : 1); } if (near < n) { ord.sort((a, b) => D[a] - D[b]); lim = Math.min(lim, near ? D[ord[near - 1]] : -1); } let c = 0, all = 0; for (let i = 0; i < n; i++) { const p = P[i], on = p.on !== false, k = on && D[i] <= lim ? 1 : 0, y = p.y ?? 0; was[i] = k; c += k; if (on) sh.setMatrixAt(all++, mx.makeTranslation(p.x, y + 0.02, p.z)); if (at[i] !== k) { m.setVisibleAt(i, !!k); at[i] = k; } if (k) m.setMatrixAt(i, mx.makeTranslation(p.x, y, p.z)); const o = i * 8; data[o] = (p.ph + (p.sp ? t * p.sp : 0)) % 6.2832; data[o + 1] = p.w; data[o + 2] = p.of; data[o + 3] = (k || !on ? -1 : 1) * (1 + (p.wave ?? 0)); data[o + 7] = y; data[o + 4] = p.x; data[o + 5] = p.z; data[o + 6] = p.yaw; } uI.needsUpdate = true; m.visible = c > 0; blocks.visible = c < all; sh.count = all; sh.visible = all > 0; sh.instanceMatrix.needsUpdate = true; this.shown = [c, all - c]; },
    /** ふつうに描いたあとで、線だけもう 1 回 */ lines(gl, S, cam) { if (!this.shown[0] || !root.visible) return; const au = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false; const bg = S.background, ac = gl.autoClear; S.background = null; gl.autoClear = false; S.overrideMaterial = hull; const pa = root.parent, hid = [...S.children, ...(pa === S ? [] : pa.children), blocks, sh].filter((x) => x !== root && x !== pa && x.visible); hid.forEach((x) => (x.visible = false)); gl.render(S, cam); hid.forEach((x) => (x.visible = true)); gl.shadowMap.autoUpdate = au; S.overrideMaterial = null; S.background = bg; gl.autoClear = ac; }, dispose() { m.dispose(); bg.dispose(); sh.geometry.dispose(); sh.material.dispose(); sh.dispose(); [body, hull, blocks.material].forEach((x) => x.dispose()); pic.dispose(); uI.dispose(); } };
}
