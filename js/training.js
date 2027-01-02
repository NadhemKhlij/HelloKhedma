// Training page (#/training): learning tracks and steps (Supabase training_tracks / training_steps), step progress
// (guests: "hk.progress.v2"; signed in: step_progress, guest progress imported on sign-in by app.js), the weekly
// study plan ("hk.hours" h/week; week 1 = this week; header, "Next up", track totals and plan all use stepHours()), tools, tips, the course list (courses.js) and the portfolio projects (projects.js).
// Tracks are drawn as a roadmap (done / current / upcoming nodes); "My learning" shows the streak, XP and the course to
// resume (activity.js), then "Learn smarter": the flashcards due for review (#/review) and the skill check
// (#/skillcheck), srs.js. The study plan leaves out the courses whose skill check was passed. Ticking a step adds XP.
// A step with a course_id (migration 20261109000600, seed "HelloKhedma courses on the roadmaps") opens our course and shows
// its progress; its outside resource becomes an optional extra. It counts as done when ticked or when the course is
// finished (stepDone), and the study plan lists each course once, with the time left in it.
// "My certifications" (certs.js, ROADMAP 4.6): a passed certification linked to a certification step also ticks it.
import { $, h, safeUrl, ls } from "./lib.js";
import { activityStrip, lastCourse, logActivity, streak } from "./activity.js";
import { t, tn, LOCALE, localize } from "./i18n.js";
import { sb } from "./supabase.js";
import { state, byKind, fail } from "./state.js";
import { extractSkills } from "./ats.js";
import { renderCourseList, courseForSkill, courseMeta } from "./catalog.js";
import { renderHome } from "./home.js";
import { renderProjectList } from "./projects.js";
import { dueCards, passedCourses } from "./srs.js";
import { certPassed, renderCerts } from "./certs.js";

export const PROG_KEY = "hk.progress.v2";
const LEVEL = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
const KIND = { learn: "Learn", practice: "Practice", project: "Project", certification: "Certification" };
export const stepsOf = (tr) => tr.training_steps || [];
let waitedCourses = false;
// Our course for a step (null without one, or when the course list is not loaded yet).
export const stepCourse = (s) => (s.course_id ? courseMeta(s.course_id) : null);
export const stepDone = (s) => state.done.has(s.id) || (stepCourse(s)?.done ?? 0) >= 1 || (s.kind === "certification" && certPassed(s.id));

export async function loadTracks() {
  const { data, error } = await sb.from("training_tracks")
    .select("*, training_steps(*)").eq("path_id", state.pathId)
    .order("sort_order").order("sort_order", { referencedTable: "training_steps" });
  if (error) throw error;
  state.tracks = localize(data, ["title", "summary", "outcome"]);
  for (const tr of state.tracks) localize(tr.training_steps, ["title", "description"]);
}

export async function loadProgress() {
  state.done = new Set();
  if (!state.user) {
    try { JSON.parse(ls.get(PROG_KEY) || "[]").forEach((id) => state.done.add(id)); } catch { /* ignore */ }
    return;
  }
  const { data } = await sb.from("step_progress").select("step_id").eq("done", true);
  (data || []).forEach((r) => state.done.add(r.step_id));
}

async function toggleStep(id, done) {
  if (done && !state.done.has(id)) logActivity(10);
  done ? state.done.add(id) : state.done.delete(id);
  renderLearn();
  if (state.user) {
    const { error } = await sb.from("step_progress").upsert({ user_id: state.user.id, step_id: id, done, updated_at: new Date().toISOString() });
    if (error) fail(error);
  } else {
    ls.set(PROG_KEY, JSON.stringify([...state.done]));
  }
}

// Hours, one source for every figure on the page (audit 2026-11-23, P2: the header, "Next up", the track totals and the
// study plan disagreed: 15 vs 12 weeks, Linux Journey 8 h vs 3.5 h, a 20 h track whose steps made 16 h). A step that
// opens one of our courses takes the course's computed time (index minutes; what is left of it when `left`), any other
// step its estimate; a course is counted once even when several steps open it.
const half = (h) => Math.max(0.5, Math.round(h * 2) / 2);
export function stepHours(s, left = false) {
  const c = stepCourse(s);
  return c ? half((c.minutes / 60) * (left ? 1 - c.done : 1)) : Number(s.est_hours) || 1;
}
function sumHours(steps, left = false) {
  const seen = new Set();
  return steps.reduce((a, s) => { const c = stepCourse(s); if (c) { if (seen.has(c.id)) return a; seen.add(c.id); } return a + stepHours(s, left); }, 0);
}

function stepRow(s) {
  const url = safeUrl(s.url), on = stepDone(s), course = stepCourse(s);
  const box = h("button", { type: "button", class: `check ${on ? "on" : ""}`, "aria-pressed": String(on),
    "aria-label": t("Mark \"{title}\" as done", { title: s.title }), onClick: () => toggleStep(s.id, !on) }, on ? "✓" : "");
  const badge = (txt) => h("span", { class: "chip !py-0 text-xs" }, txt);
  const hours = stepHours(s);
  const extra = course && url && s.provider !== "HelloKhedma"; // the outside resource, now optional
  return h("li", { class: "flex gap-3 rounded-xl p-2 -mx-2 hover:bg-[var(--soft)]" }, box, h("div", { class: "min-w-0" },
    course ? h("a", { href: `#/course/${course.id}`, class: `font-medium underline underline-offset-2 ${on ? "mute line-through" : ""}` }, `📘 ${s.title}`)
      : url ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: `font-medium underline underline-offset-2 ${on ? "mute line-through" : ""}` }, `${s.title} ↗`)
      : h("b", { class: on ? "mute line-through" : "" }, s.title),
    h("p", { class: "mute text-sm" }, s.description),
    course ? h("p", { class: "text-sm mt-1" }, h("span", { style: "color:var(--accent-ink)", class: "font-medium" },
      course.done >= 1 ? t("✓ HelloKhedma course finished") : course.done > 0 ? t("HelloKhedma course · {n}% done", { n: Math.round(course.done * 100) }) : t("HelloKhedma course: lessons, exercises and quiz here")),
      extra ? h("span", { class: "mute" }, " · ", h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: "underline" }, t("also: {provider} ↗", { provider: s.provider }))) : null) : null,
    h("div", { class: "flex flex-wrap gap-1.5 mt-1" },
      badge(KIND[s.kind] ? t(KIND[s.kind]) : s.kind), s.provider && !course ? badge(t(s.provider)) : null, // "Your repo", "Your notes"… are translated; real providers stay
      badge(`${hours} h`), badge(course || s.is_free ? t("Free") : t("Paid")))));
}

// One roadmap node: status dot on the line, the track as a collapsible card.
function trackCard(tr, status, i) {
  const steps = stepsOf(tr), n = steps.filter(stepDone).length;
  const pct = steps.length ? Math.round((n / steps.length) * 100) : 0;
  const hours = sumHours(steps);
  const dot = status === "done" ? ["✓", "background:var(--ok-fill);color:#fff"]
    : status === "current" ? [String(i + 1), "background:var(--accent-fill);color:#fff;box-shadow:0 0 0 5px color-mix(in srgb,var(--accent) 22%,transparent)"]
    : [String(i + 1), "background:var(--panel);border:1px solid var(--line);color:var(--mute)"];
  return h("li", { class: "roadmap-item relative pl-12" },
    h("span", { class: "absolute left-0 top-3 w-9 h-9 rounded-full grid place-items-center text-sm font-semibold z-[1]", style: dot[1], "aria-hidden": "true" }, dot[0]),
    h("details", { class: "panel !p-0 !shadow-none", open: state.open.has(tr.id),
      onToggle: (e) => { e.target.open ? state.open.add(tr.id) : state.open.delete(tr.id); } },
      h("summary", { class: "cursor-pointer p-4 grid gap-2 list-none" },
        h("div", { class: "flex flex-wrap items-center gap-2" },
          h("b", { class: "text-base" }, tr.title),
          h("span", { class: "chip !py-0 text-xs" }, LEVEL[tr.level] ? t(LEVEL[tr.level]) : tr.level),
          status === "current" ? h("span", { class: "badge" }, t("You are here")) : null,
          h("span", { class: "mute text-sm ml-auto" }, t("{done}/{all} steps · {hours} h", { done: n, all: steps.length, hours: Math.round(hours) }))),
        h("div", { class: "h-1.5 rounded-full", style: "background:var(--line)" },
          h("div", { class: "h-1.5 rounded-full", style: `width:${pct}%;background:${pct === 100 ? "var(--ok)" : "var(--accent)"};transition:width .4s ease` }))),
      h("div", { class: "px-4 pb-4 grid gap-3" },
        tr.summary ? h("p", { class: "text-sm mute" }, tr.summary) : null,
        tr.outcome ? h("p", { class: "text-sm rounded-xl p-3", style: "background:var(--soft)" }, h("b", {}, t("You will be able to: ")), tr.outcome) : null,
        h("ul", { class: "grid gap-1" }, steps.map(stepRow)))));
}

function renderTracks() {
  // Steps with a course need the course list (progress, time): drawn again once it is loaded.
  if (!waitedCourses && state.tracks.some((tr) => stepsOf(tr).some((x) => x.course_id && !stepCourse(x)))) {
    waitedCourses = true;
    import("./router.js").then((m) => m.coursesReady).then(() => { renderTracks(); renderStudyPlan(); renderHome(); });
  }
  const all = state.tracks.flatMap(stepsOf);
  if (!state.openInit && state.tracks.length) {
    const first = state.tracks.find((tr) => stepsOf(tr).some((s) => !stepDone(s))) || state.tracks[0];
    state.open = new Set([first.id]);
    state.openInit = true;
  }
  const left = all.filter((s) => !stepDone(s));
  // The same items and weeks as the study plan below, so both say the same thing.
  const perWeek = Math.max(1, Number($("#hoursPerWeek").value) || 5), plan = planItems();
  const hoursLeft = plan.reduce((a, x) => a + x.hours, 0), weeks = packWeeks(plan, perWeek).length;
  $("#progress").textContent = all.length
    ? tn(weeks, "{done}/{all} steps done · about {left} h left · roughly {n} week at {perWeek} h/week",
        "{done}/{all} steps done · about {left} h left · roughly {n} weeks at {perWeek} h/week", {
        done: all.length - left.length, all: all.length, left: Math.round(hoursLeft), perWeek })
    : t("No tracks for this path yet.");
  const next = left[0], nextCourse = next && stepCourse(next), url = next && !nextCourse && safeUrl(next.url);
  $("#nextUp").replaceChildren(...(next
    ? [h("div", { class: "flex flex-wrap items-center gap-3 rounded-xl p-3", style: "background:color-mix(in srgb,var(--accent) 10%,var(--panel));border:1px solid color-mix(in srgb,var(--accent) 35%,transparent)" },
        h("span", { class: "text-sm" }, h("span", { class: "mute" }, t("Next up: ")), h("b", {}, next.title), h("span", { class: "mute" }, ` · ${stepHours(next, true)} h`)),
        h("span", { class: "flex gap-2 ml-auto" },
          nextCourse ? h("a", { href: `#/course/${nextCourse.id}`, class: "btn !py-1.5" }, nextCourse.done > 0 ? t("Continue the course") : t("Start the course"))
            : url ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: "btn !py-1.5" }, t("Open ↗")) : null,
          h("button", { type: "button", class: "btn-ghost !py-1.5", onClick: () => toggleStep(next.id, true) }, t("✓ Done"))))]
    : all.length ? [h("p", { class: "text-sm" }, t("Every step is done. Time to apply!"))] : []));
  const current = state.tracks.find((tr) => stepsOf(tr).some((s) => !stepDone(s)));
  $("#tracks").replaceChildren(h("ol", { class: "roadmap grid gap-3" }, state.tracks.map((tr, i) => trackCard(tr,
    stepsOf(tr).length && stepsOf(tr).every(stepDone) ? "done" : tr === current ? "current" : "todo", i))));
  renderHub();
  renderStudyPlan();
  renderCerts($("#certs"), all, () => { renderTracks(); renderHome(); });
}

// "My learning": streak, XP, this week's study days and the course to resume.
function renderHub() {
  // Resume a course of the active path (audit 2026-11-23, P2: an AI-track course showed on Application Support): the
  // last course opened if it belongs to this path, else the path's most advanced unfinished course, else nothing.
  const onPath = (x) => x && (x.paths || []).includes(state.pathId) && x.done < 1;
  let last = lastCourse(), c = last && courseMeta(last.id);
  if (!onPath(c)) {
    const started = state.tracks.flatMap(stepsOf).map(stepCourse).filter((x) => x && x.done > 0 && x.done < 1).sort((a, b) => b.done - a.done)[0];
    c = started || null; last = c ? { id: c.id, lesson: Math.round(c.done * c.lessonCount) } : null;
  }
  $("#learnHub").replaceChildren(h("div", { class: "flex flex-wrap items-center justify-between gap-5" },
    activityStrip(),
    c ? h("a", { href: `#/course/${c.id}`, class: "panel !shadow-none flex items-center gap-3 !py-3 !px-4 min-w-[240px]" },
      h("span", { class: "text-2xl", "aria-hidden": "true" }, "📘"),
      h("span", { class: "min-w-0" }, h("span", { class: "eyebrow" }, t("Resume")),
        h("b", { class: "block truncate" }, c.name),
        // Lessons finished, not the lesson last opened: "Lesson 7 · 0% done" mixed the two.
        h("span", { class: "mute text-xs" }, tn(Math.round(c.done * c.lessonCount), "{n} of {all} lesson done · {p}%", "{n} of {all} lessons done · {p}%", { all: c.lessonCount, p: Math.round(c.done * 100) }))),
      h("span", { class: "ml-auto", style: "color:var(--accent-ink)" }, "→"))
      : h("p", { class: "mute text-sm max-w-xs" }, streak() ? t("Keep the streak going: one lesson or ten flashcards is enough today.")
        : t("Study a little every day: lessons, quizzes and flashcards all count toward your streak."))),
  learnSmarter());
}
// Two shortcuts: today's reviews and the skill check.
function learnSmarter() {
  const due = dueCards().length, known = passedCourses().size;
  const tile = (href, icon, title, text, attrs = {}) => h("a", { href, class: "panel !shadow-none flex items-center gap-3 !py-3 !px-4", ...attrs },
    h("span", { class: "text-2xl", "aria-hidden": "true" }, icon),
    h("span", { class: "min-w-0 flex-1" }, h("b", { class: "block" }, title), h("span", { class: "mute text-xs" }, text)),
    h("span", { style: "color:var(--accent-ink)" }, "→"));
  return h("div", { class: "grid gap-3 sm:grid-cols-2 mt-4" },
    tile("#/review", "🔁", due ? tn(due, "Review {n} card today", "Review {n} cards today") : t("Reviews"),
      due ? t("Cards come back just before you would forget them.") : t("Nothing due today. Answer flashcards in a course to fill your reviews."), { "data-review-tile": "" }),
    tile("#/skillcheck", "🎯", t("Skill check"),
      known ? tn(known, "{n} skill known: its course is skipped.", "{n} skills known: their courses are skipped.") : t("Prove what you already know and skip those courses.")));
}

// Weekly study plan: courses for skills the CV lacks (path keywords) first, then unfinished track steps,
// packed into weeks of `h/week` hours. Items longer than the time left in a week continue the next week.
function planItems() {
  const items = [];
  const skipped = passedCourses(); // skill check passed: nothing to learn there
  const seen = new Set(); // each course once, whether a missing skill or a roadmap step brings it
  if (state.cv.skills.length) {
    const required = extractSkills(byKind("keyword").map((k) => k.title).join(" ; ")).map((s) => s.name);
    for (const skill of required.filter((s) => !state.cv.names.has(s))) {
      const id = courseForSkill(skill), c = id && courseMeta(id);
      if (!c || seen.has(id) || c.done >= 1 || skipped.has(id)) continue;
      seen.add(id);
      items.push({ title: c.name, hours: half((c.minutes / 60) * (1 - c.done)), href: `#/course/${id}`, why: t("missing in your CV: {skill}", { skill }), gap: true });
    }
  }
  for (const tr of state.tracks) for (const s of stepsOf(tr)) {
    if (stepDone(s)) continue;
    const c = stepCourse(s);
    if (c) {
      if (seen.has(c.id) || skipped.has(c.id)) continue;
      seen.add(c.id);
      items.push({ title: c.name, hours: stepHours(s, true), href: `#/course/${c.id}`, why: tr.title });
    } else items.push({ title: s.title, hours: stepHours(s), href: safeUrl(s.url), why: tr.title });
  }
  return items;
}
function packWeeks(items, perWeek) {
  const weeks = [];
  let week = [], room = perWeek;
  for (const it of items) {
    let left = it.hours, part = 0;
    while (left > 0) {
      const take = Math.min(left, room);
      week.push({ ...it, hours: take, part: left > take || part ? ++part : 0 });
      left -= take; room -= take;
      if (room <= 0) { weeks.push(week); week = []; room = perWeek; }
    }
  }
  if (week.length) weeks.push(week);
  return weeks;
}

export function renderStudyPlan() {
  const perWeek = Math.max(1, Number($("#hoursPerWeek").value) || 5);
  const weeks = packWeeks(planItems(), perWeek);
  // Week 1 is the current week (audit 2026-11-23, P2: it started next Monday).
  const monday = new Date(); monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7)); // this week's Monday
  const label = (i) => new Date(monday.getTime() + i * 7 * 86_400_000).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
  const SHOW = 4;
  $("#studyPlan").replaceChildren(...(weeks.length ? [h("details", { class: "rounded-lg mb-3", style: "background:var(--bg);border:1px solid var(--line)", open: true },
    h("summary", { class: "cursor-pointer p-3 font-bold" },
      `📅 ${tn(weeks.length, "Your study plan: {n} week at {perWeek} h/week", "Your study plan: {n} weeks at {perWeek} h/week", { perWeek })}`,
      h("span", { class: "mute font-normal text-sm" }, state.cv.skills.length ? t(" · CV gaps first") : t(" · add your CV to put your skill gaps first"))),
    h("div", { class: "px-3 pb-3 grid gap-3 md:grid-cols-2" }, weeks.slice(0, SHOW).map((w, i) => h("div", {},
      h("p", { class: "text-sm font-medium mb-1" }, t("Week {n} · from {date}", { n: i + 1, date: label(i) })),
      h("ul", { class: "grid gap-1 text-sm" }, w.map((x) => h("li", { class: "flex gap-2" },
        h("span", { class: "mute shrink-0 w-10 text-right" }, `${Math.round(x.hours * 10) / 10} h`),
        h("span", { class: "min-w-0" },
          x.href ? h("a", { href: x.href, class: "underline", style: x.gap ? "color:var(--accent-ink)" : "", ...(x.href.startsWith("#") ? {} : { target: "_blank", rel: "noopener noreferrer" }) },
            `${x.gap ? "📘 " : ""}${x.title}`) : h("span", {}, x.title),
          x.part ? h("span", { class: "mute" }, t(" (part {n})", { n: x.part })) : null,
          h("span", { class: "mute text-xs block" }, x.why)))))))),
    weeks.length > SHOW ? h("p", { class: "px-3 pb-3 mute text-sm" }, tn(weeks.length - SHOW,
      "…then {n} more week. Tick steps and lessons as you go: the plan updates.",
      "…then {n} more weeks. Tick steps and lessons as you go: the plan updates.")) : null)] : []));
}

// Coming back to Training: lessons, quiz scores and XP may have changed on a course page.
export function refreshLearning() {
  renderHub();
  renderCourseList($("#courseList"), state.pathId);
  renderProjectList($("#projectList"), state.pathId);
  renderStudyPlan();
}

// Redraws the whole Training page (and Home, which shows training progress).
export function renderLearn() {
  renderTracks();
  $("#tools").replaceChildren(...byKind("tool").map((x) => h("li", {}, h("b", {}, x.title), h("small", { class: "mute block" }, x.description))));
  $("#tips").replaceChildren(...byKind("tip").map((x) => h("li", { class: "rounded-lg p-3 text-sm", style: "background:var(--bg);border:1px solid var(--line)" }, x.title)));
  renderCourseList($("#courseList"), state.pathId);
  renderProjectList($("#projectList"), state.pathId);
  renderHome();
}

export function initTraining() {
  document.addEventListener("hk:activity", () => { if (!$("#learnHub").closest("[hidden]")) renderHub(); });
  $("#hoursPerWeek").value = ls.get("hk.hours") || "5";
  $("#hoursPerWeek").addEventListener("input", (e) => { ls.set("hk.hours", e.target.value); renderTracks(); });
}
