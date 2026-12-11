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
  eleventyConfig.addPassthroughCopy({ "src/favicon.svg": "favicon.svg", "src/favicon.ico": "favicon.ico", "src/apple-touch-icon.png": "apple-touch-icon.png", "src/icon-32.png": "icon-32.png", "src/icon-512.png": "icon-512.png" });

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
  eleventyConfig.addFilter("inGenre", function (works, key) {
    return works.filter(function (w) { return w.genre === key; });
  });
  // 町のおしらせ（news.json）に、ゲームの名前と https から始まる url を足す。/news.json とトップで使う
  eleventyConfig.addFilter("newsFeed", function (news, works, siteUrl) {
    return (news || []).map(function (n) {
      var w = n.game ? works.find(function (x) { return x.slug === n.game; }) : null;
      var u = /^https?:/.test(n.url || "") ? n.url : siteUrl.replace(/\/$/, "") + (n.url || "/");
      return { date: n.date, kind: n.kind, game: n.game || null, gameTitle: w ? w.title : null, title: n.title, text: n.text, url: u };
    });
  });

  eleventyConfig.addFilter("featuredFirst", function (works, slug) {
    var first = works.filter(function (w) { return w.slug === slug; });
    return first.concat(works.filter(function (w) { return w.slug !== slug; }));
  });

  // トップ3: works.json で ranked の作品を、ranking.json の順位で並べる（[{ work, rank, prev }]）。
  // まだ集計が無いときは rank を null にして works.json の順（showcaseFirst を先頭）で返す
  // トップのランキング: ranked の作品を、集計があれば順位の順に、なければ site.json の rankPick の順に（最大3つ）
  eleventyConfig.addFilter("topRanked", function (works, items, pickOrder) {
    items = items || [];
    pickOrder = pickOrder || [];
    var list = works.filter(function (w) { return w.ranked; }).map(function (w) {
      var r = items.find(function (x) { return x.slug === w.slug; });
      return { work: w, rank: r ? r.rank : null, prev: r ? r.prev : null };
    });
    var hasData = list.some(function (x) { return x.rank; });
    var pick = function (x) { var k = pickOrder.indexOf(x.work.slug); return k === -1 ? 999 : k; };
    list.sort(function (a, b) { return hasData ? (a.rank || 999) - (b.rank || 999) : pick(a) - pick(b); });
    return list.slice(0, 3);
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
