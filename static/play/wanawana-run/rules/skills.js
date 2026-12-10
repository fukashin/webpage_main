// AI 用の「技」: 作戦（技の並び）を、キーボードと同じ tick ごとのボタン入力に直す。
//
// AI は1回考えるのに1秒ほどかかるので、ボタンを直接は押さない。
// 挑戦の前に「作戦」を1つ出し、ゲームがそれを input のビットに直して step に入れる。
// だから、人と AI は同じ決まり（action-rules.mjs）で動く。
// 外のライブラリも DOM も使わない（こたべりではサーバーで動かす）。
//
// 作戦は、技を上から順に行う並び:
//   {do:'walk', to:X}                     X まで歩く（左にも行ける）
//   {do:'jump', at:X, power:1〜3, dir}    X まで歩いて、そこで跳ぶ（もう過ぎていたら、その場ですぐ跳ぶ）。着地するまで前（dir。1=右 0=真上 -1=左）を押し続ける
//   {do:'dash', at:X, dir}                X でダッシュ。at が無く、すぐ前が jump なら、ジャンプのてっぺんで出す
//   {do:'wait', ticks:N}                  N tick 何も押さない（60 tick = 1秒）
//   {do:'wait_until', what:'platform_near', dist:N}   動く床が、横に N ドット以内・ほぼ同じ高さに来るまで待つ
//   {do:'wait_until', what:'x', x:X}      自分の x が X を越えるまで待つ（動く床に乗って運ばれるとき）
//   {do:'wait_until', what:'h', h:N}      自分の足もとの高さが N 以上になるまで待つ（上下する床に乗ったとき）
// 作戦が終わったあとは、右に歩き続ける。待つ技でもないのに 2 秒動けなかったら、その挑戦をあきらめる（BTN.Q）。

import { BTN, U, PW, PH, simulate, moverRect } from "./action-rules.js";

export const HOLD = [0, 1, 5, 24]; // jump の power ごとの、ボタンを押し続ける tick
export const PLAN_MAX = 40;
const WAIT_MAX = 600;
const STUCK = 120;
const W = PW * U;
const H = PH * U;

const num = (v, lo, hi, def) => {
  if (v == null) return def;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return def;
  return n < lo ? lo : n > hi ? hi : n;
};

/**
 * AI から来た作戦を確かめて、使える形にそろえる。
 * 返り値: { plan, notes }。作戦として読めないときは null。
 * 知らない技・足りない値の行は捨てて、notes に理由を入れる。
 */
export function checkPlan(raw) {
  if (!Array.isArray(raw)) return null;
  const plan = [];
  const notes = [];
  for (const r of raw.slice(0, PLAN_MAX)) {
    if (!r || typeof r !== "object") {
      notes.push("形がちがう行を捨てた");
      continue;
    }
    const dir = r.dir == null ? 1 : num(r.dir, -1, 1, 1);
    if (r.do === "walk") {
      const to = num(r.to, 0, 100000, null);
      if (to == null) notes.push("walk に to が無い");
      else plan.push({ do: "walk", to });
    } else if (r.do === "jump") {
      plan.push({ do: "jump", at: num(r.at, 0, 100000, null), power: num(r.power, 1, 3, 2), dir });
    } else if (r.do === "dash") {
      plan.push({ do: "dash", at: num(r.at, 0, 100000, null), dir });
    } else if (r.do === "wait") {
      plan.push({ do: "wait", ticks: num(r.ticks, 0, WAIT_MAX, 30) });
    } else if (r.do === "wait_until") {
      if (r.what === "platform_near") plan.push({ do: "wait_until", what: "platform_near", dist: num(r.dist, 0, 200, 20) });
      else if (r.what === "x" && num(r.x, 0, 100000, null) != null) plan.push({ do: "wait_until", what: "x", x: num(r.x, 0, 100000, 0) });
      else if (r.what === "h" && num(r.h, -1000, 1000, null) != null) plan.push({ do: "wait_until", what: "h", h: num(r.h, -1000, 1000, 0) });
      else notes.push("wait_until の what が分からない: " + String(r.what).slice(0, 20));
    } else notes.push("知らない技: " + String(r.do).slice(0, 20));
  }
  if (raw.length > PLAN_MAX) notes.push(`作戦が長すぎるので ${PLAN_MAX} 行で切った`);
  return { plan, notes };
}

/** 作戦を動かす「操縦役」を作る。seed は、タイミングの小さなずれを決める。 */
export function createPilot(plan, seed) {
  return { plan, i: 0, ph: 0, t: 0, init: 0, n: 0, dir: 1, rng: (seed ^ 0x51ed270b) | 0 || 7, lx: -1, still: 0 };
}

function prnd(P) {
  let x = P.rng | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  P.rng = x | 0;
  return x >>> 0;
}

const bit = (d) => (d > 0 ? BTN.R : d < 0 ? BTN.L : 0);

function next(P) {
  P.i++;
  P.ph = 0;
  P.t = 0;
  P.init = 0;
}

function platformNear(s, distPx) {
  const p = s.p;
  const n = s.mph.length;
  for (let i = 0; i < n; i++) {
    if (i === p.on) continue;
    const r = moverRect(s, i);
    if (r.x + r.w <= p.x) continue; // もう後ろ
    const gap = r.x >= p.x + W ? r.x - (p.x + W) : 0;
    const dy = r.y - (p.y + H);
    if (gap <= distPx * U && dy <= 12 * U && dy >= -12 * U) return true;
  }
  return false;
}

/**
 * いまの tick に押すボタン（input のビット）を返す。step の前に、tick ごとに1回だけ呼ぶ。
 * P（操縦役）を書きかえる。state は読むだけ。
 */
export function pilotInput(P, s) {
  const p = s.p;
  const cx = (p.x + (W >> 1)) >> 4;
  // 待つ技でもないのに 2 秒動けなかったら（壁に当たったままなど）、その挑戦をあきらめる
  const cur = P.plan[P.i];
  if (cx !== P.lx || (cur && (cur.do === "wait" || cur.do === "wait_until"))) {
    P.lx = cx;
    P.still = 0;
  } else if (++P.still >= STUCK) return BTN.Q;
  for (let guard = 0; guard < 6; guard++) {
    const st = P.plan[P.i];
    if (!st) return BTN.R;
    if (!P.init) {
      P.init = 1;
      P.t = 0;
      P.ph = 0;
      if (st.do === "wait") P.n = st.ticks + (prnd(P) % 5) - 2;
      else if (st.do === "wait_until") {
        P.n = prnd(P) % 3;
        P.dir = st.what === "x" ? (cx < st.x ? 1 : -1) : 1;
      } else {
        const tgt = st.do === "walk" ? st.to : st.at;
        P.n = tgt == null ? 0 : tgt + (prnd(P) % 7) - 3; // 位置のずれ ±3 ドット
        // walk は左にももどる。jump・dash は、向き（dir）の先にある at まで進む。もう過ぎていたら、その場ですぐ行う
        P.dir = tgt == null ? 1 : st.do === "walk" ? (cx <= P.n ? 1 : -1) : st.dir < 0 ? -1 : 1;
      }
    }
    if (st.do === "walk") {
      if (P.dir > 0 ? cx >= P.n : cx <= P.n) {
        next(P);
        continue;
      }
      return bit(P.dir);
    }
    if (st.do === "jump") {
      const fwd = bit(st.dir == null ? 1 : st.dir);
      if (P.ph === 0) {
        if (st.at != null && !(P.dir > 0 ? cx >= P.n : cx <= P.n)) return bit(P.dir);
        if (!p.ground && p.coy === 0) return fwd; // 空中なら、着地を待つ
        P.ph = 1;
        P.t = 0;
      }
      const nx = P.plan[P.i + 1];
      if (nx && nx.do === "dash" && P.t >= 2) {
        // 次がダッシュなら、空中のままダッシュに進む
        if (nx.at != null ? cx >= nx.at : p.vy >= 0) {
          next(P);
          continue;
        }
      }
      P.t++;
      if (P.ph === 1) {
        if (P.t >= HOLD[st.power]) P.ph = 2;
        return BTN.J | fwd;
      }
      if (p.ground && P.t > HOLD[st.power] + 1) {
        next(P);
        continue;
      }
      return fwd;
    }
    if (st.do === "dash") {
      const fwd = bit(st.dir == null ? 1 : st.dir);
      if (P.ph === 0) {
        const prev = P.plan[P.i - 1];
        const air = prev && prev.do === "jump" && !p.ground;
        if (st.at != null && !air && !(P.dir > 0 ? cx >= P.n : cx <= P.n)) return bit(P.dir);
        P.ph = 1;
        P.t = 0;
        return BTN.D | fwd;
      }
      P.t++;
      if (p.dashT === 0 && p.ground && P.t > 1) {
        next(P);
        continue;
      }
      return fwd;
    }
    if (st.do === "wait") {
      if (P.t++ >= P.n) {
        next(P);
        continue;
      }
      return 0;
    }
    if (st.do === "wait_until") {
      let ok = P.t >= WAIT_MAX;
      if (!ok) {
        if (st.what === "platform_near") ok = platformNear(s, st.dist);
        else if (st.what === "x") ok = P.dir > 0 ? cx >= st.x : cx <= st.x;
        else ok = s.stage.base - ((p.y + H) >> 4) >= st.h;
      }
      P.t++;
      if (ok) {
        if (P.n-- > 0) return 0; // 気づいてから動くまでの、小さな遅れ
        next(P);
        continue;
      }
      return 0;
    }
    next(P);
  }
  return BTN.R;
}

/**
 * 作戦で1回走らせる。返り値: { state, inputs, ticks, events }
 * inputs は [tick, input, …]（変わった所だけ）。この inputs と seed を replay に渡せば、同じ走りになる。
 */
export function runPlan(stage, seed, plan, onTick, opt) {
  const P = createPilot(plan, seed);
  return simulate(stage, seed, (s) => pilotInput(P, s), { onTick, armed: opt && opt.armed });
}

/** ジャンプの飛距離などを、実際に走らせて測る（説明書に載せる数字）。 */
export function measure() {
  const flat = { id: "_flat", name: "", w: 4000, h: 320, base: 256, start: { x: 40 }, goal: 3900, limit: 600, ground: [{ x: 0, w: 4000, top: 256 }] };
  const one = (plan) => {
    let top = 0;
    const r = runPlan(flat, 1, plan, (s) => {
      const hgt = 256 - ((s.p.y + H) >> 4);
      if (hgt > top) top = hgt;
    });
    const j = r.events.find((e) => e.e === "jump");
    const l = r.events.find((e) => e.e === "land" && e.t > j.t);
    return { dist: l.x - j.x, height: top, ticks: l.t - j.t };
  };
  const jump = [1, 2, 3].map((power) => ({ power, ...one([{ do: "jump", at: 400, power, dir: 1 }, { do: "wait", ticks: 600 }]) }));
  const jd = one([{ do: "jump", at: 400, power: 3, dir: 1 }, { do: "dash", at: null, dir: 1 }, { do: "wait", ticks: 600 }]);
  // 止まった所から跳ぶと、助走がない分だけ短い
  const stand = [1, 2, 3].map((power) => one([{ do: "walk", to: 400 }, { do: "wait", ticks: 30 }, { do: "jump", at: null, power, dir: 1 }, { do: "wait", ticks: 600 }]).dist);
  return { walk: 3, jump, stand, jump3_dash: { dist: jd.dist, height: jd.height } };
}
