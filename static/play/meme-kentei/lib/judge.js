// 1 回分の採点: 一致度・講評・「次はここ」
import { resample } from "./dsp.js";
import { compare, critique } from "./score.js";
import { nextStep } from "./next.js";

export function judge(m, ref, take) {
  const res = compare(ref.an, resample(take.x, take.sr));
  // 仮の合成音がお手本のとき、人の声の「声色」をくらべても意味がないので、一致度から外す
  const kari = ref.source === "karioto", keys = kari ? ["pitch", "timing"] : ["pitch", "timing", "timbre"];
  if (kari) res.total = Math.round((res.pitch + res.timing) / 2);
  return { ref, take, res, kari, keys, kouhyou: critique(res, Date.now(), keys), next: nextStep(res, m, keys) };
}
// お手本が録り直されたかを見分ける、波形の短い印
export function refSig(ref) { let s = ref.x.length; for (let i = 0; i < ref.x.length; i += 97) s = (s * 31 + Math.round(ref.x[i] * 9999)) | 0; return `${ref.source}:${s}`; }
