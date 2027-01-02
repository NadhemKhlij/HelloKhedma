// Learning progress synced between the devices of a signed-in user (training step 1, 2026-11-06): lessons done,
// quiz best scores, flashcards known, exercises solved, project steps, XP and study days, last course, interview
// ratings, STAR stories and checklist, study and application goals, flashcard reviews and skill checks (srs.js),
// Interview coach answers (coach.js), interview prep per application (prep.js), certifications (certs.js), and on the Offers page (2026-12-21,
// ROADMAP engineering hygiene): hidden and seen offers, saved searches, followed companies (offers.js, companies.js).
// Guests keep everything in this browser only.
// Storage: the user's own row of learning_sync (RLS; migration 20261106000100_learning_sync_reports.sql): data =
// the stored strings by localStorage key, stamps = when each key last changed. CVs are not here (opt-in cvsync.js).
// Merge, key by key, so progress made on two devices is never lost:
//   - lists of ids (lessons, projects, checklist, hidden / seen offers…): union; inside objects, numbers keep the highest (quiz best, XP,
//     activity per day) and lists are united (flashcards known, exercises solved);
//   - records with a numeric "at" on both sides (a card's review, a skill check, srs.js): the later "at" wins whole,
//     so a card missed on one device really goes back to box 1;
//   - anything else (stories, ratings values, goals, last course, saved searches, followed companies): the most recent
//     change wins, so a search or company removed on one device stays removed.
//   Consequence: something un-ticked on one device can come back from another; ticking is what matters for progress.
//   - hidden offers are the exception ("Unhide" must last): a three-way merge with the list as it was after the last sync
//     (SET_KEYS, BASE, mergeSet, 2027-01-02) keeps what either side added and drops what either side removed.
// Runs on sign-in, when the app comes back to the foreground and 2 s after a local change (lib.js onStore). After a
// merge that changed this device, "hk:learning-synced" tells the pages to redraw. Without the migration it stays off.
import { ls, onStore } from "./lib.js";
import { sb } from "./supabase.js";

export const LEARNING_KEYS = ["hk.lessons", "hk.quiz", "hk.cards", "hk.exercises", "hk.projects", "hk.activity",
  "hk.lastCourse", "hk.iv.ratings", "hk.iv.stories", "hk.iv.checklist", "hk.hours", "hk.weeklyGoal", "hk.srs", "hk.placement",
  "hk.coach", // Interview coach answers (coach.js, 2026-12-05)
  "hk.prep", // interview prep per application (prep.js, 2026-12-09)
  "hk.offers.hidden", "hk.offers.seen", "hk.savedSearches", "hk.watchlist", // Offers page (offers.js, companies.js, 2026-12-21)
  "hk.certs"]; // certifications tracker (certs.js, 2026-12-13)
const WATCHED = new Set(LEARNING_KEYS), STAMPS = "hk.learnsync.stamps";
// Lists of ids where a removal counts, and their value after the last sync on this device: { user, <key>: stored string }.
const SET_KEYS = ["hk.offers.hidden"], BASE = "hk.learnsync.base";
let user = null, timer = 0, applying = false, available = true;

const parseJson = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
const stamps = () => parseJson(ls.get(STAMPS) || "{}") || {};
const time = (v) => Date.parse(v || 0) || 0;
const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const primitives = (arr) => arr.every((x) => x === null || typeof x !== "object");

// Deep merge of two stored values (see the header). aNewer: a changed more recently than b.
function mergeDeep(a, b, aNewer) {
  if (Array.isArray(a) && Array.isArray(b)) return primitives(a) && primitives(b) ? [...new Set([...a, ...b])] : aNewer ? a : b;
  if (isObj(a) && isObj(b) && typeof a.at === "number" && typeof b.at === "number") return a.at >= b.at ? a : b;
  if (isObj(a) && isObj(b)) {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in a)) out[k] = b[k];
      else if (!(k in b)) out[k] = a[k];
      else if (typeof a[k] === "number" && typeof b[k] === "number") out[k] = Math.max(a[k], b[k]);
      else out[k] = mergeDeep(a[k], b[k], aNewer);
    }
    return out;
  }
  return aNewer ? a : b;
}
// Merge of one key: stored strings in, stored string out.
export function mergeStored(localStr, remoteStr, localNewer) {
  if (localStr == null) return remoteStr;
  if (remoteStr == null) return localStr;
  const a = parseJson(localStr), b = parseJson(remoteStr);
  if ((Array.isArray(a) && Array.isArray(b)) || (isObj(a) && isObj(b))) return JSON.stringify(mergeDeep(a, b, localNewer));
  return localNewer ? localStr : remoteStr; // plain values ("5" hours, a story list…): the newer one
}

// Lists of records whose newer copy wins, but which existed on devices before they were synced (2026-12-21): the first
// sync of such a key on a device (no local stamp yet) unites both lists by id instead, so nothing followed or saved on
// either device is lost. After that, the most recent change wins (a removal stays removed).
const FIRST_UNION = {
  "hk.watchlist": { id: (e) => `${e.provider}:${e.slug}:${e.country || ""}` },
  "hk.savedSearches": { id: (s) => [s.query, s.location, s.provider, s.country].join("|"), max: 8 },
};
export function uniteStored(localStr, remoteStr, { id, max = Infinity }) {
  const a = parseJson(localStr), b = parseJson(remoteStr);
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  const seen = new Set(), out = [];
  for (const x of [...b, ...a]) { const k = x && typeof x === "object" ? id(x) : JSON.stringify(x); if (!seen.has(k)) { seen.add(k); out.push(x); } }
  return JSON.stringify(out.slice(0, max));
}

// Three-way merge of a list of ids: everything on either side, minus what one side removed since baseStr (the list after
// the last sync). Without a usable base or one of the lists: null, the caller then unites them (mergeStored).
export function mergeSet(localStr, remoteStr, baseStr) {
  const a = parseJson(localStr), b = parseJson(remoteStr), base = parseJson(baseStr);
  if (![a, b, base].every(Array.isArray)) return null;
  const inA = new Set(a), inB = new Set(b), removed = new Set(base.filter((x) => !inA.has(x) || !inB.has(x)));
  return JSON.stringify([...new Set([...a, ...b])].filter((x) => !removed.has(x)));
}

// Local changes: remember when, and push soon (signed in only).
onStore((k) => {
  if (applying || !WATCHED.has(k)) return;
  ls.set(STAMPS, JSON.stringify({ ...stamps(), [k]: new Date().toISOString() }));
  if (!user || !available) return;
  clearTimeout(timer);
  timer = setTimeout(() => sync().catch((e) => console.warn("Learning sync:", e.message)), 2000);
});

// Called by app.js when the signed-in user changes (null when signed out).
export async function learnSyncUser(u) {
  user = u || null;
  available = true;
  if (user) await sync();
}

export async function sync() {
  if (!user || !available) return;
  const { data, error } = await sb.from("learning_sync").select("data, stamps").maybeSingle();
  if (error) { available = false; return; } // table missing (migration not run yet) or offline: stay local
  const remote = data?.data || {}, rStamps = data?.stamps || {}, lStamps = stamps();
  const merged = {}, mStamps = {};
  let localChanged = false;
  const saved = parseJson(ls.get(BASE) || "{}"), base = saved?.user === user.id ? saved : {}; // another account's base says nothing
  for (const k of LEARNING_KEYS) {
    const local = ls.get(k), lt = time(lStamps[k]), rt = time(rStamps[k]);
    const first = FIRST_UNION[k] && !lStamps[k] && local != null && remote[k] != null;
    const value = (first && uniteStored(local, remote[k], FIRST_UNION[k])) || (SET_KEYS.includes(k) && mergeSet(local, remote[k], base[k])) || mergeStored(local, remote[k] ?? null, lt >= rt);
    if (value == null) continue;
    merged[k] = value;
    mStamps[k] = new Date(Math.max(lt, rt) || Date.now()).toISOString();
    if (value !== local) {
      applying = true;
      try { ls.set(k, value); } finally { applying = false; }
      localChanged = true;
    }
  }
  ls.set(STAMPS, JSON.stringify({ ...lStamps, ...mStamps }));
  if (localChanged) window.dispatchEvent(new CustomEvent("hk:learning-synced"));
  const same = data && LEARNING_KEYS.every((k) => (remote[k] ?? null) === (merged[k] ?? null));
  if (!same) {
    const { error: e2 } = await sb.from("learning_sync")
      .upsert({ user_id: user.id, data: merged, stamps: mStamps, updated_at: new Date().toISOString() });
    if (e2) throw e2;
  }
  // Only once the account has the merged lists: a failed send must not turn a local removal into "already synced".
  ls.set(BASE, JSON.stringify({ user: user.id, ...Object.fromEntries(SET_KEYS.filter((k) => merged[k] != null).map((k) => [k, merged[k]])) }));
}

// The account's copy, for the data export.
export async function learnSyncExport() {
  if (!user) return null;
  const { data } = await sb.from("learning_sync").select("*").maybeSingle();
  return data || null;
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && user && available) sync().catch(() => {});
});
