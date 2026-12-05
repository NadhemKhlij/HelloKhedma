// The newcomer's landing on Home (owner 2026-12-05: mock-up A "Safran" chosen, after comparing with meilleursjobs.com:
// "a stage, not a form"). js/guide.js decides when it shows: the guide is on, nothing done yet, and "Start" not pressed
// ("hk.welcome"). While it shows, html[data-landing] is set: the rest of Home (guide, summary, pulse, path cards) and,
// on phones, the top bar's path menu and theme switch are hidden by css/input.css, so the page is the landing alone.
// The page's one h1 (#h-home) is moved into the hero for the promise and put back when the landing closes.
// Layout: centred hero (free / no account / CV on the device, the promise with a saffron highlight, one primary button
// .btn-primary), three tabs over a swipeable rail of product cards, then the career paths, one section each for offers,
// CV and interview, and a closing call to action. Everything shown comes from the real product:
//   - CV: the real ATS score (atsscore.js) of the example CV for the selected path (samplecv.js), its two biggest fixes
//     and missing keywords;
//   - Offers: the sources the Offers page searches, and three example offers marked as examples (no real company);
//   - Interview: the path's own first interview question, the real interviewers' portraits (Nadhem cut out of his ivory
//     ground, icons/interviewers/nadhem-cut.webp, so he sits in the office; no fake camera tile).
// "Start" (and the closing button) closes the landing for good and moves the focus to the guide's first step.
// Nothing is stored but "hk.welcome" = "done"; nothing is sent.
import { $, h, ls } from "./lib.js";
import { t, fetchContent, skillLabel } from "./i18n.js";
import { state, path, byKind } from "./state.js";
import { extractSkills } from "./ats.js";
import { atsReport } from "./atsscore.js";
import { sampleCv } from "./samplecv.js";

const KEY = "hk.welcome";
export const welcomeDismissed = () => ls.get(KEY) === "done";
let home = null; // where #h-home lives on Home, to put it back

const IMG = "icons/interviewers/";
const check = (text) => h("li", {}, h("span", { class: "land-tick", "aria-hidden": "true" }, "✓"), text);

function cvVisual() {
  const p = path(), keys = extractSkills(byKind("keyword").map((k) => k.title).join(" ; ")).map((s) => s.name);
  const r = atsReport(sampleCv(), { required: keys, jobTitles: p?.job_titles || [], source: "path" });
  const fixes = r.checks.filter((c) => !c.ok && c.gain > 0).sort((a, b) => b.gain - a.gain).slice(0, 2);
  const line = (w, miss) => h("span", { class: `land-ln${miss ? " miss" : ""}`, style: `width:${w}%` });
  return h("div", { class: "land-stage" },
    h("div", { class: "land-sheet", "aria-hidden": "true" },
      h("b", {}, sampleCv().split("\n")[0]), h("span", {}, sampleCv().split("\n")[1]),
      ...[70, 100, 85, 60, 100, 75, 50, 90].map((w, i) => line(w, i === 3 || i === 6))),
    h("div", { class: "grid gap-2 content-start" },
      h("div", { class: "flex items-center gap-3" },
        h("div", { class: "land-ring", style: `--v:${r.score}%`, role: "img", "aria-label": t("land|ATS score: {n} out of 100", { n: r.score }) }, h("span", {}, String(r.score))),
        h("div", {}, h("b", {}, t("land|ATS score")), h("p", { class: "text-sm mute" }, t("land|Example: a made-up junior {path} CV", { path: p?.name || "" })))),
      ...fixes.map((c) => h("p", { class: "land-fix" }, h("span", {}, c.text), h("span", { class: "land-pts" }, `+${c.gain} pts`))),
      r.match.missing.length ? h("p", { class: "flex flex-wrap gap-1.5" },
        ...r.match.missing.slice(0, 3).map((s) => h("span", { class: "land-kw" }, skillLabel(s)))) : null));
}
function offersVisual() {
  const p = path(), title = p?.job_titles?.[0] || p?.name || "";
  const row = (letter, bg, name, where, tags, fit) => h("div", { class: "land-offer" },
    h("span", { class: "land-co", style: `background:${bg}`, "aria-hidden": "true" }, letter),
    h("div", { class: "min-w-0" }, h("b", {}, name), h("small", {}, where),
      h("span", { class: "land-tags" }, ...tags.map(([txt, warn]) => h("i", { class: warn ? "warn" : "" }, txt)))),
    h("span", { class: "land-fit", style: fit < 60 ? "color:var(--mute)" : "" }, `${fit} %`, h("small", {}, t("land|with your CV"))));
  return h("div", { class: "grid gap-2.5" },
    row("D", "#3d6b8f", title, "Datalyse · Lyon", [[t("land|Permanent")], ["Careerjet"]], 86),
    row("M", "#a0522d", `${t("land|Internship")} · ${title}`, "Banque Méridien · Tunis", [[t("land|Internship")], ["Adzuna"]], 74),
    row("N", "#5b6b3d", title, "Nordline · Paris", [[t("land|⚠ Online for 62 days"), true]], 58),
    h("p", { class: "text-xs mute" }, t("land|Example offers: the companies are made up.")));
}
const SOURCES = ["Careerjet", "Adzuna", "Google Jobs", "Jooble", "La bonne alternance", "Himalayas", "Arbeitnow", "Remotive"];
function callVisual(who) {
  const p = path(), q = h("p", { class: "land-bubble" }, "…");
  fetchContent("content/interview/", `${p?.id || "de"}.json`)
    .then((d) => { q.textContent = `« ${(d.role?.[0] || d.behavioral?.[0])?.q || ""} »`; })
    .catch(() => { q.remove(); });
  const anna = who === "anna";
  const call = h("div", { class: `land-call${anna ? " anna" : ""}` },
    h("span", { class: "land-live" }, t("land|Live")),
    h("img", { src: `${IMG}${anna ? "anna" : "nadhem-cut"}.webp`, alt: anna ? t("land|Anna, the video interviewer") : t("land|Nadhem, the 3D interviewer"), loading: "lazy" }));
  if (anna) return call;
  const face = (img, name) => h("span", {}, h("img", { src: `${IMG}${img}`, alt: "" }), name);
  return h("div", { class: "land-stage" }, call,
    h("div", { class: "grid gap-3 content-start" }, q,
      h("span", { class: "land-wave", "aria-hidden": "true" }, ...Array.from({ length: 24 }, (_, i) => h("i", { style: `animation-delay:${(i * 137) % 900}ms` }))),
      h("p", { class: "land-who" }, face("sarah.svg", "Sarah"), face("nadhem.webp", "Nadhem"), face("anna.webp", "Anna"))));
}

const CARDS = [
  ["cv", "CV", () => t("land|A CV scored out of 100"), () => t("land|The fixes worth the most points come first."), cvVisual, "#/cv", () => t("land|Score my CV →")],
  ["offers", "Offers", () => t("land|Every offer, one search"), () => t("land|Each offer compared with your CV. Duplicates merged, scams flagged."),
    () => h("div", { class: "land-stage" }, offersVisual(), h("p", { class: "land-srcs" }, ...SOURCES.map((s) => h("span", {}, s)))), "#/offers", () => t("land|See the offers →")],
  ["interview", "Interview", () => t("land|An interview, like the real thing"), () => t("land|An AI recruiter asks the questions of your job, follows up and scores each answer."),
    () => callVisual("nadhem"), "#/mock", () => t("land|Practise →")],
];

function rail() {
  const bar = h("div", { role: "tablist", "aria-label": t("What HelloKhedma does"), class: "land-tabs" });
  const track = h("div", { class: "land-rail" });
  const cards = CARDS.map(([id, , title, lead, visual, href, go]) => h("article", { role: "tabpanel", id: `welcomePanel-${id}`, "aria-labelledby": `welcomeTab-${id}`, class: "land-card" },
    h("h2", {}, title()), h("p", { class: "land-lead" }, lead()), visual(),
    h("p", { class: "text-center mt-4" }, h("a", { href, class: "land-go" }, go()))));
  const mark = (i) => {
    cards.forEach((c, k) => c.classList.toggle("on", k === i));
    [...bar.children].forEach((b, k) => { b.setAttribute("aria-selected", String(k === i)); b.tabIndex = k === i ? 0 : -1; });
  };
  const show = (i) => { const c = cards[i]; track.scrollTo({ left: c.offsetLeft - (track.clientWidth - c.clientWidth) / 2, behavior: "smooth" }); mark(i); };
  bar.append(...CARDS.map(([id, label], i) => h("button", { type: "button", role: "tab", id: `welcomeTab-${id}`, "data-tab": id,
    "aria-controls": `welcomePanel-${id}`, onClick: () => show(i) }, t(label))));
  track.append(...cards);
  // The card in the middle of the rail is the selected one (swiping on a phone moves the tabs too).
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) mark(cards.indexOf(e.target)); }), { root: track, threshold: 0.7 });
  cards.forEach((c) => io.observe(c));
  mark(0);
  return [h("div", { class: "text-center" }, bar), track];
}

function feature({ title, text, bullets, href, go, visual, dark, flip }) {
  return h("section", { class: `land-band${dark ? " land-dark" : ""}` },
    h("div", { class: `land-feat${flip ? " land-flip" : ""}` },
      h("div", { class: "land-frame" }, visual),
      h("div", {}, h("h2", {}, title), h("p", { class: "land-text" }, text), h("ul", { class: "land-list" }, ...bullets.map(check)),
        h("a", { href, class: "land-cta" }, go))));
}

// active: decided by guide.js (renderGuide). onStart: what "Start" does next (guide.js: focus the first step).
export function renderWelcome(active, onStart) {
  const root = $("#homeWelcome"), title = $("#h-home");
  if (!root) return;
  if (!active) {
    delete document.documentElement.dataset.landing;
    if (home && title) { title.textContent = title.textContent; home.prepend(title); home = null; }
    root.replaceChildren();
    return;
  }
  document.documentElement.dataset.landing = "";
  const start = () => { ls.set(KEY, "done"); window.dispatchEvent(new Event("hk:welcome-done")); scrollTo({ top: 0 }); onStart?.(); };
  const n = state.paths.length || 12;
  const hero = h("div", { class: "land-hero land-band" },
    h("p", {}, h("span", { class: "land-pill" }, h("span", { class: "land-dot", "aria-hidden": "true" }), t("land|Free · no account · your CV stays on your device"))));
  if (title) {
    if (!home) home = title.parentElement;
    title.replaceChildren(t("land|The all-in-one toolkit to"), " ", h("span", { class: "land-hl" }, t("land|land your next role.")));
    hero.append(title);
  }
  hero.append(
    h("p", { class: "land-sub" }, t("land|Offers from more than 10 sources in one search, a CV scored and fixed, and interview practice with an AI recruiter. All in one place.")),
    h("button", { type: "button", class: "btn-primary land-start", onClick: start }, t("welcome|Start"), h("span", { "aria-hidden": "true" }, " →")),
    h("p", { class: "land-proof" }, t("land|{n} career paths · English and French · France, Tunisia and 10 more countries", { n })),
    ...rail());
  root.replaceChildren(h("div", { class: "land", "data-welcome": "" },
    hero,
    h("section", { class: "land-band text-center", "aria-label": t("land|Career paths") },
      h("h2", { class: "land-small" }, t("land|Made for {n} career paths", { n })),
      h("p", { class: "land-paths" }, ...state.paths.map((p) => h("span", {}, p.name)))),
    feature({ dark: true, title: t("land|Offers from more than 10 sources, in one search."),
      text: t("land|No need to open ten sites. HelloKhedma searches them for you and ranks each offer against your CV."),
      bullets: [t("land|Jobs, internships and work-study"), t("land|Duplicates merged, dubious offers flagged"), t("land|Your applications tracked on a board")],
      href: "#/offers", go: t("land|Find offers →"), visual: offersVisual() }),
    feature({ flip: true, title: t("land|A CV that finally gets through the filters."),
      text: t("land|The ATS score tells you what is missing, in order. The CV maker makes a PDF the robots can read."),
      bullets: [t("land|The keywords of your job"), t("land|The lines to strengthen, one by one"), t("land|A clean one-column PDF")],
      href: "#/cv", go: t("land|Score my CV →"), visual: cvVisual() }),
    feature({ title: t("land|Practise before the real interview."),
      text: t("land|Sarah, Nadhem in 3D or Anna on a video call ask the questions of your job. You answer out loud."),
      bullets: [t("land|Follow-ups like a real recruiter"), t("land|A score and a stronger answer for each question"), t("land|Your voice transcribed on your device (Sarah and Nadhem)")],
      href: "#/mock", go: t("land|Take an interview →"), visual: callVisual("anna") }),
    h("section", { class: "land-band land-end text-center" },
      h("h2", {}, t("land|Ready to find the right job?")),
      h("button", { type: "button", class: "land-cta", onClick: start }, t("land|Start for free →")),
      h("p", { class: "land-proof" }, t("land|No account · your CV stays on your device")))));
}
