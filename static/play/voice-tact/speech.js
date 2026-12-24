// 聞こえた文を読む（AI を通さない、決まった言い方の読み取り）。「弓、C4」「槍で E5 を攻撃」「大将さがって」など
import { at, COLS, inside, cellName, KINDS, towerAt } from "./rules.js?v=0b9411da";

const K2H = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
// 「〇 の 数字」の〇は、かならず A〜K。ふつうの言葉に化けた字を、もとの字にもどす（K → 軽・系・剣、I → 愛、G → ジーノ。遊んだ記録から）
const NUM = "1[01]|[1-9]|[一二三四五六七八九十]|いち|さん|よん|ろく|なな|はち|きゅう|じゅう";
const SOUND = { a: "英|栄|映|永|営|えー", b: "美|微|備|尾|びー|び", c: "市|氏|紙|詩|死|師|誌|史|志|視|しー|し", d: "出|弟|邸|低|停|程|定|でぃ|でー", e: "胃|井|位|意|医|良い|言い|いい|い", f: "笛|府|えふ", g: "銀|寺|字|時|爺|児|じー|じ|げ", h: "英知|叡智|えっち|えいち", i: "愛|藍|相|合|会|間|あい", j: "じぇい|じぇー|じぇ", k: "軽|系|景|計|毛|形|敬|京|慶|兄|契|型|圭|恵|経|県|圏|刑|けい|けー|け" };
const AFTER = "兵槍弓盾縦楯将砲士衛員なてみりうい"; // 駒の言い方の終わりの字（「騎兵軽の二」）
const NOTNUM = "(?![0-9人つ個回歩番])", LETTERS = Object.entries(SOUND).map(([k, v]) => [new RegExp(`(^|\\s|[${AFTER}])(?:${v})\\s*の\\s*(?=(?:${NUM}|[にご](?![ぁ-んァ-ヶ一-龠]))${NOTNUM})`, "g"), `$1 ${k} の `]);
const HEARD = [[/(右|左|前|後ろ)\s*を\s*(抜け|むけ|剥け)(?!る|て|た)/g, "$1を向け"], [/([a-k])\s*q(?![a-z])/g, "$1 の 9"], [/一\s*の\s*(?=[0-9一二三四五六七八九十])/g, "e の "], [/([a-k])\s*の\s*よ(?=\s*$)/g, "$1 の 4"], [/([兵槍弓盾縦将砲士衛員])\s*いい\s*の\s*よ(?=\s*$)/g, "$1 e の 4"], [/(^|\s|[兵槍弓盾縦将砲士衛員])ぐら(?=\s|$|[をにへ])/g, "$1やぐら"], [/(?:椎野|進野|しいの)\s*(?=[0-9一二三四五六七八九十]|さん|よん|ろく|なな|はち)/g, "c の "], [/(兵|槍|弓|盾|縦|将|砲|士|衛|員)\s*剣\s*の\s*(?=[0-9一二三四五六七八九十])/g, "$1 k の "], [/(^|\s|[兵槍弓盾縦将砲士衛員])(じ|び|し|い|え|でぃ|け|じぇ)ーの\s*(?=[0-9一二三四五六七八九十]|いち|さん|よん|ろく|なな|はち|きゅう|じゅう)/g, (_, p, s) => `${p} ${{ じ: "g", び: "b", し: "c", い: "e", え: "a", でぃ: "d", け: "k", じぇ: "j" }[s]} の `],
  [/([a-k])\s*の\s*(後|語|碁|御|荷|煮|似|蜂|鉢|急|球|級|旧|位置|銃|獣)(?=$|\s)/g, (_, c, w) => `${c} の ${/[後語碁御]/.test(w) ? 5 : /[荷煮似]/.test(w) ? 2 : /[蜂鉢]/.test(w) ? 8 : w === "位置" ? 1 : /[銃獣]/.test(w) ? 10 : 9}`]];
/** マスのすぐ前にあるときだけ、駒と読む言葉（ふつうの文にも出てくるので、いつもは読まない） */
const BEFORE = [[/(?:a\s*章|(?<![ぁ-ん])しょう)(?=\s*[a-k]\s*の\s*[0-9一二三四五六七八九十])/g, "大将"], [/(^|\s)けん(?=\s*[a-k]\s*の\s*[0-9一二三四五六七八九十])/g, "$1剣士"], [/(聞け|きけ|きへ|消え|紀元|機嫌|期限|危険|きげん|きき|危機|(?<![ぁ-ん])げ)(?=\s*[a-k]\s*の\s*[0-9一二三四五六七八九十])/g, "騎兵"], [/だっ\s*て(?=\s*[a-k]\s*の\s*[0-9一二三四五六七八九十])/g, "盾"], [/消え(?=\s*(?:鉄砲|て ぽ|て\s*$))/g, "騎兵"]];
const letters = (t) => { for (const [re, to] of [...HEARD, ...LETTERS, ...BEFORE]) t = t.replace(re, to); return t; };
export const norm = (t) => letters( K2H(String(t).normalize("NFKC").toLowerCase()).replace(/[、。,.!?！？「」『』…・〜~]/g, " ").replace(/\s+/g, " ").trim())
  // 「い」で終わる駒のあとの E は、音がつながって消える・「へ」になる（騎兵 の 4 = E4、騎兵 へ の 11 = E11）。G は「銀」になる（遊んだ記録から。2026-12-24）
  .replace(/([a-k])\s*の\s*(?:q|きゅー)(?![a-z])/g, "$1 の 9") // 「F の Q」= F9（無料のモデルでよく出る）
  .replace(/(兵|へい|弓|ゆみ|槍|やり|剣士|けんし)\s*(?:へ\s*)?の\s*(?=[0-9一二三四五六七八九十]|いち|に(?![ぁ-んァ-ヶ一-龠])|さん|よん|ご(?![ぁ-んァ-ヶ一-龠])|ろく|なな|はち|きゅう|じゅう)/g, "$1 e の ").replace(/銀\s*(?=[0-9])/g, "g の ").replace(/\s+/g, " ").trim().replace(/対 将/g, "大将").replace(/全軍|ぜんぐん/g, "全員");
/** 合言葉どうしを比べるときの形（空白・小さい字の差を消す） */
export const key = (t) => norm(t).replace(/[\sー]/g, "");

// 聞きまちがいの辞書: 音声認識が出しがちな字も、同じ駒・同じマスとして読む（遊んで集めた物を、ここに足していく）
const PIECES = { tate: "盾|たて|縦|楯|立て|建て|しーるど|たで", yari: "槍|やり(?!直|なお|た|方|かた|と)|鑓|遣り|やーり", yumi: "弓|ゆみ|由美|有美|優美|友美|裕美|祐美|弓矢|ゆーみ", sho: "大将|たいしょう|たいしょ|対処|大正|大賞|大勝|大笑|対象|対称|隊長|たいちょう|体調|将軍|王様|おうさま|王|きんぐ|将(?!棋)|(?<![まさでしろよきちに])しょう(?!ぶ|が|ひ|じ)",
  hohei: "歩兵|ほへい|ほへ(?!い)|保兵|歩平|砲兵|ほうへい|ほへー", kihei: "騎兵|喜兵衛|喜兵|鬼兵|機兵|喜平|疲弊|鬼平|機銃|ひげ|髭|きへい|きへー|奇兵|紀平|騎馬|きば|馬(?!鹿)|うま(?![いくかれ])", kenshi: "剣士|けんし|検視|警視|犬歯|剣志|県史|(?<!真)剣|武士|ぶし|侍|さむらい", taiho: "支援砲撃|大砲|たいほう|たいほ(?!う)|大法|大方|逮捕|砲撃|ほうげき", teppo: "鉄砲|てっぽう|てっぽー|鉄棒|てつぼう|店舗|てんぽ|てぽ|てっぽ|て ぽ|(?<!機)銃" }; // 盤の上は「大将」。「将」「しょう」「王様」でもよい
const LET = { a: "a|えー|えい|ええ", b: "b|びー|びい|v|ぶい|p|ぴー", c: "c|しー|しい", d: "d|でぃー|でぃ|でー|でい|t|てぃー", e: "e|いー|いい", f: "f|えふ", g: "g|じー|じい|z|ぜっと", h: "h|えいちー|えいち|えっち", i: "i|あい|愛", j: "j|じぇー|じぇい", k: "k|けー|けい" };
const DIG = { 1: "1|一|いち|わん", 2: "2|二|つー", 3: "3|三|さん|すりー", 4: "4|四|よん|ふぉー", 5: "5|五|ふぁいぶ", 6: "6|六|ろく|しっくす", 7: "7|七|なな|しち|せぶん", 8: "8|八|はち|えいと", 9: "9|九|きゅう|ないん", 10: "10|十|じゅう|てん", 11: "11|十一|じゅういち" };
const alt = (o) => Object.values(o).join("|").split("|").sort((a, b) => b.length - a.length).join("|"); // 長い言い方から先に当てる（「十一」を「十」と読まない）
// 「に」「ご」はひらがなの文に混ざりやすいので、すぐ後ろに字が続かないときだけ 2・5 と読む（「しーに」は C2、「しーに移動」は読まない）
const CELL = new RegExp(`(?<![a-z])(${alt(LET)})[\\s\\-の]*(${alt(DIG)}|(?:に|ご)(?![ぁ-んァ-ヶ一-龠]))(?![0-9])`, "g");
const PAIR = /(?<![0-9a-z])(1[01]|[1-9])\s*の\s*(1[01]|[1-9])(?![0-9])/g;
const BASE = /基地|きち|陣地|じんち|本陣|ほんじん|拠点|きょてん|陣(?=\s*[にへを])/;
const find = (o, s) => Object.keys(o).find((k) => new RegExp(`^(${o[k]})$`).test(s));
const ENEMY = /(敵|てき|相手|あいて|赤)の?\s*$/;
const ATTACK = /撃|うて|打て|射|攻撃|こうげき|攻め|せめ|狙|ねら|突|つけ|斬|叩|たたけ|やっつけ|倒|たおせ|かかれ|追|おえ|おって/;
const HOLD = /待て|まて|待機|たいき|止ま|とま|すてい|動くな|うごくな|じっと/;
const BACK = /下が|さが|戻|もど|逃げ|にげ|退/;
const FLANK = /回り込|回りこ|まわりこ|回れ|まわれ|回って|まわって|横から|よこから|横を|よこを|側面|裏(を|から|へ|に)|うら(を|から)|(後ろ|うしろ)(から|を(?!向|む)|をと)/;
const GUARD = /守|まもれ|まもって|護衛|ごえい|かばえ|かばって/;
const GATHER = /集ま|あつま|集合|しゅうごう|合流|ごうりゅう/;
const FACE = /(向け(?!て)|向い|向く|向き|むけ(?!て)|むい|むき|見て|みて|見ろ|みろ)/;
const WAY = { right: /右|みぎ/, left: /左|ひだり/, back: /後ろ|うしろ|後方/, front: /前|まえ|正面/ };
/** 「一歩前へ」「2 マス右へ」「前進」: いまの所から動く。返り値: { dir, n } */
const N = { 1: "1|一|ひと", 2: "2|二|ふた", 3: "3|三|さん" };
const stepOf = (s) => { const m = s.match(/(1|2|3|一|二|三|ひと|ふた|さん)(?:歩|ほ|ます)(?!兵|へい)/), n = m ? +find(N, m[1]) : 0; if (/前進|ぜんしん/.test(s)) return { dir: "front", n: n || 2 }; if (!n && !/(前|まえ|右|みぎ|左|ひだり)(に|へ)?(出|で(?!き)|進|すす|動|うご|寄|よれ|よって|ずれ|つめ|詰め)|(前|まえ|右|みぎ|左|ひだり)へ?$/.test(s)) return null; const dir = BACK.test(s) ? "back" : Object.keys(WAY).find((k) => WAY[k].test(s)) ?? (/進|すす|出/.test(s) ? "front" : null); return dir && { dir, n: n || (dir === "back" ? 2 : 1) }; };
const GIANT = /巨大化|きょだいか|巨人化|きょじんか|巨人|きょじん|でかくな|大きくな|おおきくな|巨大/;
/** 衝撃波: 言葉で言うか、さけび声（「わーーー」「うおおお」）。さけび声の方は shout: 本当に大きな声のときだけ使う（game.mjs） */
const WAVE = /衝撃\s*波|しょうげきは|消極派/, SHOUT = /(^|\s)(わ|う|お|は|と|や|ぎゃ|うお|おら|おりゃ|どりゃ|そりゃ|うりゃ|きゃ)(?:(?:ぁ|あ|ぉ|お|っ|ー|わ|う){2,}|ー)(?=\s|$)/;
const DODGE = /よけ|避け|散れ|ちれ|散らば|ちらば|散開|さんかい|離れ|はなれ/;
const GROUP = { front: /前衛|ぜんえい|前の(駒|みんな|やつ)/, rear: /後衛|こうえい|公園|公営|光栄|後ろの(駒|みんな|やつ)/ };
const ALL = /全員|ぜんいん|みんな|全部|ぜんぶ|総|そう(こうげき|がかり)/;

const spot = (x, y) => (inside(x, y) ? at(x, y) : null); // 盤の外は、マスとして読まない
/** 駒の後ろの言い方 → 動き。seg: 駒の後ろの文、cell: その中のマス */
function actOf(seg, cell) {
  seg = seg.replace(/\s+/g, ""); // 音声認識は「回り 込ん で」のように、言葉の中に空きを入れる
  if (GIANT.test(seg)) return { act: "giant" };
  if (FACE.test(seg)) { const dir = Object.keys(WAY).find((k) => WAY[k].test(seg)); if (dir || cell) return { act: "face", dir: cell ? undefined : dir }; }
  if (FLANK.test(seg) && !(cell && /から\s*(回|まわ)/.test(seg))) return { act: "flank" };
  if (!cell && DODGE.test(seg)) return { act: "dodge" };
  const st = !cell && !ATTACK.test(seg) && stepOf(seg); if (st) return { act: "step", ...st };
  if (!cell && GATHER.test(seg) && !BASE.test(seg)) return { act: "gather" };
  if (!cell && GUARD.test(seg) && BASE.test(seg)) return { act: "home" }; // 「基地を守れ」は自分の基地
  const act = BASE.test(seg) && !cell ? "base" : ATTACK.test(seg) ? "attack" : cell ? "go" : HOLD.test(seg) ? "hold" : BACK.test(seg) ? "back" : null;
  return act && { act };
}
/** 文の中の駒・マスを、出てきた順に。enemy: 「敵の弓」のように相手の駒を言っている */
function marks(t) {
  const M = [];
  for (const [kind, re] of Object.entries(PIECES)) for (const m of t.matchAll(new RegExp(re, "g"))) M.push({ type: "piece", kind, i: m.index, end: m.index + m[0].length, enemy: ENEMY.test(t.slice(Math.max(0, m.index - 4), m.index)) });
  for (const m of t.matchAll(CELL)) M.push({ type: "cell", cell: spot(COLS.indexOf(find(LET, m[1]).toUpperCase()), (m[2] === "に" ? 2 : m[2] === "ご" ? 5 : +find(DIG, m[2])) - 1), i: m.index, end: m.index + m[0].length });
  for (const m of t.matchAll(PAIR)) M.push({ type: "cell", cell: spot(+m[1] - 1, +m[2] - 1), i: m.index, end: m.index + m[0].length });
  if (towerAt() != null) for (const m of t.matchAll(/やぐら|櫓|矢倉|屋倉|八倉/g)) M.push({ type: "cell", cell: towerAt(), i: m.index, end: m.index + m[0].length });
  return M.filter((m) => m.type !== "cell" || m.cell != null).sort((a, b) => a.i - b.i);
}

/**
 * 命令を読む。返り値: { cmds: [{ kind, cell, act }], reports: [{ cell, kind }] }
 * act: "wave"（衝撃波。shout: さけび声だけ）| "giant"（巨大化）| "step"（いまの所から dir へ n マス）| "gather"（大将のまわりへ）| "guard"（foe の味方のそばへ）| "home"（自分の基地のまわりへ）| "gun"（大砲。kind は "taiho"）| "dodge"（大砲の弾からはなれる）| "flank"（横・うしろへ回りこんで攻める）| "face"（向く。dir: front/back/left/right か、マス）| "go"（そこへ・敵がいれば攻める）| "attack" | "hold" | "back" | "base"（相手の基地へ）。kind が "all" は全員
 */
export function parse(text) {
  const t = norm(text), M = marks(t), cmds = [], reports = [];
  const own = M.filter((m) => m.type === "piece" && !m.enemy);
  own.forEach((m, n) => {
    const end = own[n + 1]?.i ?? t.length, seg = t.slice(m.end, end), cell = M.find((c) => c.type === "cell" && c.i >= m.end && c.i < end && !c.used) ?? (m.kind === "taiho" ? M.filter((c) => c.type === "cell" && c.end <= m.i && !c.used).at(-1) : undefined); // 「E5 に大砲」
    // 「盾、大将を攻撃」「全員、大将を狙え」「弓で敵の騎兵を攻撃」: ねらう相手の駒を言っている（自分の大将への命令ではない）
    const foe = !cell && M.find((c) => c.type === "piece" && c.enemy && c.i >= m.end && c.i < end); if (foe && ATTACK.test(seg.replace(/\s+/g, ""))) { cmds.push({ kind: m.kind, cell: null, act: "attack", foe: foe.kind }); return; }
    // 前の駒が、まだ何もしていないなら、その駒が主語:「槍、騎兵を狙え」「盾、大将を守れ」。前に「みんな」があるか、主語が無ければ、みんな
    const bare = seg.replace(/\s+/g, ""), p = own[n - 1], gap = p && t.slice(p.end, m.i).replace(/\s+/g, ""), near = p && p.kind !== "taiho" && /^(で|は|が|も|に)?$/.test(gap), who = near ? p.kind : GROUP.front.test(t.slice(0, m.i)) ? "front" : GROUP.rear.test(t.slice(0, m.i)) ? "rear" : "all";
    if (!cell && /^を/.test(bare) && GUARD.test(bare)) { cmds.push({ kind: who, cell: null, act: "guard", foe: m.kind }); return; }
    // 「を」は、よく聞き落とされる。前に「槍で」「みんなで」のような主語があれば、この駒は、ねらう相手（「槍で騎兵攻撃」「みんな騎兵攻撃」）
    // 「大将 攻撃」だけなら、敵の大将（自分の大将を攻めに出すのは「大将が攻撃」「大将で攻撃」）。「騎兵 狙え」も、ねらう相手（弓・鉄砲は、撃つ側かもしれないので自分の駒）
    const led = near && /^(で|は|が|も)$/.test(gap), grouped = /(みんな|全員|ぜんいん|全部|前衛|ぜんえい|後衛|こうえい)\s*(で|は|が|も)?\s*$/.test(t.slice(0, m.i)), now = /^(攻撃|こうげき|攻め|せめ|狙|ねら|倒|たお|撃|うて|やっつけ)/.test(bare);
    if (!cell && m.kind !== "taiho" && ATTACK.test(bare) && (/^を/.test(bare) || (now && (led || grouped || m.kind === "sho" || (/^(狙|ねら)/.test(bare) && (near || !["yumi", "teppo"].includes(m.kind))))))) {
      const by = [who]; if (near) for (let k = n - 2; k >= 0 && /^\s*と\s*$/.test(t.slice(own[k].end, own[k + 1].i)); k--) by.unshift(own[k].kind); // 「盾と騎兵で、弓を攻撃」
      for (const kind of by) cmds.push({ kind, cell: null, act: "attack", foe: m.kind }); return;
    }
    if (cell) cell.used = true;
    const a = m.kind === "taiho" ? (cell ? { act: "gun" } : null) : actOf(seg, cell); if (a) { const pair = []; for (let k = n - 1; k >= 0 && m.kind !== "taiho" && own[k].kind !== "taiho" && (cell ? /^\s*と\s*$/ : /^\s*と?\s*$/).test(t.slice(own[k].end, own[k + 1].i)); k--) pair.unshift(own[k].kind); for (const kind of [...pair, m.kind]) cmds.push({ kind, cell: cell?.cell ?? null, ...a }); } // 「盾と騎兵、攻撃」「槍 鉄砲 攻撃」
  });
  if (WAVE.test(t) || (!own.length && SHOUT.test(t))) cmds.push({ kind: "sho", cell: null, act: "wave", ...(!WAVE.test(t) && { shout: true }) });
  if (!own.length && GIANT.test(t)) cmds.push({ kind: "sho", cell: null, act: "giant" });
  const group = GROUP.front.test(t) ? "front" : GROUP.rear.test(t) ? "rear" : ALL.test(t) || (DODGE.test(t) && !M.length) || (GATHER.test(t) && !M.some((m) => m.type === "piece")) ? "all" : null; // 「よけろ！」「E5 に集まれ」だけなら、みんな
  if (!own.length && group && !cmds.length) { const cell = M.find((c) => c.type === "cell"); if (cell) cell.used = true; const a = actOf(t.replace(GROUP.front, "").replace(GROUP.rear, ""), cell); const foe = !cell && a?.act === "attack" && M.find((m) => m.type === "piece" && m.enemy); if (a) cmds.push({ kind: group, cell: cell?.cell ?? null, ...a, ...(foe && { foe: foe.kind }) }); }
  // 「敵の騎兵を攻撃」だけなら、みんなで（「敵の騎兵が攻撃してきた」は、知らせなので動かさない）
  if (!cmds.length && !own.length) { const foe = M.find((m) => m.type === "piece" && m.enemy), rest = foe && t.slice(foe.end).replace(/\s+/g, ""); if (foe && !M.some((m) => m.type === "cell") && /^(を|に)?(攻撃|こうげき|攻め|せめ|狙|ねら|倒|たお|撃|うて|やっつけ)/.test(rest) && !/され|(て|で)(き|る|い)/.test(rest)) cmds.push({ kind: "all", cell: null, act: "attack", foe: foe.kind }); }
  // 「敵の弓が E5」「E5 に敵」
  M.forEach((m, n) => {
    if (m.type !== "cell" || m.used) return;
    const prev = M[n - 1], before = t.slice(Math.max(prev?.end ?? 0, m.i - 8), m.i), after = t.slice(m.end, m.end + 6);
    if (prev?.type === "piece" && prev.enemy) reports.push({ cell: m.cell, kind: prev.kind });
    else if (/敵|てき|相手|あいて/.test(before) || /^\s*(に|へ)?\s*(敵|てき|相手|あいて|いる)/.test(after)) reports.push({ cell: m.cell, kind: null });
  });
  return { cmds, reports };
}

/** 文の中の、自分の駒とマス（「弓」だけ・「C4」だけを、前後の話とつなぐため） */
export const partsOf = (text) => { const t = norm(text), M = marks(t); let rest = "", i = 0; for (const m of M) { rest += t.slice(i, Math.max(i, m.i)); i = Math.max(i, m.end); } rest = key(rest + t.slice(i)).replace(/^(えっと|えーと|あの|じゃあ|つぎ|次)|(に|へ|を|は|の|で)?(移動|いどう|行って|いって|行け|いけ|進め|すすめ|動け|お願い|おねがい|して|に|へ|を|は|の|で)*$/g, ""); return { rest, /* 駒・マスのほかに残った字。空なら、それだけを言っている */ kinds: M.filter((m) => m.type === "piece" && !m.enemy).map((m) => m.kind), cells: M.filter((m) => m.type === "cell").map((m) => m.cell), size: key(text).length }; };
export const kindName = (k) => ({ all: "みんな", front: "前衛", rear: "後衛", taiho: "大砲" })[k] ?? KINDS[k]?.name ?? "";
/** 命令を、決まった言い方の文に直す（辞書に入れる形・字幕） */
export const canon = (cmds) => cmds.map((c) => c.act === "wave" ? "衝撃波" : `${kindName(c.kind)}${c.cell != null ? " " + cellName(c.cell) : ""}${c.foe ? ` ${c.act === "guard" ? "" : "敵の"}${kindName(c.foe)}` : ""}${{ attack: " 攻撃", hold: " 待て", back: " 下がれ", base: " 基地", go: "", gun: "", dodge: " よけろ", flank: " 回りこめ", giant: " 巨大化", gather: " 集まれ", home: " 基地を守れ", guard: "を守れ", step: ` ${c.n}マス${{ right: "右", left: "左", back: "後ろ", front: "前" }[c.dir]}へ`, face: ` ${{ right: "右", left: "左", back: "後ろ", front: "前" }[c.dir] ?? ""}を向け` }[c.act]}`).join("、");

/** 画面に出す文: 駒とマスを、決まった字に直す（「建て、軽の二」→「盾、K2」） */
export const tidy = (text) => { const t = norm(text); let out = "", i = 0; for (const m of marks(t)) { if (m.i < i) continue; const s = m.type === "cell" ? cellName(m.cell) : kindName(m.kind); out += t.slice(i, m.i).replace(/\s+$/, " ") + (m.type === "cell" && out && !/\s$/.test(out + t.slice(i, m.i)) ? " " : "") + s; i = m.end; } return i ? (out + t.slice(i)).trim() : text; };

/** 文の中のマス（「C4 は何？」の答えなど） */
export const cellsIn = (text) => marks(norm(text)).filter((m) => m.type === "cell").map((m) => m.cell);

/** 合言葉を決める文: 「りんごは弓で C4」「みかんって言ったら槍で攻め」「ぶどうが合図で全員攻撃」 */
export function parseCodeword(text) {
  const t = norm(text);
  const m = t.match(/^(?:合言葉(?:は|を)?\s*)?(.{1,12}?)\s*(?:って言ったら|っていったら|と言ったら|といったら|って言えば|っていえば|が合図で?|は合図で?|の合図で|なら|は|で)\s*(.+)$/);
  if (!m) return null;
  const word = m[1].replace(/^(じゃあ|では|えっと|あの)\s*/, "").trim(), rest = m[2];
  if (!word || word.length < 2 || /[a-k][1-9]/.test(word) || Object.values(PIECES).some((re) => new RegExp(re).test(word))) return null;
  const p = parse(rest);
  if (!p.cmds.length) return null;
  return { word, say: canon(p.cmds), cmds: p.cmds };
}

/** 合言葉が文の中にあるか（words: [{ word }]）。いちばん長く当たった物 */
export function findCodeword(text, words) {
  const t = key(text); let hit = null;
  for (const w of words) { const k = key(w.word); if (k && t.includes(k) && (!hit || k.length > key(hit.word).length)) hit = w; }
  return hit;
}

export const isGreeting = (text) => /ありがと|ナイス|ないす|いいね|すごい|えらい|たのむ|頼む|よろしく|がんば|頑張/.test(norm(text));
export const isQuestion = (text) => /どこ|どう|なに|何|見え|みえ|足音|あしおと|わかる|分かる|\?|？/.test(norm(text));
