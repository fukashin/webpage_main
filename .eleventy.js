module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy("src/css");
  eleventyConfig.addPassthroughCopy("src/image");
  eleventyConfig.addPassthroughCopy("src/img");
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/blog/css");
  // こたべりの特設サイト（こたべりの担当が作った1枚のページ。テンプレートとして読まず、そのまま /kotaberi/ に写す）
  eleventyConfig.addPassthroughCopy({ "static/kotaberi": "kotaberi" });
  eleventyConfig.addPassthroughCopy({ "static/kotaberi-en": "en/kotaberi" }); // 英語のページ（画像・動画は /kotaberi/ のを使う）
  eleventyConfig.addPassthroughCopy({ "static/play": "play" }); // ドットちゃんの3つのゲームの1人用（tools/copy_games.mjs で写す。作品ページは /works/<作品名>/）
  eleventyConfig.addPassthroughCopy({ "src/favicon.svg": "favicon.svg", "src/favicon.ico": "favicon.ico", "src/apple-touch-icon.png": "apple-touch-icon.png", "src/icon-32.png": "icon-32.png", "src/icon-512.png": "icon-512.png", "src/icon-192.png": "icon-192.png", "src/icon-maskable-512.png": "icon-maskable-512.png", "src/manifest.webmanifest": "manifest.webmanifest" });

  // ブログ記事（新しい順）
  eleventyConfig.addCollection("posts", function (collectionApi) {
    return collectionApi.getFilteredByGlob("src/blog/posts/*.md").sort(function (a, b) {
      return b.date - a.date;
    });
  });

  eleventyConfig.addFilter("dateFormat", function (date) {
    var d = new Date(date);
    return d.getFullYear() + "/" +
      String(d.getMonth() + 1).padStart(2, "0") + "/" +
      String(d.getDate()).padStart(2, "0");
  });

  // OGP や sitemap 用。url フィルタを通した後のパスに site.url（オリジン）を付ける
  eleventyConfig.addFilter("absolute", function (path, origin) {
    return String(origin).replace(/\/$/, "") + path;
  });

  // トップのショーケース用: 指定した作品を先頭に出し、残りは works.json の順のまま
  // トップのジャンルの列: works.json の genre が key の作品だけ
  // ジャンルの列。順位（ranking.json の items）を渡すと、今週よく遊ばれた順に並べる。順位の無い作品は、元の順でうしろへ
  eleventyConfig.addFilter("inGenre", function (works, key, items, pickOrder) {
    var at = function (w) {
      var r = (items || []).find(function (x) { return x.slug === w.slug; }), k = (pickOrder || []).indexOf(w.slug);
      return r ? r.rank : k === -1 ? 9999 : 999 + k; // 順位が無ければ、おすすめ（site.json の rankPick）を先に
    };
    return works.filter(function (w) { return w.genre === key; }).sort(function (a, b) { return at(a) - at(b); });
  });
  // 作品の、今週の順位と回数（{ slug, rank, prev, n }。無ければ null）
  eleventyConfig.addFilter("rankOf", function (items, slug) {
    return (items || []).find(function (x) { return x.slug === slug; }) || null;
  });
  // 町のおしらせ（news.json）に、ゲームの名前と https から始まる url を足す。/news.json とトップで使う
  eleventyConfig.addFilter("newsFeed", function (news, works, siteUrl) {
    return (news || []).map(function (n) {
      var w = n.game ? works.find(function (x) { return x.slug === n.game; }) : null;
      var u = /^https?:/.test(n.url || "") ? n.url : siteUrl.replace(/\/$/, "") + (n.url || "/");
      return { date: n.date, kind: n.kind, game: n.game || null, gameTitle: w ? w.title : null, title: n.title, text: n.text, url: u };
    });
  });

  // 空のドットピア（/play/sora/）が読む /games.json。形は dotchan-avatar-vrm の web/world/games.json と同じで、住所はぜんぶ https から
  eleventyConfig.addFilter("worldGames", function (works, site, boards, news) {
    var base = site.url.replace(/\/$/, ""), full = function (u) { return /^https?:/.test(u) ? u : base + encodeURI(u); };
    var games = works.filter(function (w) { return w.genre && w.play; }).map(function (w) {
      return { slug: w.slug, title: w.title, tagline: w.tagline, genre: w.genre, label: w.statusLabel || undefined, author: w.author || undefined, boards: boards[w.slug] ? true : undefined,
        play: full(w.play), about: full(w.href || "/works/" + w.slug + "/"), image: full(w.image) };
    });
    return { genres: site.genres, games: games, live: site.live.url,
      news: news.slice(0, 6).map(function (n) { return { date: n.date, kind: n.kind, game: n.game, title: n.title, text: n.text }; }) };
  });

  eleventyConfig.addFilter("featuredFirst", function (works, slug) {
    var first = works.filter(function (w) { return w.slug === slug; });
    return first.concat(works.filter(function (w) { return w.slug !== slug; }));
  });

  // トップ3: 遊べる作品を、ranking.json の順位の順に（[{ work, rank, prev, n }]）。
  // 順位のある作品が3つに足りない分は、rank を null にして site.json の rankPick の順で埋める（画面では順位を付けず「おすすめ」と出す）
  eleventyConfig.addFilter("topRanked", function (works, items, pickOrder) {
    items = items || [];
    pickOrder = pickOrder || [];
    var list = works.filter(function (w) { return w.play; }).map(function (w) {
      var r = items.find(function (x) { return x.slug === w.slug; });
      return { work: w, rank: r ? r.rank : null, prev: r ? r.prev : null, n: r ? r.n : 0 };
    });
    var pick = function (x) { var k = pickOrder.indexOf(x.work.slug); return k === -1 ? 999 : k; };
    list.sort(function (a, b) { return (a.rank || 999) - (b.rank || 999) || pick(a) - pick(b); });
    return list.slice(0, 3);
  });

  // トップの「みんなの記録」: 記録の板がある作品の、題名とページ（records.js が読む）
  eleventyConfig.addFilter("recordGames", function (works, boards) {
    var out = {};
    works.forEach(function (w) { if (boards[w.slug]) out[w.slug] = { title: w.title, href: "/works/" + w.slug + "/" }; });
    return out;
  });

  // トップの「きょうのおすすめ」: 候補の作品を、ページの中の JSON に入れる形にする
  eleventyConfig.addFilter("pickData", function (works) {
    return works.map(function (w) {
      return { slug: w.slug, title: w.title, kind: w.kind, kindLabel: w.kindLabel, year: w.year, summary: w.summary,
        image: w.image, imagePos: w.imagePos || "", href: w.href || ("/works/" + w.slug + "/"), play: w.play || "", author: w.author || "" };
    });
  });

  // 作品の組（works.json の group、組の名前は site.json の workGroups）
  eleventyConfig.addFilter("inGroup", function (works, key) {
    return works.filter(function (w) { return w.group === key; });
  });
  eleventyConfig.addFilter("pad2", function (n) { return String(n).padStart(2, "0"); });

  eleventyConfig.addFilter("youtubeThumb", function (id) {
    return "https://img.youtube.com/vi/" + id + "/hqdefault.jpg";
  });

  return {
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes",
      data: "_data"
    },
    // GitHub Pages のプロジェクトサイト（/webpage_main/）で配信するときは
    // PATH_PREFIX=/webpage_main/ を付けてビルドする。独自ドメインでは不要
    pathPrefix: process.env.PATH_PREFIX || "/",
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk"
  };
};
