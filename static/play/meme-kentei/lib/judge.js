// 1 回分の採点: 一致度・講評・「次はここ」
import { resample } from "./dsp.js?v=36205f6e";
import { compare, compareAnimal, critique } from "./score.js?v=36205f6e";
import { nextStep } from "./next.js?v=36205f6e";

// 何を見て、どれくらいの重さで一致度にするか
const WEIGHT = {
  human: { pitch: 0.36, timing: 0.36, timbre: 0.28 },
  animal: { pitch: 0.25, timing: 0.3, ikioi: 0.25, shitsukan: 0.2 },
};
// 仮の合成音がお手本のとき、声の質（声色・質感）をくらべても意味がないので、参考にとどめる
const VOICE = ["timbre", "shitsukan"];

export function score(m, an, x, kari) {
  const animal = m.type === "D", w = WEIGHT[animal ? "animal" : "human"], show = Object.keys(w);
  const res = (animal ? compareAnimal : compare)(an, x);
  const keys = kari ? show.filter((k) => !VOICE.includes(k)) : show;
  res.total = Math.round(keys.reduce((s, k) => s + res[k] * w[k], 0) / keys.reduce((s, k) => s + w[k], 0));
  return { res, show, keys };
}
export function judge(m, ref, take) {
  const kari = ref.source === "karioto", { res, show, keys } = score(m, ref.an, resample(take.x, take.sr), kari);
  return { ref, take, res, kari, show, keys, kouhyou: critique(res, Date.now(), keys), next: nextStep(res, m, keys) };
}
// お手本が録り直されたかを見分ける、波形の短い印
export function refSig(ref) { let s = ref.x.length; for (let i = 0; i < ref.x.length; i += 97) s = (s * 31 + Math.round(ref.x[i] * 9999)) | 0; return `${ref.source}:${s}`; }
