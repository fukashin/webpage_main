// 「挑戦する AI」の選び方（3 つのゲームで共通）。#kind のすぐ下に、つなぎ方の欄を出す
const CLAUDE = ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"];
const KINDS = `<option value="practice">つながない（ゲームに入っている相棒・無料）</option><option value="claude">Claude（API キー）</option><option value="api">ほかの API（OpenAI と同じ形）</option>`;
const NET = `<div id="uw"><label for="url">窓口の URL</label><input id="url" autocomplete="off" spellcheck="false" placeholder="https://api.openai.com/v1"></div><label for="model">モデルの名前</label><input id="model" list="models" autocomplete="off" spellcheck="false"><datalist id="models"></datalist><small id="mh"></small><div id="kw"><label for="key">API キー</label><input id="key" type="password" autocomplete="off"><small>この画面を開いているあいだだけ使います。保存せず、つなぐ相手のほかには送りません。使った分の料金がかかります。話しかけた言葉は、つないだ AI に送られます。</small></div>`;
/** 返り値: { change(), link() }。link() は、練習用なら null、つなぐなら { url, model, key }。足りない欄があれば文字（わけ） */
export function pick($) {
  $("kind").innerHTML = KINDS; $("net").innerHTML = NET; let before = "";
  const list = (L) => { $("models").replaceChildren(...L.map((n) => Object.assign(document.createElement("option"), { value: n }))); $("model").value = L[0] ?? ""; };
  const change = async () => { const k = $("kind").value; if (k === before) return; before = k; $("net").hidden = k === "practice"; $("uw").hidden = k === "claude"; $("kw").hidden = k === "ollama"; $("key").value = ""; $("mh").textContent = k === "claude" ? "haiku は速くて安い。sonnet・opus はかしこいが、返事がおそく、料金も高い。" : ""; $("err").textContent = ""; list(k === "claude" ? CLAUDE : []); $("url").value = { claude: "https://api.anthropic.com", ollama: "http://127.0.0.1:11434/v1" }[k] ?? "";
    if (k === "ollama") try { const L = (await (await fetch("http://127.0.0.1:11434/api/tags")).json()).models.map((m) => m.name); if (before !== k) return; list(L); if (!L.length) $("err").textContent = "Ollama にモデルが入っていません"; } catch { if (before === k) $("err").textContent = "Ollama が見つかりません。動いているか確かめてください"; } };
  $("kind").onchange = change;
  return { change, link() { const k = $("kind").value; if (k === "practice") return null; const o = { url: $("url").value.trim(), model: $("model").value.trim(), key: k === "ollama" ? "" : $("key").value.trim() }; return !o.url ? "窓口の URL を入れてください" : !o.model ? "モデルの名前を入れてください" : k === "claude" && !o.key ? "API キーを入れてください" : o; } };
}
