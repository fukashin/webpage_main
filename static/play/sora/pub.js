// 公開用の版か。書き出し（tools/site-sora.mjs）が <html data-pub="1"> を付ける。手元では ?pub=1 で同じ見え方になる
export const PUB = document.documentElement.dataset.pub === "1" || new URLSearchParams(location.search).get("pub") === "1";
