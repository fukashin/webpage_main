// 形づくりの道具。動かない物は、色を頂点に持たせて 1 つのまとまりにし、描く回数をへらす
import * as T from "three"; import { mergeGeometries } from "./vendor/BufferGeometryUtils.js?v=42d8e4e1";
export const INK = "#1b2030", Y = "#ffc53d", O = "#f07a52", CREAM = "#fff8e8", FONT = '"Noto Sans JP","BIZ UDPGothic","Yu Gothic UI",sans-serif';
let sd = 7; export const rnd = () => (sd = (sd * 48271) % 2147483647) / 2147483647, reseed = (n) => (sd = n);
const V = new T.Vector3(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3(), C = new T.Color(), store = new Map(), keep = (k, f) => { if (!store.has(k)) store.set(k, f()); return store.get(k); };
/** 角の丸い箱 */
export const rbox = (w, h, d, r = 0.08) => keep(["b", w, h, d, r].join(), () => {
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01); const s = new T.Shape(), a = w / 2 - r, b = h / 2 - r, e = r * 0.999; s.moveTo(-a, -b - e); s.lineTo(a, -b - e); s.quadraticCurveTo(a + e, -b - e, a + e, -b); s.lineTo(a + e, b); s.quadraticCurveTo(a + e, b + e, a, b + e); s.lineTo(-a, b + e); s.quadraticCurveTo(-a - e, b + e, -a - e, b); s.lineTo(-a - e, -b); s.quadraticCurveTo(-a - e, -b - e, -a, -b - e);
  const g = new T.ExtrudeGeometry(s, { depth: d - r * 0.7, bevelEnabled: true, bevelSize: 0.001, bevelThickness: r * 0.35, bevelSegments: 1, curveSegments: 3 }); g.translate(0, 0, -(d - r * 0.7) / 2); return g; });
export const cyl = (a, b, h, n = 20) => keep(["c", a, b, h, n].join(), () => new T.CylinderGeometry(a, b, h, n)), ball = (r, n = 14) => keep(["s", r, n].join(), () => new T.SphereGeometry(r, n, Math.ceil(n * 0.7))), tor = (R, r, arc = Math.PI * 2, n = 40) => keep(["t", R, r, arc, n].join(), () => new T.TorusGeometry(R, r, 8, n, arc)), cone = (r, h, n = 14) => keep(["n", r, h, n].join(), () => new T.ConeGeometry(r, h, n)), cap = (r, h) => keep(["p", r, h].join(), () => new T.CapsuleGeometry(r, h, 4, 12));
/** 色つきにして、位置・向き・大きさを焼きこむ */
export const bake = (geo, color, p = [0, 0, 0], r = [0, 0, 0], s = 1, extra) => {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k); g.clearGroups();
  g.applyMatrix4(new T.Matrix4().compose(V.set(...p), Q.setFromEuler(E.set(r[0], r[1], r[2], "YXZ")), Array.isArray(s) ? S.set(...s) : S.set(s, s, s))); C.set(color); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3); g.setAttribute("color", new T.BufferAttribute(a, 3));
  if (extra) for (const [k, v] of Object.entries(extra)) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n).fill(v), 1)); return g; };
export const join = (L) => mergeGeometries(L, false);
/** 夜の深さ（0 昼〜1 夜）。みんなで同じ物を見る */
export const NIGHT = { value: 0 }, PICS = [];
/** 夜になると、色のこい所は光り、白い所は暗くしずむ */
export const neon = (m, k = 0.5, dark = 0.5, lo = 0.3, hi = 0.65, more, base = 0) => { m.onBeforeCompile = (s) => { s.uniforms.uNt = NIGHT; s.fragmentShader = "uniform float uNt;\n" + s.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
{vec3 q=diffuseColor.rgb;float a=max(q.r,max(q.g,q.b)),b=min(q.r,min(q.g,q.b)),s=smoothstep(${lo.toFixed(2)},${hi.toFixed(2)},(a-b)/max(a,.001))*smoothstep(.06,.3,a),n=smoothstep(.45,1.,uNt);totalEmissiveRadiance+=q*n*max(s*${k.toFixed(2)},${base.toFixed(2)});diffuseColor.rgb*=mix(1.,${dark.toFixed(2)},n*(1.-s));}`); more?.(s); }; m.customProgramCacheKey = () => ["neon", k, dark, lo, hi, base, !!more].join(); return m; };
/** 床: 夜は深い色にしずめ、こい色の模様だけが光る */
export const neonFloor = (m) => { m.onBeforeCompile = (s) => { s.uniforms.uNt = NIGHT; s.fragmentShader = "uniform float uNt;\n" + s.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
{vec3 q=diffuseColor.rgb;float a=max(q.r,max(q.g,q.b)),b=min(q.r,min(q.g,q.b)),l=dot(q,vec3(.3,.6,.1)),s=smoothstep(.62,.88,(a-b)/max(a,.001))*smoothstep(.12,.4,a),n=smoothstep(.45,1.,uNt);totalEmissiveRadiance+=q*s*n*.42;diffuseColor.rgb=mix(q,max(mix(vec3(l),q,1.9),0.)*mix(vec3(.2,.22,.33),vec3(.7),s),n);}`); }; return m; };
export const MAT = { solid: neon(new T.MeshLambertMaterial({ vertexColors: true })), glow: new T.MeshBasicMaterial({ vertexColors: true }), /** 家と庭: 夜でも、灯りの下のように見える */ home: neon(new T.MeshLambertMaterial({ vertexColors: true }), 0.42, 1, 0.3, 0.65, null, 0.3) };
/** 置いた物をためて、最後に 1 つにする */
export class Pile {
  constructor() { this.y = 0; this.L = { solid: [], glow: [] }; this.m = new T.Matrix4(); }
  /** これから置く所の基準 */ at(x, y, z, ry = 0) { this.m.compose(V.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.set(1, 1, 1)); return this; }
  put(geo, color, p, r, s, kind = "solid") { const g = bake(geo, color, p, r, s); g.applyMatrix4(this.m); this.L[kind].push(g); return this; }
  lit(geo, color, p, r, s) { return this.put(geo, color, p, r, s, "glow"); }
  done(to, mat = MAT.solid) { for (const k of ["solid", "glow"]) if (this.L[k].length) { const m = new T.Mesh(join(this.L[k]), k === "solid" ? mat : MAT.glow); if (k === "solid") m.castShadow = m.receiveShadow = true; to.add(m); this.L[k].length = 0; } }
}
/** 動く物: 小さなまとまりを 1 つのメッシュに */
export const mesh = (L, { glow = false } = {}) => { const m = new T.Mesh(join(L), glow ? MAT.glow : MAT.solid); m.castShadow = !glow; return m; };
export const canvas = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); draw(g, w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.redraw = (f) => { g.clearRect(0, 0, w, h); f(g, w, h); t.needsUpdate = true; }; return t; };
/** はばにおさまる大きさで字を書く */
export const text = (g, s, x, y, size, max = 1e9, { c = INK, w = 900, a = "center" } = {}) => { do g.font = `${w} ${size}px ${FONT}`; while (g.measureText(s).width > max && (size -= 2) > 10); g.fillStyle = c; g.textAlign = a; g.textBaseline = "middle"; g.fillText(s, x, y); return size; };
/** 折り返し。最後の行に入りきらない分は … */
export const wrap = (g, s, x, y, size, max, rows, { c = INK, w = 700, lh = 1.5, a = "left" } = {}) => { g.font = `${w} ${size}px ${FONT}`; g.fillStyle = c; g.textAlign = a; g.textBaseline = "middle"; const L = [""]; for (const ch of s) { if (g.measureText(L.at(-1) + ch).width > max && !/[、。！？」）]/.test(ch)) L.push(""); L[L.length - 1] += ch; } if (L.length > rows) { L.length = rows; L[rows - 1] = L[rows - 1].slice(0, -1) + "…"; } L.forEach((l, i) => g.fillText(l, x, y + i * size * lh)); return L.length; };
export const plate = (g, x, y, w, h, r, c) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = c; g.fill(); };
export const pic = (map, w, h, o = {}) => { const m = new T.MeshBasicMaterial({ map, transparent: !!o.clear, side: o.both ? T.DoubleSide : T.FrontSide }); PICS.push(m); return new T.Mesh(new T.PlaneGeometry(w, h), m); };
