// ステージ（1 人で遊ぶ面）。盤の大きさ・地形・出撃できる数・使える駒・相手の編成・相手の強さ・基地のかたさ（base。無ければ 20）・時間（time 秒）
// night: 夜（見える距離が 1 みじかい）／goal: "hold" 時間まで守れば勝ち・"rush" 時間切れは負け
// 地図の字: . 平地 / # 岩 / f 森 / ~ 川 / ^ 丘 / B 青の基地 / R 赤の基地（上の行が奥＝相手側。どれも点対称にしてある）
export const STAGES = [
  {
    id: 1, name: "はじめの野原", limit: 3, time: 300, level: "easy", base: 12, roster: ["tate", "yari", "yumi"], foe: ["sho", "yari", "tate"],
    tip: "小さな野原。まずは「槍、C4」のように動かしてみよう。",
    map: ["...R...", ".......", ".f...#.", "...^...", ".#...f.", ".......", "...B..."],
  },
  {
    id: 2, name: "川のわたし", limit: 4, time: 360, level: "easy", roster: ["tate", "yari", "yumi", "hohei"], foe: ["sho", "yumi", "yari", "hohei"],
    tip: "真ん中の川は歩くのが遅い。わたれるのは丘のそばだけ。",
    map: ["....R....", ".........", "..f...f..", "~~~.^.~~~", "..f...f..", ".........", "....B...."],
  },
  {
    id: 3, name: "森のかくれ道", gun: true, limit: 5, time: 420, level: "mid", roster: ["tate", "yari", "yumi", "hohei", "kihei"], foe: ["sho", "yari", "yumi", "kihei", "hohei"],
    tip: "森の中は、となりからしか見えない。足音は相棒に聞こう。",
    map: ["....R....", ".........", ".ff...#..", ".f....ff.", "..~~^~~..", ".ff....f.", "..#...ff.", ".........", "....B...."],
  },
  {
    id: 4, name: "丘の砦", gun: true, limit: 6, time: 480, level: "mid", roster: ["tate", "yari", "yumi", "hohei", "kihei", "kenshi"], foe: ["sho", "teppo", "tate", "yari", "yumi", "hohei"],
    tip: "相手に鉄砲がいる。撃つと大きな音で場所が分かる。",
    map: [".....R.....", "....#.#....", "..f.....^..", ".~~~...~~~.", "...#.^.#...", ".~~~...~~~.", "..^.....f..", "....#.#....", ".....B....."],
  },
  {
    id: 5, name: "決戦の平原", gun: true, limit: 7, time: 600, level: "hard", roster: ["tate", "yari", "yumi", "hohei", "kihei", "kenshi", "teppo"], foe: ["sho", "kihei", "kenshi", "teppo", "yumi", "tate", "yari"],
    tip: "全部の駒で戦う広い平原。「前衛、E5」のように、まとめて動かそう。",
    map: [".....R.....", "...........", ".ff.....#..", "..f..^...f.", "...~~...f..", "#.~~.^.~~.#", "..f...~~...", ".f...^..f..", "..#.....ff.", "...........", ".....B....."],
  },
  {
    id: 6, name: "夜の森", gun: true, limit: 6, time: 480, level: "mid", night: true, roster: ["tate", "yari", "yumi", "hohei", "kihei", "kenshi"], foe: ["sho", "yari", "hohei", "kenshi", "yumi", "tate"],
    tip: "まっくらで、近くしか見えない。相棒が教える足音のマスをねらおう。",
    map: ["....R....", ".f.....f.", "..ff.#...", "f...f..ff", ".~..^..~.", "ff..f...f", "...#.ff..", ".f.....f.", "....B...."],
  },
  {
    id: 7, name: "砦を守れ", gun: true, limit: 6, time: 180, level: "mid", goal: "hold", base: 24, roster: ["tate", "yari", "yumi", "hohei", "kenshi", "teppo"], foe: ["sho", "kihei", "yari", "hohei", "yumi", "teppo"],
    tip: "敵がつぎつぎに攻めてくる。盾を前に、大将はうしろへ。",
    map: ["....R....", ".........", ".f..^..#.", "...f.....", "~~..f..~~", ".....f...", ".#..^..f.", ".........", "....B...."],
  },
  {
    id: 8, name: "三本の道", gun: true, limit: 7, time: 540, level: "normal", roster: ["tate", "yari", "yumi", "hohei", "kihei", "kenshi", "teppo"], foe: ["sho", "tate", "yari", "kihei", "hohei", "yumi", "teppo"],
    tip: "大岩で道が 3 本に分かれる。どの道を盾でふさぐ？",
    map: [".....R.....", "...........", ".##.f.##.^.", ".##...##...", "....~^~....", "...##...##.", ".^.##.f.##.", "...........", ".....B....."],
  },
  {
    id: 9, name: "夜明けの奇襲", gun: true, limit: 7, time: 210, level: "mid", night: true, goal: "rush", base: 14, roster: ["tate", "yari", "yumi", "hohei", "kihei", "kenshi", "teppo"], foe: ["sho", "tate", "yumi", "yari", "kenshi", "teppo"],
    tip: "日がのぼる前に攻め落とそう。止まっているひまはない。",
    map: ["....R....", ".........", "..#...f..", ".f..^....", "....#..f.", "~~~...~~~", ".f..#....", "....^..f.", "..f...#..", ".........", "....B...."],
  },
  {
    id: 10, name: "天下分け目", gun: true, limit: 7, time: 600, level: "hard", roster: ["tate", "yari", "yumi", "hohei", "kihei", "kenshi", "teppo"], foe: ["sho", "tate", "yari", "yumi", "hohei", "kihei", "kenshi", "teppo"],
    tip: "相手は全部の駒。こちらは 1 つ少ない。ここまでの指揮を、全部ぶつけよう。",
    map: [".....R.....", "..#.....#..", ".f..^.^..f.", "...f...#...", "~~..f..#.~~", ".^.~...~.^.", "~~.#..f..~~", "...#...f...", ".f..^.^..f.", "..#.....#..", ".....B....."],
  },
];
/** そのステージだけの決まり（無ければ空） */
export const ruleOf = (S) => [S.night && "夜: 見える距離が 1 みじかい", S.goal === "hold" && `守りの戦: ${S.time} 秒、守りきれば勝ち`, S.goal === "rush" && `攻めの戦: ${S.time} 秒で落とせなければ負け`].filter(Boolean).join("／");
export const stageOf = (id) => STAGES.find((s) => s.id === id) ?? STAGES[0];
