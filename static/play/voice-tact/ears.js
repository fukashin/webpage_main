// 耳: 霧の中で動いた敵の足音を聞き、最後に分かった場所をおぼえる（AI の側の知りかた）。
// 見えている敵は目で分かる。見えない敵は、自分の駒か基地から range マス以内で動いたときだけ聞こえる
import { alive, byId, dist, sight, canSee, visibleFoes, baseOf } from "./rules.js?v=ba472f39";

export const STEP_SOUND = { tate: "重い足音", yari: "速い足音", yumi: "軽い足音", sho: "鎧の音", hohei: "そろった足音", kihei: "ひづめの音", kenshi: "すり足の音", teppo: "金具の音" };

export class Ears {
  /** eyes: 見えている敵もおぼえるか（練習の相手は目と耳がいっしょ。バディは耳だけ） */
  constructor(G, team, { range = 4, eyes = true } = {}) { Object.assign(this, { G, team, range, eyes }); this.last = new Map(); }
  near(c) { const G = this.G; return Math.min(dist(baseOf(G, this.team).at, c), ...alive(G).filter((p) => p.team === this.team).map((p) => dist(p.at, c))); }
  /** 起きたことを聞く。返り値: 新しく聞こえた足音 [{ id, kind, at }] */
  update(ev) {
    const G = this.G, S = sight(G, this.team), heard = [];
    if (this.eyes) for (const e of visibleFoes(G, this.team, S)) this.last.set(e.id, { id: e.id, kind: e.kind, at: e.at, t: G.time, seen: true });
    for (const x of ev) {
      const p = byId(G, x.id);
      if (x.type === "down" && p?.team !== this.team) this.last.delete(x.id);
      if (!p || p.team === this.team) continue;
      const hidden = !canSee(G, this.team, p, S); if (this.eyes && !hidden) continue;
      if (x.type === "move" && this.near(x.to) <= this.range) { this.last.set(p.id, { id: p.id, kind: p.kind, at: x.to, t: G.time, seen: false }); heard.push({ id: p.id, kind: p.kind, at: x.to, hidden }); }
      if ((x.type === "hit" || x.type === "hitBase" || x.type === "miss") && p.hp > 0 && (x.loud || this.near(p.at) <= this.range + 2)) { this.last.set(p.id, { id: p.id, kind: p.kind, at: p.at, t: G.time, seen: false }); heard.push({ id: p.id, kind: p.kind, at: p.at, shot: true, loud: !!x.loud, hidden }); }
    }
    return heard;
  }
  /** 人から聞いた場所（「敵の弓が E5」） */
  told(kind, at) { const e = { id: kind ? `${1 - this.team}${kind}` : "?" + at, kind }; this.last.set(e.id, { ...e, at, t: this.G.time, seen: false, told: true }); }
  /** 知っている敵（古すぎる物は使わない） */
  known(maxAge = 25) { return [...this.last.values()].filter((x) => this.G.time - x.t <= maxAge && (byId(this.G, x.id)?.hp ?? 1) > 0); }
}
