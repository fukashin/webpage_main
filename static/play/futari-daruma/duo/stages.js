// 続けて遊ぶ面の一覧（点数は score.mjs）。run: 1 面から続けて遊ぶときに入る面（「ささえる橋」は、いったん外してある。おまけで選べる）。面を足すときは STAGES に 1 行（field: 部屋の中身・Game: 決まり・set: 見た目。1 面の見た目は、体といっしょに作る）
import { Duo, makeField } from "./core.js"; import { Bridge, makeBridge } from "./bridge.js"; import { makeBridgeSet } from "./bridge-set.js"; import { Flags, makeFlags } from "./flags.js"; import { makeFlagSet } from "./flag-set.js";
export const STAGES = [
  { id: "daruma", run: true, name: "1面", ja: "ふたりでだるまさん", field: makeField, Game: Duo, set: null, need: "そろった組", per: 100, noHit: "見つかった" },
  { id: "flags", run: true, name: "2面", ja: "ふたりで旗揚げ", field: makeFlags, Game: Flags, set: makeFlagSet, need: "せいかい", per: 60, noHit: "はずれ", fast: 3 },
  { id: "bridge", name: "おまけ", ja: "ささえる橋", field: makeBridge, Game: Bridge, set: makeBridgeSet, need: "渡った数", per: 125, noHit: "落ちた" },
];
export { score } from "./score.js";
