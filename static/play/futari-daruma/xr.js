// VR（WebXR）を始める所。卓球と町で同じ物を使う
// 新しい Chrome には「Layers」という描き方が入っている。three r170 はそれを見つけると、許可を取らずに使おうとして止まる。どちらの VR も今までの描き方で足りるので、見えなくしておく
const plain = () => { if (globalThis.XRRenderState && "layers" in XRRenderState.prototype) delete XRRenderState.prototype.layers; };
let busy = null;

/** VR を始めて、始まった session を返す。途中で失敗したら、開きかけの VR を必ず閉じる（残すと、次から「もう始まっている」と断られる） */
export function openXR(gl, { foveation = 0.5 } = {}) {
  return (busy ??= (async () => {
    let ses = null;
    try { plain(); ses = await navigator.xr.requestSession("immersive-vr", { requiredFeatures: ["local-floor"] }); gl.xr.setFoveation(foveation); await gl.xr.setSession(ses); return ses; }
    catch (e) { console.error("VR を始められない", e); try { await ses?.end(); } catch {} throw e; }
    finally { busy = null; }
  })());
}

/** 画面に出す言葉 */
export const xrTrouble = (e) => (/already an active/.test(e.message) ? "前のVRが残っています。このページを開き直してから、もう一度押してください。" : "VRを始められませんでした。Questをかぶって、Linkの画面が出ている状態でもう一度押してください。") + "（" + e.name + ": " + e.message + "）";
