// 撮影用（tools/capture.mjs から使う）。部屋にはつながず、決まった場面を、1/30 秒ずつ決まった時間で描いて、1コマずつ書き出す。
// ブラウザが裏にあってコマが落ちても、書き出す絵は同じになる（時計を自分で進めるため）。
// 書き出し先: http://127.0.0.1:8799/（tools/capture.mjs の受け口）。
// 場面: thumb（サムネ）・shot1〜3（画面の絵）・phone（スマホの絵）・clip1〜3（プレイ動画）

import { makeItem, peelerOf, createState, step, enc, autoPeel, TPS } from "./rules/peel.js";

const OUT = "http://127.0.0.1:8799";
const DT = 1000 / TPS;

/** 場面ごとの大きさと、作り方。 */
const SCENES = {
  thumb: { w: 1600, h: 900, still: true },
  shot1: { w: 1280, h: 800, still: true },
  shot2: { w: 1280, h: 800, still: true },
  shot3: { w: 1280, h: 800, still: true },
  phone: { w: 750, h: 1334, still: true },
  clip1: { w: 1280, h: 720, frames: 240 },
  clip2: { w: 1280, h: 720, frames: 240 },
  clip3: { w: 1280, h: 720, frames: 240 },
};

const shelfOf = (n) => {
  const kinds = ["apple", "daikon", "kaki", "imo", "nashi", "potato", "apple"];
  return Array.from({ length: n }, (_, i) => ({ no: 50 + i, kind: kinds[i % kinds.length], name: ["りんご", "大根", "かき", "さつまいも", "なし", "じゃがいも", "りんご"][i % 7], n: 8 + (i % 3), star: 3 - (i % 4 === 3 ? 0.5 : 0) }));
};

export async function run(name, view) {
  document.documentElement.classList.add("capture");
  const sc = SCENES[name];
  if (!sc) return post(`/log`, `知らない場面: ${name}`);
  // 大きさをそろえる（画面より大きくてもよい。描く細かさは 2 倍にして、あとで縮める）
  const stage = document.getElementById("stage");
  Object.assign(document.body.style, { width: sc.w + "px", height: sc.h + "px" });
  Object.assign(stage.style, { width: sc.w + "px", height: sc.h + "px", flex: "none" });
  view.setPixelRatio(sc.frames ? 1.5 : sc.w * 2 > 3400 ? 1.5 : 2);
  view.resize();
  // 動画は、実が大きく見えるように、カメラを少し寄せる（自動皮むき機の動画は、機械も入る所まで）
  if (name === "clip1" || name === "clip3") view.setCamera({ tx: 3.5, ty: 12.6, dist: 52, y: 20 });
  if (name === "clip2") view.setCamera({ tx: 4.5, ty: 12.2, dist: 58, y: 20 });

  let T = 1000;
  const render = () => view.render((T += DT));
  const settle = (n) => {
    for (let k = 0; k < n; k++) render();
  };
  let frame = 0;
  const grab = async () => {
    const url = view.canvas.toDataURL("image/jpeg", 0.95);
    await post(`/frame/${name}/${String(frame++).padStart(4, "0")}.jpg`, url);
  };

  /** 実をむく手を用意する（自動の手の入力の並び）。 */
  const hand = (desc, lv, plan = { pattern: "uzu", pitch: "normal" }) => {
    const item = makeItem(desc);
    const tool = peelerOf(lv, item);
    const { inputs, st: end } = autoPeel(item, tool, plan);
    const st = createState(item, tool);
    let k = 0, cur = 0;
    return {
      item, tool, st, end: end.tick,
      /** 1 tick 進める（入力の並びのとおり）。返り値: むき終わったか */
      step() {
        while (k < inputs.length && inputs[k] <= st.tick) {
          cur = inputs[k + 1];
          k += 2;
        }
        step(st, item, cur);
        view.sync(st, { follow: true });
        return st.done;
      },
    };
  };
  const put = (h) => {
    view.setItem(h.item, { instant: true });
    view.setTool(h.tool.R);
    view.begin();
  };

  if (name === "thumb" || name === "shot1" || name === "phone") {
    // むいている途中（皮が半分ほど）。サムネは文字が出ないように、壁の札・機械は出さない
    const desc = { thumb: { kind: "apple", seed: 31 }, shot1: { kind: "nashi", seed: 12 }, phone: { kind: "imo", seed: 9 } }[name];
    const h = hand(desc, { width: 3, sharp: 6, finish: 1 });
    if (name === "shot1") view.setShelf({ shelf: shelfOf(4), delivered: 12, total: 64 });
    view.setBowl(name === "phone" ? 2 : 3, desc.kind);
    put(h);
    settle(20);
    const stopAt = Math.round(h.end * (name === "thumb" ? 0.5 : 0.45));
    while (h.st.tick < stopAt) {
      h.step();
      render();
    }
    if (name === "thumb") view.setCamera({ tx: 3.2, ty: 12.2, dist: 50, y: 21 });
    if (name === "shot1") view.setCamera({ tx: 3, ty: 13.5, dist: 58 });
    settle(2);
    await grab();
  } else if (name === "shot2") {
    // 先まで進めた所: 自動皮むき機・壁の納品の記録・皮むき名人の金のピーラー
    view.setShelf({ shelf: shelfOf(7), delivered: 59, total: 2151 });
    view.setMaster(true);
    view.setBowl(5, "kaki");
    const h = hand({ kind: "kaki", seed: 4 }, { width: 8, sharp: 6, finish: 6 });
    put(h);
    for (let k = 0; k < 40; k++) {
      view.setMachine(9, (k / 40) * 0.8, "kaki");
      if (k > 10) h.step();
      render();
    }
    await grab();
  } else if (name === "shot3") {
    // 上にかたむけて、へたのまわりをむいている所
    const h = hand({ kind: "kaki", seed: 22 }, { width: 3, sharp: 6, finish: 1 });
    view.setShelf({ shelf: shelfOf(3), delivered: 6, total: 24 });
    view.setBowl(2, "kaki");
    put(h);
    // 横の面を先にむいてから、上を見せる
    while (h.st.tick < h.end * 0.55) {
      h.step();
      render();
    }
    // 上のはしをこする（自動の手の入力を使わずに、上のてっぺんのまわりを、ぐるっと）
    for (let k = 0; k < 70; k++) {
      const u = k / 70, v = 0.06 + 0.07 * Math.sin(k * 0.3);
      step(h.st, h.item, enc({ down: 1, u, v }));
      view.sync(h.st, { follow: true });
      render();
    }
    view.tiltBy(1.1 - view.tilt);
    settle(20);
    await grab();
  } else if (name === "clip1") {
    // りんごを1個むいて、鉢に入り、次の実が台に乗るまで
    view.setShelf({ shelf: shelfOf(3), delivered: 8, total: 31 });
    view.setBowl(1, "apple");
    const h = hand({ kind: "apple", seed: 77 }, { width: 5, sharp: 6, finish: 4 });
    put(h);
    settle(30);
    let doneAt = -1;
    for (let f = 0; f < sc.frames; f++) {
      if (f >= 14 && doneAt < 0 && h.step()) {
        doneAt = f;
        view.finish();
      }
      if (doneAt >= 0 && f === doneAt + 36) {
        const n = hand({ kind: "apple", seed: 78 }, { width: 5, sharp: 6, finish: 4 });
        view.setItem(n.item);
        view.setTool(n.tool.R);
      }
      render();
      await grab();
    }
  } else if (name === "clip2") {
    // 台でかきをむく間に、奥の自動皮むき機もかきをむいて、鉢に飛ばす。むき終わると、次のかきが台に乗る
    view.setShelf({ shelf: shelfOf(6), delivered: 34, total: 820 });
    view.setBowl(1, "kaki");
    const lv = { width: 4, sharp: 6, finish: 3 };
    let h = hand({ kind: "kaki", seed: 5 }, lv);
    put(h);
    let p = 0.35;
    for (let k = 0; k < 30; k++) {
      view.setMachine(10, p, "kaki");
      render();
    }
    let doneAt = -1, seed = 6;
    for (let f = 0; f < sc.frames; f++) {
      p += 1 / (4 * TPS);
      if (p >= 1) {
        p -= 1;
        view.machinePop("kaki", true);
      }
      view.setMachine(10, p, "kaki");
      if (f >= 10 && doneAt < 0 && h.step()) {
        doneAt = f;
        view.finish();
      }
      if (doneAt >= 0 && f === doneAt + 30) {
        h = hand({ kind: "kaki", seed: seed++ }, lv);
        view.setItem(h.item);
        view.setTool(h.tool.R);
      }
      if (doneAt >= 0 && f >= doneAt + 48 && !h.st.done) h.step();
      render();
      await grab();
    }
  } else if (name === "clip3") {
    // 注文の最後の1個をむいて、納品（鉢の実が送り出され、壁に記録が下りてくる）
    view.setShelf({ shelf: shelfOf(4), delivered: 15, total: 90 });
    view.setBowl(4, "nashi");
    const h = hand({ kind: "nashi", seed: 41 }, { width: 6, sharp: 6, finish: 5 });
    put(h);
    settle(30);
    let doneAt = -1;
    for (let f = 0; f < sc.frames; f++) {
      if (f >= 10 && doneAt < 0 && h.step()) {
        doneAt = f;
        view.finish();
      }
      if (doneAt >= 0 && f === doneAt + 30) {
        view.deliver();
        view.setShelf({ shelf: shelfOf(5), delivered: 16, total: 95 }, true);
      }
      if (doneAt >= 0 && f === doneAt + 75) {
        const n = hand({ kind: "imo", seed: 3 }, { width: 6, sharp: 6, finish: 5 });
        view.setItem(n.item);
        view.setTool(n.tool.R);
      }
      render();
      await grab();
    }
  }
  await post(`/done/${name}`, String(frame));
}

async function post(path, body) {
  try {
    await fetch(OUT + path, { method: "POST", body });
  } catch {}
}
