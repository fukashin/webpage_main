// 作業場のたくわえ（コイン・道具のレベル・注文・納品の数）。外のライブラリなし・DOM なし。
// サーバーは data/save.json に、1人用（サーバーなし）はブラウザの localStorage に、同じ形で残す。
// 作業の種類（task）ごとに分けてある。道具の強化の中身（何を・いくらで）は、task の stats が決める。
//
// 流れ: 注文（「りんごを 4 個」）が出る → 1個むくごとにコイン → 数がそろうと納品（おまけのコイン）→ コインで道具を強くする → 次の注文
// 途中から: 自動の機械（放っておいても、時間ごとに1個むく）・お店の看板（コインがふえる）。最後に、最終目標の品（金のピーラー）。
// 目標（task.goals）は、上から順に1つずつ画面に出す。

export const blankSave = () => ({ v: 2, tasks: {} });

const SHELF_MAX = 8;
/** 納品のおまけ（1個あたり） */
export const BONUS_PER = 3;

/** その日の日付（PC の時計。YYYY-MM-DD）。 */
export function dayOf(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function taskSave(save, task) {
  if (!save.tasks) save.tasks = {};
  const t = save.tasks[task.id] || (save.tasks[task.id] = {});
  t.coins ??= 0;
  t.level ??= {};
  for (const [k, s] of Object.entries(task.stats)) t.level[k] ??= s.start ?? 1;
  t.machineAcc ??= 0; // 自動の機械: 次の1個までに、たまった秒
  t.machineMade ??= 0; // 自動の機械がむいた数
  t.goalsDone ??= []; // かなえた目標の id
  t.orderNo ??= 0;
  t.order ??= null; // いまの注文 {no, kind, name, need, have, coins, stars}
  t.total ??= 0; // これまでにむいた数
  t.delivered ??= 0; // 納品した回数
  t.days ??= {}; // 日付 → {count}
  t.shelf ??= []; // 最近の納品（壁に並べる）
  return t;
}

/** 注文の数: 3 個から始まって、2 件ごとに 1 個ふえる（10 個まで）。 */
export const orderNeed = (no) => 3 + Math.min(7, Math.floor((no - 1) / 2));

/** 注文が無ければ、次の注文を出す。seed は整数。返り値は、新しく出したかどうか。 */
export function ensureOrder(t, task, seed) {
  if (t.order) return false;
  const no = ++t.orderNo;
  const kind = task.pickKind(seed, t.lastKind);
  t.lastKind = kind;
  t.order = { no, kind, name: task.kindName(kind), need: orderNeed(no), have: 0, coins: 0, stars: 0 };
  return true;
}

/**
 * 1個むき終わった結果 res = {coin, star, …} を足す。数がそろったら納品する。
 * 返り値: {delivered: 納品したら {no, kind, name, n, coins（むいた分）, bonus（おまけ）, star（きれいさの平均）}、まだなら null}
 */
export function addFruit(t, res, day = dayOf()) {
  t.total++;
  t.coins += res.coin;
  const d = t.days[day] || (t.days[day] = { count: 0 });
  d.count++;
  const keys = Object.keys(t.days).sort();
  while (keys.length > 60) delete t.days[keys.shift()];
  const o = t.order;
  if (!o) return { delivered: null };
  o.have++;
  o.coins += res.coin;
  o.stars += res.star;
  if (o.have < o.need) return { delivered: null };
  const bonus = o.need * BONUS_PER;
  t.coins += bonus;
  t.delivered++;
  const delivered = { no: o.no, kind: o.kind, name: o.name, n: o.need, coins: o.coins, bonus, star: Math.round((o.stars / o.need) * 10) / 10, day };
  t.shelf.push(delivered);
  if (t.shelf.length > SHELF_MAX) t.shelf.splice(0, t.shelf.length - SHELF_MAX);
  t.order = null;
  return { delivered };
}

/** 強化の値段（いまのレベルから、次のレベルへ）。もう上がらなければ null。 */
export function priceOf(t, task, stat) {
  const s = task.stats[stat];
  if (!s) return null;
  const lv = t.level[stat];
  if (lv >= s.max) return null;
  return Math.round(s.base * Math.pow(s.grow ?? 1.55, lv - (s.start ?? 1)));
}
/** 強化を買う。買えたら true。 */
export function buy(t, task, stat) {
  const p = priceOf(t, task, stat);
  if (p == null || t.coins < p) return false;
  t.coins -= p;
  t.level[stat]++;
  return true;
}
/** いま買える物のうち、いちばん安い物（無ければ null）。 */
export function cheapest(t, task) {
  let best = null, bp = Infinity;
  for (const k of Object.keys(task.stats)) {
    const p = priceOf(t, task, k);
    if (p != null && p <= t.coins && p < bp) {
      bp = p;
      best = k;
    }
  }
  return best;
}

/**
 * 自動の機械を sec 秒ぶん動かす。むけた実の並び [{kind, coin, toOrder}] を返す。
 * 機械がむいた実は、注文の数に入る。ただし、注文の最後の1個は、台の上でむく（機械は、そこで止めずに「ばら売り」にする。コインは少なめ）。
 */
export function machineStep(t, task, sec, day = dayOf()) {
  const lv = t.level[task.machineStat] || 0;
  if (!lv || !(sec > 0)) return [];
  const iv = task.machineInterval(lv);
  t.machineAcc += Math.min(sec, 120); // 長く止まっていた分は、たくさんは出さない
  const out = [];
  while (t.machineAcc >= iv && out.length < 40) {
    t.machineAcc -= iv;
    const o = t.order;
    const kind = o ? o.kind : t.lastKind;
    if (!kind) break;
    const full = task.machineCoin(kind, t.level);
    const toOrder = !!o && o.have < o.need - 1;
    const coin = toOrder ? full : Math.max(1, Math.round(full * LOOSE));
    t.coins += coin;
    t.total++;
    t.machineMade++;
    const d = t.days[day] || (t.days[day] = { count: 0 });
    d.count++;
    if (toOrder) {
      o.have++;
      o.coins += coin;
      o.stars += 2; // 機械のきれいさは、いつも 星2つ
    }
    out.push({ kind, coin, toOrder });
  }
  if (t.machineAcc > iv) t.machineAcc = iv;
  return out;
}
/** ばら売りのコイン（注文に入らなかった分）は、何倍か */
export const LOOSE = 0.6;

/**
 * 目標の様子。かなえた目標を t.goalsDone に足して、新しくかなえた物の並びを返す（画面と AI に知らせる）。
 * 目標は上から順に見るが、先の物を先にかなえてもよい。
 */
export function checkGoals(t, task) {
  const fresh = [];
  for (const g of task.goals) if (!t.goalsDone.includes(g.id) && g.test(t)) {
    t.goalsDone.push(g.id);
    fresh.push({ id: g.id, name: g.name, final: !!g.final });
  }
  return fresh;
}
function goalView(t, task) {
  const done = task.goals.filter((g) => t.goalsDone.includes(g.id)).length;
  const next = task.goals.find((g) => !t.goalsDone.includes(g.id));
  const final = task.goals.find((g) => g.final);
  const prog = next && next.prog ? next.prog(t, task) : null;
  return { done, of: task.goals.length, next: next ? { id: next.id, name: next.name, final: !!next.final, ...(prog ? { now: prog[0], need: prog[1] } : {}) } : null, master: !!final && t.goalsDone.includes(final.id) };
}

/** 画面と AI に見せる形。 */
export function publicSave(t, task, day = dayOf()) {
  const prices = {};
  for (const k of Object.keys(task.stats)) prices[k] = priceOf(t, task, k);
  const mlv = t.level[task.machineStat] || 0;
  return {
    coins: t.coins, level: { ...t.level }, prices, order: t.order ? { ...t.order } : null, total: t.total, delivered: t.delivered, today: t.days[day]?.count || 0, shelf: t.shelf,
    machine: mlv ? { lv: mlv, every: task.machineInterval(mlv), acc: Math.round(t.machineAcc * 10) / 10, made: t.machineMade } : null,
    goal: goalView(t, task),
  };
}
