// 自分の AI バディ（お金のかからないプログラム）。人の声を全部聞き、自分あての話かを自分で決めて、駒を動かす。
// 合言葉をおぼえる・相手の合言葉を見破る・人との息の合い（信頼）で、ためらう時間が変わる
import { parse, parseCodeword, findCodeword, isGreeting, isQuestion, norm, cellsIn, partsOf, kindName } from "./speech.js?v=2e7bed93";
import { apply, targets, canDo } from "./orders.js?v=2e7bed93";
import { personaOf } from "./personas.js?v=2e7bed93";
import { kiaiWait, alive, byId, cellName, dist, KINDS, pieceOf, baseOf, terrainAt, gunWait } from "./rules.js?v=2e7bed93";
import { Ears, STEP_SOUND } from "./ears.js?v=2e7bed93";

export const TERRAIN_TIP = { plain: "ふつうの地面", rock: "岩。通れないよ", forest: "森。中の駒は、となりからしか見えない。歩くのは遅め", water: "川。歩くのがとても遅い", hill: "丘。遠くまで見えて、弓がひとつ遠くまで届く" };

const KN = kindName;
const WAZA = new Set(["wave", "giant"]);
const sig = (cmds) => cmds.map((c) => `${c.kind}:${c.act}:${c.cell ?? c.dir ?? c.foe ?? ""}${c.n ?? ""}`).join(",");

export class Buddy {
  /** say(text, {mood}): バディが話す。note(text): 字幕に小さく出す（声なし） */
  constructor({ G, team = 0, mem, say, note, persona = "genki", code = true }) { // code: 合言葉を使うか（ふだんは使わない）
    Object.assign(this, { G, team, mem, say, note, code }); this.persona = personaOf(persona); this.P = this.persona.lines; this.T = this.persona.trait;
    this.last = null; // 直前に話に出た駒 { kind, t, asked }（「C4」だけ言われたときに使う）
    this.trust = mem.data.trust ?? 50;
    this.words = code ? [...(mem.data.codewords ?? [])] : []; // { word, say, cmds }
    this.pending = []; // ためらい中の命令 { at, cmds, text }
    this.ask = null; // 確かめ中（もう一回言われたら動かす）
    this.given = new Map(); // 駒 id → 人が命令した時刻
    this.watch = []; // 相手の合言葉の後の動き { word, t, moves: [] }
    this.tally = new Map(); // 相手の合言葉 → { 動きの名前: 回数 }
    this.known = new Map(); // 見破った相手の合言葉 → 動きの名前
    this.quiet = {}; // 同じ知らせを続けて言わない
    this.used = { code: 0, direct: 0 };
    this.ears = new Ears(G, team, { eyes: false }); // バディは目が無い。足音と、人から聞いた事で知る
    this.steps = []; this.nextSteps = 0; // 言う前の足音
  }

  /** ためらう秒。息が合うほど短い */
  get delay() { return (0.1 + ((100 - this.trust) / 100) * 0.6) * this.T.delay; }
  bump(n, why) { const t = this.trust; if (n > 0) n *= this.T.warm; this.trust = Math.max(0, Math.min(100, this.trust + n)); if (Math.round(t / 10) !== Math.round(this.trust / 10)) this.note?.(`息の合い ${Math.round(this.trust)}（${why}）`); }

  // ---------- 作戦会議（相手には聞こえない） ----------
  greet() {
    const d = this.mem.data, P = this.P;
    if (!this.code) return d.games ? P.back : P.hi;
    if (!d.games) return P.hello;
    const w = this.words.slice(0, 2).map((x) => `『${x.word}』は${x.say}`).join("、");
    return `${P.back}${w ? P.keep(w) : P.noWords}${d.decoded?.length ? `『${d.decoded.at(-1)}』は、前に見破られたよ。` : ""}`;
  }
  meeting(text) {
    const t = norm(text);
    if (/わすれ|忘れ|消して|けして|全部なし|リセット|りせっと/.test(t)) { this.words = []; return { took: true, reply: this.P.allGone }; }
    const c = parseCodeword(text);
    if (c) {
      this.words = this.words.filter((w) => w.word !== c.word).concat(c);
      return { took: true, reply: this.P.learned(c.word, c.say.replace(/\s+/g, "")) };
    }
    if (/そのまま|それで|おっけー|ok|いいよ|大丈夫|だいじょうぶ/.test(t)) return { took: true, reply: this.words.length ? this.P.agree : this.P.agreeNone };
    if (/何|なに|おしえて|教えて|一覧|いちらん/.test(t) && /合言葉|あいことば/.test(t)) return { took: true, reply: this.words.length ? this.words.map((w) => `『${w.word}』は${w.say}`).join("、") : "まだ決めてないよ。" };
    if (parse(text).cmds.length) return { took: true, reply: this.P.notYet + "合言葉にするなら「りんごは、弓で C4」みたいに。" };
    return { took: false };
  }

  // ---------- 試合中（全部が相手に聞こえる） ----------
  /** 人の声を聞く。返り値 { took, kind: "code"|"direct"|"talk"|null, word, cmds } */
  hear(text) {
    const code = findCodeword(text, this.words), p = parse(text);
    if (code) { this.used.code++; this.queue(code.cmds, text, `合言葉『${code.word}』`); this.speakShort(this.P.code); return { took: true, kind: "code", word: code.word, cmds: code.cmds }; }
    // 大砲: 無い面・まだ撃てないとき・どこへか言っていないとき
    if (!p.cmds.length && partsOf(text).kinds.includes("taiho")) { if (this.G.guns) this.last = { kind: "taiho", t: this.G.time, asked: true }; this.say(!this.G.guns ? this.P.gunNone : gunWait(this.G, this.team) > 0 ? this.P.gunWait : this.P.gunWhere, { short: true }); return { took: true, kind: "talk" }; }
    if (p.cmds.some((c) => c.act === "gun") && gunWait(this.G, this.team) > 0) { this.say(this.G.guns ? this.P.gunWait : this.P.gunNone, { short: true }); p.cmds = p.cmds.filter((c) => c.act !== "gun"); if (!p.cmds.length) return { took: true, kind: "talk" }; }
    if (p.cmds.some((c) => WAZA.has(c.act)) && kiaiWait(this.G, this.team) > 0) { this.say(this.P.kiaiWait, { short: true }); p.cmds = p.cmds.filter((c) => !WAZA.has(c.act)); if (!p.cmds.length) return { took: true, kind: "talk" }; }
    if (p.cmds.length && !p.cmds.some((c) => canDo(this.G, this.team, c))) { this.say(this.P.none(KN(p.cmds[0].kind)), { short: true }); return { took: true, kind: "talk" }; }
    if (p.cmds.length) {
      // 危ない命令（大将を敵のそばへ）は、息が合っていないと、もう一回たのまれるまで待つ
      const risky = p.cmds.find((c) => c.kind === "sho" && c.cell != null && this.ears.known(8).some((e) => dist(e.at, c.cell) <= 1));
      if (risky && this.trust < this.T.risky && !(this.ask && this.ask.sig === sig(p.cmds) && this.G.time - this.ask.at < 10)) { this.ask = { sig: sig(p.cmds), at: this.G.time }; this.say(this.P.risky); return { took: true, kind: "direct", cmds: [] }; }
      this.ask = null; this.last = { kind: p.cmds.at(-1).kind, t: this.G.time }; this.used.direct++; this.queue(p.cmds, text, "じかの命令"); if (p.cmds.some((c) => c.act === "giant")) this.say(this.P.giant, { urgent: true }); else if (p.cmds.some((c) => c.act === "wave")) this.say(this.P.wave, { urgent: true }); else this.speakShort(this.P.direct); return { took: true, kind: "direct", cmds: p.cmds };
    }
    if (p.reports.length) { for (const r of p.reports) this.ears.told(r.kind, r.cell); const r = p.reports[0]; this.say(this.P.report(`${cellName(r.cell)}${r.kind ? "の" + KN(r.kind) : ""}`), { short: true }); this.bump(0.5, "教えてくれた"); return { took: true, kind: "talk" }; }
    const t = norm(text), cs = cellsIn(text);
    if (cs.length && /何|なに|なん|どんな|地形|ちけい|\?|？/.test(t)) { const c = cs[0]; this.say(`${cellName(c)} は${TERRAIN_TIP[terrainAt(this.G, c)]}`); return { took: true, kind: "talk" }; }
    if (/足音|あしおと|聞こえ|きこえ|音/.test(t)) { this.say(this.stepsNow()); return { took: true, kind: "talk" }; }
    // 半分だけ読めたとき: 「C4」だけなら、直前の駒を動かす。「弓」だけなら、どこへ、と聞き返す
    const parts = partsOf(text), recent = this.last && this.G.time - this.last.t < (this.last.asked ? 12 : 8);
    if (parts.cells.length === 1 && !parts.kinds.length && recent && !parts.rest) return this.hear(`${KN(this.last.kind)} ${cellName(parts.cells[0])}`);
    if (parts.kinds.length === 1 && !parts.cells.length && !parts.rest) { if (!pieceOf(this.G, this.team, parts.kinds[0])) { this.say(this.P.none(KN(parts.kinds[0])), { short: true }); return { took: true, kind: "talk" }; } this.last = { kind: parts.kinds[0], t: this.G.time, asked: true }; this.say(this.P.where(KN(parts.kinds[0]))); return { took: true, kind: "talk", half: true }; }
    if (isGreeting(text)) { this.bump(1, "ほめてくれた"); this.speakShort(this.P.praise); return { took: true, kind: "talk" }; }
    if (/バディ|ばでぃ|相棒|あいぼう/.test(norm(text)) || (isQuestion(text) && /どうする|どうしよう|作戦|さくせん|どこ|あぶない|危ない/.test(norm(text)))) { this.say(this.advice()); return { took: true, kind: "talk" }; }
    return { took: false, kind: null };
  }
  /** 「ちがう」: いまの命令を取り消して、その駒を止める */
  undo() { this.pending = []; const c = this.last && { kind: this.last.kind, cell: null, act: "hold" }; if (c) apply(this.G, this.team, [c]); this.say(this.P.undo, { short: true }); }
  /** 言い終わる前の文が、命令か合言葉になっているか（なっていれば、その印）。早めに動かすため */
  peek(text) { const c = findCodeword(text, this.words); if (c) return "code:" + c.word; const p = parse(text); return p.cmds.length ? "cmd:" + sig(p.cmds) : null; }
  speakShort(L) { this.say(L[Math.floor(Math.random() * L.length)], { short: true }); }

  queue(cmds, text, why) { this.pending.push({ at: this.G.time + this.delay, cmds, why, secret: !!this.secret }); } // secret: 無線で言った（人どうしの対戦で、弾を相手に見せないため）

  /** いま分かっている足音のまとめ */
  stepsNow() {
    const L = this.ears.known(12).filter((e) => !e.seen && !e.told).sort((a, b) => this.ears.near(a.at) - this.ears.near(b.at)).slice(0, 3);
    return L.length ? L.map((e) => `${cellName(e.at)}に${STEP_SOUND[e.kind]}`).join("、") : this.P.silent;
  }
  /** 知っている事からの、ひとこと助言（バディは目が無いので、足音と教わった事だけ） */
  advice() {
    const G = this.G, mine = alive(G).filter((p) => p.team === this.team), them = this.ears.known(15).map((e) => ({ ...e, hp: byId(G, e.id)?.hp ?? 9 })), king = pieceOf(G, this.team, "sho");
    const threat = them.filter((e) => king && dist(e.at, king.at) <= 2).sort((a, b) => dist(a.at, king.at) - dist(b.at, king.at))[0];
    if (threat) return `${cellName(threat.at)} の${KN(threat.kind) || "敵"}が大将に近い！`;
    const weak = them.slice().sort((a, b) => a.hp - b.hp)[0];
    const near = weak && mine.filter((p) => KINDS[p.kind].front).sort((a, b) => dist(a.at, weak.at) - dist(b.at, weak.at))[0];
    if (near) return `${cellName(weak.at)} に${KN(weak.kind) || "敵"}。${KN(near.kind)}で追う？`;
    if (weak) return `${cellName(weak.at)} の${KN(weak.kind) || "敵"}をねらおう。`;
    return mine.length ? this.P.blind : "…";
  }

  /** 相手の話を聞く（相手の人・相手の AI）。code: 相手の合言葉らしき言葉 */
  rivalSaid({ who, text, code }) {
    if (who === "ra") return; // 相手の AI の返事・ひとことは、命令ではない
    if (code) {
      const k = this.known.get(code);
      if (k) this.say(this.P.warn(code, k), { urgent: true });
      this.watch.push({ word: code, t: this.G.time, moves: [], hits: [] });
      return;
    }
    const p = parse(text);
    const c = p.cmds.find((x) => x.cell != null || x.act === "attack");
    const shot = p.cmds.find((x) => x.act === "gun"); if (shot) { if (alive(this.G).some((q) => q.team === this.team && dist(q.at, shot.cell) <= 1)) this.say(this.P.gunIn(cellName(shot.cell)), { urgent: true }); return; }
    // 合言葉なしのときは、相手の命令はじかに聞こえている。大将・基地のそばへ来る物だけ、念をおす
    if (!this.code && !(c?.cell != null && KINDS[c.kind] && [baseOf(this.G, this.team).at, pieceOf(this.G, this.team, "sho")?.at].some((h) => h != null && dist(h, c.cell) <= 2))) return;
    if (c && KINDS[c.kind] && this.once("rd" + c.kind, 5)) this.say(`相手の${KN(c.kind)}${c.cell != null ? `、${cellName(c.cell)}` : "が来る"}！`, { urgent: true });
  }
  once(k, sec) { if ((this.quiet[k] ?? -1e9) > this.G.time) return false; this.quiet[k] = this.G.time + sec; return true; }

  /** 毎回: ためらい中の命令を出す */
  tick() {
    const G = this.G;
    const due = this.pending.filter((q) => q.at <= G.time);
    this.pending = this.pending.filter((q) => q.at > G.time);
    for (const q of due) {
      const n = G.shells.length, L = apply(G, this.team, q.cmds); if (q.secret) for (const s of G.shells.slice(n)) s.secret = true;
      for (const c of q.cmds) for (const p of targets(G, this.team, c)) this.given.set(p.id, G.time);
      this.note?.(L.length ? `${q.why} → ${L.join("、")}` : `${q.why} → 動かせる駒がいなかった`);
    }
    // 相手の合言葉のあと 3 秒の動きで、意味をしぼる
    for (const w of this.watch.filter((w) => G.time - w.t >= 3)) { this.watch.splice(this.watch.indexOf(w), 1); this.learn(w); }
  }

  /** 起きたことを見る（息の合い・知らせ・相手の合言葉の見張り） */
  events(ev) {
    const G = this.G;
    // 霧の中の足音: 少しためて、大事な物（大将・基地に近い）から言う
    for (const h of this.ears.update(ev)) if (h.hidden) { this.steps = this.steps.filter((s) => s.id !== h.id); this.steps.push(h); }
    if (this.steps.length && G.time >= this.nextSteps) {
      const home = [baseOf(G, this.team).at, pieceOf(G, this.team, "sho")?.at].filter((c) => c != null), danger = (c) => Math.min(...home.map((h) => dist(h, c)));
      const L = this.steps.sort((a, b) => danger(a.at) - danger(b.at)).slice(0, 2), urgent = danger(L[0].at) <= 2;
      this.say(L.map((s) => `${cellName(s.at)}に${s.loud ? "銃声" : s.shot ? "敵の攻撃" : STEP_SOUND[s.kind]}`).join("、") + (urgent ? "！ 近い！" : ""), { urgent });
      this.steps = []; this.nextSteps = G.time + this.T.steps;
    }
    for (const e of ev) {
      if (e.type === "hitBase" && e.team === this.team && this.once("base", 8)) this.say(this.P.baseHurt(e.hp), { urgent: true });
      if (e.type === "hitBase" && e.team !== this.team && this.once("foeBase", 10)) this.say(this.P.foeBase(e.hp));
      if (e.type === "gunReady" && e.team === this.team) this.say(this.P.gunReady);
      if (e.type === "tower") this.say(e.team === this.team ? this.P.towerUp : this.P.towerDown, { urgent: e.team !== this.team });
      if (e.type === "relief" && this.once("relief", 12)) this.say(this.P.relief);
      if (e.type === "boom" && e.team === this.team && e.hits.some((h) => byId(G, h.id).team !== this.team)) { this.say(this.P.gunHit, { short: true }); this.bump(2, "大砲が当たった"); }
      const p = byId(G, e.id);
      if (e.type === "held" && p.team !== this.team && this.once("hold", 15)) this.say(this.P.holding(KN(p.kind)), { short: true });
      if (e.type === "held" && p.team === this.team && this.once("held" + p.kind, 12)) this.say(this.P.held(KN(p.kind)));
      if (e.type === "move" && p && p.team !== this.team) for (const w of this.watch) w.moves.push({ kind: p.kind, from: e.from, to: e.to });
      if (e.type === "hit" && p && p.team !== this.team) for (const w of this.watch) w.hits.push(p.kind);
      if (e.type === "hit" && p?.team === this.team && G.time - (this.given.get(p.id) ?? -1e9) < 10) this.bump(1.5, "命令が当たった");
      if (e.type === "hit" && e.side && e.side !== "front" && e.dmg > 0) { const t = byId(G, e.target); if (t.hp > 0 && t.team === this.team && this.once("flanked" + t.kind, 14)) this.say(this.P.flanked(KN(t.kind)), { short: true }); if (t.hp > 0 && t.team !== this.team && this.once("flank", 18)) this.say(this.P.flank, { short: true }); }
      if (e.type === "down") {
        const t = byId(G, e.id), by = ev.find((x) => x.type === "hit" && x.target === e.id), killer = by && byId(G, by.id);
        if (t.team !== this.team) { this.say(this.P.kill(KN(t.kind))); if (killer && G.time - (this.given.get(killer.id) ?? -1e9) < 12) this.bump(6, "命令でたおせた"); }
        else { this.say(t.kind === "sho" ? this.P.kingDown : this.P.lost(KN(t.kind))); if (G.time - (this.given.get(t.id) ?? -1e9) < 8) this.bump(-5, "命令のあとにやられた"); }
      }
      if (e.type === "hit" && byId(G, e.target)?.team === this.team && byId(G, e.target)?.kind === "sho" && byId(G, e.target).hp > 0 && this.once("king", 7)) this.say(this.P.kingHurt(cellName(e.from)), { urgent: true });
    }
  }

  /** 相手の合言葉のあとの動きに名前をつけ、2 回そろったら見破る */
  learn(w) {
    const G = this.G, mine = alive(G).filter((p) => p.team === this.team), near = (c) => Math.min(...mine.map((p) => dist(p.at, c)), 9);
    const toward = w.moves.filter((m) => near(m.to) < near(m.from)), away = w.moves.filter((m) => near(m.to) > near(m.from)), kinds = new Set(w.moves.map((m) => m.kind));
    let name = null;
    if (away.length >= 2) name = "みんなで下がる動き";
    else if (new Set(toward.map((m) => m.kind)).size >= 3) name = "総がかり";
    else if (w.hits.some((k) => k === "yumi" || k === "teppo") || ((kinds.has("yumi") || kinds.has("teppo")) && !toward.some((m) => KINDS[m.kind].front))) name = "弓・鉄砲の攻め";
    else if (toward.some((m) => ["yari", "kihei", "kenshi"].includes(m.kind))) name = KN(toward.find((m) => ["yari", "kihei", "kenshi"].includes(m.kind)).kind) + "の突撃";
    else if (kinds.has("tate") || kinds.has("hohei")) name = "守り";
    if (!name) return;
    const T = this.tally.get(w.word) ?? {}; T[name] = (T[name] ?? 0) + 1; this.tally.set(w.word, T);
    if (!this.known.has(w.word) && T[name] >= 2) { this.known.set(w.word, name); this.say(this.P.saw(w.word, name)); this.bump(2, "見破った"); }
  }

  /** 試合のおわりに、おぼえておく物 */
  save(won, decodedByRival = []) {
    const d = this.mem.data;
    d.games = (d.games ?? 0) + 1; d.wins = (d.wins ?? 0) + (won ? 1 : 0);
    d.trust = Math.round(this.trust * 0.85 + 50 * 0.15); if (this.code) d.codewords = this.words;
    d.decoded = [...new Set([...(d.decoded ?? []).filter((w) => this.words.some((x) => x.word === w)), ...decodedByRival])];
    d.style = { code: (d.style?.code ?? 0) + this.used.code, direct: (d.style?.direct ?? 0) + this.used.direct };
    this.mem.save();
  }
}
