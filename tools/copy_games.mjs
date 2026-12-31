// ドットちゃんのゲーム（皮むき・アクション・らくがき・番付）の1人用を、サイトに写す。
//   node tools/copy_games.mjs → npx @11ty/eleventy
//   node tools/copy_games.mjs zukan   ← 名前を書くと、そのゲームだけ写し直す（ほかはそのまま）
//
//   static/play/kawamuki/      ← G:\開発\create2\dotchan-sagyou  の web/ と rules/   → civildot.dev/play/kawamuki/
//   static/play/wanawana-run/  ← G:\開発\create2\dotchan-action  の web/ と rules/   → civildot.dev/play/wanawana-run/
//   static/play/zukan/         ← G:\開発\create2\dotchan-atelier の書き出し（トップ・描いてあそぶ・図鑑） → civildot.dev/play/zukan/
//   static/play/banzuke/       ← G:\開発\create2\dotchan-tier    の web/ と rules/ と topics/（お題）   → civildot.dev/play/banzuke/
//   static/play/magire/   ← G:\開発\create2\dotchan-wordwolf の web/ と rules/ と topics/ → civildot.dev/play/magire/
//   static/play/rasuichi/ ← G:\開発\create2\dotchan-cards    の web/ と rules/            → civildot.dev/play/rasuichi/
//   static/play/nurikae/  ← G:\開発\create2\dotchan-othello  の web/ と rules/   → civildot.dev/play/nurikae/
//   static/play/tokyo-rift/ ← G:\開発\create2\dotchan-rift    の web/index.html だけ   → civildot.dev/play/tokyo-rift/
//   static/play/voice-tact/ ← G:\開発\create2\dotchan-duel の書き出し site/web（node tools/build_site.mjs で作る） → civildot.dev/play/voice-tact/
//   static/play/futari-daruma/ ← G:\開発\create2\dotchan-avatar-vrm の書き出し out/site/futari-daruma（node tools/site-futari.mjs で作る） → civildot.dev/play/futari-daruma/
//   static/play/utatte-kakuto/ ← G:\開発\create2\dotchan-koemane の書き出し site/web（node tools/build-site.mjs で作る） → civildot.dev/play/utatte-kakuto/
//   static/play/utatsuwamono/ ← G:\開発\create2\dotchan-uta-auto の書き出し site/web（node tools/build-site.mjs で作る） → civildot.dev/play/utatsuwamono/
//   static/play/yoake-kenmon/ ← G:\開発\create2\dotchan-duel の書き出し site-night/web（node night/build.mjs で作る） → civildot.dev/play/yoake-kenmon/
//   static/play/sora/ ← G:\開発\create2\dotchan-avatar-vrm の書き出し out/site/sora/web（node tools/site-sora.mjs で作る） → civildot.dev/play/sora/
//   static/play/meme-kentei/ ← G:\開発\create2\dotchan-meme の書き出し dist/（node tools/build-public.mjs で作る） → civildot.dev/play/meme-kentei/
//   src/img/games/<作品名>/     ← 各ゲームの media/（サムネ・画面の絵・プレイ動画）
//
// 公開版で変えるのは:
//   - rules/（と、あれば topics/ などのフォルダ）を、ページのフォルダの中（./rules/）に入れる。読みこみの道（../rules/）を1段浅くする
//   - .mjs を .js に名前を変える（配る側が .mjs を JavaScript として渡すか分からないため）。import の名前も合わせる
//   - ページの頭に noindex を足す（検索に出すのは作品ページ /works/<作品名>/ のほう）
//   - ページの頭に、遊ばれた回数と記録を数える1行（count.civildot.dev の c.js。決まりは docs/集計のしかた.md）を足す。もう置いてある物に足すだけなら
//       node tools/copy_games.mjs --count   （元からは写し直さない）
//   - text のあるゲームは、公開版では合わなくなる文を置きかえる。元の文が変わっていたら止まる
//   - home のあるゲーム（元に戻る入口が無い物）は、トップ画面に「ドットピアにもどる」を足す。目印の行が元から消えたら止まる
// ゲームの中身は手で直さない。直すときは元で直して、これを流し直す。
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLAY = path.join(SITE, "static", "play");
const IMG = path.join(SITE, "src", "img", "games");
const SRC = "G:/開発/create2";

const GAMES = [
  { slug: "kawamuki", dir: "dotchan-sagyou", rules: ["manual.mjs", "peel-task.mjs", "peel.mjs", "shop.mjs"] },
  { slug: "wanawana-run", dir: "dotchan-action", web: { only: ["index.html", "game.js"] }, rules: ["action-rules.mjs", "report.mjs", "skills.mjs", "score.mjs", "stages.json"] },
  { slug: "zukan", dir: "dotchan-atelier", exportGallery: true },
  // 番付: ルーム（みんなで）の絵 shot3・clip2 は、1人用だけを置くので使わない。スマホの絵 phone.jpg を足す
  { slug: "banzuke", dir: "dotchan-tier", rules: ["tiers.mjs", "record.mjs", "host.mjs"], dirs: ["topics"],
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "phone.jpg", "clip1.mp4", "clip3.mp4"] },
  // 4人で遊べる3本（2026-12-15）。サイトには1人用（1台を回す・CPU と遊ぶ）だけ。見る画面・人の席はサーバーが要るので、写しても localhost の外では動かない
  { slug: "magire", dir: "dotchan-wordwolf", rules: ["words.mjs", "game.mjs"], dirs: ["topics"],
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "phone.jpg", "clip1.mp4", "clip2.mp4"] },
  { slug: "rasuichi", dir: "dotchan-cards", rules: ["cards.mjs", "manual.mjs"],
    // 公開版は、回数と記録を数えるので「どこにも通信しません」ではなくなる
    text: [["このページは、どこにも通信しません。", "遊ばれた回数と記録だけを、名前なしで数えています。"]],
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "phone.jpg", "clip1.mp4", "clip2.mp4"] },
  { slug: "nurikae", dir: "dotchan-othello", rules: ["board.mjs", "cpu.mjs", "host.mjs"],
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "phone.jpg", "clip1.mp4", "clip2.mp4"] },
  // 東京異変（2026-12-17）。サイトには人が遊ぶ版の index.html だけ（AI のつなぎ pilot.js・ai-link.js は写さない）。rules は無い
  { slug: "tokyo-rift", dir: "dotchan-rift", web: { only: ["index.html"] }, rules: [],
    home: {
      after: '<div class="logo"><i></i><code>TOKYO RIFT</code>',
      html: '<a class="backSite" href="https://civildot.dev/" aria-label="ドットピアにもどる">◀ ドットピア<span>にもどる</span></a>',
      css: ".backSite{padding:9px 13px;border:1px solid #7383aa;border-radius:4px;background:#0a1026ac;color:inherit;font-size:13px;line-height:1.3;text-decoration:none;white-space:nowrap}.backSite:hover,.backSite:focus-visible{border-color:#ffb078;color:#ffc193;background:#382437;outline:none}@media(max-width:670px) and (orientation:portrait){.logo i,.backSite span{display:none}.backSite{padding:8px 9px}}@media(max-width:350px){.backSite{padding:8px 5px;font-size:11px}}",
    },
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "phone1.jpg", "clip1.mp4", "clip2.mp4", "clip3.mp4"] },
  // ボイスタクト（2026-12-24）。dotchan-duel の site/ は書き出し（SITE = true。ひとりで遊ぶ分はサーバーなし、友だちとの対戦だけ voice-tact.civildot.dev につなぐ）。戻る入口は元に入っている。相棒の声 voice/ は 5 人で約 17 MB
  { slug: "voice-tact", dir: "dotchan-duel/site", rules: [],
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "shot4.jpg", "clip1.mp4", "clip2.mp4"] },
  // ふたりでだるまさん（2026-12-24）。dotchan-avatar-vrm の公開用の書き出し。相棒は VRoid のサンプル 3 人、声は AivisSpeech の mp3（約 2,600 本）。API キーの欄は任意（たたんである。キーは保存せず、選んだ会社へ直接送る）。戻る入口・クレジットは元に入っている
  { slug: "futari-daruma", dir: "dotchan-avatar-vrm/out/site/futari-daruma", rules: [],
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "shot4.jpg", "clip1.mp4", "clip2.mp4"] },
  // 声タイマン（2026-12-27。前の名前は「うたって格闘」で、slug はそのまま）。声の高さと大きさで動かす。絵 men/・音 snd/ もそのまま写し、読みこみに版の印を付ける（stamp）。オンライン対戦はつなぎ先が空なので出ない。戻る入口と noindex は元に入っている。記録の板は無い
  { slug: "utatte-kakuto", dir: "dotchan-koemane/site", rules: [], stamp: true,
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "shot4.jpg", "clip1.mp4", "clip2.mp4"] },
  // うたつわもの（仮）体験版（2026-12-27）。10 秒の歌が戦士になって自動で戦う。元は node tools/build-site.mjs の書き出しで、サーバーなしで動く。戻る入口と noindex は元に入っている。記録の板は無い
  { slug: "utatsuwamono", dir: "dotchan-uta-auto/site", rules: [], stamp: true,
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "shot4.jpg", "clip1.mp4", "clip2.mp4"] },
  // 夜明けの検問（2026-12-30）。夕方は検査、夜はゾンビから守る。元は node night/build.mjs の書き出しで、サーバーなしで動く。版の印・戻る入口・noindex は元に入っている。記録の板は無い
  { slug: "yoake-kenmon", dir: "dotchan-duel/site-night", rules: [],
    media: ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "shot4.jpg", "clip1.mp4", "clip2.mp4"] },
  // 空のドットピア（2026-12-31）。ゲームではなく、サイトのゲームが島になった 3D の町。ゲームの一覧は /games.json（src/games-json.njk）を読むので、作品を足しても写し直さなくてよい。
  // 版の印・戻る入口・noindex は元に入っている。回数の受け口にまだ登録していないので、数える1行は入れない（noCount）。紹介の絵と動画は src/img/games/sora に直に置く（ownMedia）
  { slug: "sora", dir: "dotchan-avatar-vrm/out/site/sora", rules: [], noCount: true, ownMedia: true },
  // ミーム検定（仮。2026-12-25）。dist/ をそのまま写すだけ（web/ には未確認の下書きがあるので写さない）。一覧にはまだ載せていない。
  // 見本 1 本と動物の声 4 本を公開中（2026-12-25）。ページの CSP が外への通信を止めているので、数える1行は入れない。入れるときは元の CSP から直す
  { slug: "meme-kentei", dir: "dotchan-meme/dist", asIs: true },
];
const MEDIA = ["thumb.jpg", "shot1.jpg", "shot2.jpg", "shot3.jpg", "clip1.mp4", "clip2.mp4", "clip3.mp4"];
const MEDIA_OPT = ["title.jpg"]; // あれば写す（トップ画面の絵）

/** 読みこみの道を直す: "../rules/x.mjs" → "./rules/x.js"、"../../rules/x.mjs" → "../rules/x.js"、"./x.mjs" → "./x.js" */
function relink(text) {
  text = text.replace(/(["'`])((?:\.\.\/)+)(rules|topics)\//g, (_, q, ups, d) => q + (ups.length > 3 ? ups.slice(3) : "./") + d + "/");
  text = text.replace(/(["'`])((?:\.\.?\/)[^"'`\s]*?)\.mjs\1/g, (_, q, p) => q + p + ".js" + q);
  return text;
}

function copyDir(from, to, { only, skip = [] } = {}) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (only && !only.includes(e.name)) continue;
    if (skip.includes(e.name)) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b, { skip });
    else fs.copyFileSync(a, b);
  }
}

function walk(dir, fn) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, fn);
    else fn(p);
  }
}

/** 遊ばれた回数と記録を数える1行を、全部のページの頭に入れる（もうあれば何もしない） */
const COUNT = "https://count.civildot.dev/v1/c.js";
function addCount(dst, slug) {
  walk(dst, (p) => {
    if (!p.endsWith(".html")) return;
    const h = fs.readFileSync(p, "utf8");
    if (h.includes(COUNT)) return;
    const m = h.match(/<meta name="robots" content="noindex"\s*\/?>/i);
    if (!m) throw new Error(`数える1行を足す場所が見つからない: ${p}`);
    fs.writeFileSync(p, h.replace(m[0], () => `${m[0]}\n<script src="${COUNT}" data-game="${slug}" async></script>`));
  });
}
function fixText(dst, g) {
  const p = path.join(dst, "index.html");
  for (const [a, b] of g.text || []) {
    const h = fs.readFileSync(p, "utf8");
    if (h.includes(b)) continue;
    if (h.split(a).length !== 2) throw new Error(`${g.slug}: 置きかえる文が見つからない: ${a}`);
    fs.writeFileSync(p, h.replace(a, () => b));
  }
}
/** 読みこむ js・css・json・絵・音の住所に、中身から作った版の印（?v=）を付ける。前と同じ名前のファイルが、控え（最長 4 時間）の古い物と混ざらないように */
function stamp(dst) {
  const files = [];
  walk(dst, (p) => files.push(p));
  const hash = createHash("sha256");
  for (const p of files.sort()) hash.update(path.relative(dst, p)).update(fs.readFileSync(p));
  const v = `?v=${hash.digest("hex").slice(0, 8)}`;
  for (const p of files) {
    if (!/\.(js|html)$/.test(p)) continue;
    const t = fs.readFileSync(p, "utf8");
    const n = p.endsWith(".html")
      ? t.replace(/((?:src|href)=")(\.\/[^"?#]+)"/g, (_, a, f) => `${a}${f}${v}"`)
      : t.replace(/(\bfrom\s*")(\.{1,2}\/[^"?]+)"/g, (_, a, f) => `${a}${f}${v}"`)
        .replace(/new URL\((["`])([^"`?]+\.(?:json|webp|mp3))\1, DIR\)/g, (_, q, f) => `new URL(${q}${f}${v}${q}, DIR)`);
    if (n !== t) fs.writeFileSync(p, n);
    if (/\bfrom\s*["'`]\.[^"'`?]*["'`]|import\(|, DIR\)/.test(n.replace(/new URL\([^)]*\?v=[^)]*, DIR\)/g, ""))) throw new Error(`版の印を付けられない読みこみがある: ${p}`);
  }
  return v;
}
if (process.argv[2] === "--count") {
  for (const g of GAMES.filter((g) => !g.asIs && !g.noCount)) { addCount(path.join(PLAY, g.slug), g.slug); fixText(path.join(PLAY, g.slug), g); }
  console.log("数える1行を入れた: " + GAMES.map((g) => g.slug).join(" "));
  process.exit(0);
}

const pick = process.argv.slice(2);
for (const s of pick) if (!GAMES.some((g) => g.slug === s)) throw new Error(`知らないゲーム: ${s}`);
if (!pick.length) fs.rmSync(PLAY, { recursive: true, force: true });

for (const g of GAMES) {
  if (pick.length && !pick.includes(g.slug)) continue;
  const src = path.join(SRC, g.dir);
  const dst = path.join(PLAY, g.slug);
  fs.rmSync(dst, { recursive: true, force: true });
  if (g.asIs) {
    copyDir(src, dst);
    const memes = JSON.parse(fs.readFileSync(path.join(dst, "meme", "meme.json"), "utf8"));
    if (memes.mode !== "public") throw new Error(`${g.slug}: 公開用の書き出しではない（mode: ${memes.mode}）`);
    console.log(`${g.slug}: そのまま写した（${memes.memes.map((m) => m.id).join(" ")}）`);
    continue;
  }
  if (g.exportGallery) {
    const { exportGallery } = await import(pathToFileURL(path.join(src, "tools", "export.mjs")).href);
    const r = exportGallery({ outDir: dst });
    console.log(`${g.slug}: 作品集を書き出し（作品 ${r.count} 枚・見本 ${r.refs} 枚）`);
  } else {
    copyDir(path.join(src, "web"), dst, g.web);
    fs.mkdirSync(path.join(dst, "rules"));
    for (const f of g.rules) fs.copyFileSync(path.join(src, "rules", f), path.join(dst, "rules", f.replace(/\.mjs$/, ".js")));
    for (const d of g.dirs || []) copyDir(path.join(src, d), path.join(dst, d));
    walk(dst, (p) => {
      if (!/\.(js|html)$/.test(p) || p.includes(`${path.sep}vendor${path.sep}`)) return;
      const t = fs.readFileSync(p, "utf8"), n = relink(t);
      if (n !== t) fs.writeFileSync(p, n);
    });
  }
  // 読みこむ先（import・fetch・src）が、写した中に全部あるか
  walk(dst, (p) => {
    if (!/\.(js|html)$/.test(p) || p.includes(`${path.sep}vendor${path.sep}`)) return;
    const t = fs.readFileSync(p, "utf8");
    for (const m of t.matchAll(/(?:from|import\(|fetch\(|src=)\s*["'](\.{1,2}\/[^"'?#]+)/g)) {
      const target = path.resolve(path.dirname(p), m[1]);
      if (!target.startsWith(dst) || !fs.existsSync(target)) throw new Error(`読みこむ先が無い: ${p} → ${m[1]}`);
    }
  });
  // 検索に出さない（ページの頭）
  walk(dst, (p) => {
    if (!p.endsWith(".html")) return;
    let h = fs.readFileSync(p, "utf8");
    if (h.includes('name="robots"')) return;
    const m = h.match(/<meta charset="utf-8"\s*\/?>/i);
    if (!m) throw new Error(`charset の行が無い: ${p}`);
    fs.writeFileSync(p, h.replace(m[0], m[0] + '\n<meta name="robots" content="noindex">'));
  });
  if (g.stamp) console.log(`${g.slug}: 版の印 ${stamp(dst)}`);
  if (!g.noCount) addCount(dst, g.slug);
  fixText(dst, g);
  // 戻る入口（元に無いゲームだけ）
  if (g.home) {
    const p = path.join(dst, "index.html"), h = fs.readFileSync(p, "utf8");
    if (h.includes('href="https://civildot.dev/"')) throw new Error(`${g.slug}: 元に戻る入口が付いたので、GAMES の home を外す`);
    if (h.split(g.home.after).length !== 2 || h.split("</style>").length < 2) throw new Error(`${g.slug}: 戻る入口を足す場所が見つからない`);
    fs.writeFileSync(p, h.replace("</style>", () => `${g.home.css}</style>`).replace(g.home.after, () => g.home.after + g.home.html));
  }
  if (g.ownMedia) { console.log(`${g.slug}: 写した（絵と動画はそのまま）`); continue; }
  // 絵と動画
  const img = path.join(IMG, g.slug);
  fs.rmSync(img, { recursive: true, force: true });
  fs.mkdirSync(img, { recursive: true });
  for (const f of g.media || MEDIA) fs.copyFileSync(path.join(src, "media", f), path.join(img, f));
  for (const f of MEDIA_OPT) if (fs.existsSync(path.join(src, "media", f))) fs.copyFileSync(path.join(src, "media", f), path.join(img, f));
  console.log(`${g.slug}: 写した`);
}
