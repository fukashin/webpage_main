// 開いたアドレスが「この PC か、家の中の網」かを見分ける（皮むきラッシュ・かってに番付の rules/host.mjs と同じ式）。
// 見る用の画面（?watch=1）は、当たるときだけサーバーにつなぐ。サイトに置いた写しでは、つながない。

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|::1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;

/** hostname（location.hostname の形）が、この PC か家の中の網なら true。 */
export function isLocalHost(hostname) {
  return LOCAL_HOST.test(String(hostname || "").toLowerCase());
}
