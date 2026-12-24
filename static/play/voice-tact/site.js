// サイトに置く版か（tools/build_site.mjs が true に書きかえる）。true のとき、サーバー（/api）は使わず、辞書はこのブラウザーの中だけに残す
export const SITE = true;
// 対戦のサーバーと、話し方の版（画面とサーバーで合わないときは、読み直してもらう。やりとりの形を変えたら 1 つ上げる）
export const NET_URL = "wss://voice-tact.civildot.dev", NETV = 1;
