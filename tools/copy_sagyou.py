# 皮むきのゲーム（こつこつ作業場・仮）を、スマホでの動作確認用に写す。
#   元:   G:\開発\create2\dotchan-sagyou の web/ と rules/
#   先:   static/lab/sagyou/        → civildot.dev/lab/sagyou/
#         static/lab/sagyou-rules/  → civildot.dev/lab/sagyou-rules/
# 使い方: python tools/copy_sagyou.py → npx @11ty/eleventy
# 確認用なので、作品の一覧（works.json）にもサイトマップにも載せず、どこからもリンクしない。検索にも出さない（noindex）。
# 公開版で変えるのは:
#   - rules/*.mjs を .js に名前を変える（配る側が .mjs を JavaScript として渡すか分からないため）。import の名前も合わせる
#   - web/ から rules/ を読む道（../rules/）を ../sagyou-rules/ に変える
#   - ページの頭に noindex を足す
# ゲームの中身は手で直さない。直すときは元で直して、これを流し直す。
import os, re, shutil

SRC = r"G:\開発\create2\dotchan-sagyou"
SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAB = os.path.join(SITE, "static", "lab")
DST_WEB = os.path.join(LAB, "sagyou")
DST_RULES = os.path.join(LAB, "sagyou-rules")

for d in (DST_WEB, DST_RULES):
    if os.path.isdir(d):
        shutil.rmtree(d)

shutil.copytree(os.path.join(SRC, "web"), DST_WEB, ignore=shutil.ignore_patterns("capture.js"))  # capture.js は撮影用（置かない）
os.makedirs(DST_RULES)
for name in os.listdir(os.path.join(SRC, "rules")):
    if name.endswith(".mjs"):
        shutil.copy2(os.path.join(SRC, "rules", name), os.path.join(DST_RULES, name[:-4] + ".js"))


def fix_imports(text):
    # from "../rules/x.mjs" / "../../rules/x.mjs" / "./x.mjs" の形だけを書きかえる（コメントの中の名前はそのまま）
    text = re.sub(r'(from\s+["\'])((?:\.\./)+)rules/', r'\1\2sagyou-rules/', text)
    text = re.sub(r'(from\s+["\'][^"\']+)\.mjs(["\'])', r'\1.js\2', text)
    return text


changed = 0
for root in (DST_WEB, DST_RULES):
    for dp, _, files in os.walk(root):
        for f in files:
            if not f.endswith(".js") or "vendor" in dp:
                continue
            p = os.path.join(dp, f)
            t = open(p, encoding="utf-8").read()
            n = fix_imports(t)
            if n != t:
                open(p, "w", encoding="utf-8", newline="").write(n)
                changed += 1

# 読みこみの道が残っていないか
for dp, _, files in os.walk(LAB):
    for f in files:
        if f.endswith(".js") and "vendor" not in dp:
            t = open(os.path.join(dp, f), encoding="utf-8").read()
            assert not re.search(r'from\s+["\'][^"\']*\.mjs["\']', t), f
            assert not re.search(r'from\s+["\'](?:\.\./)+rules/', t), f

# 検索に出さない
idx = os.path.join(DST_WEB, "index.html")
html = open(idx, encoding="utf-8").read()
assert '<meta charset="utf-8">' in html
if 'name="robots"' not in html:
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex, nofollow">', 1)
open(idx, "w", encoding="utf-8", newline="").write(html)

print("copied; imports rewritten in", changed, "files")
