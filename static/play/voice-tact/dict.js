// 聞きまちがいの辞書（サーバーの data/dictionary.json にたまる）。読めなかった文だけに使い、もともと読める文は変えない
//   phrases: 文まるごと（「湯見しーよん」→「弓 C4」）、words: 言葉ひとつ（「湯見」→「弓」）
import { key, norm, parse, partsOf, canon } from "./speech.js?v=d6dbbd23";
import { SITE } from "./site.js?v=d6dbbd23";

const post = (p, b) => fetch(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
const WORD = /^(攻撃|基地|待て|下がれ|みんな|前衛|後衛)$/;
const KEY = "dotchan-duel.dict";
/** はじめから入れておく聞きまちがい（遊んで見つかった物） */
const BASE = { words: {}, phrases: {} };
/** AI が「聞こえた字 → マス」とおぼえた物は使わない（「倒し」→ D6 のように、その場かぎりのマスが残って、ほかの文をこわしたため） */
const badCell = (e) => e.by === "ai" && /^[a-k](1[01]|[1-9])$/i.test(e.m);
/** 「盾 D の」のように、数字の前で切れた文か。足りない数字を AI が当てずっぽうで入れた組は、おぼえない・使わない */
export const cut = (t) => /[a-k]\s*の?$/.test(norm(t)) && !partsOf(t).cells.length;
/** AI の直した文に、もとの文で言っていないマスが入っているか（「騎兵 軽の二」を D2 にした。2026-12-24） */
export const guess = (text, m) => { const c = partsOf(text).cells; return partsOf(m).cells.some((x) => !c.includes(x)); };
/** もとの文で、マスを言おうとしているか */
export const aimed = (text) => /[0-9一二三四五六七八九十]|[a-k]\s*の/.test(norm(text));
export function makeDict() {
  let D = { words: {}, phrases: {} }, lost = null, seen = new Map();
  if (SITE) { D = structuredClone(BASE); try { const d = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (d) D = { words: { ...d.words }, phrases: { ...d.phrases } }; } catch {} }
  const save = (b) => SITE ? (() => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch {} })() : post("/api/dict", b).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) D = d; }).catch(() => {});
  const count = (t) => parse(t).cmds.length;
  return {
    get data() { return D; }, set data(d) { D = d ?? D; },
    get size() { return Object.keys(D.words).length + Object.keys(D.phrases).length; },
    /** 直した文（変わらなければ、もとの文のまま） */
    fix(text) {
      const whole = D.phrases[key(text)]; if (whole && !(whole.by === "ai" && guess(text, whole.m))) return whole.m;
      let t = norm(text); for (const [h, e] of Object.entries(D.words).filter(([, e]) => !badCell(e)).sort((a, b) => b[0].length - a[0].length)) if (t.includes(h)) t = t.replaceAll(h, ` ${e.m} `);
      const p = partsOf(text), q = partsOf(t);
      return count(t) > count(text) || (!count(text) && q.kinds.length + q.cells.length > p.kinds.length + p.cells.length) ? t.replace(/\s+/g, " ").trim() : text;
    },
    learnPhrase(text, m, by) { const h = key(text); if ((by === "ai" && guess(text, m)) || h.length < 2 || h.length > 40 || h === key(m)) return false; D.phrases[h] = { m, by, n: 1 }; save({ table: "phrases", h, m, by }); return true; },
    /** 言葉ひとつ。もともと読める言葉・短すぎる言葉は入れない（ほかの文をこわさないため） */
    learnWord(heard, means, by) {
      const h = norm(heard), m = String(means).normalize("NFKC").trim(); if (badCell({ m, by })) return false; const p = partsOf(h), q = partsOf(m);
      if (key(h).length < 2 || h.length > 12 || p.kinds.length || p.cells.length || !(q.kinds.length + q.cells.length === 1 && q.size <= 3 || WORD.test(m))) return false;
      D.words[h] = { m, by, n: 1 }; save({ table: "words", h, m, by }); return true;
    },
    remove(table, h) { delete D[table][h]; return save({ op: "del", table, h }); },
    /** 読めなかった文のすぐあと（10 秒以内）に言い直して通ったら、組にして数える。同じ組が 2 回で、辞書に入れる */
    missed(text) { lost = { text, at: performance.now() }; },
    passed(cmds) {
      if (!lost || performance.now() - lost.at > 10000 || cmds.length !== 1) { lost = null; return null; }
      const m = canon(cmds), k = key(lost.text) + "→" + m, n = (seen.get(k) ?? 0) + 1, text = lost.text; seen.set(k, n); lost = null;
      return n >= 2 && this.learnPhrase(text, m, "again") ? { text, m } : null;
    },
  };
}
export const askFix = async (text, ctx) => { const r = await post("/api/fix", { text, ctx }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
export const logHeard = (t, kind, fixed, more = {}) => SITE ? null : post("/api/heard", { t, kind, fixed, ...more }).catch(() => {});
