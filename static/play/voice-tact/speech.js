// 聞こえた文を読む（AI を通さない、決まった言い方の読み取り）。「弓、C4」「槍で E5 を攻撃」「大将さがって」など
import { at, COLS, inside, cellName, KINDS } from "./rules.js?v=ba472f39";

const K2H = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const norm = (t) => K2H(String(t).normalize("NFKC").toLowerCase()).replace(/[、。,.!?！？「」『』…・〜~]/g, " ").replace(/\s+/g, " ").trim();
/** 合言葉どうしを比べるときの形（空白・小さい字の差を消す） */
export const key = (t) => norm(t).replace(/[\sー]/g, "");

// 聞きまちがいの辞書: 音声認識が出しがちな字も、同じ駒・同じマスとして読む（遊んで集めた物を、ここに足していく）
const PIECES = { tate: "盾|たて|縦|楯|立て|建て|しーるど|たで", yari: "槍|やり(?!直|なお|た|方|かた|と)|鑓|遣り|やーり", yumi: "弓|ゆみ|由美|有美|優美|友美|裕美|祐美|弓矢|ゆーみ", sho: "大将|たいしょう|たいしょ|大正|大賞|大勝|大笑|対象|対称|隊長|たいちょう|体調|将軍|王様|おうさま|王|きんぐ|将(?!棋)|(?<![まさでしろよきちに])しょう(?!ぶ|が|ひ|じ)",
  hohei: "歩兵|ほへい|保兵|歩平|砲兵|ほうへい|ほへー", kihei: "騎兵|きへい|きへー|奇兵|紀平|騎馬|きば|馬(?!鹿)|うま(?![いくかれ])", kenshi: "剣士|けんし|検視|犬歯|剣志|県史|(?<!真)剣|武士|ぶし|侍|さむらい", taiho: "支援砲撃|大砲|たいほう|たいほ(?!う)|大法|大方|逮捕|砲撃|ほうげき", teppo: "鉄砲|てっぽう|てっぽー|鉄棒|てつぼう|銃" }; // 盤の上は「大将」。「将」「しょう」「王様」でもよい
const LET = { a: "a|えー|えい|ええ", b: "b|びー|びい|v|ぶい|p|ぴー", c: "c|しー|しい", d: "d|でぃー|でぃ|でー|でい|t|てぃー", e: "e|いー|いい", f: "f|えふ", g: "g|じー|じい|z|ぜっと", h: "h|えいちー|えいち|えっち", i: "i|あい|愛", j: "j|じぇー|じぇい", k: "k|けー|けい" };
const DIG = { 1: "1|一|いち|わん", 2: "2|二|つー", 3: "3|三|さん|すりー", 4: "4|四|よん|ふぉー", 5: "5|五|ふぁいぶ", 6: "6|六|ろく|しっくす", 7: "7|七|なな|しち|せぶん", 8: "8|八|はち|えいと", 9: "9|九|きゅう|ないん", 10: "10|十|じゅう|てん", 11: "11|十一|じゅういち" };
const alt = (o) => Object.values(o).join("|").split("|").sort((a, b) => b.length - a.length).join("|"); // 長い言い方から先に当てる（「十一」を「十」と読まない）
// 「に」「ご」はひらがなの文に混ざりやすいので、すぐ後ろに字が続かないときだけ 2・5 と読む（「しーに」は C2、「しーに移動」は読まない）
const CELL = new RegExp(`(?<![a-z])(${alt(LET)})[\\s\\-の]*(${alt(DIG)}|(?:に|ご)(?![ぁ-んァ-ヶ一-龠]))(?![0-9])`, "g");
const PAIR = /(?<![0-9a-z])(1[01]|[1-9])\s*の\s*(1[01]|[1-9])(?![0-9])/g;
const BASE = /基地|きち|陣地|じんち|本陣|ほんじん|拠点|きょてん|陣/;
const find = (o, s) => Object.keys(o).find((k) => new RegExp(`^(${o[k]})$`).test(s));
const ENEMY = /(敵|てき|相手|あいて|赤)の?\s*$/;
const ATTACK = /撃|うて|打て|射|攻撃|こうげき|攻め|せめ|狙|ねら|突|つけ|斬|叩|たたけ|やっつけ|倒|たおせ|かかれ|追|おえ|おって/;
const HOLD = /待て|まて|待機|たいき|止ま|とま|すてい|動くな|うごくな|じっと/;
const BACK = /下が|さが|戻|もど|逃げ|にげ|退/;
const FLANK = /回り込|回りこ|まわりこ|回れ|まわれ|回って|まわって|横から|よこから|横を|よこを|側面|裏(を|から|へ|に)|うら(を|から)|(後ろ|うしろ)(から|を(?!向|む)|をと)/;
const FACE = /(向け(?!て)|向い|向く|向き|むけ(?!て)|むい|むき)/;
const WAY = { right: /右|みぎ/, left: /左|ひだり/, back: /後ろ|うしろ|後方/, front: /前|まえ|正面/ };
const DODGE = /よけ|避け|散れ|ちれ|散らば|ちらば|散開|さんかい|離れ|はなれ/;
const GROUP = { front: /前衛|ぜんえい|前の(駒|みんな|やつ)/, rear: /後衛|こうえい|後ろの(駒|みんな|やつ)/ };
const ALL = /全員|ぜんいん|みんな|全部|ぜんぶ|総|そう(こうげき|がかり)/;

const spot = (x, y) => (inside(x, y) ? at(x, y) : null); // 盤の外は、マスとして読まない
/** 駒の後ろの言い方 → 動き。seg: 駒の後ろの文、cell: その中のマス */
function actOf(seg, cell) {
  if (FACE.test(seg)) { const dir = Object.keys(WAY).find((k) => WAY[k].test(seg)); if (dir || cell) return { act: "face", dir: cell ? undefined : dir }; }
  if (FLANK.test(seg) && !(cell && /から\s*(回|まわ)/.test(seg))) return { act: "flank" };
  if (!cell && DODGE.test(seg)) return { act: "dodge" };
  const act = BASE.test(seg) && !cell ? "base" : ATTACK.test(seg) ? "attack" : cell ? "go" : HOLD.test(seg) ? "hold" : BACK.test(seg) ? "back" : null;
  return act && { act };
}
/** 文の中の駒・マスを、出てきた順に。enemy: 「敵の弓」のように相手の駒を言っている */
function marks(t) {
  const M = [];
  for (const [kind, re] of Object.entries(PIECES)) for (const m of t.matchAll(new RegExp(re, "g"))) M.push({ type: "piece", kind, i: m.index, end: m.index + m[0].length, enemy: ENEMY.test(t.slice(Math.max(0, m.index - 4), m.index)) });
  for (const m of t.matchAll(CELL)) M.push({ type: "cell", cell: spot(COLS.indexOf(find(LET, m[1]).toUpperCase()), (m[2] === "に" ? 2 : m[2] === "ご" ? 5 : +find(DIG, m[2])) - 1), i: m.index, end: m.index + m[0].length });
  for (const m of t.matchAll(PAIR)) M.push({ type: "cell", cell: spot(+m[1] - 1, +m[2] - 1), i: m.index, end: m.index + m[0].length });
  return M.filter((m) => m.type !== "cell" || m.cell != null).sort((a, b) => a.i - b.i);
}

/**
 * 命令を読む。返り値: { cmds: [{ kind, cell, act }], reports: [{ cell, kind }] }
 * act: "gun"（大砲。kind は "taiho"）| "dodge"（大砲の弾からはなれる）| "flank"（横・うしろへ回りこんで攻める）| "face"（向く。dir: front/back/left/right か、マス）| "go"（そこへ・敵がいれば攻める）| "attack" | "hold" | "back" | "base"（相手の基地へ）。kind が "all" は全員
 */
export function parse(text) {
  const t = norm(text), M = marks(t), cmds = [], reports = [];
  const own = M.filter((m) => m.type === "piece" && !m.enemy);
  own.forEach((m, n) => {
    const end = own[n + 1]?.i ?? t.length, seg = t.slice(m.end, end), cell = M.find((c) => c.type === "cell" && c.i >= m.end && c.i < end && !c.used) ?? (m.kind === "taiho" ? M.filter((c) => c.type === "cell" && c.end <= m.i && !c.used).at(-1) : undefined); // 「E5 に大砲」
    if (cell) cell.used = true;
    const a = m.kind === "taiho" ? (cell ? { act: "gun" } : null) : actOf(seg, cell); if (a) cmds.push({ kind: m.kind, cell: cell?.cell ?? null, ...a });
  });
  const group = GROUP.front.test(t) ? "front" : GROUP.rear.test(t) ? "rear" : ALL.test(t) || (DODGE.test(t) && !M.length) ? "all" : null; // 「よけろ！」だけなら、みんな
  if (!own.length && group) { const cell = M.find((c) => c.type === "cell"); if (cell) cell.used = true; const a = actOf(t.replace(GROUP.front, "").replace(GROUP.rear, ""), cell); if (a) cmds.push({ kind: group, cell: cell?.cell ?? null, ...a }); }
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
export const canon = (cmds) => cmds.map((c) => `${kindName(c.kind)}${c.cell != null ? " " + cellName(c.cell) : ""}${{ attack: " 攻撃", hold: " 待て", back: " 下がれ", base: " 基地", go: "", gun: "", dodge: " よけろ", flank: " 回りこめ", face: ` ${{ right: "右", left: "左", back: "後ろ", front: "前" }[c.dir] ?? ""}を向け` }[c.act]}`).join("、");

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
