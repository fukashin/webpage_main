// 皮むきの見た目（Three.js）。形はぜんぶコードで作る: 横顔の線を回した実・ピーラー・飛ぶ皮・台・鉢・壁の納品の記録。
// 外のモデルや画像のファイルは使わない（木目・壁・札の絵も、その場で canvas に描く）。
// 明かりは、部屋の明かりの見本（RoomEnvironment）＋ やわらかい影の出る光。
//
// ここは「見せる」だけ。むき方の計算（どこの皮がどれだけ減るか）は rules/peel.mjs が持つ。
//   view.setItem(item)        … 新しい実を台にのせる
//   view.sync(st)             … 決まりを進めたあとに呼ぶ（皮の残りの地図・ピーラーの位置・飛ぶ皮）
//   view.pick(x, y)           … 画面のその点が、実の表面のどこか（u, v）
//   view.finish()             … むき終わり: 実を鉢へ
//   view.deliver()            … 納品: 鉢の実を送り出す
//   view.render(ms)           … 毎フレーム

import * as THREE from "three";
import { RoomEnvironment } from "../vendor/RoomEnvironment.js";
import { rAt, yAt, makeItem, GW, GH } from "../../kawamuki-rules/peel.js";

const TAU = Math.PI * 2;
const FX = -3, FZ = 0, STAND_Y = 12; // 実をのせる台の位置と高さ（センチ）
const TABLE_Y = 0, WALL_Z = -24, RAIL_Y = 26.5;
const FRONT = (80 * Math.PI) / 180; // 再生のとき、ピーラーの当たる所を向ける向き（上から見て、右 0°・手前 90°）

// 種類ごとの色。A = 皮の主な色 / B = 上の方やむらの色 / speck = 点々 / flesh = 実
// pat = [点々の多さ, むらの強さ, 上の方が B になる強さ] / rough = [皮のざらつき, 実のざらつき]
const LOOKS = {
  apple: { A: 0xc21d26, B: 0xe9c75a, speck: 0xf6dfa6, flesh: 0xead9a0, pat: [0.22, 0.75, 0.62], rough: [0.34, 0.24], coat: 0.5 },
  nashi: { A: 0xc8963f, B: 0xe3c173, speck: 0xf6e9c2, flesh: 0xe6dfbc, pat: [0.6, 0.3, 0.25], rough: [0.62, 0.22], coat: 0.15 },
  kaki: { A: 0xe86f12, B: 0xf4a32c, speck: 0x9a4a0c, flesh: 0xf09a3c, pat: [0.05, 0.3, 0.35], rough: [0.3, 0.26], coat: 0.55 },
  potato: { A: 0xb48c55, B: 0xd4b780, speck: 0x5f4220, flesh: 0xe8d282, pat: [0.3, 0.55, 0.2], rough: [0.85, 0.3], coat: 0.0 },
  daikon: { A: 0xd6cda2, B: 0x93c253, speck: 0xa99a68, flesh: 0xeef3ec, pat: [0.22, 0.35, 1.5], rough: [0.6, 0.16], coat: 0.25 },
  imo: { A: 0x93294f, B: 0xb1466a, speck: 0x55162f, flesh: 0xead48a, pat: [0.14, 0.45, 0.2], rough: [0.72, 0.3], coat: 0.0 },
};
/** 金の実の皮 */
const GOLD = { A: 0xdfa416, B: 0xffe27a, speck: 0xfff6c8, pat: [0.3, 0.5, 0.5], rough: [0.2, 0.24], coat: 1 };
const lookOf = (item) => (item.gold ? { ...LOOKS[item.kind], ...GOLD, flesh: LOOKS[item.kind].flesh } : LOOKS[item.kind]);

// 皮の模様。uv.x = 角度（1 で1回り）、uv.y = 上 0 〜 下 1
const SKIN_GLSL = /* glsl */ `
uniform vec3 uSkinA; uniform vec3 uSkinB; uniform vec3 uSpeck; uniform vec3 uFlesh;
uniform vec4 uPat; uniform vec2 uCells;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoiseP(vec2 p, float per){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
  return mix(mix(h21(vec2(x0, i.y)), h21(vec2(x1, i.y)), f.x), mix(h21(vec2(x0, i.y + 1.0)), h21(vec2(x1, i.y + 1.0)), f.x), f.y);
}
vec3 skinColor(vec2 uv){
  float w = uPat.w;
  float n1 = vnoiseP(vec2(uv.x * 14.0, uv.y * 7.0 + w), 14.0);
  float n2 = vnoiseP(vec2(uv.x * 72.0, uv.y * 2.5 + w * 1.7), 72.0);
  float t = clamp(uPat.z * (1.0 - uv.y * 1.7) + (n1 - 0.5) * 0.9 * uPat.y + (n2 - 0.5) * 0.8 * uPat.y, 0.0, 1.0);
  vec3 c = mix(uSkinA, uSkinB, t);
  c *= 0.9 + 0.2 * n1;
  vec2 q = vec2(uv.x * uCells.x, uv.y * uCells.y);
  vec2 qi = floor(q); qi.x = mod(qi.x, uCells.x);
  vec2 qf = fract(q) - 0.5;
  float hs = h21(qi + w);
  vec2 off = vec2(h21(qi + 3.1), h21(qi + 7.7)) - 0.5;
  float sp = hs < uPat.x ? smoothstep(0.24, 0.07, length(qf - off * 0.5)) : 0.0;
  c = mix(c, uSpeck, sp * 0.85);
  return c;
}
`;

function lookUniforms(item) {
  const L = lookOf(item);
  const c = (h) => new THREE.Color(h);
  return {
    uSkinA: { value: c(L.A) }, uSkinB: { value: c(L.B) }, uSpeck: { value: c(L.speck) }, uFlesh: { value: c(L.flesh) },
    uPat: { value: new THREE.Vector4(L.pat[0], L.pat[1], L.pat[2], (item.seed % 97) * 0.37) },
    uCells: { value: new THREE.Vector2(Math.round((TAU * item.rMax) / 0.3), Math.round(item.S / 0.3)) },
  };
}

/** 実の材質: 皮の残りの地図（uPeel。赤 = むけた割合）を見て、皮の色と実の色を塗り分ける。むけた所は少しへこませ、つやを出す。 */
function fruitMaterial(item, peelTex) {
  const L = lookOf(item);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: L.rough[0], metalness: item.gold ? 0.55 : 0, clearcoat: L.coat, clearcoatRoughness: 0.3 });
  const u = { ...lookUniforms(item), uPeel: { value: peelTex }, uInset: { value: 0.12 }, uFleshRough: { value: L.rough[1] } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uPeel; uniform float uInset; varying vec2 vFuv;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFuv = uv;\n{ float pk = texture2D(uPeel, uv).r; transformed -= normal * smoothstep(0.35, 0.95, pk) * uInset; }");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uPeel; uniform float uFleshRough; varying vec2 vFuv; float gPeeled;\n" + SKIN_GLSL)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          vec4 pk = texture2D(uPeel, vFuv);
          gPeeled = smoothstep(0.55, 0.92, pk.r);
          vec3 flesh = uFlesh * (0.8 + 0.24 * pk.g);
          // こすりかけの所は、皮がうすくなって、白っぽいすじが出る
          float scr = vnoiseP(vec2(vFuv.x * 96.0, vFuv.y * 9.0 + 3.0), 96.0);
          vec3 skin = mix(skinColor(vFuv), flesh * 0.92, clamp(pk.r * (0.45 + 0.6 * scr), 0.0, 0.85));
          float edge = 1.0 - abs(gPeeled * 2.0 - 1.0);
          diffuseColor.rgb = mix(skin, flesh, gPeeled) * (1.0 - 0.22 * edge);
        }`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, uFleshRough, gPeeled);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gPeeled;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uFlesh * 0.025 * gPeeled;");
  };
  mat.customProgramCacheKey = () => "fruit2";
  return mat;
}

/** 壁に干した皮（納品の記録のかざり）の材質: 表は皮の模様、裏は実の色。 */
function ribbonMaterial(item, dry = 0.6) {
  const L = lookOf(item);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: L.rough[0], metalness: 0, side: THREE.DoubleSide });
  const u = { ...lookUniforms(item), uDry: { value: dry } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aOrig; varying vec2 vOrig;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOrig = aOrig;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uDry; varying vec2 vOrig; float gFront;\n" + SKIN_GLSL)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          gFront = gl_FrontFacing ? 1.0 : 0.0;
          vec3 skin = skinColor(vOrig);
          skin = mix(vec3(dot(skin, vec3(0.3, 0.5, 0.2))) * vec3(1.0, 0.86, 0.66), skin, uDry) * (0.55 + 0.45 * uDry);
          diffuseColor.rgb = mix(uFlesh * (0.8 + 0.2 * uDry), skin, gFront);
        }`,
      );
  };
  mat.customProgramCacheKey = () => "ribbon2";
  return mat;
}

/** 横顔の線を回して、実の形を作る。uv.x = 角度、uv.y = 線の上の位置（上 0 〜 下 1）。 */
function fruitGeometry(item, seg = 96) {
  const N = item.N, pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const r = item.rT[i], y = item.yT[i];
    const i0 = Math.max(0, i - 1), i1 = Math.min(N, i + 1);
    let dr = item.rT[i1] - item.rT[i0], dy = item.yT[i1] - item.yT[i0];
    const len = Math.hypot(dr, dy) || 1;
    dr /= len; dy /= len;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
      pos.push(r * c, y, r * s);
      nor.push(-dy * c, dr, -dy * s);
      uv.push(j / seg, i / N);
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ---- その場で描く絵（木目・壁・札） ----
function canvasTex(w, h, draw, repeat) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  draw(cv.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}
function woodTex(base, dark, repeat) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      const y = rnd() * h, a = 0.03 + rnd() * 0.1;
      g.strokeStyle = rnd() < 0.7 ? `rgba(${dark},${a})` : `rgba(255,236,200,${a * 0.7})`;
      g.lineWidth = 0.6 + rnd() * 2.2;
      g.beginPath(); g.moveTo(0, y);
      const amp = 2 + rnd() * 5, ph = rnd() * 6;
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.012 + ph) * amp);
      g.stroke();
    }
    for (let k = 1; k < 4; k++) { g.fillStyle = `rgba(${dark},0.28)`; g.fillRect(0, (h * k) / 4 - 1, w, 2); }
  }, repeat);
}
function wallTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#efe2cc"; g.fillRect(0, 0, w, h);
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = rnd() < 0.5 ? `rgba(120,90,50,${rnd() * 0.05})` : `rgba(255,255,255,${rnd() * 0.08})`;
      const r = 1 + rnd() * 5;
      g.fillRect(rnd() * w, rnd() * h, r, r * (0.4 + rnd()));
    }
  }, [5, 2.5]);
}
function tagTex(big, unit, small, gold) {
  return canvasTex(256, 160, (g, w, h) => {
    g.fillStyle = gold ? "#f6d26a" : "#fbf4e2";
    g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill();
    g.strokeStyle = gold ? "#a8781a" : "#b9a988"; g.lineWidth = 5; g.stroke();
    g.fillStyle = "#4a3520"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    const F = "'BIZ UDPGothic','Yu Gothic UI','Hiragino Sans',sans-serif";
    // 数字のけたが多いときは、文字を小さくして、「個」にかぶらないようにする
    const digits = String(big).length, size = digits <= 2 ? 84 : digits === 3 ? 72 : digits === 4 ? 58 : 48;
    g.font = `bold ${size}px ${F}`;
    const nw = g.measureText(String(big)).width;
    g.font = `bold 34px ${F}`;
    const uw = g.measureText(unit).width;
    const x0 = w / 2 - (nw + 6 + uw) / 2;
    g.textAlign = "left";
    g.font = `bold ${size}px ${F}`;
    g.fillText(String(big), x0, 92);
    g.font = `bold 34px ${F}`;
    g.fillText(unit, x0 + nw + 6, 90);
    g.textAlign = "center";
    g.font = `bold 27px ${F}`;
    g.fillText(small, w / 2, 134);
  });
}

export function createPeelView(canvas, { watch = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9dcc6);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.62;

  const camera = new THREE.PerspectiveCamera(28, 1.42, 5, 400);

  // ---- 明かり ----
  const key = new THREE.DirectionalLight(0xfff0dc, 2.7);
  key.position.set(-34, 62, 48);
  key.target.position.set(2, 10, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -44, right: 44, top: 40, bottom: -28, near: 10, far: 190 });
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.06;
  scene.add(key, key.target);
  scene.add(new THREE.HemisphereLight(0xfff5e6, 0x8c765e, 0.5));
  const rim = new THREE.DirectionalLight(0xcfe0ff, 0.55);
  rim.position.set(40, 30, -10);
  scene.add(rim);

  // ---- 机・壁 ----
  const table = new THREE.Mesh(new THREE.BoxGeometry(190, 3, 80), new THREE.MeshStandardMaterial({ map: woodTex("#b98b58", "70,40,15", [3, 1.4]), roughness: 0.58 }));
  table.position.set(0, TABLE_Y - 1.5, 12); table.receiveShadow = true;
  scene.add(table);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), new THREE.MeshStandardMaterial({ map: wallTex(), roughness: 0.95 }));
  wall.position.set(0, 40, WALL_Z); wall.receiveShadow = true;
  scene.add(wall);
  const darkWood = new THREE.MeshStandardMaterial({ map: woodTex("#7a5230", "40,20,5", [4, 0.3]), roughness: 0.5 });
  const rail = new THREE.Mesh(new THREE.BoxGeometry(150, 1.5, 1.2), darkWood);
  rail.position.set(0, RAIL_Y + 0.6, WALL_Z + 0.7); rail.castShadow = true; rail.receiveShadow = true;
  scene.add(rail);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(260, 5, 1), darkWood);
  skirt.position.set(0, 2.5, WALL_Z + 0.5); skirt.receiveShadow = true;
  scene.add(skirt);

  // ---- 実をのせる台（木の土台・しんちゅうの棒・小さな受け皿） ----
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a253, roughness: 0.28, metalness: 1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xdfe4e8, roughness: 0.22, metalness: 1 });
  const lightWood = new THREE.MeshStandardMaterial({ map: woodTex("#d0a674", "90,55,25", [1, 1]), roughness: 0.45 });
  const stand = new THREE.Group();
  const lathe = (pts, mat, seg = 48) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat); m.castShadow = m.receiveShadow = true; return m; };
  stand.add(lathe([[0, 0], [5.6, 0], [5.8, 0.5], [5.2, 1.3], [1.6, 1.9], [0.9, 2.6], [0, 2.6]], lightWood));
  stand.add(lathe([[0, 2.5], [0.55, 2.5], [0.5, 6], [0.62, 6.4], [0.5, 6.8], [0.48, STAND_Y - 1.2], [0, STAND_Y - 1.2]], brass, 24));
  stand.add(lathe([[0, STAND_Y - 1.3], [1.2, STAND_Y - 1.1], [2.1, STAND_Y - 0.5], [2.3, STAND_Y + 0.15], [1.9, STAND_Y + 0.1], [1.2, STAND_Y - 0.45], [0, STAND_Y - 0.5]], lightWood, 32));
  stand.position.set(FX, TABLE_Y, FZ);
  scene.add(stand);

  // ---- 鉢（むいた実を、注文の数がそろうまで積む） ----
  const bowlG = new THREE.Group();
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ec, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide });
  bowlG.add(lathe([[0, 0], [4.6, 0], [5.2, 0.6], [8.6, 2.6], [10.4, 6.0], [10.0, 6.2], [8.0, 3.1], [4.8, 1.2], [0, 1.0]], ceramic, 64));
  bowlG.add(lathe([[10.36, 5.55], [10.48, 6.02], [10.36, 5.56]], new THREE.MeshStandardMaterial({ color: 0x3d6f9a, roughness: 0.3 }), 64));
  scene.add(bowlG);
  const bowlItems = [];
  const BOWL_SLOTS = [];
  for (let k = 0; k < 5; k++) BOWL_SLOTS.push([Math.cos(k * 1.257 + 0.3) * 4.6, 3.4, Math.sin(k * 1.257 + 0.3) * 4.6]);
  for (let k = 0; k < 4; k++) BOWL_SLOTS.push([Math.cos(k * 1.571 + 1.0) * 2.9, 6.6, Math.sin(k * 1.571 + 1.0) * 2.9]);
  BOWL_SLOTS.push([0, 9.4, 0]);

  // ---- 自動皮むき機（買うと、台と鉢の間の奥に出る） ----
  // 木の台・ミントの箱・ガラスのドーム。ドームの中で小さな実が回り、むけた所が上から実の色になっていく（次の1個までの進み具合）。
  const machine = new THREE.Group();
  const mint = new THREE.MeshPhysicalMaterial({ color: 0x3a9e93, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const mInner = new THREE.Group(); // ドームの中の実（回る）
  const mGears = [];
  let mArm = null, mPlate = null, mFruit = null, mKind = "", mLv = 0, mProg = 0;
  const mPeelData = new Uint8Array(4 * 16 * 4);
  const mPeelTex = new THREE.DataTexture(mPeelData, 4, 16, THREE.RGBAFormat);
  mPeelTex.wrapS = THREE.RepeatWrapping;
  mPeelTex.magFilter = mPeelTex.minFilter = THREE.LinearFilter;
  {
    const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; machine.add(m); return m; };
    box(9.4, 1.0, 7.4, darkWood, 0, 0.5, 0);
    box(8.2, 5.6, 6.2, mint, 0, 3.8, 0);
    box(8.6, 0.5, 6.6, brass, 0, 6.85, 0);
    // 前のまど（出口）と、すべり台
    box(3.2, 2.2, 0.3, new THREE.MeshStandardMaterial({ color: 0x24413d, roughness: 0.6 }), 0, 2.9, 3.05);
    const chute = box(3.0, 0.25, 3.0, steel, 0, 1.55, 4.3);
    chute.rotation.x = 0.32;
    // ガラスのドーム
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 4.6, 40, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.22, side: THREE.DoubleSide, clearcoat: 1 }));
    glass.position.set(0, 9.4, 0);
    machine.add(glass);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(2.95, 32, 12, 0, TAU, 0, Math.PI / 2), mint);
    cap.position.set(0, 11.7, 0); cap.scale.y = 0.45; cap.castShadow = true;
    machine.add(cap);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), brass);
    knob.position.set(0, 13.2, 0);
    machine.add(knob);
    // 中の軸と、実
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.4, 10), steel);
    spindle.position.set(0, 9.3, 0);
    machine.add(spindle);
    mInner.position.set(0, 9.4, 0);
    machine.add(mInner);
    // 刃のうで（上下にゆれる）
    mArm = new THREE.Group();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 2.2), steel);
    arm.position.set(0, 0, 1.1);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.08), steel);
    tip.position.set(0, 0, 0.05);
    mArm.add(arm, tip);
    mArm.position.set(1.5, 9.4, 1.7);
    machine.add(mArm);
    // 横の歯車
    for (const [y, z, r, sgn] of [[4.6, -1.2, 1.5, 1], [3.0, 1.3, 1.0, -1]]) {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.35, 24), brass);
      disc.rotation.z = Math.PI / 2;
      g.add(disc);
      for (let k = 0; k < 10; k++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 0.45), brass);
        const a = (k / 10) * TAU;
        tooth.position.set(0, Math.cos(a) * (r + 0.15), Math.sin(a) * (r + 0.15));
        tooth.rotation.x = -a;
        g.add(tooth);
      }
      g.position.set(4.3, y, z);
      g.userData.sgn = sgn / r;
      machine.add(g);
      mGears.push(g);
    }
    // 名札
    mPlate = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.4), new THREE.MeshBasicMaterial({ toneMapped: false }));
    mPlate.position.set(0, 5.4, 3.12);
    machine.add(mPlate);
  }
  machine.visible = false;
  scene.add(machine);
  const coins = []; // 機械が「ばら売り」したときに飛ぶコイン
  const coinGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.18, 20);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.25, metalness: 1 });
  function plateTex(lv) {
    return canvasTex(448, 112, (g, w, h) => {
      g.fillStyle = "#f7efd8"; g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 16); g.fill();
      g.strokeStyle = "#b9a988"; g.lineWidth = 5; g.stroke();
      g.fillStyle = "#24413d"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "bold 46px 'BIZ UDPGothic','Yu Gothic UI','Hiragino Sans',sans-serif";
      g.fillText(`自動皮むき機 Lv${lv}`, w / 2, h / 2 + 2);
    });
  }
  /** 機械のレベル（0 = 持っていない）・次の1個までの進み具合（0〜1）・中の実の種類。 */
  function setMachine(lv, prog = 0, kind = "") {
    if (lv !== mLv) {
      mLv = lv;
      machine.visible = lv > 0;
      if (lv > 0) {
        mPlate.material.map?.dispose();
        mPlate.material.map = plateTex(lv);
        mPlate.material.needsUpdate = true;
      }
    }
    if (kind && kind !== mKind) {
      mKind = kind;
      if (mFruit) { mInner.remove(mFruit); mFruit.geometry.dispose(); mFruit.material.dispose(); }
      const it = makeItem({ kind, seed: 5 });
      mFruit = new THREE.Mesh(fruitGeometry(it, 40), fruitMaterial(it, mPeelTex));
      const s = 2.1 / Math.max(it.rMax, (it.top - it.bottom) / 2);
      mFruit.scale.setScalar(s);
      mFruit.position.y = -((it.top + it.bottom) / 2) * s;
      mFruit.castShadow = true;
      mInner.add(mFruit);
    }
    mProg = prog;
  }
  /** 機械が1個むいた: 注文に入るなら鉢へ飛ばす。入らない（ばら売り）なら、コインが飛ぶ。 */
  function machinePop(kind, toOrder) {
    if (!machine.visible) return;
    const from = new THREE.Vector3(0, 2.6, 4.6).applyMatrix4(machine.matrixWorld);
    if (toOrder) {
      const it = makeItem({ kind, seed: 900 + bowlItems.length * 7 });
      addToBowl(it, fruitGeometry(it, 48), true, from);
    } else {
      for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(coinGeo, coinMat);
        m.position.copy(from);
        m.castShadow = true;
        scene.add(m);
        coins.push({ m, t: -k * 0.08, v: new THREE.Vector3((Math.random() - 0.5) * 6, 16 + Math.random() * 5, 2 + Math.random() * 3) });
      }
    }
  }

  // ---- ピーラー（刃・左右のうで・持ち手）。金のピーラーを手に入れると、金色になる ----
  const gripMat = new THREE.MeshPhysicalMaterial({ color: 0x2f8f86, roughness: 0.35, clearcoat: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf0c24a, roughness: 0.18, metalness: 1 });
  let master = false;
  function setMaster(on) {
    if (on === master) return;
    master = on;
    peeler.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.mat0 ??= o.material;
      o.material = on ? goldMat : o.userData.mat0;
    });
    shelfKey = ""; // 壁の札も描き直す
    if (lastShelf) setShelf(lastShelf);
  }
  const peeler = new THREE.Group();
  const head = new THREE.Group(); // 刃の幅に合わせて、横にのびる
  {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.34, 0.07), steel);
    blade.position.set(0, 0.1, 0.12); blade.rotation.x = -0.35; blade.castShadow = true;
    head.add(blade);
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.22), steel);
      arm.position.set(sx * 0.76, 0.75, 0.22); arm.rotation.x = -0.12; arm.castShadow = true;
      head.add(arm);
    }
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.3, 0.3), steel);
    yoke.position.set(0, 1.6, 0.32); yoke.castShadow = true;
    head.add(yoke);
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 4.6, 6, 14), gripMat);
    grip.position.set(0, 4.5, 0.45); grip.scale.z = 0.72; grip.castShadow = true;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.4, 14), brass);
    ring.position.set(0, 1.95, 0.4); ring.scale.z = 0.72;
    peeler.add(head, grip, ring);
  }
  peeler.visible = false;
  scene.add(peeler);

  // ---- 飛ぶ皮（こすると、小さな皮がくるんと飛んで、机にたまる） ----
  const BITS = 260;
  const bitGeo = new THREE.PlaneGeometry(1.0, 0.36, 6, 1);
  {
    const p = bitGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = (p.getX(i) / 1.0) * 2.4;
      p.setXYZ(i, Math.sin(a) * 0.42, p.getY(i), (1 - Math.cos(a)) * 0.42);
    }
    bitGeo.computeVertexNormals();
  }
  const bits = new THREE.InstancedMesh(bitGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }), BITS);
  bits.castShadow = true; bits.receiveShadow = true; bits.frustumCulled = false;
  bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(bits);
  const bit = []; // {p, v, e（向き）, w（回る速さ）, s（大きさ）, air}
  const dummy = new THREE.Object3D();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < BITS; i++) {
    bit.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), e: new THREE.Euler(), w: new THREE.Vector3(), s: 1, air: false });
    bits.setMatrixAt(i, hide);
    bits.setColorAt(i, new THREE.Color(1, 1, 1));
  }
  let bitNext = 0, bitCarry = 0;
  const colA = new THREE.Color(), colF = new THREE.Color(), colT = new THREE.Color();
  function emitBits(n, origin, normal) {
    for (let k = 0; k < n; k++) {
      const i = bitNext;
      bitNext = (bitNext + 1) % BITS;
      const b = bit[i];
      b.p.copy(origin).addScaledVector(normal, 0.3);
      b.p.x += (Math.random() - 0.5) * 0.8; b.p.y += (Math.random() - 0.5) * 0.8;
      b.v.copy(normal).multiplyScalar(5 + Math.random() * 9);
      b.v.x += (Math.random() - 0.5) * 9; b.v.z += (Math.random() - 0.3) * 8; b.v.y += 3 + Math.random() * 8;
      b.e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      b.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      b.s = 0.8 + Math.random() * 0.9;
      b.air = true;
      colT.copy(Math.random() < 0.22 ? colF : colA).multiplyScalar(0.8 + Math.random() * 0.35);
      bits.setColorAt(i, colT);
    }
    if (n) bits.instanceColor.needsUpdate = true;
  }

  // ---- 実 ----
  const peelData = new Uint8Array(GW * GH * 4);
  const peelTex = new THREE.DataTexture(peelData, GW, GH, THREE.RGBAFormat, THREE.UnsignedByteType);
  peelTex.wrapS = THREE.RepeatWrapping; peelTex.wrapT = THREE.ClampToEdgeWrapping;
  peelTex.magFilter = peelTex.minFilter = THREE.LinearFilter; peelTex.generateMipmaps = false;

  // fruitG = 台の上の位置。tiltG = 実のまん中を軸に、回す（rot）・かたむける（tilt）
  const fruitG = new THREE.Group();
  fruitG.position.set(FX, STAND_Y, FZ);
  scene.add(fruitG);
  const tiltG = new THREE.Group();
  fruitG.add(tiltG);
  let item = null, fruit = null, extras = null, baseY = 0, midY = 0, halfH = 1;
  let rot = 0, rotTarget = null; // 実の向き（自分で回す）と、そこへ向かう先
  let tilt = 0, tiltTarget = null; // 上下のかたむき（＋ = 上のてっぺんが手前に来る）
  const TILT_MAX = 1.3;
  let rowN = []; // ます目の行ごとの、表面の外向きの向き [横の成分, たての成分]
  let pen = { down: false, u: 0, v: 0.5, show: false }, penAt = 0;
  let lastLeft = -1, arrive = 0, toolR = 0.7;
  const wallG = new THREE.Group();
  scene.add(wallG);
  const flyers = []; // 鉢へ飛んでいく実
  const leavers = []; // 納品で送り出される実
  let shelfKey = "";

  function resetMap() {
    for (let k = 0; k < GW * GH; k++) {
      peelData[k * 4] = 0;
      peelData[k * 4 + 1] = 120 + ((Math.imul(k + 17, 2654435761) >>> 24) & 127);
      peelData[k * 4 + 2] = 0;
      peelData[k * 4 + 3] = 255;
    }
    peelTex.needsUpdate = true;
    lastLeft = -1;
  }

  /** へた・葉など（種類ごとの飾り）。 */
  function makeExtras(it) {
    const g = new THREE.Group();
    const s = it.scale, top = it.top;
    const add = (geo, color, rough, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: rough })); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; g.add(m); return m; };
    if (it.kind === "apple") add(new THREE.CylinderGeometry(0.1 * s, 0.14 * s, 1.9 * s, 8), 0x5a3a1c, 0.7, 0.1, top + 0.8 * s, 0, 0, -0.18);
    else if (it.kind === "nashi") add(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 2.6 * s, 8), 0x6b4a22, 0.7, 0.15, top + 1.1 * s, 0, 0, -0.22);
    else if (it.kind === "kaki") {
      add(new THREE.CylinderGeometry(0.5 * s, 0.9 * s, 0.35 * s, 12), 0x66702c, 0.8, 0, top + 0.28 * s, 0);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + 0.4;
        const m = add(new THREE.SphereGeometry(1 * s, 12, 8), 0x5c6b28, 0.8, Math.cos(a) * 1.05 * s, top + 0.26 * s, Math.sin(a) * 1.05 * s);
        m.scale.set(1, 0.16, 0.72); m.rotation.y = -a;
      }
      add(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 0.7 * s, 6), 0x4a3418, 0.8, 0, top + 0.7 * s, 0);
    } else if (it.kind === "daikon") {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU, d = k ? 0.75 * s : 0;
        add(new THREE.CylinderGeometry(0.3 * s, 0.42 * s, (2.2 - (k % 2) * 0.6) * s, 8), k % 2 ? 0x86b84a : 0xa6cf66, 0.6, Math.cos(a) * d, top + 0.9 * s, Math.sin(a) * d, Math.sin(a) * 0.25, -Math.cos(a) * 0.25);
      }
    }
    return g;
  }

  function setItem(it, { instant = false } = {}) {
    if (fruit) {
      tiltG.remove(fruit); fruit.geometry.dispose(); fruit.material.dispose();
      tiltG.remove(extras);
    }
    item = it;
    resetMap();
    fruit = new THREE.Mesh(fruitGeometry(it), fruitMaterial(it, peelTex));
    fruit.castShadow = true; fruit.receiveShadow = true;
    const yMin = Math.min(...it.yT), yMax = Math.max(...it.yT);
    baseY = -yMin - 0.25;
    midY = (yMin + yMax) / 2;
    halfH = (yMax - yMin) / 2;
    fruit.position.y = -midY;
    extras = makeExtras(it);
    extras.position.y = -midY;
    tiltG.add(fruit, extras);
    fruitG.visible = true;
    arrive = instant ? 1 : 0;
    rotTarget = tiltTarget = null;
    tilt = 0;
    rowN = [];
    for (let j = 0; j < GH; j++) {
      const sp = ((j + 0.5) / GH) * it.S, e = 0.1;
      let dr = rAt(it, Math.min(it.S, sp + e)) - rAt(it, Math.max(0, sp - e)), dy = yAt(it, Math.min(it.S, sp + e)) - yAt(it, Math.max(0, sp - e));
      const l = Math.hypot(dr, dy) || 1;
      rowN.push([-dy / l, dr / l]);
    }
    pen = { down: false, u: 0, v: 0.5, show: false };
    const L = lookOf(it);
    colA.set(L.A); colF.set(L.flesh);
  }
  /** むき始めの形にもどす（同じ実を、最初からやり直すとき）。 */
  function begin() {
    resetMap();
    pen.down = false;
  }
  /** ピーラーの刃の幅（半分の長さ。センチ）。 */
  function setTool(R) {
    toolR = R;
    head.scale.x = R / 0.7;
  }

  /** 実の表面の点 (u, v) の、世界での位置と、外向きの向き。 */
  const tmpP = new THREE.Vector3(), tmpN = new THREE.Vector3();
  function surface(u, v) {
    const sp = Math.max(0.02, Math.min(item.S - 0.02, v * item.S));
    const r = rAt(item, sp), y = yAt(item, sp);
    const e = 0.08;
    let dr = rAt(item, Math.min(item.S, sp + e)) - rAt(item, Math.max(0, sp - e)), dy = yAt(item, Math.min(item.S, sp + e)) - yAt(item, Math.max(0, sp - e));
    const l = Math.hypot(dr, dy) || 1; dr /= l; dy /= l;
    const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
    placeFruit();
    tmpP.set(r * c, y, r * s).applyMatrix4(fruit.matrixWorld);
    tmpN.set(-dy * c, dr, -dy * s).transformDirection(fruit.matrixWorld);
    return { p: tmpP, n: tmpN };
  }
  /** 実を、いまの向き（rot・tilt）に置く。かたむけた分だけ、台から少し持ち上げる。 */
  function placeFruit() {
    const sa = Math.abs(Math.sin(tilt)), ca = Math.cos(tilt);
    const up = Math.max(0, halfH * ca + (item ? item.rMax : 0) * sa - halfH) + 0.5 * sa;
    tiltG.position.y = baseY + midY + up;
    tiltG.rotation.set(tilt, rot, 0);
    fruitG.updateMatrixWorld(true);
  }

  /**
   * 決まりを進めたあとに呼ぶ。st = 決まりの状態。follow = ピーラーの当たる所が手前に来るように、実を回す（再生のとき）。
   * quiet = 飛ぶ皮を出さない（早送りのとき）。
   */
  function sync(st, { follow = false, quiet = false } = {}) {
    if (!item) return;
    if (st.left !== lastLeft) {
      lastLeft = st.left;
      const sk = st.skin;
      for (let k = 0; k < GW * GH; k++) peelData[k * 4] = 255 - sk[k];
      peelTex.needsUpdate = true;
    }
    pen.down = !!st.down && !st.done;
    if (st.down) { pen.u = st.pu; pen.v = st.pv; pen.show = true; penAt = performance.now(); }
    if (follow && st.down) {
      rotTarget = st.pu * TAU - FRONT;
      // 上のはし・下のはしをこすっている間は、そこが見えるように、かたむける
      tiltTarget = st.pv < 0.26 ? ((0.26 - st.pv) / 0.26) * 1.0 : st.pv > 0.74 ? (-(st.pv - 0.74) / 0.26) * 1.0 : 0;
    }
    if (!quiet && st.gone > 0 && st.down) {
      bitCarry += st.gone / 1.1;
      const n = Math.min(6, Math.floor(bitCarry));
      if (n > 0) {
        bitCarry -= n;
        const sf = surface(st.pu, st.pv);
        emitBits(n, sf.p, sf.n);
      }
    }
    if (st.done) pen.show = false;
  }

  // ---- 画面の点 → 実の表面 ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  /** 画面の点 (x, y)（ページの座標）が、実の表面のどこか。外れていれば null。edge = 実のまん中から、横にどれだけ離れているか（-1 左はし 〜 1 右はし）。 */
  function pick(x, y) {
    if (!item || !fruit || !fruitG.visible || arrive < 1) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -(((y - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(fruit, false)[0];
    if (!hit || !hit.uv) return null;
    const cy = fruitG.position.y + tiltG.position.y;
    return { u: hit.uv.x, v: hit.uv.y, edge: (hit.point.x - FX) / item.rMax, edgeY: (hit.point.y - cy) / Math.max(halfH, item.rMax) };
  }
  /** 実を回す（ラジアン）。 */
  function rotateBy(d) {
    rot += d;
    rotTarget = null;
  }
  /** 実を上下にかたむける（ラジアン。＋ = 上のてっぺんが手前に来る）。 */
  function tiltBy(d) {
    tilt = Math.max(-TILT_MAX, Math.min(TILT_MAX, tilt + d));
    tiltTarget = null;
  }
  /**
   * いま見えている面の皮がほとんど無くなっていたら、皮の残っている面が見える向きに、回して・かたむける。向きを変えたら true。
   * （人が手を止めたときに呼ぶ。自分で回さなくても、次の面が来る。上のてっぺん・下のてっぺんに残っていれば、そこを見せる）
   */
  function turnToSkin(st, force = false) {
    if (!item || st.done || !rowN.length) return false;
    // 向き（回し r・かたむき t）ごとの、「見えている皮の量」: ます目ごとに、皮の残り × 広さ × カメラへの向き
    const score = (r, t) => {
      const st_ = Math.sin(t), ct_ = Math.cos(t);
      let sum = 0;
      for (let j = 0; j < GH; j++) {
        const nr = rowN[j][0], ny = rowN[j][1], w = item.rowA[j];
        for (let i = 0; i < GW; i += 2) {
          const sk = st.skin[j * GW + i];
          if (!sk) continue;
          const z = ny * st_ + nr * Math.sin(((i + 0.5) / GW) * TAU - r) * ct_;
          if (z > 0.3) sum += sk * w * z;
        }
      }
      return sum;
    };
    const full = 255 * item.total * 0.12; // 何も むけていない実の、見えている皮の量の目安
    if (!force && score(rot, tilt) > full * 0.07) return false;
    let best = 0, br = rot, bt = 0;
    for (const t of [0, 1.0, -1.0])
      for (let k = 0; k < 16; k++) {
        const r = (k / 16) * TAU;
        const s = score(r, t) * (t === 0 ? 1.25 : 1); // まっすぐの向きを、少しひいきする
        if (s > best) { best = s; br = r; bt = t; }
      }
    if (best <= 0) return false;
    let d = br - rot;
    d -= Math.round(d / TAU) * TAU; // いちばん近い回り方で
    rotTarget = rot + d;
    tiltTarget = bt;
    return true;
  }

  // ---- 壁: 納品の記録（干した皮のかざりと、札） ----
  function hangPeel(it, x, len, w, seed) {
    const n = Math.ceil(len / 0.22) + 1;
    const pos = new Float32Array(n * 6), nor = new Float32Array(n * 6), org = new Float32Array(n * 4), idx = [];
    const ph = seed % 7;
    for (let j = 0; j < n; j++) {
      const yy = (j / (n - 1)) * len, q = yy * 1.55 + ph;
      const taper = Math.min(1, 0.15 + (len - yy) / 1.5) * Math.min(1, 0.3 + yy / 0.8);
      const cx = x + 0.85 * Math.sin(q), cz = WALL_Z + 2.0 + 0.75 * Math.cos(q), cy = RAIL_Y - 0.4 - yy;
      const nx = Math.sin(q), nz = Math.cos(q), hw = w * 0.5 * taper;
      const o = j * 6;
      pos[o] = cx; pos[o + 1] = cy + hw; pos[o + 2] = cz; pos[o + 3] = cx; pos[o + 4] = cy - hw; pos[o + 5] = cz;
      nor[o] = nor[o + 3] = nx; nor[o + 1] = nor[o + 4] = 0.15; nor[o + 2] = nor[o + 5] = nz;
      const v = 0.08 + 0.84 * (j / (n - 1));
      org[j * 4] = q / TAU; org[j * 4 + 1] = v - 0.03; org[j * 4 + 2] = q / TAU; org[j * 4 + 3] = v + 0.03;
      if (j < n - 1) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("aOrig", new THREE.BufferAttribute(org, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, ribbonMaterial(it));
    m.castShadow = true;
    return m;
  }
  function shelfItem(x, kind, seed, len, big, unit, small, gold) {
    const it = makeItem({ kind, seed: seed || 1 });
    const grp = new THREE.Group();
    grp.add(hangPeel(it, x, len, 1.2, seed || 1));
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.2, 10), gold ? brass : darkWood);
    peg.rotation.x = Math.PI / 2; peg.position.set(x, RAIL_Y + 0.6, WALL_Z + 1.8); peg.castShadow = true;
    grp.add(peg);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.0), new THREE.MeshBasicMaterial({ map: tagTex(big, unit, small, gold), toneMapped: false }));
    tag.position.set(x, RAIL_Y + 3.3, WALL_Z + 0.6);
    grp.add(tag);
    return grp;
  }
  /** 壁に、納品の数（左はし・金の札）と、最近の納品を並べる。shop = 部屋から届いた、たくわえ。 */
  let lastShelf = null;
  function setShelf(shop, pop = false) {
    if (!shop) return;
    lastShelf = shop;
    const list = (shop.shelf || []).slice(-7);
    const k = JSON.stringify([shop.delivered, Math.floor(shop.total / 10), list.map((d) => d.no), master]);
    if (k === shelfKey) return;
    shelfKey = k;
    for (const c of [...wallG.children]) {
      wallG.remove(c);
      c.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
    }
    if (!shop.delivered) return;
    const lastKind = list.length ? list[list.length - 1].kind : "apple";
    wallG.add(shelfItem(-14.5, lastKind, 7, Math.min(24, 6 + shop.delivered * 0.9), shop.total, "個", master ? "★ 皮むき名人 ★" : `納品 ${shop.delivered} 回`, true));
    list.forEach((d, i) => {
      const g = shelfItem(-14.5 + (i + 1) * 5.4, d.kind, d.no * 13 + 1, Math.min(22, 4 + d.n * 1.7), d.n, "個", `${d.name} ${"★".repeat(Math.round(d.star))}`, false);
      wallG.add(g);
      if (pop && i === list.length - 1) { g.userData.pop = 0; g.position.y = 14; }
    });
  }

  // ---- 鉢 ----
  /** むいた実を、鉢に1つ足す（鉢の子にする。fly = 台から飛んでくる）。 */
  function addToBowl(it, geo, fly, fromWorld) {
    const tex = new THREE.DataTexture(new Uint8Array([255, 190, 0, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    const m = new THREE.Mesh(geo, fruitMaterial(it, tex));
    m.castShadow = m.receiveShadow = true;
    const slot = bowlItems.length % BOWL_SLOTS.length;
    const tall = it.top - it.bottom > 9;
    const sc = Math.min(1, 6.2 / (it.rMax * 2)) * (tall ? 0.72 : 0.9);
    const b = BOWL_SLOTS[slot];
    const toP = new THREE.Vector3(b[0], b[1] + it.rMax * sc * 0.5, b[2]);
    const rz = tall ? Math.PI / 2 - 0.15 + (slot % 2) * 0.3 : (slot % 3) * 0.5 - 0.4, ry = slot * 1.3;
    bowlG.add(m);
    bowlItems.push(m);
    if (fly) {
      const bs = bowlG.scale.x;
      const fromP = (fromWorld ? fromWorld.clone() : new THREE.Vector3(FX, STAND_Y - Math.min(...it.yT) - 0.25, FZ)).sub(bowlG.position).divideScalar(bs);
      m.position.copy(fromP);
      m.scale.setScalar(1 / bs);
      m.rotation.y = rot;
      flyers.push({ m, t: 0, fromP, toP, s0: 1 / bs, sc, rz });
    } else {
      m.position.copy(toP); m.scale.setScalar(sc); m.rotation.set(0, ry, rz);
    }
  }
  /** 開いたときに、いまの注文でもうむいた分を、鉢に入れておく。 */
  function setBowl(n, kind) {
    if (bowlItems.length || !n) return;
    for (let k = 0; k < Math.min(n, BOWL_SLOTS.length); k++) {
      const it = makeItem({ kind, seed: 101 + k * 37 });
      addToBowl(it, fruitGeometry(it, 48), false);
    }
  }
  /** むき終わり: 実は鉢へ飛ぶ。 */
  function finish() {
    if (!item || !fruit) return;
    for (let k = 0; k < GW * GH; k++) peelData[k * 4] = 255;
    peelTex.needsUpdate = true;
    addToBowl(item, fruit.geometry.clone(), true);
    fruitG.visible = false;
    pen.show = false;
  }
  /** 納品: 鉢の実が、順に右へ送り出される。 */
  function deliver() {
    bowlItems.forEach((m, i) => leavers.push({ m, t: -i * 0.07, from: m.position.clone(), s: m.scale.x }));
    bowlItems.length = 0;
  }

  // ---- 画面の比に合わせて、カメラと鉢を置く ----
  let aspect = 1.42;
  let camOverride = null; // 撮影用: カメラの向け先・遠さを変える {tx, ty, dist, y}
  function layout() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    aspect = w / h;
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    const tanH = Math.tan((camera.fov * Math.PI) / 360);
    // 横長: 台・鉢・壁の記録が入る。縦長: 実を中心に寄る（鉢は手前に置く）
    const k = Math.max(0, Math.min(1, (aspect - 0.75) / 0.5)); // 0 = 縦長 〜 1 = 横長
    const half = 9.5 + 12.5 * k; // 入れたい横幅の半分
    const tx = -3 + 4.5 * k; // 横長のときは、左の札の分だけ、全体を右に寄せて映す
    const dist = Math.max(62, half / (tanH * aspect));
    camera.userData = { tx, ty: 13.0 + 3.2 * (1 - k), dist }; // 縦長のときは、上の札にかくれないように、全体を下げて映す
    bowlG.scale.setScalar(0.6 + 0.16 * k);
    bowlG.position.set(5 + 8.5 * k, TABLE_Y, 12 - 11 * k);
    machine.position.set(5 + 3.5 * k, TABLE_Y, -13);
    machine.rotation.y = -0.35;
    machine.scale.setScalar(0.9);
    machine.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
  }
  layout();

  const tmpM = new THREE.Matrix4(), vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
  let lastMs = 0, lift = 1;

  function render(ms) {
    const dt = Math.min(0.1, (ms - lastMs) / 1000 || 0);
    lastMs = ms;
    const time = ms / 1000;
    // カメラ（ほんの少しだけ、ゆっくり動く）
    const cu = camOverride ? { ...camera.userData, ...camOverride } : camera.userData;
    camera.position.set(cu.tx + Math.sin(time * 0.21) * 0.3, (cu.y ?? 18.5) + Math.sin(time * 0.17) * 0.15, cu.dist);
    camera.lookAt(cu.tx, cu.ty, 0);
    camera.updateMatrixWorld();

    // 実が台に乗る動き
    if (item && arrive < 1) {
      arrive = Math.min(1, arrive + dt / 0.45);
      const e = 1 - Math.pow(1 - arrive, 3);
      fruitG.position.y = STAND_Y + (1 - e) * 9 + Math.sin(arrive * Math.PI) * 0.4;
      fruitG.scale.setScalar(0.75 + 0.25 * e);
    } else if (item) { fruitG.position.y = STAND_Y; fruitG.scale.setScalar(1); }

    // 実の向き（回し・かたむき）
    if (rotTarget != null) {
      const d = rotTarget - rot;
      rot += d * Math.min(1, dt * 9);
      if (Math.abs(d) < 0.002) { rot = rotTarget; rotTarget = null; }
    }
    if (tiltTarget != null) {
      const d = tiltTarget - tilt;
      tilt += d * Math.min(1, dt * 7);
      if (Math.abs(d) < 0.002) { tilt = tiltTarget; tiltTarget = null; }
    }
    if (item) placeFruit();

    // ピーラー: 当たっている所についていく。離している間は、少し浮かせる
    if (item && fruitG.visible && pen.show && (pen.down || performance.now() - penAt < 1500)) {
      const sf = surface(pen.u, pen.v);
      lift += ((pen.down ? 0 : 1) - lift) * Math.min(1, dt * 14);
      vy.copy(sf.n).multiplyScalar(0.62).add(vz.set(0.3, -0.62, 0.34)).normalize(); // 持ち手の向き（手前の下へ）
      vx.crossVectors(vy, sf.n).normalize(); // 刃の向き（表面に沿う）
      vz.crossVectors(vx, vy).normalize();
      tmpM.makeBasis(vx, vy, vz);
      peeler.quaternion.setFromRotationMatrix(tmpM);
      peeler.position.copy(sf.p).addScaledVector(sf.n, 0.12 + lift * 1.4);
      if (pen.down) peeler.position.addScaledVector(vy, Math.sin(time * 38) * 0.03);
      peeler.visible = true;
    } else peeler.visible = false;

    // 飛ぶ皮
    let moved = false;
    for (let i = 0; i < BITS; i++) {
      const b = bit[i];
      if (!b.air) continue;
      moved = true;
      b.v.y -= 75 * dt;
      b.p.addScaledVector(b.v, dt);
      b.e.x += b.w.x * dt; b.e.y += b.w.y * dt; b.e.z += b.w.z * dt;
      const floor = TABLE_Y + 0.12 + (i % 7) * 0.05;
      if (b.p.y <= floor) {
        b.p.y = floor;
        b.air = false;
        b.e.x = Math.PI / 2 + (Math.random() - 0.5) * 0.5; b.e.z = (Math.random() - 0.5) * 0.5;
      }
      dummy.position.copy(b.p); dummy.rotation.copy(b.e); dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      bits.setMatrixAt(i, dummy.matrix);
    }
    if (moved) bits.instanceMatrix.needsUpdate = true;

    // 自動皮むき機: 中の実が回り、むけた所が上から実の色になっていく。うで・歯車も動く
    if (machine.visible) {
      const sp = 1.2 + mLv * 0.5;
      mInner.rotation.y += dt * sp * 2.2;
      for (const g of mGears) g.rotation.x += dt * sp * 1.6 * g.userData.sgn;
      mArm.rotation.x = Math.sin(time * sp * 6) * 0.12;
      mArm.position.y = 11.2 - 3.6 * mProg;
      for (let r = 0; r < 16; r++) for (let c = 0; c < 4; c++) mPeelData[(r * 4 + c) * 4] = r < mProg * 16 ? 255 : 0;
      for (let r = 0; r < 16; r++) for (let c = 0; c < 4; c++) { mPeelData[(r * 4 + c) * 4 + 1] = 200; mPeelData[(r * 4 + c) * 4 + 3] = 255; }
      mPeelTex.needsUpdate = true;
    }
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.t += dt;
      if (c.t < 0) continue;
      c.v.y -= 60 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += dt * 9;
      if (c.t > 1.1) { scene.remove(c.m); coins.splice(i, 1); }
    }
    // 鉢へ飛ぶ実
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i];
      f.t = Math.min(1, f.t + dt / 0.75);
      const e = f.t * f.t * (3 - 2 * f.t);
      f.m.position.lerpVectors(f.fromP, f.toP, e);
      f.m.position.y += Math.sin(f.t * Math.PI) * 13;
      f.m.scale.setScalar(f.s0 + (f.sc - f.s0) * e);
      f.m.rotation.z = f.rz * e; f.m.rotation.y += dt * 4 * (1 - e);
      if (f.t >= 1) flyers.splice(i, 1);
    }
    // 納品で送り出される実
    for (let i = leavers.length - 1; i >= 0; i--) {
      const f = leavers[i];
      f.t += dt / 0.7;
      if (f.t <= 0) continue;
      const e = Math.min(1, f.t);
      f.m.position.set(f.from.x + e * e * 34, f.from.y + Math.sin(e * Math.PI) * 9, f.from.z);
      f.m.scale.setScalar(f.s * (1 - e * 0.6));
      f.m.rotation.z -= dt * 6;
      if (f.t >= 1) {
        bowlG.remove(f.m); f.m.geometry.dispose(); f.m.material.dispose();
        leavers.splice(i, 1);
      }
    }
    // 壁に新しく並んだ記録は、上から下りてくる
    for (const g of wallG.children) {
      if (g.userData.pop == null) continue;
      g.userData.pop = Math.min(1, g.userData.pop + dt / 0.5);
      const e = g.userData.pop;
      g.position.y = Math.pow(1 - e, 3) * 14 - Math.sin(e * Math.PI) * 0.6 * e;
      if (e >= 1) { g.position.y = 0; delete g.userData.pop; }
    }
    renderer.render(scene, camera);
  }

  return {
    setItem, begin, setTool, sync, pick, rotateBy, tiltBy, turnToSkin, finish, deliver, setShelf, setBowl, setMachine, machinePop, setMaster, render,
    resize: layout,
    /** 撮影用: カメラを変える（null でもどす）。 */
    setCamera(o) { camOverride = o; },
    /** 撮影用: 描く細かさ（1 = 画面の点と同じ）。 */
    setPixelRatio(r) { renderer.setPixelRatio(r); layout(); },
    get canvas() { return canvas; },
    /** ピーラーを、当てずに見せる（人が、実の上に指やマウスを置いたとき）。 */
    hover(p) { if (p) { pen.u = p.u; pen.v = p.v; pen.show = true; penAt = performance.now(); } },
    get item() { return item; },
    get rot() { return rot; },
    get tilt() { return tilt; },
    watch,
  };
}
