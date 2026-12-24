// とても強い相手「鬼」（お金のかからないプログラム）。ずるはしない: 見える物・聞こえる物だけで考え、大きな動きは必ず声に出す。
// ふつうの相手（rival.mjs）とのちがい: ばらばらに出ない・弱った駒をみんなでねらう・前で組み合ったら横へ回る・やぐらを取りに来る・弱った駒は下げる
import { alive, byId, cellName, dist, inRange, KINDS, pieceOf, setOrder, X, Y, W, H, at, visibleFoes, baseOf, isRanged, sideOf, ahead, DIRS } from "./rules.js?v=d6dbbd23";
import { bowSpot } from "./orders.js?v=d6dbbd23";
import { Rival, LEVELS } from "./rival.js?v=d6dbbd23";
import { kindName } from "./speech.js?v=d6dbbd23";

const WAIT = 25; // 何も起きなければ、この秒で前へ出る
export class Oni extends Rival {
  plain = true; // 合言葉は使わない（作戦は、いつもじかに言う）
  power(p) { return (p.hp / KINDS[p.kind].hp + 0.4) * (KINDS[p.kind].dmg / KINDS[p.kind].cool) * 6; }
  fronts() { return this.mine().filter((p) => p.kind !== "sho" && KINDS[p.kind].front); }
  say(text) { this.talk({ who: "rh", text }); }

  /** 見えている敵のうち、みんなでねらう 1 つ */
  focus(foes) {
    const F = this.fronts(); if (!foes.length || !F.length) return null;
    const v = (e) => e.hp * 1.1 + F.map((p) => dist(p.at, e.at)).sort((a, b) => a - b).slice(0, 3).reduce((s, d) => s + d, 0) * 0.7 - (e.kind === "sho" ? 6 : KINDS[e.kind].front ? 0 : 2) + (e.kind === "tate" ? 3 : 0) + (e.id === this.prey ? -1.5 : 0);
    return foes.slice().sort((a, b) => v(a) - v(b))[0];
  }
  /** e のそばで、こちらの方が強いか（1 人で飛び出さないため） */
  strong(e, foes) { const us = this.mine().filter((p) => p.kind !== "sho" && dist(p.at, e.at) <= (isRanged(p.kind) ? 4 : 3)).reduce((s, p) => s + this.power(p), 0), them = foes.filter((f) => dist(f.at, e.at) <= 2).reduce((s, f) => s + this.power(f), 0); return us >= them * this.L.need; }
  /** 騎兵は、槍の前には行かない */
  bad(p, e, foes) { return p.kind === "kihei" && foes.some((f) => f.kind === "yari" && dist(f.at, e.at) <= 1); }
  /** こちらの話が聞こえたとき: 大砲の声なら散る。ほかは、とっさの動き（reflex）にまかせる */
  counter(cmds) { const g = cmds.filter((c) => c.act === "gun"); if (g.length) super.counter(g); }
  reflex() {
    const G = this.G, foes = visibleFoes(G, this.team), king = pieceOf(G, this.team, "sho"), home = baseOf(G, this.team).at; if (!king) return;
    const mine = this.mine(), prey = this.focus(foes), go = prey && this.strong(prey, foes), run = (p) => p.order?.run;
    if (prey && prey.id !== this.prey && G.time >= (this.nextCall ?? 0)) { this.nextCall = G.time + 5; this.say(`${kindName(prey.kind)}をねらえ！ ${cellName(prey.at)}！`); }
    this.prey = prey?.id ?? null;
    for (const p of mine) {
      if (run(p)) continue;
      const near = foes.filter((e) => dist(e.at, p.at) <= 2).sort((a, b) => dist(a.at, p.at) - dist(b.at, p.at) || a.hp - b.hp)[0];
      if (p.kind === "sho") { // 大将: 味方がそばにいて勝っていれば戦い、そうでなければ、敵から遠い所へ
        if (!near) { if (p.order?.type === "chase") setOrder(G, p.id, { type: "hold" }); continue; }
        const us = mine.filter((q) => q !== p && dist(q.at, p.at) <= 2).length, them = foes.filter((e) => dist(e.at, p.at) <= 2).length;
        if (us + 1 > them && p.hp > p.max * 0.45) { if (dist(near.at, p.at) <= 1) setOrder(G, p.id, { type: "chase", id: near.id }); continue; }
        const to = this.away(p, foes); if (to != null) setOrder(G, p.id, { type: "move", to }); continue;
      }
      if (isRanged(p.kind)) {
        if (near && dist(near.at, p.at) <= 1) { const to = this.away(p, foes); if (to != null) setOrder(G, p.id, { type: "move", to }); continue; }
        const t = foes.filter((e) => inRange(G, p, e.at)).sort((a, b) => (b.kind === "sho") - (a.kind === "sho") || a.hp - b.hp)[0]; if (t) { setOrder(G, p.id, { type: "chase", id: t.id }); continue; }
        if (prey && dist(prey.at, p.at) <= 6) { const to = bowSpot(G, p, prey.at); if (to != null) setOrder(G, p.id, { type: "move", to }); }
        continue;
      }
      // 弱った前衛は、組み合っていなければ下がって、うしろの守りに回る
      if (p.hp <= p.max * 0.25 && !(near && dist(near.at, p.at) <= 1) && mine.length > 3 && dist(p.at, home) > 2) { setOrder(G, p.id, { type: "move", to: king.at }); continue; }
      if (near && dist(near.at, p.at) <= 1 && near.id !== prey?.id && dist(p.at, prey.at) > 2) { setOrder(G, p.id, { type: "chase", id: near.id }); continue; } // 目の前の敵が先
      if (prey && (dist(prey.at, p.at) <= 1 || (dist(prey.at, p.at) <= (p.kind === "kihei" ? 6 : 4) && go && !this.bad(p, prey, foes)))) {
        const held = mine.some((q) => q !== p && dist(q.at, prey.at) <= 1 && sideOf(prey, q.at) === "front"); // だれかが前で引きつけていれば、横へ
        const flank = held && dist(p.at, prey.at) <= 3 && sideOf(prey, p.at) === "front"; if (p.order?.type === "chase" && p.order.id === prey.id && !!p.order.flank === flank) continue;
        setOrder(G, p.id, { type: "chase", id: prey.id, flank });
      }
    }
  }
  /** 敵からはなれる所（まわり 2 マスで、いちばん敵から遠く、味方に近い） */
  away(p, foes) {
    const G = this.G, busy = new Set(alive(G).filter((q) => q !== p).map((q) => q.at)), pals = this.mine().filter((q) => q !== p); let best = null, bs = -1e9;
    for (let x = X(p.at) - 2; x <= X(p.at) + 2; x++) for (let y = Y(p.at) - 2; y <= Y(p.at) + 2; y++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue; const c = at(x, y); if (busy.has(c) || G.rocks.has(c) || G.bases.some((b) => b.at === c)) continue;
      const v = Math.min(4, ...foes.map((e) => dist(e.at, c))) * 2 - dist(c, p.at) * 0.5 - Math.min(5, ...pals.map((q) => dist(q.at, c))) * 0.4 - (G.terrain[c] === "water" ? 1.5 : 0); if (v > bs) { bs = v; best = c; }
    }
    return best;
  }

  decide() {
    const G = this.G, king = pieceOf(G, this.team, "sho"); if (!king) return;
    const mine = this.mine(), army = mine.filter((p) => p.kind !== "sho"), home = baseOf(G, this.team).at, them = baseOf(G, 1 - this.team).at, seen = visibleFoes(G, this.team), known = this.ears.known(12); if (!army.length) return;
    const left = alive(G).filter((p) => p.team !== this.team).length, edge = mine.length - left; // たおれた駒は、おたがいに分かる
    // 数で勝っていない間は、大将のまわりに集まって待つ（号令で攻めが速い）。勝ったか、しばらく何も起きなければ、大将もつれて前へ
    if (seen.length || edge !== this.edge) this.quietFrom = G.time; this.edge = edge; const bold = edge > 0 || G.time - (this.quietFrom ?? 0) > WAIT || G.goal === "hold";
    const threat = known.filter((f) => dist(f.at, king.at) <= 3 || dist(f.at, home) <= 3);
    let to = null, word = "";
    const T = G.tower, take = T && T.team !== this.team;
    if (threat.length && !G.goal) { to = threat.sort((a, b) => dist(a.at, king.at) - dist(b.at, king.at))[0].at; word = "もどれ"; }
    else if (G.goal === "rush") { to = this.step(home, them, 2); word = "かためろ"; } // 時間まで守ればよい面: 基地の前で待つ
    else if (take && !known.some((f) => dist(f.at, T.at) <= 2) && !army.some((p) => p.order?.to === T.at)) { // やぐら: まわりに敵がいなければ、足の速い 1 つが取りに行く。ほかは、いっしょに少し前へ
      const s = army.filter((p) => KINDS[p.kind].front && p.kind !== "tate").sort((a, b) => dist(a.at, T.at) * KINDS[a.kind].step - dist(b.at, T.at) * KINDS[b.kind].step)[0];
      if (s) { setOrder(G, s.id, { type: "move", to: T.at }); this.say(`${kindName(s.kind)}、やぐらを取れ！`); if (!bold) return; }
      to = this.step(T.at, home, 1); word = "やぐらへ";
    }
    else if (!bold) { to = this.step(king.at, them, 1); word = "あつまれ"; }
    else {
      const k = known.filter((f) => f.kind === "sho")[0], goal = k?.at ?? known.sort((a, b) => dist(a.at, king.at) - dist(b.at, king.at))[0]?.at ?? them;
      to = goal; word = mine.length > left + 1 ? "おしこめ" : "すすめ";
    }
    // まとまって動く: いちばん進んだ駒が、まん中より 2 マスより先へ行かないように、行き先を手前で切る
    const free = army.filter((p) => !p.order?.run && !(p.order?.type === "chase" && seen.some((e) => e.id === p.order.id)) && !(take && p.order?.type === "move" && p.order.to === T.at)); if (!free.length) return;
    const c = this.center(army), hop = this.step(c, to, Math.min(3, Math.max(1, dist(c, to) - 1)));
    this.say(`みんな、${cellName(hop)}へ${word}！`);
    this.later(this.L.react, () => {
      if (bold && !threat.length && king.hp > king.max * 0.5 && !visibleFoes(G, this.team).some((e) => dist(e.at, king.at) <= 3)) { const k = this.spot(at(X(hop), Math.max(0, Math.min(H - 1, Y(hop) - DIRS[ahead(this.team)][1] * 2))), new Set()); if (k != null && k !== king.at) setOrder(G, king.id, { type: "move", to: k }); }
      const used = new Set(), fwd = DIRS[ahead(this.team)][1];
      for (const p of free.sort((a, b) => KINDS[b.kind].front - KINDS[a.kind].front || KINDS[b.kind].hp - KINDS[a.kind].hp)) {
        if (p.hp <= 0 || (p.order?.type === "chase" && visibleFoes(G, this.team).some((e) => e.id === p.order.id))) continue;
        const want = at(X(hop), Math.max(0, Math.min(H - 1, Y(hop) - (KINDS[p.kind].front ? 0 : fwd * 2)))), s = this.spot(want, used); if (s == null) continue; used.add(s); if (s !== p.at) setOrder(G, p.id, { type: "move", to: s });
      }
    });
  }
  center(L) { return at(Math.round(L.reduce((s, p) => s + X(p.at), 0) / L.length), Math.round(L.reduce((s, p) => s + Y(p.at), 0) / L.length)); }
  /** a から b の方へ n マス */
  step(a, b, n) { const x = X(a) + Math.max(-n, Math.min(n, X(b) - X(a))), y = Y(a) + Math.max(-n, Math.min(n, Y(b) - Y(a))); return this.spot(at(x, y), new Set()) ?? a; }
  /** c か、そのすぐそばの入れるマス */
  spot(c, used) { const G = this.G; let best = null, bs = 1e9; for (let i = 0; i < W * H; i++) { if (used.has(i) || G.rocks.has(i) || G.bases.some((b) => b.at === i)) continue; const v = dist(i, c) * 2 + Math.abs(Y(i) - Y(c)) * 0.5 + (G.terrain[i] === "water" ? 1 : 0); if (v < bs) { bs = v; best = i; } } return bs < 9 ? best : null; }
}
/** 強さに合わせて相手を作る */
export const makeRival = (o) => (LEVELS[o.level]?.smart ? new Oni(o) : new Rival(o));
