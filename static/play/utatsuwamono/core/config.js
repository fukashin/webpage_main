// 目安の数字は、ぜんぶここ。「厳しい・ちがう」と感じたら、まずここを直す
export const TAKE = { sec: 10, minVoice: 1.5 };                    // 1 回に歌う秒、これより声が短いと歌い直し
// 5 つのものさし。mid = 真ん中、half = はし（±1）までの幅。どちらのはしも、同じだけ強くなる
export const AXES = {
  tempo:  { mid: 2.6, half: 1.2, unit: "音/秒" },                  // 1 秒あたりの音の数（声が出ている間）
  rhythm: { mid: 0.68, half: 0.17, unit: "" },                      // 拍のそろい方（0〜1）
  dyn:    { mid: 13, half: 6, unit: "dB" },                        // 声の大きさの幅
  range:  { mid: 8, half: 5, unit: "半音" },                       // 高さの幅
  bright: { mid: -18, half: 8, unit: "dB" },                       // 高い響き（2〜5 kHz）の強さ
};
