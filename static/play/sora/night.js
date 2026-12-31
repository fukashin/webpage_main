// 夜の町の道具: 水鏡・ちょうちん・灯りの門・三日月。遠くは灯りの点だけで見せて、形は近くだけ描く
import * as T from "three"; import { bake, join, rbox, cyl, ball, tor, canvas, text, plate, pic, rnd, INK, Y, NIGHT } from "./kit.js?v=42d8e4e1"; import { R0, RI, FAR, WIDE, D, dir } from "./plan.js?v=42d8e4e1";
export const WY = -6.5, FOG = [0.042, 0.03, 0.118];
/** 灯りの点。kind 0 その場・1 水にうかぶ・2 空へのぼる */
export function lights(S, list) {
  const n = list.length, g = new T.BufferGeometry(), a = (k, w, f) => g.setAttribute(k, new T.Float32BufferAttribute(list.flatMap(f), w)), C = new T.Color(), u = { uT: { value: 0 }, uH: { value: 700 }, uA: { value: 0 } };
  a("position", 3, (l) => [l.x, l.y, l.z]); a("aC", 3, (l) => C.set(l.c).toArray()); a("aD", 3, (l) => [l.s ?? 3.6, l.k ?? 0, l.p ?? rnd() * 6.28]);
  const mk = (flip) => { const m = new T.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, defines: flip ? { FLIP: 1 } : {}, vertexShader: `attribute vec3 aC,aD;uniform float uT,uH;varying vec3 vC;varying float vK,vA,vP;
void main(){vec3 p=position;float k=aD.y,h=aD.z;vK=k;vP=h;vA=1.;
 if(k>.5&&k<1.5){p.x+=sin(uT*.11+h)*2.4;p.z+=cos(uT*.09+h*2.)*2.4;p.y+=sin(uT*.9+h)*.07;}
 if(k>1.5){p.y=mod(p.y+uT*(.35+.05*sin(h)),64.);vA=smoothstep(0.,8.,p.y)*(1.-smoothstep(46.,64.,p.y));p.x+=sin(uT*.2+h)*2.;p.y+=${WY.toFixed(1)};}
 #ifdef FLIP
 p.y=2.*${WY.toFixed(1)}-p.y;
 #endif
 vec4 v=modelViewMatrix*vec4(p,1.);float d=-v.z;gl_Position=projectionMatrix*v;float z=aD.x*uH/max(d,.1);
 if(k<-.5)vA*=smoothstep(14.,30.,d);vA*=smoothstep(1.2,4.5,d)*min(1.,z/3.)*mix(1.,.55,smoothstep(60.,170.,d));gl_PointSize=clamp(z,3.,220.);vC=aC;}`, fragmentShader: `uniform float uT,uA;varying vec3 vC;varying float vK,vA,vP;
void main(){vec2 q=gl_PointCoord*2.-1.;float d=length(q),a,o=0.;vec3 c=vC;
 #ifdef FLIP
 float w=.09+.1*(q.y+1.);q.x+=sin(q.y*16.+uT*2.2+vP)*.07;a=exp(-q.x*q.x/(w*w))*(1.-smoothstep(.1,1.,abs(q.y)))*(.55+.45*sin(q.y*26.-uT*2.+vP))*.42;
 #else
 a=exp(-d*d*7.)*.34*(1.-smoothstep(.75,1.,d));
 if(vK>.5){vec2 b=abs(q-vec2(0.,.02))-vec2(.15,.19);float r=length(max(b,0.))+min(max(b.x,b.y),0.)-.06,s=1.-smoothstep(-.02,.02,r);c=mix(c,mix(c,vec3(1.,.8,.42),.7-1.6*abs(q.y+.06)),s);o=s;a=max(a,s*(.9+.1*sin(uT*3.+vP)));}
 else{float s=1.-smoothstep(.04,.13,d);c=mix(c,vec3(1.),s*.6);a=max(a,s*.9);}
 #endif
 a*=vA*uA;gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 gl_FragColor=vec4(gl_FragColor.rgb*a,o*a);
}` }), p = new T.Points(g, m); p.frustumCulled = false; p.renderOrder = flip ? -2 : 3; S.add(p); return p; };
  const A = mk(0), B = mk(1); return { step(t, N, h) { u.uT.value = t; u.uH.value = h; u.uA.value = Math.max(0, Math.min(1, (N - 0.25) * 1.6)); A.visible = B.visible = u.uA.value > 0; } };
}
/** 水鏡。空の色を映し、島の足もとに、その島の色がにじむ */
export function water(S, plan) {
  const P = [[0, 0, R0, Y], ...plan.isles.map((I) => [I.x, I.z, RI, I.color]), ...plan.homes.map((H) => [H.x, H.z, H.R, H.color])], n = P.length, u = { uT: { value: 0 }, uA: { value: 0 }, uP: { value: P.map((p) => new T.Vector3(p[0], p[1], p[2])) }, uC: { value: P.map((p) => new T.Color(p[3])) }, uF: { value: new T.Color().setRGB(...FOG) }, uR: { value: 80 } };
  const m = new T.Mesh(new T.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), new T.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: "varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fragmentShader: `uniform float uT,uA,uR;uniform vec3 uP[${n}],uC[${n}],uF;varying vec3 vW;
void main(){vec3 e=vW-cameraPosition;float l=length(e);vec3 d=e/l;vec2 p=vW.xz;float k=1./(1.+l*.03);
 vec2 r=vec2(sin(p.x*.9+uT*.8)+sin(p.y*1.7-uT*1.1+p.x*.6),sin(p.y*1.1+uT*.7)+sin(p.x*1.9+uT*.9-p.y*.5))*.03*k;
 vec3 q=normalize(vec3(d.x+r.x,-d.y+r.y,d.z+r.x));float y=max(q.y,0.);
 vec3 c=mix(uF*.9,vec3(.012,.012,.055),smoothstep(0.,.5,y));
 float g=max(dot(q,normalize(vec3(-.5,.25,-.83))),0.);c+=vec3(1.,.8,.45)*(pow(g,60.)*.5+pow(g,900.)*1.4);
 for(int i=0;i<${n};i++){float o=length(p-uP[i].xy)-uP[i].z;c+=uC[i]*exp(-max(o,0.)*.32)*(.34+.2*sin(o*3.-uT*1.4+r.x*40.))*step(-3.,o);}
 vec2 s=p*.55;s.x+=mod(floor(s.y),2.)*.5;float h=length(fract(s)-.5);c+=vec3(.5,.55,1.)*(1.-smoothstep(.05,.09,h))*.05*(1.-smoothstep(12.,45.,l));
 c=mix(c,uF,smoothstep(uR*.35,uR*1.5,l));gl_FragColor=vec4(c,uA);
 #include <colorspace_fragment>
}` })); m.position.y = WY; m.renderOrder = -3; S.add(m); return { /** 自分の島の広さと色が変わったとき */ home(k, H) { const i = 1 + plan.isles.length + k; u.uP.value[i].z = H.R; u.uC.value[i].set(H.color); }, step(t, N, R) { u.uT.value = t; u.uR.value = R; u.uA.value = Math.max(0, Math.min(1, (N - 0.3) * 2.5)); m.visible = u.uA.value > 0; } };
}
/** ドットピアのマークの三日月 */
export function moon(S) { const m = new T.Sprite(new T.SpriteMaterial({ map: canvas(512, 512, (q) => { const g = q.createRadialGradient(256, 256, 60, 256, 256, 256); g.addColorStop(0, "#ffd98a55"); g.addColorStop(1, "#ffd98a00"); q.fillStyle = g; q.fillRect(0, 0, 512, 512); q.lineCap = "round"; q.lineWidth = 46; q.strokeStyle = "#fff3cf"; q.beginPath(); q.arc(246, 256, 96, 0.78, 6.283 - 0.78); q.stroke(); q.fillStyle = "#ffc53d"; q.beginPath(); q.arc(352, 256, 31, 0, 7); q.fill(); }), transparent: true, depthWrite: false, fog: false, opacity: 0 })); m.scale.setScalar(150); m.renderOrder = -4; S.add(m); return { step(cam, N) { m.position.set(cam.position.x - 190, cam.position.y + 92, cam.position.z - 320); m.material.opacity = Math.max(0, (N - 0.5) * 2); m.visible = N > 0.5; } }; }
/** 灯りの門。丸をならべた笠木に、行き先と、その島のいまの数字を出す */
export function gate({ P, g, x, z, ry, color, block, title, sub, redraw, k = 1 }) {
  const H = 5.6 * k, w = 3.05; P.at(x, 0, z, ry); for (const s of [-1, 1]) { P.put(cyl(0.2, 0.26, H, 14), "#262c49", [s * w, H / 2, 0]); P.put(cyl(0.4, 0.46, 0.4, 16), "#eef0fa", [s * w, 0.2, 0]); for (const y of [0.9, H * 0.5, H - 1.7]) P.lit(tor(0.25, 0.045, 6.2832, 20), color, [s * w, y, 0], [Math.PI / 2, 0, 0]); block(s * w); }
  P.put(rbox(w * 2 + 0.9, 0.24, 0.3, 0.08), "#262c49", [0, H - 1.45, 0]); P.lit(rbox(w * 2 + 0.9, 0.05, 0.32, 0.02), color, [0, H - 1.3, 0]); const n = 17; for (let i = 0; i < n; i++) { const q = (i / (n - 1)) * 2 - 1; P.lit(ball(i % 8 ? 0.2 : 0.3, 12), i % 8 === 0 ? Y : i % 2 ? color : "#fff1d0", [q * (w + 1), H + 0.15 + q * q * 0.75, 0]); } P.put(rbox(w * 2 + 1.1, 0.2, 0.34, 0.08), "#262c49", [0, H - 0.12, 0]);
  const cv = canvas(900, 210, () => {}), a = pic(cv, 4.9, 1.14, { clear: 1 }), b = a.clone(); a.position.set(0, H - 0.72, 0.18); b.position.set(0, H - 0.72, -0.18); b.rotation.y = Math.PI; const G = new T.Group(); G.position.set(x, P.y ?? 0, z); G.rotation.y = ry; G.add(a, b); g.add(G);
  redraw.push(() => cv.redraw((q, W, h) => { plate(q, 4, 4, W - 8, h - 8, 34, color); plate(q, 12, 12, W - 24, h - 24, 28, "#12162bf2"); text(q, title, W / 2, 80, 84, W - 90, { c: "#fff" }); text(q, sub(), W / 2, 162, 42, W - 80, { c: "#ffd98a", w: 700 }); })); return G; }
