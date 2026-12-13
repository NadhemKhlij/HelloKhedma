// Certifications tracker (ROADMAP 4.6, 2026-12-13): "My certifications" on the Training page. Plan a certification,
// book the exam (date, .ics file with a reminder the day before), record it as passed (date, credential link).
// The path's roadmap steps of kind "certification" are offered as one-click suggestions; a passed certification
// linked to a step ticks that step (training.js stepDone). Storage: "hk.certs" in this browser, synced to the account
// of a signed-in user by learnsync.js (learning_sync, no migration). Shape: { [id]: { name, status: "planned" |
// "booked" | "passed", date: "YYYY-MM-DD" | "", url, step?, at, gone? } }; ids "step:<step id>" or "c:<random>".
// Every change stamps a numeric "at", so learnsync's merge keeps the latest version of each certification whole;
// a removed one stays as { gone: true, at } so it does not come back from another device.
import { h, ls, download, safeUrl, toast } from "./lib.js";
import { t, tn, LOCALE } from "./i18n.js";

const KEY = "hk.certs";
export const STATUSES = { planned: "Planned", booked: "Exam booked", passed: "Passed" };

export function loadCerts() {
  try { const v = JSON.parse(ls.get(KEY) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
function saveAll(all) { ls.set(KEY, JSON.stringify(all)); }
export function saveCert(id, patch) {
  const all = loadCerts();
  all[id] = { ...(all[id] && !all[id].gone ? all[id] : { status: "planned", date: "", url: "" }), ...patch, at: Date.now() };
  delete all[id].gone;
  saveAll(all);
  return all[id];
}
export function removeCert(id) {
  const all = loadCerts();
  all[id] = { gone: true, at: Date.now() };
  saveAll(all);
}
// Certifications still listed, the next exams first, then the planned ones, then the passed ones (latest first).
export function listCerts(all = loadCerts()) {
  const rank = { booked: 0, planned: 1, passed: 2 };
  return Object.entries(all).filter(([, c]) => c && !c.gone && c.name).map(([id, c]) => ({ id, ...c }))
    .sort((a, b) => (rank[a.status] ?? 1) - (rank[b.status] ?? 1)
      || (a.status === "passed" ? (b.date || "").localeCompare(a.date || "") : (a.date || "9999").localeCompare(b.date || "9999"))
      || a.name.localeCompare(b.name));
}
export const certPassed = (stepId, all = loadCerts()) => all[`step:${stepId}`]?.status === "passed" && !all[`step:${stepId}`]?.gone;

// Whole days from today to a "YYYY-MM-DD" date (negative = past), in local time.
export function daysUntil(date, now = new Date()) {
  const [y, m, d] = String(date || "").split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(y, m - 1, d) - today) / 86_400_000);
}

// All-day calendar event for the exam, with a reminder the day before (the .ics text stays in English, like the tracker's).
const icsText = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
export function certIcs(c, now = new Date()) {
  const day = c.date.replace(/-/g, "");
  const [y, m, d] = c.date.split("-").map(Number), next = new Date(Date.UTC(y, m - 1, d + 1));
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HelloKhedma//Certifications//EN", "BEGIN:VEVENT",
    `UID:cert-${String(c.id).replace(/[^\w-]/g, "")}@hellokhedma`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
    `SUMMARY:${icsText(`Certification exam: ${c.name}`)}`, "DESCRIPTION:Added from HelloKhedma",
    "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", `DESCRIPTION:${icsText(`Exam tomorrow: ${c.name}`)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

const fmtDate = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" }); };
function when(c) {
  if (!c.date) return c.status === "booked" ? t("Add the exam date to get a countdown.") : "";
  const n = daysUntil(c.date);
  if (c.status === "passed") return t("Passed on {date}", { date: fmtDate(c.date) });
  if (c.status !== "booked") return t("Target: {date}", { date: fmtDate(c.date) });
  if (n === 0) return t("Exam today. Good luck!");
  if (n < 0) return t("The exam date has passed: did you pass?");
  return tn(n, "Exam in {n} day ({date})", "Exam in {n} days ({date})", { date: fmtDate(c.date) });
}

// One certification: status, date, credential link (passed), calendar file (booked), remove.
function certRow(c, redraw) {
  const save = (patch) => { saveCert(c.id, patch); redraw(); };
  const uid = `cert-${c.id.replace(/[^\w-]/g, "_")}`;
  const status = h("select", { id: `${uid}-st`, class: "input !w-auto !py-1", onChange: (e) => save({ status: e.target.value }) },
    Object.entries(STATUSES).map(([v, label]) => h("option", { value: v, selected: c.status === v }, t(label))));
  const date = h("input", { id: `${uid}-d`, type: "date", class: "input !w-auto !py-1", value: c.date || "", onChange: (e) => save({ date: e.target.value }) });
  const link = c.status === "passed" ? h("label", { class: "text-sm grid gap-1 sm:col-span-2", for: `${uid}-u` }, t("Credential link (optional)"),
    h("input", { id: `${uid}-u`, type: "url", class: "input !py-1", placeholder: "https://", value: c.url || "",
      onChange: (e) => { const u = e.target.value.trim(); if (u && !safeUrl(u)) { toast(t("Enter a link starting with https://")); return; } save({ url: u }); } })) : null;
  const n = daysUntil(c.date), late = c.status === "booked" && n != null && n < 0;
  const credential = c.status === "passed" && safeUrl(c.url);
  return h("li", { class: "rounded-xl p-3 grid gap-2", style: "background:var(--bg);border:1px solid var(--line)", "data-cert": c.id },
    h("div", { class: "flex flex-wrap items-center gap-2" },
      h("b", { class: "min-w-0" }, c.status === "passed" ? `🏅 ${c.name}` : c.name),
      h("span", { class: "chip !py-0 text-xs" }, t(STATUSES[c.status] || "Planned")),
      h("span", { class: "text-sm", style: late ? "color:var(--warn)" : "color:var(--mute)" }, when(c))),
    h("div", { class: "grid gap-2 sm:grid-cols-2" },
      h("label", { class: "text-sm grid gap-1", for: `${uid}-st` }, t("Status"), status),
      h("label", { class: "text-sm grid gap-1", for: `${uid}-d` }, c.status === "passed" ? t("Date passed") : c.status === "booked" ? t("Exam date") : t("Target date"), date),
      link),
    h("div", { class: "flex flex-wrap gap-2" },
      late ? h("button", { type: "button", class: "btn !py-1.5", onClick: () => save({ status: "passed" }) }, t("✓ I passed")) : null,
      c.status === "booked" && c.date ? h("button", { type: "button", class: "btn-ghost !py-1.5",
        onClick: () => download(`exam-${c.name.replace(/\W+/g, "-").slice(0, 40)}.ics`, certIcs(c), "text/calendar") }, t("📅 Add to calendar")) : null,
      credential ? h("a", { href: credential, target: "_blank", rel: "noopener noreferrer", class: "btn-ghost !py-1.5" }, t("View credential ↗")) : null,
      h("button", { type: "button", class: "btn-ghost !py-1.5 ml-auto", "aria-label": t("Remove \"{name}\"", { name: c.name }),
        onClick: () => { removeCert(c.id); redraw(); } }, t("Remove"))),
    c.status === "passed" ? h("p", { class: "mute text-xs" }, t("Put it in the Certifications section of your CV and on LinkedIn.")) : null);
}

// The panel. steps: the path's roadmap steps (certification ones become suggestions); onChange: redraw what depends
// on it (roadmap ticks, Home).
export function renderCerts(root, steps, onChange = () => {}) {
  if (!root) return;
  const redraw = () => { renderCerts(root, steps, onChange); onChange(); };
  const all = loadCerts(), mine = listCerts(all);
  const suggest = steps.filter((s) => s.kind === "certification" && (!all[`step:${s.id}`] || all[`step:${s.id}`].gone));
  const input = h("input", { id: "certName", class: "input !py-1.5", maxlength: "120", placeholder: t("e.g. AWS Cloud Practitioner") });
  const add = (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    saveCert(`c:${crypto.randomUUID().slice(0, 8)}`, { name });
    redraw();
  };
  root.replaceChildren(
    mine.length ? h("ul", { class: "grid gap-2 mb-3" }, mine.map((c) => certRow(c, redraw)))
      : h("p", { class: "mute text-sm mb-3" }, t("No certification yet. Pick one from your roadmap or add your own.")),
    suggest.length ? h("div", { class: "mb-3" },
      h("p", { class: "text-sm font-medium mb-1" }, t("From your roadmap")),
      h("div", { class: "flex flex-wrap gap-2" }, suggest.map((s) => h("button", { type: "button", class: "chip", "data-cert-suggest": s.id,
        onClick: () => { saveCert(`step:${s.id}`, { name: s.title, step: s.id }); redraw(); } }, `＋ ${s.title}`)))) : null,
    h("form", { class: "flex flex-wrap items-end gap-2", onSubmit: add },
      h("label", { class: "text-sm grid gap-1 flex-1 min-w-[200px]", for: "certName" }, t("Another certification"), input),
      h("button", { type: "submit", class: "btn !py-1.5" }, t("Add"))));
}
