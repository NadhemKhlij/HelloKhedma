// Cover letter sent with each application (ROADMAP 2.7b, 2026-12-10). The letter's text stays in this browser, like the
// CV text (CLAUDE.md: personal text leaves the browser only on an explicit opt-in): "hk.coverLetters" = { [card id]:
// { text, at } }, newest MAX kept. Edited in the tracker's details dialog (tracker.js), badge "✉️ Letter" on the card,
// response rate with / without a letter in the stats. Guest import (store.js importLocalToCloud) moves each letter to
// the card's new id; deleting a card deletes its letter. Exported and cleared with the other "hk.*" entries
// (Account page). No DOM.
import { ls } from "./lib.js";

export const KEY = "hk.coverLetters", MAX = 200, TEXT_MAX = 20000;
const all = () => { try { return JSON.parse(ls.get(KEY) || "{}") || {}; } catch { return {}; } };
const write = (o) => ls.set(KEY, JSON.stringify(Object.fromEntries(
  Object.entries(o).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, MAX))));

export const letterOf = (id) => (id && all()[id]?.text) || "";
export const hasLetter = (id) => !!letterOf(id).trim();

// Empty text deletes the letter. Unchanged text keeps its date.
export function saveLetter(id, text) {
  if (!id) return;
  const o = all(), clean = String(text || "").slice(0, TEXT_MAX);
  if (!clean.trim()) { if (!(id in o)) return; delete o[id]; }
  else if (o[id]?.text === clean) return;
  else o[id] = { text: clean, at: Date.now() };
  write(o);
}
export const removeLetter = (id) => saveLetter(id, "");

// A card got a new id (guest import into the account).
export function moveLetter(from, to) {
  const o = all();
  if (!from || !to || from === to || !o[from]) return;
  o[to] = o[from]; delete o[from];
  write(o);
}
