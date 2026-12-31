// 町を閉じずに、ゲームを上に重ねて遊ぶ。立っていた場所と向きの保存も、ここ
/** 枠で開いてよいゲーム（index.html の frame-src と同じにする）。ほかは、ゲームの側で枠を止めていたり、枠の中ではログインや記録が使えなかったりするので、町の場所を保存してから、同じ窓で開く */
const FRAME = [/^https:\/\/civildot\.dev\/play\//, /^https:\/\/kotaberi\.civildot\.dev\//], framed = (u) => { const l = new URL(u); return (l.origin === location.origin && l.pathname.startsWith("/play/")) || FRAME.some((r) => r.test(u)); }, KEY = "dotpia.world.at", BACK = "dotpia.world.back";
const get = (s, k) => { try { return JSON.parse(s.getItem(k)); } catch { return null; } }, put = (s, k, v) => { try { s.setItem(k, JSON.stringify(v)); } catch {} };
/** 「つぎに町を開いたら、入口を通らず、いた場所から」の印。同じ窓でほかのページ（ゲーム・アバターづくり）へ行く前に付ける */
export const stay = () => put(sessionStorage, BACK, 1);
export function makePlay({ W, state, data, $, el, stop, go, live }) {
  const { me, g, plan } = W, X = { on: null, frame: null };
  // ---- 場所の保存。島の上なら「その島の、まん中から見た場所」で覚える（島が増えて並びが変わっても、同じ島に立てる） ----
  const read = () => { const I = plan.isleOf(me.x, me.z), d = { k: I ? I.key ?? I.home : "", x: me.x, y: me.y - (I?.y ?? 0), z: me.z, a: me.yaw, g: g.yaw, p: g.pitch, d: g.dist, fly: me.free && !me.free.drop ? 1 : 0, t: Date.now() }; if (I) { const s = Math.sin(I.ry), c = Math.cos(I.ry), x = me.x - I.x, z = me.z - I.z; Object.assign(d, { x: x * c - z * s, z: x * s + z * c, a: me.yaw - I.ry, g: g.yaw - I.ry }); } for (const k of "xyzagpd") d[k] = +d[k].toFixed(3); return d; };
  let old = ""; const save = () => { if (live || g.seek || g.kind !== "play" || me.fly) return; const d = read(), s = JSON.stringify({ ...d, t: 0 }); if (s === old) return; old = s; put(localStorage, KEY, d); };
  /** 前にいた場所へ。なければ false */
  const restore = () => {
    const d = get(localStorage, KEY); if (!d || ![d.x, d.y, d.z, d.a, d.g, d.p].every(Number.isFinite)) return false; const I = d.k ? plan.isles.find((i) => i.key === d.k) ?? plan.homes.find((h) => h.home === d.k) : null; if (d.k && !I) return false; let { x, z, a, g: b } = d, y = d.y + (I?.y ?? 0); if (I) { const s = Math.sin(I.ry), c = Math.cos(I.ry); [x, z] = [I.x + d.x * c + d.z * s, I.z - d.x * s + d.z * c]; a += I.ry; b += I.ry; }
    if (!d.fly) { if (plan.ground(x, z) === null) [x, z] = plan.clamp(x, z); const q = plan.ground(x, z) ?? 0; y = Math.max(q, Math.min(y, q + 14)); } else y = Math.max(W.sky.LOW, Math.min(W.sky.TOP, y)); W.sky.end(); Object.assign(me, { x, y, z, yaw: a, v: 0, vy: 0, air: 0, path: [], fly: null }); g.yaw = b; g.pitch = Math.max(-0.1, Math.min(1.1, d.p)); if (d.d) g.dist = Math.max(2.6, Math.min(22, d.d)); g.want = null; if (d.fly) { W.sky.start(); me.free.y = 0; } else if (y > (plan.ground(x, z) ?? 0) + 0.05) me.air = 1; W.cut(); return true;
  };
  if (!live) { setInterval(save, 2000); addEventListener("pagehide", save); document.addEventListener("visibilitychange", () => document.hidden && save()); }
  // ---- 重ねる ----
  /** 同じ窓で開く。ブラウザーの「戻る」で帰ってくると、町の入口を通らず、同じ場所から始まる */
  const leave = (url) => { save(); stay(); location.href = url; };
  const close = () => { if (!X.on) return; const f = X.frame; X.on = X.frame = null; $("pl").hidden = true; f.remove(); document.body.classList.remove("game"); $("plb").classList.remove("thin"); go(); state.load(); $("c").focus?.(); };
  const open = (url, title) => {
    if (X.on || live) return; url = new URL(url, location.href).href; if (!framed(url)) return leave(url); save(); stop(); document.body.classList.add("game"); X.on = url; $("plt").textContent = title; $("pl").hidden = false;
    const f = (X.frame = el("iframe", { src: url, title, allow: "microphone; autoplay; fullscreen; gamepad; clipboard-write; screen-wake-lock; accelerometer; gyroscope; xr-spatial-tracking" })), first = new URL(url).pathname; let n = 0; f.onload = () => { if (X.frame !== f) return; /* 読みこみ終わってから、枠へ移す。その前に移すと、別のサイトの枠では途中で外れて、キーが町の側へ来てしまう */ if (document.activeElement === f) f.blur(); f.focus(); /* 本番では、同じサイトなので行き先が読める。ゲームの外（サイトのトップなど）へ出たら、町に戻る */ let p = null; try { const l = f.contentWindow.location; if (l.origin === location.origin) p = l.pathname; } catch {} if (n++ && p !== null && p !== first && !p.startsWith("/play/")) close(); }; document.activeElement?.blur?.(); $("pl").append(f);
  };
  // 枠で開いてよい先は、index.html の決まり（frame-src）で、ゲームだけにしてある。「ドットピアにもどる」でサイトのトップへ行こうとすると、ここへ知らせが来るので、町に戻る
  document.addEventListener("securitypolicyviolation", (e) => { if (X.on && /frame-src|child-src/.test(e.effectiveDirective ?? e.violatedDirective)) close(); });
  // 「遊ぶ」は、どこにあっても（お店・トロフィー・人さがしの結果）ここで受ける。Ctrl や中ボタンで押したときは、いつもどおり別のタブ
  const games = new Map(data.games.filter((x) => x.slug !== "town").map((x) => [new URL(x.play, location.href).href, x.title])); document.addEventListener("click", (e) => { const a = e.target.closest?.("a[href]"); if (!a || live || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return; if (games.has(a.href)) { e.preventDefault(); const d = a.closest("dialog"); d?.close(); open(a.href, games.get(a.href)); } else if (a.target !== "_blank" && a.id === "cp" && a.getAttribute("href") !== "#") { e.preventDefault(); leave(a.href); } });
  $("plx").onclick = close; $("plh").onclick = () => { $("plb").classList.add("thin"); X.frame?.focus(); }; $("pls").onclick = () => { $("plb").classList.remove("thin"); }; $("plw").onclick = () => { const u = X.on; if (u) leave(u); };
  return Object.assign(X, { open, close, save, restore, read, leave, /** 同じ窓で開いたゲームから帰ってきたか（1 回だけ） */ back: () => { const b = get(sessionStorage, BACK); try { sessionStorage.removeItem(BACK); } catch {} return !!b; }, has: () => !live && !!get(localStorage, KEY) });
}
