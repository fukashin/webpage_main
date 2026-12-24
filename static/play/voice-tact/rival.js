// 練習の相手のペア（相手の人＋相手の AI。どちらもお金のかからないプログラム）。
// 自分たちの合言葉で話し、こちらの「じかの命令」を聞いて逃げる・迎えうつ。こちらの合言葉も、何回も使うと見破る
import { alive, at, byId, cellName, dist, inRange, KINDS, pieceOf, setOrder, X, Y, W, H, visibleFoes, baseOf, isRanged, heldBy, gunWait, fireGun, escapeCell } from "./rules.js?v=d6dbbd23";
import { apply, backCell, bowSpot } from "./orders.js?v=d6dbbd23";
import { Ears } from "./ears.js?v=d6dbbd23";
import { kindName } from "./speech.js?v=d6dbbd23";

export const WORDS = ["あらし", "こおり", "いなずま", "かげろう", "つむじかぜ", "なだれ", "ほたる", "すずめ", "かざぐるま", "たつまき"];
export const LEVELS = { // gun: 大砲が撃てるようになってから、ねらい始めるまでの秒
  easy: { name: "やさしい", every: [11, 16], react: 3.0, decode: 4, dodge: 0.5, gun: 30, flank: 0, look: 4.5 },
  mid: { name: "すこし手ごわい", every: [9, 14], react: 2.5, decode: 4, dodge: 0.6, gun: 20, flank: 0.2, look: 3.6 },
  normal: { name: "ふつう", every: [8, 12], react: 2.0, decode: 3, dodge: 0.8, gun: 10, flank: 0.35, look: 2.8 },
  hard: { name: "つよい", every: [6, 9], react: 1.5, decode: 3, dodge: 0.9, gun: 4, flank: 0.5, look: 2.2 },
  // ここから下の動きは oni.mjs。need: 味方がどれだけ強ければ攻めるか（倍）
  super: { name: "とてもつよい", every: [6, 9], react: 1.5, decode: 3, dodge: 0.8, gun: 6, flank: 0.4, look: 2.6, need: 0.8, smart: true },
  oni: { name: "鬼", every: [4, 6], react: 0.7, decode: 2, dodge: 1, gun: 0, flank: 0.7, look: 1.2, need: 1.2, smart: true },
};
const sig = (cmds) => cmds.map((c) => `${c.kind}:${c.act}:${c.cell ?? c.dir ?? ""}`).join(",");

export class Rival {
  /** talk({ who: "rh"|"ra", text, code }): 相手が話す（こちらに全部聞こえる） */
  constructor({ G, team = 1, level = "normal", talk, code = true }) { // code: 合言葉で話すか（false なら、作戦を全部じかに言う）
    Object.assign(this, { G, team, talk, code, L: LEVELS[level] ?? LEVELS.normal });
    const R = G.R, w = WORDS.slice().sort(() => R() - 0.5);
    this.codes = { rush: w[0], snipe: w[1], guard: w[2], push: w[3], back: w[4], raid: w[5] };
    this.ears = new Ears(G, team); // 相手も、見えない物は足音でしか分からない
    this.next = 3 + R() * 2; this.todo = []; // { at, run() }
    this.heard = new Map(); // こちらの合言葉 → { sig: 回数 }
    this.decoded = new Map(); // 見破ったこちらの合言葉 → cmds
    this.R = R;
  }
  later(sec, run) { this.todo.push({ at: this.G.time + sec, run }); }
  /** 役わり: 突撃する駒（足の速い順）・撃つ駒・守る駒 */
  strikers() { return ["kihei", "kenshi", "yari", "hohei"].map((k) => pieceOf(this.G, this.team, k)).filter(Boolean); }
  shooters() { return ["teppo", "yumi"].map((k) => pieceOf(this.G, this.team, k)).filter(Boolean); }
  tank() { return pieceOf(this.G, this.team, "tate") ?? pieceOf(this.G, this.team, "hohei"); }
  mine() { return alive(this.G).filter((p) => p.team === this.team); }
  /** 知っているこちらの駒（見えている物と、足音でおぼえた物） */
  theirs() { return this.ears.known(); }
  events(ev) {
    this.ears.update(ev);
    // 盾におさえられたら、強い相手ほど、よこから回りこむ（声にも出すので、こちらにも分かる）
    for (const e of ev) if (e.type === "held") { const p = byId(this.G, e.id); if (p.team === this.team && this.R() < this.L.flank) this.later(this.L.react, () => this.flank(p, byId(this.G, e.by))); }
  }
  flank(p, shield) {
    const G = this.G; if (p.hp <= 0 || shield.hp <= 0 || heldBy(G, p) !== shield) return;
    this.talk({ who: "rh", text: `${kindName(p.kind)}、${cellName(shield.at)} 回りこめ！` }); setOrder(G, p.id, { type: "chase", id: shield.id, flank: true });
  }

  tick() {
    const G = this.G;
    const due = this.todo.filter((t) => t.at <= G.time); this.todo = this.todo.filter((t) => t.at > G.time);
    for (const t of due) t.run();
    if (G.time >= this.next) { this.next = G.time + this.L.every[0] + this.R() * (this.L.every[1] - this.L.every[0]); this.decide(); }
    if (G.guns && G.time >= (this.nextAim ?? 0)) { this.nextAim = G.time + 1.5; this.aimGun(); }
    if (G.time >= (this.nextLook ?? 0)) { this.nextLook = G.time + this.L.look; this.reflex(); }
  }

  /** 大砲: 固まっている所か、同じ所に 12 秒いる駒（出待ち）をねらう。落とす場所は必ず声に出すので、こちらはよけられる */
  aimGun() {
    const G = this.G, foes = this.ears.known(3); this.stay ??= new Map();
    for (const f of foes) { const s = this.stay.get(f.id); if (!s || s.at !== f.at) this.stay.set(f.id, { at: f.at, t: G.time }); }
    if (gunWait(G, this.team) > 0 || G.time < G.guns[this.team] + this.L.gun) return;
    let best = null, bs = 1.9;
    for (const f of foes) { const n = foes.filter((e) => dist(e.at, f.at) <= 1), own = this.mine().filter((p) => dist(p.at, f.at) <= 1).length, camp = n.filter((e) => G.time - this.stay.get(e.id).t >= 12).length, v = n.length + camp * 1.2 + (n.some((e) => e.kind === "sho") ? 0.8 : 0) - own * 1.5; if (v > bs) { bs = v; best = f; } }
    if (best && fireGun(G, this.team, best.at)) this.talk({ who: "rh", text: `大砲、${cellName(best.at)}！` });
  }

  /** 命令の無い駒の、とっさの動き（話さなくても見ていれば分かる事だけ）: 近づいた敵を迎えうつ・弓は離れる・大将は逃げる */
  reflex() {
    const G = this.G, foes = visibleFoes(G, this.team), home = baseOf(G, this.team).at;
    // 基地のそばで足音・姿が分かったら、大将以外で守りに行く（言葉にも出す）
    const raid = this.theirs().filter((f) => G.time - f.t < 4 && dist(f.at, home) <= 3).sort((a, b) => dist(a.at, home) - dist(b.at, home))[0];
    if (raid && G.time >= (this.alarm ?? 0)) {
      this.alarm = G.time + 6; const cmds = this.mine().filter((p) => p.kind !== "sho" && dist(p.at, home) <= 6).map((p) => ({ kind: p.kind, cell: raid.at, act: "attack" }));
      this.talk({ who: "rh", text: `基地に来てる！ ${cellName(raid.at)}！` }); this.later(this.L.react * 0.6, () => apply(G, this.team, cmds)); return;
    }
    for (const p of this.mine()) {
      if (p.order && p.order.type !== "hold") continue;
      const near = foes.filter((e) => dist(e.at, p.at) <= 2).sort((a, b) => dist(a.at, p.at) - dist(b.at, p.at) || a.hp - b.hp)[0];
      if (!near) continue;
      if (p.kind === "sho") { if (dist(near.at, p.at) <= 1) setOrder(G, p.id, { type: "move", to: backCell(p) }); continue; }
      if (isRanged(p.kind)) { if (dist(near.at, p.at) <= 1) { const s = bowSpot(G, p, near.at); if (s != null) setOrder(G, p.id, { type: "move", to: s }); } continue; }
      setOrder(G, p.id, { type: "chase", id: near.id });
    }
  }

  /** 場を見て作戦を 1 つ決め、合言葉（ときどき、じかの命令）で言う */
  decide() {
    const G = this.G, king = pieceOf(G, this.team, "sho"), foes = this.theirs(); if (!king) return;
    const home = baseOf(G, this.team).at, close = foes.filter((e) => dist(e.at, king.at) <= 2 || dist(e.at, home) <= 2).length;
    const T = G.tower, taker = T && T.team !== this.team && !close && this.R() < 0.5 && this.strikers().sort((a, b) => dist(a.at, T.at) - dist(b.at, T.at))[0];
    if (taker) { this.talk({ who: "rh", text: `${kindName(taker.kind)}、やぐらを取れ！` }); this.later(this.L.react, () => setOrder(G, taker.id, { type: "move", to: T.at })); return; }
    const R = this.R(), plan = G.goal === "hold" ? (R < 0.3 ? "raid" : R < 0.6 ? "rush" : R < 0.8 ? "push" : "snipe") : G.goal === "rush" && R < 0.35 ? "guard" : close ? (R < 0.6 ? "guard" : R < 0.8 ? "back" : "rush") : !foes.length ? (R < 0.5 ? "push" : "raid") : R < 0.3 ? "rush" : R < 0.55 ? "snipe" : R < 0.85 ? "push" : R < 0.93 ? "raid" : "guard";
    const cmds = this.plan(plan); if (!cmds.length) return;
    const direct = this.R() < 0.25 || !this.code;
    if (direct) this.talk({ who: "rh", text: !this.code && cmds.length > 2 ? `みんなで ${cellName(cmds.find((c) => c.cell != null)?.cell ?? home)} へ！` : this.spell(cmds) });
    else this.talk({ who: "rh", text: `「${this.codes[plan]}」！`, code: this.codes[plan] });
    if (this.R() < 0.4) this.later(0.6, () => this.talk({ who: "ra", text: ["了解", "はーい", "いくよ"][Math.floor(this.R() * 3)] }));
    this.later(this.L.react, () => apply(G, this.team, cmds));
  }
  spell(cmds) { return cmds.map((c) => `${kindName(c.kind)}${c.cell != null ? "、" + cellName(c.cell) : ""}${c.act === "attack" ? " 攻撃" : c.act === "flank" ? " 回りこめ" : c.act === "back" ? " さがれ" : c.act === "hold" ? " 待て" : c.act === "base" ? "、基地" : ""}`).join("、") + "！"; }

  /** 作戦 → 命令（speech.mjs の cmds と同じ形） */
  plan(name) {
    const G = this.G, foes = this.theirs(), me = (k) => pieceOf(G, this.team, k), king = me("sho"), them = baseOf(G, 1 - this.team).at;
    const hp = (f) => byId(G, f.id)?.hp ?? 9;
    const weakest = foes.slice().sort((a, b) => hp(a) - hp(b) || dist(a.at, king.at) - dist(b.at, king.at))[0];
    const nearKing = foes.slice().sort((a, b) => dist(a.at, king.at) - dist(b.at, king.at))[0];
    const out = [];
    const S = this.strikers(), tank = this.tank();
    if (name === "rush") {
      if (!S.length) return this.plan("push");
      const k = foes.find((f) => f.kind === "sho" && S.some((y) => dist(f.at, y.at) <= 5)), y = S.slice().sort((a, b) => (k ? dist(a.at, k.at) - dist(b.at, k.at) : 0))[0];
      const t = k ?? foes.filter((f) => dist(f.at, y.at) <= 5).sort((a, b) => hp(a) - hp(b))[0]; if (!t) return this.plan("push");
      out.push({ kind: y.kind, cell: t.at, act: this.R() < this.L.flank ? "flank" : "attack" }); if (S.length > 2) out.push({ kind: S.find((s) => s !== y).kind, cell: t.at, act: "attack" });
    }
    if (name === "snipe" && weakest) for (const y of this.shooters()) { const t = foes.find((e) => inRange(G, y, e.at)); out.push(t ? { kind: y.kind, cell: t.at, act: "attack" } : { kind: y.kind, cell: bowSpot(G, y, weakest.at), act: "go" }); }
    if (name === "guard" && nearKing) { if (tank) { const c = this.between(king, nearKing); if (c != null) out.push({ kind: tank.kind, cell: c, act: "go" }); } if (dist(nearKing.at, king.at) <= 1) out.push({ kind: "sho", cell: null, act: "back" }); }
    if (name === "push") { // 守る駒が先、ほかの前衛と撃つ駒がうしろにつく（ばらばらに出ない）
      const lead = tank ? (bowSpot(G, tank, them) ?? them) : them;
      if (tank) out.push({ kind: tank.kind, cell: lead, act: "go" });
      for (const s of S) if (s !== tank) out.push({ kind: s.kind, cell: tank ? tank.at : lead, act: "go" });
      for (const s of this.shooters()) out.push({ kind: s.kind, cell: bowSpot(G, s, weakest?.at ?? lead) ?? lead, act: "go" }); }
    if (name === "raid" && S.length) for (const s of S.slice(0, this.L === LEVELS.hard ? 2 : 1)) out.push({ kind: s.kind, cell: null, act: "base" });
    if (name === "back") out.push({ kind: "all", cell: null, act: "back" });
    return out.filter((c) => c.cell !== null || c.act !== "go");
  }
  /** 大将と敵の間のマス */
  between(king, foe) { const x = X(king.at) + Math.sign(X(foe.at) - X(king.at)), y = Y(king.at) + Math.sign(Y(foe.at) - Y(king.at)), c = at(x, y); return c === king.at || this.G.rocks.has(c) || this.G.bases.some((b) => b.at === c) ? null : c; }

  /**
   * こちらの話が聞こえた。word: 合言葉が使われていればその言葉、cmds: そのあと実際に出た命令（相手には分からないが、動きで見える）
   * じかの命令 → 聞いてから逃げる・迎えうつ。合言葉 → 回数を数え、同じ動きが続いたら見破る
   */
  heardUs({ word, cmds }) {
    if (!cmds?.length) return;
    if (word) {
      if (this.decoded.has(word)) { this.later(this.L.react, () => this.counter(cmds)); return; }
      const T = this.heard.get(word) ?? {}, s = sig(cmds); T[s] = (T[s] ?? 0) + 1; this.heard.set(word, T);
      if (T[s] >= this.L.decode) { this.decoded.set(word, cmds); this.later(1.2, () => this.talk({ who: "ra", text: `『${word}』って、${this.spell(cmds).replace(/！$/, "")}のことでしょ。もう分かったよ。` })); }
      return;
    }
    if (this.R() < this.L.dodge) this.later(this.L.react, () => this.counter(cmds));
  }
  /** ねらわれた駒は下がり、こちらの動く駒には槍が向かう */
  counter(cmds) {
    const G = this.G;
    for (const c of cmds) {
      if (c.act === "gun") { for (const p of this.mine()) if (dist(p.at, c.cell) <= 1) { const to = escapeCell(G, p, c.cell); if (to != null) setOrder(G, p.id, { type: "move", to, run: true }); } continue; } // 大砲の声が聞こえたら、散る
      if (["face", "dodge", "step", "wave", "giant"].includes(c.act)) continue;
      if (["all", "front", "rear"].includes(c.kind)) { if (c.act === "attack" || c.act === "go" || c.act === "base") {
        // 「みんなで来る」なら、大将も前に出てくる。見つけていれば、みんなで大将をねらう
        const k = this.theirs().find((f) => f.kind === "sho"); if (k) { apply(G, this.team, this.mine().filter((p) => p.kind !== "sho").map((p) => ({ kind: p.kind, cell: k.at, act: "attack" }))); continue; }
        apply(G, this.team, this.plan("guard")); const w = this.theirs()[0]; if (w) for (const y of this.shooters()) apply(G, this.team, [{ kind: y.kind, cell: bowSpot(G, y, w.at), act: "go" }]); } continue; }
      const t = c.cell != null ? this.mine().find((p) => p.at === c.cell || dist(p.at, c.cell) <= 1) : null;
      if (t && t !== this.tank()) { setOrder(G, t.id, { type: "move", to: backCell(t) }); continue; }
      // 動くと言った先へ、槍が先回りする（見えていれば追う）
      const mover = pieceOf(G, 1 - this.team, c.kind), aim = mover?.at ?? c.cell, y = this.strikers().sort((a, b) => (aim == null ? 0 : dist(a.at, aim) - dist(b.at, aim)))[0];
      if (!y) continue;
      if (mover && visibleFoes(G, this.team).includes(mover) && dist(y.at, mover.at) <= 4) setOrder(G, y.id, { type: "chase", id: mover.id });
      else if (c.cell != null && dist(y.at, c.cell) <= 4) setOrder(G, y.id, { type: "move", to: c.cell });
      else if (c.act === "base") { const g = this.tank(); if (g) setOrder(G, g.id, { type: "move", to: this.between({ at: baseOf(G, this.team).at }, { at: at(W >> 1, H >> 1) }) ?? baseOf(G, this.team).at }); }
    }
    if (this.R() < 0.5) this.talk({ who: "ra", text: cmds.some((c) => c.act === "gun") ? "大砲だ、散って！" : ["聞こえてるよー", "そっち行くね", "読めた！"][Math.floor(this.R() * 3)] });
  }
}
export { byId };
