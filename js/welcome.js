// The first screen for a newcomer (owner 2026-12-04, after comparing with meilleursjobs.com: "one promise, one button,
// show the product"). On Home, above the guided first visit (js/guide.js decides when: the guide is on, nothing done
// yet, and "Start" not pressed, "hk.welcome"). While it shows, Home's title is the promise (#h-home, set here; home.js
// leaves it alone). One primary button (.btn-primary): "Start" closes this screen and moves the focus to the guide's
// first step. A small demo with three tabs, built from the real product, never made-up results:
//   - CV: the ATS score of the example CV for the selected path (samplecv.js), the real scoring (atsscore.js);
//   - Offers: the sources and countries the Offers page really searches;
//   - Interview: the first question of the path's own interview content, and who can ask it.
// Nothing is stored but "hk.welcome" = "done"; nothing is sent.
import { $, h, ls } from "./lib.js";
import { t, fetchContent } from "./i18n.js";
import { path, byKind } from "./state.js";
import { extractSkills } from "./ats.js";
import { atsReport, atsView } from "./atsscore.js";
import { sampleCv } from "./samplecv.js";

const KEY = "hk.welcome";
export const welcomeDismissed = () => ls.get(KEY) === "done";
let tab = "cv";

const cvDemo = () => {
  const p = path(), keys = extractSkills(byKind("keyword").map((k) => k.title).join(" ; ")).map((s) => s.name);
  const r = atsReport(sampleCv(), { required: keys, jobTitles: p?.job_titles || [], source: "path" });
  return h("div", { class: "grid gap-3" },
    h("p", { class: "text-sm" }, h("b", {}, t("Your CV, scored out of 100")), " ",
      h("span", { class: "mute" }, t("with the fixes that add the most points first. Here, a made-up junior {path} CV:", { path: p?.name || "" }))),
    atsView(r, { compact: true }));
};
const offersDemo = () => h("div", { class: "grid gap-3 text-sm" },
  h("p", {}, h("b", {}, t("Live offers from many job boards at once")), " ",
    h("span", { class: "mute" }, t("each one scored against your CV, duplicates merged, scams and stale offers flagged."))),
  h("div", { class: "flex flex-wrap gap-1.5" }, ["Careerjet", "Adzuna", "JSearch (Google Jobs)", "Jooble", "La bonne alternance",
    "Himalayas", "Arbeitnow", t("company career pages")].map((s) => h("span", { class: "chip !py-0 text-xs" }, s))),
  h("p", { class: "mute" }, t("12 countries, France and Tunisia included · full-time jobs, internships and work-study.")));
function interviewDemo() {
  const box = h("div", { class: "grid gap-3 text-sm" },
    h("p", {}, h("b", {}, t("Practise with an AI recruiter")), " ",
      h("span", { class: "mute" }, t("who asks the real questions of your job, follows up, and scores each answer."))));
  const q = h("blockquote", { class: "rounded-xl p-3 serif text-base", style: "background:var(--panel);border:1px solid var(--line)" }, "…");
  box.append(q, h("p", { class: "mute" }, t("With Sarah, Nadhem in 3D, or Anna in a live video call (beta).")));
  const p = path();
  fetchContent("content/interview/", `${p?.id || "de"}.json`)
    .then((d) => { q.textContent = `« ${(d.role?.[0] || d.behavioral?.[0])?.q || ""} »`; })
    .catch(() => { q.remove(); });
  return box;
}
const TABS = [["cv", "CV", cvDemo], ["offers", "Offers", offersDemo], ["interview", "Interview", interviewDemo]];

// active: decided by guide.js (renderGuide). onStart: what "Start" does next (guide.js: focus the first step).
export function renderWelcome(active, onStart) {
  const root = $("#homeWelcome");
  if (!root) return;
  if (!active) { root.replaceChildren(); const lead = $("#homeLead"); if (lead) lead.hidden = false; return; }
  const title = $("#h-home");
  if (title) title.textContent = t("Land your next job, one step at a time.");
  const lead = $("#homeLead"); // the usual subtitle says the same thing as this screen: hidden while it shows
  if (lead) lead.hidden = true;
  const panel = h("div", { role: "tabpanel", id: "welcomePanel", class: "rounded-2xl p-4", style: "background:var(--soft)" });
  const bar = h("div", { role: "tablist", "aria-label": t("What HelloKhedma does"), class: "flex flex-wrap gap-1.5" });
  const show = (id) => {
    tab = id;
    for (const b of bar.children) { const on = b.dataset.tab === id; b.className = on ? "btn" : "btn-ghost"; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; }
    panel.setAttribute("aria-labelledby", `welcomeTab-${id}`);
    panel.replaceChildren(TABS.find(([k]) => k === id)[2]());
  };
  bar.append(...TABS.map(([id, label]) => h("button", { type: "button", role: "tab", id: `welcomeTab-${id}`, "data-tab": id,
    "aria-controls": "welcomePanel", onClick: () => show(id) }, t(label))));
  root.replaceChildren(h("section", { class: "panel grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-start", "aria-label": t("Welcome"), "data-welcome": "" },
    h("div", { class: "grid gap-4 content-start" },
      h("p", { class: "text-base" }, t("Live offers, a CV score with the fixes that matter, courses to close your gaps and interview practice with an AI recruiter. Free, and your CV stays on your device.")),
      h("div", { class: "flex flex-wrap items-center gap-3" },
        h("button", { type: "button", class: "btn-primary", onClick: () => { ls.set(KEY, "done"); window.dispatchEvent(new Event("hk:welcome-done")); onStart?.(); } },
          t("welcome|Start"), h("span", { "aria-hidden": "true" }, " →")),
        h("a", { href: "#/cv", class: "text-sm underline", style: "color:var(--accent-ink)" }, t("I already have a CV: score it"))),
      h("p", { class: "mute text-sm" }, t("12 career paths · English and French · no account needed"))),
    h("div", { class: "grid gap-3" }, bar, panel)));
  show(tab);
}
