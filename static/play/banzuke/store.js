// このブラウザの中に残す物（localStorage）。決まりは rules/record.mjs。

import { readSave, blankSave } from "./rules/record.js";

const KEY = "banzuke-save-v1";
const SOUND = "banzuke-sound";

export function loadSave() {
  try {
    return readSave(localStorage.getItem(KEY));
  } catch {
    return blankSave();
  }
}
export function keepSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {}
}
export function soundOn() {
  try {
    return localStorage.getItem(SOUND) !== "0";
  } catch {
    return true;
  }
}
export function setSound(on) {
  try {
    localStorage.setItem(SOUND, on ? "1" : "0");
  } catch {}
}
