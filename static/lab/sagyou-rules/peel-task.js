// 作業「皮むき」を、部屋（サーバー・1人用のブラウザ）から使うための1枚。外のライブラリなし・DOM なし。
// 部屋の側は、作業の中身（実の形・ピーラーの強さ）を知らない。ここに並んだ関数だけを呼ぶ。
// 作業の種類を足すとき（薪割りなど）は、これと同じ名前の関数を持つ物を、もう1枚書く（README の「作業を足すには」）。

import { KINDS, KIND_IDS, TPS, GOLD_X, LV_MAX, HAND, makeItem, peelerOf, replay, hashState, summarize, autoPeel, bladeWidth, sharpness, finishAt, rnd } from "./peel.js";

const TICK_MAX = TPS * 600; // 1つの実は、長くても 10 分
const PATTERNS = { tate: "たてにこする", uzu: "うずまき" };
const PITCHES = { close: "つめる", normal: "ふつう", wide: "あける" };
const STARS = ["", "星1つ", "星2つ", "星3つ"];
const pct = (x) => Math.round(x * 100);

export const peelTask = {
  id: "peel",
  name: "皮むき",
  toolName: "ピーラー",
  scenes: ["order", "shop"],

  // ---- 道具（ピーラー）の強化 ----
  /** 強化できる物。base = レベル 1 → 2 の値段（そのあとは 1.55 倍ずつ）。word = そのレベルの強さを言葉で */
  stats: {
    width: { name: "刃の幅", base: 30, max: LV_MAX, word: (lv) => `${bladeWidth(lv)}センチ`, about: "広いほど、ひとこすりで広くむける" },
    sharp: { name: "切れ味", base: 40, max: 6, word: (lv) => `ひとこすりで皮の ${pct(sharpness(lv))}%`, about: "よいほど、こする回数がへる" },
    finish: { name: "しあげ", base: 25, max: LV_MAX, word: (lv) => `残り ${pct(finishAt(lv))}% でむき終わり`, about: "上げるほど、細かい残りを気にしなくてよい" },
  },
  tool: (level, item) => peelerOf(level, item),

  // ---- 注文と実 ----
  kindName: (kind) => KINDS[kind].name,
  /** 次の注文の種類。前と同じ種類は続けない。 */
  pickKind(seed, prev) {
    const o = { rng: (seed >>> 0) || 1 };
    rnd(o);
    const ids = KIND_IDS.filter((k) => k !== prev);
    return ids[Math.floor(rnd(o) * ids.length)];
  },
  /** 注文の中の、次の実。25 個に1個くらい、金の実（コイン 5 倍）。 */
  pickItem(seed, order) {
    const o = { rng: ((seed ^ 0x5bd1e995) >>> 0) || 1 };
    rnd(o);
    return { kind: order.kind, seed: seed >>> 0, gold: rnd(o) < 0.04 };
  },
  makeItem,
  label: (item) => `${item.gold ? "金の" : ""}${item.name}`,
  /** 場面の名前（同じ種類の注文には、同じ名前。AI 側が、種類ごとにコツを覚えるのに使う）。 */
  sceneKey: (order) => `皮むき: ${order.name}`,
  orderText: (order) => `注文 ${order.no}件目: ${order.name}を ${order.need} 個むいて納品する`,

  // ---- 作戦（AI が、注文ごとに1回返す物） ----
  /** 返事の act を確かめる。決まりに合えば {pattern, pitch}、合わなければ null。書いていない項目は、ふつうの値。 */
  checkPlan(act) {
    if (!act || typeof act !== "object" || Array.isArray(act)) return null;
    const p = { pattern: "uzu", pitch: "normal" };
    if (act.pattern != null) {
      if (!Object.hasOwn(PATTERNS, act.pattern)) return null;
      p.pattern = act.pattern;
    }
    if (act.pitch != null) {
      if (!Object.hasOwn(PITCHES, act.pitch)) return null;
      p.pitch = act.pitch;
    }
    return p;
  },
  /** ゲームの代わりの作戦（締め切りに間に合わない・返事が決まりに合わないとき）。 */
  fallbackPlan: () => ({ pattern: "uzu", pitch: "normal" }),
  planWords: (p) => `${PATTERNS[p.pattern]}・間は${PITCHES[p.pitch]}`,

  /** AI の番（場面 order）に渡す状況。 */
  askState(order, pub, { last, lastSame } = {}) {
    const K = KINDS[order.kind];
    const tall = K.pts[0][1] - K.pts[K.pts.length - 1][1] > 9;
    return {
      order: { no: order.no, item: order.name, need: order.need },
      shape: tall ? "たてに長い" : "丸い",
      skin: K.hard >= 1.15 ? "かたい" : K.hard <= 0.95 ? "やわらかい" : "ふつう",
      coins: pub.coins,
      tool: { width: pub.level.width, sharp: pub.level.sharp, finish: pub.level.finish },
      ...(last ? { last } : {}),
      ...(lastSame ? { last_same: lastSame } : {}),
      total: pub.total,
      delivered: pub.delivered,
    };
  },

  // ---- AI のむき方（サーバーが先に計算して、画面は同じ入力で再生する） ----
  begin(item, plan, tool) {
    const { st, inputs } = autoPeel(item, tool, plan);
    return { item, plan, st, inputs, ticks: st.tick };
  },

  // ---- 人のむき方（ブラウザから届いた記録を、走らせ直して確かめる） ----
  verify(item, tool, m) {
    if (!m || !Array.isArray(m.inputs) || m.inputs.length > 80000 || m.inputs.length % 2) return null;
    if (m.inputs.some((v) => !Number.isInteger(v) || v < 0 || v > 0xfffff)) return null;
    const ticks = m.ticks | 0;
    if (ticks < 1 || ticks > TICK_MAX) return null;
    const st = replay(item, tool, m.inputs, ticks);
    if (!st.done || hashState(st) !== m.hash) return null;
    return st;
  },

  // ---- 結果 ----
  /** 1個むき終わった結果。by = 'ai' か 'human'。 */
  result(st, item, { by, name = "", plan } = {}) {
    return { task: "peel", kind: item.kind, name: item.name, gold: item.gold, seed: item.seed, by, who: name, ...summarize(st, item), ...(plan ? { plan } : {}) };
  },
  /** 1個ぶんの文（画面の知らせ）。 */
  fruitText: (res) => `${res.gold ? "金の" : ""}${res.name}をむいた。きれいさ ${STARS[res.star]}、${res.coin} コイン`,
  /** 金の実が出たときの知らせ（AI へ）。 */
  goldText: (item) => `金の${item.name}が出た！ むくと、コインが ${GOLD_X} 倍`,
  /** 納品の文（AI への知らせと、画面の両方に使う）。そのまま声に出せる文で、数字は画面に出ている物だけ。 */
  deliverText(dv, coins, who = "") {
    return `${who ? who + "が、" : ""}注文 ${dv.no}件目を納品した！ ${dv.name} ${dv.n} 個、きれいさは ${STARS[Math.round(dv.star)]}。${dv.coins + dv.bonus} コインもらって、手持ちは ${coins} コイン`;
  },
  /** 納品の、くわしい中身（考える材料。声には出さない）。fruits = その注文で自分がむいた分の結果の並び */
  deliverWhy(dv, plan, fruits) {
    const parts = [];
    if (plan) parts.push(`作戦: ${peelTask.planWords(plan)}`);
    if (fruits.length) {
      const avg = (f) => fruits.reduce((a, r) => a + r[f], 0) / fruits.length;
      parts.push(`1個あたり 平均 ${avg("sec").toFixed(1)} 秒`, `こすった長さは、むだのない長さの ${avg("ratio").toFixed(2)} 倍（1.45 倍までが星3つ、2.1 倍までが星2つ）`, `皮の無い所をこすった割合 ${Math.round(avg("waste"))}%`);
    }
    parts.push(`むいた分 ${dv.coins} コイン ＋ 納品のおまけ ${dv.bonus} コイン`);
    return parts.join("。");
  },
  /** 納品の勝ち負け: きれいさの平均が 星2.5 以上 = win / 星1.7 より下 = lose / その間 = draw */
  deliverMe: (dv) => (dv.star >= 2.5 ? "win" : dv.star < 1.7 ? "lose" : "draw"),
  /** 次の番に渡す「前の注文の結果」（短く）。 */
  lastOf(dv, plan, fruits) {
    const avg = fruits.length ? Math.round((fruits.reduce((a, r) => a + r.sec, 0) / fruits.length) * 10) / 10 : null;
    return { item: dv.name, n: dv.n, ...(plan ? { plan } : {}), star: dv.star, coins: dv.coins + dv.bonus, ...(avg != null ? { sec_each: avg } : {}) };
  },

  // ---- 強化の番（場面 shop） ----
  shopState(pub) {
    const items = {};
    for (const [k, s] of Object.entries(peelTask.stats)) {
      const lv = pub.level[k], price = pub.prices[k];
      items[k] = price == null ? { name: s.name, lv, now: s.word(lv), max: true } : { name: s.name, lv, now: s.word(lv), next: s.word(lv + 1), price, can: pub.coins >= price };
    }
    return { coins: pub.coins, items };
  },
  /** 返事の act を確かめる。{buy: 'width' か 'sharp' か 'finish' か 'none'}。合わなければ null。 */
  checkBuy(act) {
    if (!act || typeof act !== "object" || typeof act.buy !== "string") return null;
    return act.buy === "none" || Object.hasOwn(peelTask.stats, act.buy) ? act.buy : null;
  },
  boughtText: (stat, lv, coins) => `${peelTask.toolName}の${peelTask.stats[stat].name}を レベル${lv} にした（${peelTask.stats[stat].word(lv)}）。手持ちは ${coins} コイン`,

  // ---- 説明書（manual）の、この作業の分 ----
  manual({ planMs = 20000, shopMs = 15000 } = {}) {
    const st = peelTask.stats;
    return {
      rules: [
        "皮むき: 注文（「りんごを 4 個」のような物）が出る。実が1つずつ台に出るので、ピーラーでこすって皮をむく。皮がほとんど無くなると、その実はむき終わりで、鉢に入り、次の実が出る。数がそろうと納品で、コインをもらえる。終わりはない。次の注文が出る。",
        "コイン: 1個むくごとに、実の種類と大きさに応じたコインをもらう（きれいさ 星2つで 1.2 倍、星3つで 1.5 倍。金の実は 5 倍）。納品すると、おまけ（1個あたり 3 コイン）が付く。",
        "きれいさ（星 1〜3）は、むだなくこすれたかで決まる。同じ所を何度もこすったり、もう皮の無い所をこすったりすると、星がへる。",
        `コインで、ピーラーを強くできる。${st.width.name} = ${st.width.about}（レベル 1 は ${st.width.word(1)}、1 上げるごとに 0.3 センチ広がる）。${st.sharp.name} = ${st.sharp.about}（レベル 1 は ${st.sharp.word(1)}。レベル 6 で、ひとこすりで全部むける）。${st.finish.name} = ${st.finish.about}（レベル 1 は ${st.finish.word(1)}）。値段は、上げるたびに 1.55 倍になる。強くするほど、1個が早くむけて、同じ時間でたくさん納品できる。`,
        "あなたはピーラーを直接動かさない。注文が出たら番（場面 order）が来るので、その注文のむき方（こする形と、間のあけ方）と、始める前の一言を1回で返す。細かい手の動きはゲームがやる。その注文の実は、ぜんぶそのむき方でむく。",
        "むき方の向き・不向き: tate（たてにこする）は手が速いが、上下のはしで同じ所を何度も通るので、丸い実ではむだが多い。たてに長い実には向く。uzu（うずまき）は実を回しながらなので手はゆっくりだが、むだが少ない。間を wide（あける）にすると、こする回数はへるが、むき残しが出て、あとで拾う手間がかかる（しあげのレベルが高いと、気にならなくなる）。close（つめる）は、むき残しは出ないが、重なりが多い。",
        "納品のあと、コインが足りていれば、強化の番（場面 shop）が来る。何を強くするか、買わずにためるかを選ぶ。",
        "1つの注文で、番は 1〜2 回（むき方 1 回と、納品のあとの強化）。むいている間は、番ではないので、おしゃべりしていてよい。",
        "声に出してよい数字は、画面に出ている物だけ: 注文の何件目・個数・コイン・きれいさの星・ピーラーのレベル・刃の幅（センチ）・皮の残り（パーセント）。event の why と、state の中の細かい値（秒・倍）は、考える材料で、声には出さない。",
        "event の feel: surprise = 金の実が出た（すぐ反応してほしい）/ good = きれいにむけた。ほかの知らせには feel を付けない。talk_ms の付いた知らせ（注文の半分までむいた・ピーラーを強くした）は、一言しゃべる時間がある、という印。返事は要らない。",
      ],
      scenes: {
        order: {
          desc: "注文が出た。あなたの番。この注文のむき方を1つ返す。返したら、ゲームがそのとおりに、実を1つずつむいていく。",
          act: {
            pattern: "こする形。tate = たてにこする（手が速い。はしでむだが出る）/ uzu = うずまき（手はゆっくり。むだが少ない）。省くと uzu",
            pitch: "こする間のあけ方。close = つめる / normal = ふつう / wide = あける。省くと normal",
            例: '{"pattern":"uzu","pitch":"normal"}',
          },
          state: "order いまの注文（no 何件目, item 実の種類, need 個数）/ shape 実の形（丸い・たてに長い）/ skin 皮のかたさ（やわらかい・ふつう・かたい。かたいほど何度もこする）/ coins 手持ちのコイン / tool ピーラーのレベル（width 刃の幅, sharp 切れ味, finish しあげ）/ last 前の注文の結果（item, n, plan, star きれいさの平均, coins もらったコイン, sec_each 1個あたりの秒）/ last_same 同じ種類の注文を前にやったときの結果 / total これまでにむいた数 / delivered 納品した回数",
          events: "start 注文が出た / progress 途中の知らせ（金の実が出た = feel surprise・きれいにむけた = feel good・注文の半分までむいた = talk_ms つき）/ result 納品した（me: win = きれいさの平均が星2.5 以上・lose = 星1.7 より下・draw = その間。me の無い result は、人が納品した知らせ）。result の why は、くわしい中身（声には出さない）",
          deadline_ms: planMs,
          fallback: "ゲームが代わりの作戦でむく（うずまき・間はふつう）",
          samples: [
            { pattern: "uzu", pitch: "normal" },
            { pattern: "tate", pitch: "normal" },
            { pattern: "uzu", pitch: "close" },
            { pattern: "tate", pitch: "wide" },
            { pattern: "uzu", pitch: "wide" },
            { pattern: "tate", pitch: "close" },
          ],
        },
        shop: {
          desc: "納品して、コインがたまった。ピーラーの何を強くするかを1つ選ぶ（買わずに、ためてもよい）。",
          act: { buy: "width = 刃の幅 / sharp = 切れ味 / finish = しあげ / none = 買わずにためる。コインが足りない物・もう上がらない物を選んだときは、買わない" },
          state: "coins 手持ちのコイン / items 強化できる物（width・sharp・finish ごとに、name 名前, lv いまのレベル, now いまの強さ, next 次のレベルの強さ, price 値段, can 買えるか。max = もう上がらない）",
          events: "買うと、progress の知らせが届く（talk_ms つき）",
          deadline_ms: shopMs,
          fallback: "いま買える物のうち、いちばん安い物を買う",
          samples: [{ buy: "width" }, { buy: "sharp" }, { buy: "finish" }, { buy: "none" }],
        },
      },
    };
  },
};

export { TPS, HAND, PATTERNS, PITCHES, STARS };
