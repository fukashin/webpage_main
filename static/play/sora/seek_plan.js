// 「あの子を探せ」の中身。町の番号（seed）と時刻だけで、人の姿・歩く道・探す子がすべて決まる。画面の速さや自分の動きは入らない。
// だから、同じ番号と時刻なら、どの画面でも同じ人が同じ所にいる（対戦にするときも、人の位置は送らなくてよい）
export const SEC = 90, PEOPLE = 120, MISS = 5, KINDS = ["photo", "photo", "word", "word", "back"], HINT = [5, 12];
const DT = 0.2, WARM = 12, r4 = (v) => Math.round(v * 1024) / 1024;
export const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// ---- 言葉の手がかり。v はくらべる値、s は画面に出す文 ----
const NAME = { "#56b6ea": "みずいろ", "#ff7a5c": "オレンジ", "#ffc53d": "きいろ", "#6fcf97": "みどり", "#a58bf5": "むらさき", "#ff5a8a": "ピンク", "#fff1d6": "しろ", "#2f3a70": "こんいろ", "#e8506a": "あか" };
const SAY = {
  type: { mochi: "体は、おもちの形", obake: "おばけ。足がなくて、ういている", robo: "ロボット", shizuku: "体は、しずくの形", daruma: "だるま" },
  hat: { cap: "キャップをかぶっている", knit: "ニットのぼうしをかぶっている", crown: "かんむりをのせている", goggle: "ゴーグルをつけている", leaf: "頭に、はっぱがのっている", witch: "とんがりぼうしをかぶっている", ring: "頭に、りんごがのっている", tile: "頭に、四色の輪がある" },
  ear: { neko: "ねこの耳", usagi: "うさぎの耳", kuma: "くまの耳", kitsune: "きつねの耳", tare: "耳がたれている", tsuno: "つのがある", hire: "顔のよこに、ひれがある", ant: "頭にアンテナがある", biru: "ビルの形のつの" },
  back: { hane: "せなかに、白いはね", koumori: "せなかに、こうもりのはね", mant: "マントをつけている", randsel: "ランドセルをしょっている", kaze: "せなかに、水色の風のつばさ", hata: "せなかに、旗を立てている" },
  tail: { neko: "ねこのしっぽ", kitsune: "きつねのしっぽ", maru: "まるいしっぽ", ryu: "りゅうのしっぽ", sakana: "さかなのしっぽ", enpitsu: "えんぴつのしっぽ" },
  hair: { short: "かみは、ショート", bob: "かみは、ボブ", twin: "かみは、ふたつ結び", tsun: "かみは、つんつん", pony: "かみは、ポニーテール", moja: "かみは、もじゃもじゃ", long: "かみは、ロング" },
  wear: { shirt: "シャツを着ている", parka: "パーカーを着ている", dress: "ワンピースを着ている", over: "つりズボンをはいている", kimono: "きものを着ている", armor: "よろいを着ている" },
};
const KEYS = ["color", "hat", "ear", "back", "tail", "type", "hair", "wear"];
/** その姿の、見てわかる特ちょう（なければ null） */
export const trait = (L, k) => (k === "color" ? (L.wear && L.type !== "daruma" ? NAME[L.c1] ?? null : null) : k === "wear" ? (L.type !== "daruma" && L.wear) || null : k === "type" ? (L.type === "hito" ? null : L.type) : L[k] || null);
export const clue = (L, k) => (k === "color" ? `服は${trait(L, k)}` : SAY[k][trait(L, k)]);
const same = (A, B, ks) => ks.every((k) => trait(A, k) === trait(B, k)), look1 = (L) => JSON.stringify(["type", "head", "ear", "hair", "hat", "wear", "tail", "back", "c1", "skin"].map((k) => L[k]));
/** seed: 町の番号, plan: 島と道, near(x,z): まわりの通れない物, randomLook(can, style, 乱数) */
export function makeSeek(seed, { plan, near, randomLook, n = PEOPLE, sec = SEC }) {
  const R = rng(seed * 7919 + 13), pick = (A, r = R) => A[Math.floor(r() * A.length)], mix = (A) => { A = [...A]; for (let i = A.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [A[i], A[j]] = [A[j], A[i]]; } return A; };
  // ---- 姿 ----
  let looks = Array.from({ length: n }, () => randomLook(undefined, "flat", R)); const order = mix(Array.from({ length: n }, (_, i) => i)), rich = (L, ks = KEYS) => ks.filter((k) => trait(L, k)), isles = mix(plan.isles.filter((I) => I.games.length)), used = new Set(), Q = [], away = order.slice();
  const take = (ok) => { const k = away.findIndex((i) => !used.has(i) && ok(looks[i])), i = away.splice(k < 0 ? 0 : k, 1)[0]; used.add(i); return i; };
  /** よく似た子。特ちょうを 1 つだけ変える */
  const twin = (L, ks) => { for (let c = 0; c < 40; c++) { const k = pick(ks), M = { ...L }, o = randomLook(undefined, "flat", R); if (k === "color") { M.c1 = o.c1; M.c2 = o.c2; } else M[k] = o[k]; if (k === "hat" && M.hat && M.ear) continue; if (k === "ear" && M.hat && M.ear) continue; if (trait(M, k) !== trait(L, k)) return M; } return null; };
  KINDS.forEach((kind, q) => {
    const i = take((L) => rich(L).length >= (kind === "word" ? 4 : 3) && (kind !== "back" || L.back || L.tail) && (kind !== "photo" || L.wear)), I = isles[q % isles.length], t = { i, kind, isle: I, shop: pick(I.games), like: [] }, L = looks[i];
    if (kind === "word") { const D = rich(L); let ks = mix(D).slice(0, 3); if (D.includes("color") && !ks.includes("color")) ks[2] = "color"; t.ks = KEYS.filter((k) => ks.includes(k)); }
    for (let c = 0; c < [0, 2, 1, 3, 3][q]; c++) { const M = twin(L, kind === "word" ? t.ks : kind === "back" ? ["color", "back", "tail", "hat"] : ["color", "hat", "ear", "hair"]); if (M) { const j = take(() => true); looks[j] = M; t.like.push(j); } }
    Q.push(t);
  });
  // 言葉だけで 1 人に決まるまで、手がかりを足す。それでも決まらない子は、同じ特ちょうの人の服の色などを変える
  for (const t of Q) { const L = looks[t.i], rest = () => looks.map((M, i) => i).filter((i) => i !== t.i && (t.kind === "word" ? same(looks[i], L, t.ks) : look1(looks[i]) === look1(L))); if (t.kind === "word") for (const k of KEYS) if (t.ks.length < 4 && rest().length && !t.ks.includes(k) && trait(L, k)) t.ks.push(k); for (let c = 0; c < 60 && rest().length; c++) for (const j of rest()) if (!Q.some((u) => u.i === j)) looks[j] = randomLook(undefined, "flat", R); else { t.ks = KEYS.filter((k) => trait(L, k)); } t.only = rest().length === 0; if (t.ks) t.words = t.ks.map((k) => clue(L, k)); }
  // ---- 歩く道 ----
  const free = (x, z) => plan.ground(x, z) !== null && near(x, z).every((b) => Math.hypot(b.x - x, b.z - z) > b.r + 0.35), spot = (I, r) => { let p = [0, 0]; for (let c = 0; c < 14; c++) { const d = Math.sqrt(r()) * ((I ? 16.5 : 26) - 3.5), a = r() * 6.283; p = [r4((I?.x ?? 0) + Math.sin(a) * d), r4((I?.z ?? 0) + Math.cos(a) * d)]; if (free(...p)) break; } return p; }, front = (b, r) => { let p = b.stand; for (let c = 0; c < 10; c++) { const a = (r() - 0.5) * 2.1, d = 2.4 + r() * 2.6; p = [r4(b.x + Math.sin(b.ry + a) * d), r4(b.z + Math.cos(b.ry + a) * d)]; if (free(...p)) break; } return p; };
  const T = Math.ceil((sec + 6) / DT), W0 = Math.round(WARM / DT), A = new Float32Array(T * n * 4), who = looks.map((L, i) => { const r = rng(seed * 104729 + i * 31 + 7), t = Q.find((u) => u.i === i), I = t ? t.isle : r() < 0.2 ? null : pick(plan.isles, r), [x, z] = t ? front(t.shop, r) : spot(I, r); return { i, r, t, isle: I, x, z, yaw: r() * 6, v: r4(1.3 + r() * 1.3), off: (r() - 0.5) * 3, wait: r() * 6, path: [], look: null, stuck: 0 }; });
  const next = (f) => { const { r } = f, u = r(); f.look = null; if (f.t) { if (u < 0.6) { const b = f.t.shop; f.path = [front(b, r)]; f.look = [b.x, b.z]; f.rest = 5 + r() * 8; } else { f.path = [spot(f.isle, r)]; f.rest = 1 + r() * 4; } f.to = f.isle; } else if (u < 0.4) { const b = pick(plan.games, r); f.to = b.isle; f.path = [...plan.route(f.isle, b.isle), front(b, r)]; f.look = [b.x, b.z]; f.rest = 6 + r() * 14; } else if (u < 0.48) { f.to = null; f.path = [...plan.route(f.isle, null), spot(null, r)]; f.rest = 3 + r() * 9; } else { f.to = f.isle; f.path = [spot(f.isle, r)]; f.rest = 1 + r() * 7; } };
  for (let k = -W0; k < T; k++) for (const f of who) {
    let go = 0; const turn = (x, z, s) => { const w = Math.atan2(x - f.x, z - f.z) - f.yaw; f.yaw = r4(f.yaw + Math.atan2(Math.sin(w), Math.cos(w)) * Math.min(1, DT * s)); };
    if (f.path.length) { const [tx, tz] = f.path[0], mid = f.path.length > 1, dx = tx + (mid ? f.off * 0.2 * Math.sign(tz || 1) : 0) - f.x, dz = tz + (mid ? f.off * 0.2 : 0) - f.z, d = Math.hypot(dx, dz); if (d < 0.35 + (mid ? 0.6 : 0)) { f.path.shift(); if (!f.path.length) { f.isle = f.to; f.wait = f.rest; } else go = 1; } else { go = 1; const s = Math.min(d, f.v * DT); let x = f.x + (dx / d) * s, z = f.z + (dz / d) * s; turn(tx, tz, 5); for (const b of near(x, z)) { const bx = x - b.x, bz = z - b.z, q = Math.hypot(bx, bz) || 1, e = b.r + 0.3; if (q < e) { const m = (bx / q) * (dz / d) - (bz / q) * (dx / d) > 0 ? -1 : 1; x = b.x + (bx / q) * e + (bz / q) * m * -s * 0.8; z = b.z + (bz / q) * e + (bx / q) * m * s * 0.8; f.stuck += DT; } } if (plan.ground(x, z) === null) [x, z] = plan.clamp(x, z); f.x = r4(x); f.z = r4(z); if (f.stuck > 5) { f.stuck = 0; if (f.path.length === 1) { f.path = []; f.isle = f.to; f.wait = 1; } else f.path.unshift([r4(f.x + (f.r() - 0.5) * 4), r4(f.z + (f.r() - 0.5) * 4)]); } } }
    else { f.stuck = 0; f.wait -= DT; if (f.look) turn(f.look[0], f.look[1], 3); if (f.wait < 0) next(f); }
    if (k >= 0) A.set([f.x, f.z, f.yaw, go], (k * n + f.i) * 4);
  }
  return { seed, sec, n, looks, Q, /** 時刻 t の、i 番の人の場所。o に x・z・yaw・w（歩いているか）を入れる */ at(t, i, o = {}) { const u = Math.max(0, Math.min(T - 1.001, t / DT)), k = Math.floor(u), f = u - k, a = (k * n + i) * 4, b = a + n * 4; o.x = A[a] + (A[b] - A[a]) * f; o.z = A[a + 1] + (A[b + 1] - A[a + 1]) * f; o.yaw = A[a + 2] + (A[b + 2] - A[a + 2]) * f; o.w = A[a + 3] + (A[b + 3] - A[a + 3]) * f; return o; } };
}
