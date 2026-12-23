// AI をつなぐ窓口（鉄骨渡り・だるまさんで共通）。Claude・OpenAI と同じ形の API・Ollama。key は、この画面を開いているあいだだけ持つ
/** 返り値: (messages, { schema, max_tokens, temperature }) → 文字 */
export function makeCall({ url, model, key = "", timeout = 60000 }) {
  // Ollama は、そのままだと記憶の長さ（65536 など）の分だけビデオメモリーを使うので、専用の窓口で短く頼む
  const ollama = /:11434\b/.test(url), claude = /^https:\/\/api\.anthropic\.com\b/.test(url), base = url.replace(/\/+$/, "").replace(ollama || claude ? /\/v1$/ : /$^/, "");
  const post = async (path, headers, body, signal) => { const r = await fetch(base + path, { method: "POST", signal, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(why(r.status, await r.text().catch(() => ""))); return r.json(); };
  return async (messages, { schema, max_tokens = 120, temperature = 0.4, signal } = {}) => { const c = new AbortController(), t = setTimeout(() => c.abort(), timeout), off = () => c.abort(); signal?.addEventListener("abort", off); try {
    if (ollama) return (await post("/api/chat", {}, { model, messages, stream: false, think: false, keep_alive: "5m", ...(schema && { format: schema }), options: { num_ctx: 4096, num_predict: max_tokens, temperature } }, c.signal)).message?.content ?? "";
    if (claude) return claudeText(await post("/v1/messages", { "x-api-key": key, "anthropic-version": "2026-10-21", "anthropic-dangerous-direct-browser-access": "true" }, claudeBody(model, messages, schema), c.signal));
    return (await post("/chat/completions", key ? { authorization: "Bearer " + key } : {}, { model, messages, stream: false, max_tokens, temperature, ...(schema && { response_format: { type: "json_schema", json_schema: { name: "act", strict: true, schema: plain(schema) } } }) }, c.signal)).choices?.[0]?.message?.content ?? "";
  } finally { clearTimeout(t); signal?.removeEventListener("abort", off); } };
}
/** Claude の形。temperature は受けつけない。考える分も max_tokens に入るので、広めに取る。
 *  act と line の選択肢は番ごとに変わり、そのまま送ると毎回あたらしい決まりを組み立てる待ちが出るので外す（文の中に書いてあり、選べない返事は read がはじく） */
export function claudeBody(model, messages, schema) {
  const s = schema && plain(schema); for (const k of ["act", "line"]) if (s?.properties[k]) s.properties[k] = { type: "string" };
  const config = { ...(!/haiku-4|sonnet-4-5/.test(model) && { effort: "low" }), ...(s && { format: { type: "json_schema", schema: s } }) };
  /* haiku-5-5 は、考える時間を切ると、返事が早い */ return { model, max_tokens: 2048, ...(/haiku-5-5/.test(model) && { thinking: { type: "disabled" } }), system: messages.filter((m) => m.role === "system").map((m) => m.content).join("\n"), messages: messages.filter((m) => m.role !== "system"), ...(Object.keys(config).length && { output_config: config }) };
}
/** 最後まで書けた返事だけを使う。途中で切れた・ことわられたときは空（使えない返事として、もう一度きく） */
export const claudeText = (r) => (r.stop_reason === "end_turn" ? r.content.filter((b) => b.type === "text").map((b) => b.text).join("") : "");
/** 失敗のわけ。よくある物は、直し方が分かる言葉にする */
export function why(status, body) {
  let m = ""; try { const e = JSON.parse(body).error; m = String(e?.message ?? e ?? ""); } catch {}
  if (status === 401) return "API キーがちがうようです（401）"; if (/credit balance|insufficient_quota/i.test(body)) return `API の残高が足りないようです（${status}）`; if (status === 404) return "窓口の URL かモデルの名前がちがうようです（404）"; if (status === 429) return "使いすぎの制限にかかりました（429）"; if (status === 529) return "AI の側が混んでいます（529）";
  return `AI の返事が ${status}${m ? "。" + m.slice(0, 120) : ""}`;
}
/** 文字の長さの決まり（maxLength）は、受けつけない API があるので外す */
const plain = (s) => JSON.parse(JSON.stringify(s, (k, v) => (k === "maxLength" ? undefined : v)));
/** JSON を読む。途中で切れた返事は、読めた「"名前": "文字"」だけを使う */
export const parse = (s) => { s = String(s); try { return JSON.parse(s.match(/\{[\s\S]*\}/)?.[0]); } catch { const o = Object.fromEntries([...s.matchAll(/"(\w+)"\s*:\s*"([^"]*)"/g)].map((m) => [m[1], m[2]])); return Object.keys(o).length ? o : null; } };
