// Smoke tests: the built site starts, every page renders, and the main guest flows work (tracker, CV, letters,
// offer checks, courses, FR/EN). Run before each deploy (see playwright.config.mjs). They use the live Supabase
// project for public content (paths, tracks) like a real visitor, but never sign in and never run a job search:
// offers are injected into the page state instead. Each test starts with an empty browser (guest, no localStorage).
// Start-up waits go through ready(): 15 s for the app; longer only while a Supabase request is still unanswered (the
// runner's network, reported as a "Slow network to Supabase" warning on the run); a start-up error fails at once.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { checkCv, finish, retryPrompt, cvLanguage, presentStart } from "../supabase/functions/cv-tailor/checks.mjs";
import { assetLinks } from "../scripts/gen-assetlinks.mjs";
import { prepLeft } from "../supabase/functions/follow-up-reminders/left.mjs";
import { deflateRawSync } from "node:zlib";

// Uncaught errors fail the test. Console errors too, except failed network loads (a third-party hiccup is not a bug).
let errors = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push(`console: ${m.text()}`); });
  watchDb(page);
});
test.afterEach(async () => {
  expect(errors, "errors in the page").toEqual([]);
});

// Supabase requests of a page still waiting for their answer (request → start time), for ready().
const dbPending = new WeakMap();
function watchDb(page) {
  if (dbPending.has(page)) return;
  const pending = new Map(), done = (r) => pending.delete(r);
  page.on("request", (r) => { if (/\.supabase\.co\//.test(r.url())) pending.set(r, Date.now()); });
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  dbPending.set(page, pending);
}

// Waits until js/app.js has finished start-up (data-ready, set once Supabase gave the career paths, resources and
// tracks). 15 s is the limit for the app. Past it, if a Supabase request is still unanswered, the network between this
// machine and Supabase is the cause, not the app: up to 30 s more, with a warning naming the request on the run. On
// 2026-12-03 one CI runner's requests to Supabase stalled for about a minute, twice in a run, while other runners got
// answers in a second at the same time. Nothing pending after 15 s means the app itself is stuck: the test fails.
async function ready(page) {
  const html = page.locator("html[data-ready]");
  try {
    await expect(html).toBeAttached({ timeout: 15_000 });
  } catch (e) {
    const slow = [...(dbPending.get(page) || [])]
      .map(([r, t]) => `${r.method()} ${new URL(r.url()).pathname} (${Math.round((Date.now() - t) / 1000)} s)`);
    if (!slow.length) throw e;
    const note = `Supabase has not answered after 15 s: ${slow.join(", ")}`;
    test.info().annotations.push({ type: "warning", description: note });
    console.log(`::warning title=Slow network to Supabase::${test.info().title}: ${note}`); // an annotation on the GitHub run
    test.info().setTimeout(test.info().timeout + 30_000);
    await expect(html, note).toBeAttached({ timeout: 30_000 });
  }
  // data-ready="error": start-up failed (the toast says why); the path cards from content/paths.json would hide it.
  if ((await html.getAttribute("data-ready")) !== "1") {
    throw new Error(`start-up failed: ${await page.locator("#toast").textContent()}`);
  }
}

// Opens a route and waits until the career paths came from Supabase (the app is fully started). The path cards are
// on Home only, so they are checked as present, not visible.
async function open(page, hash = "#/") {
  await page.goto(`/index.html${hash}`);
  // js/app.js sets data-ready when start-up is done (the path cards show earlier, from content/paths.json).
  await ready(page);
  await expect(page.locator("#paths button").first()).toBeAttached();
}

// Logo (scripts/gen-icons.mjs, top bar in index.html): the mark is drawn, its icons are served, and the browser bar
// colour follows the theme.
test("logo in the top bar, icons served, browser bar colour follows the theme", async ({ page, request }) => {
  await open(page);
  await expect(page.locator("header svg .logo-dot")).toBeAttached();
  for (const f of ["icons/favicon.svg", "icons/favicon-32.png", "icons/icon-192.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"]) {
    expect((await request.get(`/${f}`)).status(), f).toBe(200);
  }
  const bar = () => page.locator('meta[name="theme-color"]').getAttribute("content");
  const before = await bar();
  await page.locator("#themeToggle").click();
  expect(await bar()).not.toBe(before);
  expect(["#faf9f5", "#1f1e1d"]).toContain(await bar());
});

// Accessibility (2026-11-09): no serious or critical WCAG 2.1 A/AA problem (axe-core) on the main pages, in both themes
// and with a path colour that is hard to read on white (Application Support, orange); and the keyboard basics.
for (const theme of ["light", "dark"]) {
  test(`accessibility: main pages pass axe in the ${theme} theme`, async ({ page }) => {
    // 12 pages through axe take 17-20 s on a CI runner: the default 30 s left too little room for a slow first load.
    test.setTimeout(60_000);
    // Lessons open whole ("hk.lessonView"), so the coloured code and the quick check are checked too.
    await page.addInitScript((th) => { localStorage.setItem("hk.theme", th); localStorage.setItem("hk.path", "as"); localStorage.setItem("hk.lessonView", "all"); }, theme);
    const problems = [];
    for (const route of ["#/", "#/offers", "#/training", "#/course/sql", "#/cv", "#/cv/maker", "#/interview", "#/mock", "#/applications", "#/account", "#/ai", "#/privacy"]) {
      await open(page, route);
      await page.waitForTimeout(400);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of r.violations.filter((x) => ["serious", "critical"].includes(x.impact))) {
        problems.push(`${route} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      }
    }
    expect(problems).toEqual([]);
  });
}
test("accessibility: skip link and arrow keys in tab bars", async ({ page }) => {
  await open(page, "#/cv");
  await page.keyboard.press("Tab");
  await expect(page.locator("#skipLink")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#h-cv")).toBeFocused();
  await page.locator("#cvTabCheck").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#cvTabMaker")).toBeFocused();
  await expect(page).toHaveURL(/#\/cv\/maker$/);
});

// Guided first visit (guide.js): a newcomer gets three steps on Home that tick themselves off; an existing user never
// sees it; "Skip the guide" hides it for good.
test("guided first visit: role, CV, first search, then closed", async ({ page }) => {
  await page.route("**/functions/v1/job-search", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" },
    body: JSON.stringify({ warnings: [], jobs: [] }) }));
  await open(page, "#/");
  await page.locator("[data-welcome] .btn-primary").click(); // the landing first (welcome.js)
  const guide = page.locator("#homeGuide");
  await expect(guide).toContainText("Get started in 3 steps");
  await expect(guide).toContainText("0 of 3 done");
  await expect(page.locator("#homeQuick")).toBeHidden();
  await guide.getByRole("button").nth(1).click(); // the second career path
  await expect(guide).toContainText("1 of 3 done");
  await guide.getByRole("link", { name: "Upload or paste my CV" }).click();
  await expect(page.locator("#guideBar")).toContainText("Step 2 of 3");
  await page.fill("#cv", "Business Analyst\nRequirements, SQL, Jira");
  await page.click("#cvSave");
  await expect(page.locator("#guideBar")).toContainText("Last step");
  await page.locator("#guideBar").getByRole("link", { name: "Find offers →" }).click();
  await expect(page.locator("#guideBar")).toContainText("Step 3 of 3");
  await page.locator("#searchForm").evaluate((f) => f.requestSubmit());
  await expect(page.locator("#guideBar")).toContainText("All three steps done");
  await page.goto("/index.html#/");
  await expect(guide).toContainText("You're all set");
  await guide.getByRole("button", { name: "Close the guide" }).click();
  await expect(guide).toBeEmpty();
  await expect(page.locator("#homeQuick")).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(guide).toBeEmpty();
});
test("guided first visit: not shown to someone who already used the site, and can be skipped", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.setItem("hk.path", "da"); } });
  await open(page, "#/");
  await expect(page.locator("#homeGuide")).toBeEmpty();
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.locator("[data-welcome] .btn-primary").click();
  await expect(page.locator("#homeGuide")).toContainText("Get started");
  await page.locator("#homeGuide").getByRole("button", { name: "Skip the guide" }).click();
  await expect(page.locator("#homeGuide")).toBeEmpty();
});

test("home shows the career paths and a path can be selected", async ({ page }) => {
  await open(page);
  // A newcomer first sees the landing's promise (welcome.js); "Start" brings the greeting back.
  await expect(page.locator("#h-home")).toHaveText("The all-in-one toolkit to land your next role.");
  await page.locator("[data-welcome] .btn-primary").click();
  await expect(page.locator("#h-home")).toHaveText(/Good (morning|afternoon|evening)/);
  const paths = page.locator("#paths button");
  expect(await paths.count()).toBeGreaterThanOrEqual(4);
  // The path cards are folded under "Change career path"; choosing one folds them again.
  await expect(paths.nth(1)).toBeHidden();
  await page.locator("#pathsFold summary").click();
  await paths.nth(1).click();
  await expect(paths.nth(1)).toBeHidden();
  await expect(paths.nth(1)).toHaveAttribute("aria-pressed", "true");
});

for (const route of ["offers", "training", "cv", "interview", "mock", "applications", "account", "legal", "privacy"]) {
  test(`page #/${route} renders`, async ({ page }) => {
    await open(page, `#/${route}`);
    const section = page.locator(`section[data-page="${route}"]`);
    await expect(section).toBeVisible();
    await expect(section.locator("h1").first()).not.toBeEmpty();
  });
}

test("tracker: a guest application survives a reload and gets a follow-up email", async ({ page }) => {
  await open(page, "#/applications");
  await page.fill("#cTitle", "Smoke Test Engineer");
  await page.fill("#cCo", "Acme");
  await page.click("#addForm button[type=submit]");
  const card = page.locator("#board div[draggable]").filter({ hasText: "Smoke Test Engineer" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Move forward" }).click(); // Saved → Applied
  await page.reload();
  await ready(page);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Write a follow-up email" }).click(); // card buttons are named by their title
  await expect(page.locator("#letterDialog")).toBeVisible();
  await expect(page.locator("#letterBody textarea")).toHaveValue(/Smoke Test Engineer position at Acme/);
});

test("CV: scored without an offer, then matched with an offer, and the cover letter prompt contains the CV", async ({ page }) => {
  await open(page, "#/cv");
  await expect(page.locator("#cvScore")).toContainText("Add your CV"); // empty state: the three steps
  await page.fill("#cv", "Data Engineer\nBuilt Python and SQL pipelines on Airflow\nDocker and Git every day");
  await expect(page.locator("#cvDirty")).toBeVisible();
  await page.click("#cvSave");
  await expect(page.locator("#cvDirty")).toBeHidden();
  // The CV gets its score at once, with no offer: fixes with the points they add, and the skills found.
  const score = page.locator("#cvScore");
  await expect(score).toContainText("ATS score");
  await expect(score).toContainText("Missing sections");
  await expect(score.locator(".badge", { hasText: /^\+\d+ pts$/ }).first()).toBeVisible();
  // The lines to rewrite are named, with what each one lacks.
  await expect(score.locator("[data-weak-lines]")).toContainText("Lines to strengthen");
  await expect(page.locator("#cvSkills")).toContainText("Python");
  // Fixing a point and saving again shows the gain.
  await page.fill("#cv", "Data Engineer\nlea@example.com · +33 6 12 34 56 78 · linkedin.com/in/lea\nSummary\nData engineer, 3 years.\nExperience\n- Built 12 Python and SQL pipelines on Airflow (2022-2025)\nSkills\nDocker, Git\nEducation\nMSc Data, 2022");
  await page.click("#cvSave");
  await expect(score).toContainText("points since your last save");
  // Pasting an offer is enough: the match runs by itself.
  await page.fill("#jd", "Data Engineer: Python, SQL, Spark and AWS. 3 years of experience.");
  await expect(page.locator("#atsOut")).toContainText("Spark");
  await expect(page.locator("#atsOut")).toContainText("% match");
  // Anonymous statistics are asked once, off until the user says yes; "No thanks" is remembered.
  const ask = page.locator("[data-insights-ask]");
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "No thanks" }).click();
  await expect(ask).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("hk.insights"))).toBe("no");
  await page.locator("#atsOut").getByRole("button", { name: "✉ Cover letter" }).click();
  await expect(page.locator("#letterBody textarea")).toHaveValue(/Built 12 Python and SQL pipelines on Airflow/);
  await page.locator("#letterBody").getByRole("button", { name: "Close" }).click();
  await page.locator("#atsOut").getByRole("button", { name: /Tailor my CV/ }).click();
  await expect(page.locator("#tailorDialog")).toBeVisible();
  // The long prompt is folded; "Show the prompt" opens it, Copy stays at hand.
  const prompt = page.locator("#tailorDialog textarea");
  await expect(prompt).toBeHidden();
  await expect(page.locator("#tailorDialog").getByRole("button", { name: "📋 Copy the prompt" })).toBeVisible();
  await page.locator("#tailorDialog summary", { hasText: "Show the prompt" }).click();
  await expect(prompt).toBeVisible();
  await expect(prompt).toHaveValue(/Built 12 Python and SQL pipelines on Airflow/);
});

// "Choose an offer" on the CV page (offerpick.js): offers seen on the Offers page, a tracked one, and the market.
test("CV: match with an offer seen or tracked, or with the market, without pasting", async ({ page }) => {
  await open(page, "#/offers");
  await page.evaluate(async () => {
    const { state } = await import("/js/state.js");
    const { renderOffers } = await import("/js/offers.js");
    const p = state.paths.find((x) => x.id === state.pathId);
    const title = p.job_titles?.[0] || "Data Engineer";
    state.jobs = ["Spark and Kafka", "Python and Spark", "Python, SQL and Airflow", "SQL and dbt", "Python and Docker"]
      .map((skills, i) => ({ id: `o${i}`, source: "adzuna", title, company: `Company ${i}`, location: "Paris",
        url: `https://example.com/${i}`, posted: null, snippet: "", text: `We use ${skills}. Git.` }));
    renderOffers();
  });
  await page.locator("#results > li").filter({ hasText: "Company 3" }).getByRole("button", { name: "Track" }).click();
  await expect(page.locator("#results > li").filter({ hasText: "Company 3" })).toContainText("Tracked");
  await page.goto("/index.html#/cv");
  await page.fill("#cv", "Data Engineer\nPython and SQL pipelines on Airflow, Git");
  await page.click("#cvSave");
  const pick = page.locator("#jdPick");
  // Best fit first: the Python, SQL and Airflow offer.
  await expect(pick.locator("optgroup").first().locator("option").first()).toContainText("Company 2");
  await pick.selectOption({ index: 2 });
  await expect(page.locator("#jd")).toHaveValue(/Company 2[\s\S]*Airflow/);
  await expect(page.locator("#atsOut")).toContainText("% match");
  await page.locator("#atsOut").getByRole("button", { name: /Tailor my CV/ }).click();
  await expect(page.locator("#tailorDialog")).toContainText("Company 2");
  await page.keyboard.press("Escape");
  // The tracked offer kept its text.
  const tracked = pick.locator('optgroup[label="In your tracker"] option').first();
  await expect(tracked).toContainText("Company 3");
  await pick.selectOption(await tracked.getAttribute("value"));
  await expect(page.locator("#jd")).toHaveValue(/dbt/);
  // The market: the CV against the skills asked most in the offers seen.
  await pick.selectOption("market");
  await expect(page.locator("#jd")).toHaveValue("");
  await expect(page.locator("#atsOut")).toContainText("of the skills asked most");
  await expect(page.locator("#atsOut")).toContainText("Spark");
});

// A card tracked before offer texts were kept: listed (the tracker loads after the CV page), its text pasted once is kept.
test("CV: a tracked offer with no kept text can be pasted once, then is kept", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
    localStorage.setItem("hk.applications.v1", JSON.stringify([{ id: "a1", title: "Data Engineer", company: "Acme", source: "adzuna",
      external_id: "9", stage: "applied", url: "https://example.com/9", created_at: new Date().toISOString() }])); } });
  await open(page, "#/cv");
  await page.fill("#cv", "Data Engineer\nPython and SQL pipelines on Airflow, Git");
  await page.click("#cvSave");
  const opt = page.locator('#jdPick optgroup[label="In your tracker"] option').first();
  await expect(opt).toContainText("Acme (paste its text)");
  await page.locator("#jdPick").selectOption(await opt.getAttribute("value"));
  await expect(page.locator("#atsOut")).toContainText("No text was kept for this offer");
  await page.fill("#jd", "We are hiring a Data Engineer to build pipelines with Python, SQL, Spark and Airflow on AWS. Git and Docker.");
  await expect(page.locator("#atsOut")).toContainText("% match");
  await page.locator("#jd").blur();
  await page.reload();
  await ready(page);
  await expect(page.locator('#jdPick optgroup[label="In your tracker"] option').first()).toContainText("Applied · Data Engineer · Acme");
});

// Offer alerts (alerts.js): a guest is asked to sign in; signed in (account calls answered by the test), 🔔 saves the
// search to the account after the notice, and pressing it again deletes it.
test("offers: an alert on a saved search, guest then signed in", async ({ page }) => {
  const calls = [];
  await page.route("**/rest/v1/search_alerts**", async (route) => {
    const r = route.request(); calls.push(r.method());
    if (r.method() === "GET") return route.fulfill(fake([]));
    if (r.method() === "POST") { const b = r.postDataJSON(); return route.fulfill(fake({ id: "al1", label: b.label, params: b.params, lang: b.lang, last_sent_on: null })); }
    return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" }, body: "" });
  });
  await open(page, "#/offers");
  await page.locator("#saveSearch").click();
  const bell = page.locator("#savedSearches button[aria-pressed]").first();
  await expect(bell).toHaveText("🔕");
  await bell.click();
  await expect(page.locator("#toast")).toContainText("Sign in to get the new offers");
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    const { state } = await import("/js/state.js"); const { renderSavedSearches } = await import("/js/offers.js");
    state.user = { id: "00000000-0000-0000-0000-000000000001", email: "lea@example.com" }; state.alerts = undefined; renderSavedSearches();
  });
  await expect.poll(() => calls.includes("GET")).toBe(true);
  page.once("dialog", (d) => { expect(d.message()).toContain("lea@example.com"); d.accept(); });
  await page.locator("#savedSearches button[aria-pressed]").first().click();
  await expect(page.locator("#savedSearches button[aria-pressed]").first()).toHaveText("🔔");
  expect(calls).toContain("POST");
  await page.locator("#savedSearches button[aria-pressed]").first().click();
  await expect(page.locator("#savedSearches button[aria-pressed]").first()).toHaveText("🔕");
  expect(calls).toContain("DELETE");
});

// Roadmap steps with a HelloKhedma course (training_steps.course_id): the step opens our course, the outside resource
// stays as an extra, and "Next up" starts the course.
test("training: roadmap steps open our own courses", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hk.path", "da"));
  await page.route("**/rest/v1/training_tracks**", (r) => r.fulfill(fake([{ id: "da-viz", path_id: "da", title: "Python, BI and visual storytelling",
    summary: "", outcome: "", level: "intermediate", sort_order: 2, training_steps: [
      { id: "11111111-1111-1111-1111-111111111111", title: "DAX: measures, CALCULATE and time intelligence", description: "The formulas behind every report.",
        kind: "learn", provider: "HelloKhedma", url: null, est_hours: 5, is_free: true, sort_order: 1, course_id: "dax" },
      { id: "22222222-2222-2222-2222-222222222222", title: "Power BI", description: "Documentation and training.",
        kind: "learn", provider: "Microsoft Learn", url: "https://learn.microsoft.com/power-bi/", est_hours: 8, is_free: true, sort_order: 2, course_id: "power-bi" },
      { id: "33333333-3333-3333-3333-333333333333", title: "Tableau free training", description: "",
        kind: "learn", provider: "Tableau", url: "https://www.tableau.com/learn/training", est_hours: 8, is_free: true, sort_order: 3 }] }])));
  await open(page, "#/training");
  const dax = page.locator("#tracks a", { hasText: "DAX: measures" });
  await expect(dax).toHaveAttribute("href", "#/course/dax");
  await expect(page.locator("#tracks")).toContainText("HelloKhedma course: lessons, exercises and quiz here");
  await expect(page.locator("#tracks a", { hasText: "also: Microsoft Learn" })).toHaveAttribute("href", "https://learn.microsoft.com/power-bi/");
  await expect(page.locator("#tracks a", { hasText: "Tableau free training" })).toHaveAttribute("target", "_blank");
  await expect(page.locator("#nextUp").getByRole("link", { name: "Start the course" })).toHaveAttribute("href", "#/course/dax");
});

// My certifications (certs.js, ROADMAP 4.6): a roadmap certification step is a one-click suggestion, passing it ticks the
// step; an own certification gets an exam date and a calendar file; everything stays after a reload ("hk.certs").
test("training: certifications tracker", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hk.path", "da"));
  await page.route("**/rest/v1/training_tracks**", (r) => r.fulfill(fake([{ id: "da-cert", path_id: "da", title: "Portfolio and certification",
    summary: "", outcome: "", level: "advanced", sort_order: 3, training_steps: [
      { id: "44444444-4444-4444-4444-444444444444", title: "Microsoft Power BI Data Analyst (PL-300)", description: "Recognised if you chose Power BI.",
        kind: "certification", provider: "Microsoft Learn", url: "https://learn.microsoft.com/", est_hours: 30, is_free: false, sort_order: 1 }] }])));
  await open(page, "#/training");
  const step = page.locator("#tracks button.check").first();
  await expect(step).toHaveAttribute("aria-pressed", "false");
  await page.locator("[data-cert-suggest]", { hasText: "PL-300" }).click();
  const pl300 = page.locator("[data-cert^='step:']");
  await expect(pl300).toContainText("Planned");
  await pl300.getByLabel("Status").selectOption("passed");
  await expect(page.locator("[data-cert^='step:']")).toContainText("🏅");
  await expect(step).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Another certification").fill("AWS Cloud Practitioner");
  await page.locator("#certs").getByRole("button", { name: "Add", exact: true }).click();
  const aws = page.locator("[data-cert^='c:']");
  await aws.getByLabel("Status").selectOption("booked");
  const soon = new Date(Date.now() + 10 * 86_400_000), iso = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;
  await page.locator("[data-cert^='c:']").getByLabel("Exam date").fill(iso);
  await expect(page.locator("[data-cert^='c:']")).toContainText("Exam in 10 days");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("[data-cert^='c:']").getByRole("button", { name: "📅 Add to calendar" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.ics$/);
  await page.reload();
  await page.waitForSelector("html[data-ready]");
  await expect(page.locator("#certs [data-cert]")).toHaveCount(2);
  await expect(page.locator("#certs [data-cert]").first()).toContainText("AWS Cloud Practitioner"); // the booked exam comes first
  await page.locator("[data-cert^='c:']").getByRole("button", { name: /Remove/ }).click();
  await expect(page.locator("#certs [data-cert]")).toHaveCount(1);
});

// Who's hiring on Home (pulse.js): Adzuna isn't called from tests, so the block is filled with a function answer.
test("home: who's hiring, from Adzuna's top companies and regions", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hk.welcome", "done")); // past the newcomer's landing
  await open(page, "#/");
  await page.evaluate(async () => {
    const { fillHiring } = await import("/js/pulse.js");
    const box = document.createElement("div"); box.id = "hiringTest"; box.hidden = true;
    document.querySelector("#homePulse").append(box);
    fillHiring(box, { currency: "EUR", week: 214, regionTotal: 1000,
      companies: [{ name: "Capgemini", count: 41, salary: 52000 }, { name: "Doctolib", count: 12, salary: 0 }],
      regions: [{ name: "Ile-de-France", count: 610 }, { name: "Auvergne-Rhône-Alpes", count: 140 }] }, "Data Engineer");
  });
  const box = page.locator("#hiringTest");
  await expect(box).toBeVisible();
  await expect(box).toContainText("214 new offers in the last 7 days");
  await expect(box).toContainText("Capgemini");
  await expect(box).toContainText("41 offers");
  await expect(box).toContainText("61%");
});

test("offers: age, level and trust warnings, and their filters", async ({ page }) => {
  await open(page, "#/offers");
  // No job search in tests: put two offers in the page state, as a search would.
  await page.evaluate(async () => {
    const { state } = await import("/js/state.js");
    const { renderOffers } = await import("/js/offers.js");
    const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
    state.jobs = [
      { id: "ok", source: "jsearch", title: "Senior Data Engineer", company: "Acme", url: "https://example.com/1", posted: day(2),
        snippet: "", text: "Python, SQL and Airflow. Apply at jobs@acme.com" },
      { id: "scam", source: "jsearch", title: "Data Engineer", company: "", url: "https://example.com/2", posted: day(1),
        snippet: "", text: "Earn up to $500 a day. Contact us on WhatsApp. Registration fee for training." },
    ];
    renderOffers();
  });
  const cards = page.locator("#results > li");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("Posted 2 days ago");
  await expect(cards.nth(0)).toContainText("Senior");
  await expect(cards.nth(0).locator("details")).toHaveCount(0);
  await expect(cards.nth(1).locator("summary")).toHaveText("⚠ Check this offer");
  await page.check("#fTrust");
  await expect(cards).toHaveCount(1);
  await page.uncheck("#fTrust");
  await page.selectOption("#fLevel", "Junior"); // the senior offer goes, the one with no level stays
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Data Engineer");
});

test("offers: a job posted again weeks later is flagged as seen before", async ({ page }) => {
  await open(page, "#/offers");
  const keys = await page.evaluate(async () => {
    const { repostKey } = await import("/js/offercheck.js");
    return [repostKey({ company: "Acme", title: "Data Engineer (H/F)", location: "75008 Paris, France" }),
      repostKey({ company: "ACME", title: "Data engineer - m/w/d", location: "Paris" }),
      repostKey({ company: "Confidential", title: "Data Engineer", location: "Paris" })];
  });
  expect(keys[0]).toBe("acme|data engineer|paris");
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toBeNull();
  await page.evaluate(async () => {
    const { state } = await import("/js/state.js");
    const { renderOffers } = await import("/js/offers.js");
    const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
    // First search: the job as first posted 40 days ago.
    state.jobs = [{ id: "old", source: "jsearch", title: "Data Engineer (H/F)", company: "Acme", location: "Paris", url: "https://example.com/1",
      posted: day(40), snippet: "", text: "Python and SQL." }];
    renderOffers();
    // A later search: the same job put up again 2 days ago, and another job at the same company.
    state.jobs = [{ id: "new", source: "adzuna", title: "Data Engineer", company: "Acme", location: "Paris", url: "https://example.com/2",
      posted: day(2), snippet: "", text: "Python and SQL again." },
      { id: "other", source: "adzuna", title: "Senior Data Engineer", company: "Acme", location: "Paris", url: "https://example.com/3",
        posted: day(2), snippet: "", text: "Spark and Kafka." }];
    renderOffers();
  });
  const cards = page.locator("#results > li");
  await expect(cards).toHaveCount(2);
  const repost = cards.filter({ hasNotText: "Senior" });
  await expect(repost.locator("summary")).toHaveText("🕒 Worth checking");
  await expect(repost).toContainText("Seen before: this company first posted the same job on");
  await expect(cards.filter({ hasText: "Senior Data Engineer" }).locator("details")).toHaveCount(0);
});

// More job sources (2026-11-09). No real provider is called: every source is answered by the test.
const fake = (body, type = "application/json") => ({ status: 200, contentType: type, headers: { "Access-Control-Allow-Origin": "*" },
  body: typeof body === "string" ? body : JSON.stringify(body) });
test("job search: Himalayas and Arbeitnow results, visa badge, credits and More offers", async ({ page }) => {
  const pages = [];
  const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
  await page.route("**/functions/v1/job-search", async (route) => {
    const b = route.request().postDataJSON(); pages.push(b.page);
    const jobs = b.page === 1 ? [
      { id: "h1", source: "himalayas", title: "Data Engineer", company: "Mutt Data", location: "Remote (worldwide)", url: "https://himalayas.app/companies/x/jobs/y?utm_source=api",
        posted: day(1), snippet: "Python and SQL.", text: "full remote Python SQL Airflow", salary: "" },
      { id: "a1", source: "arbeitnow", title: "Data Engineer (m/w/d)", company: "Flaconi", location: "Berlin", url: "https://www.arbeitnow.com/jobs/companies/x/y",
        posted: day(2), snippet: "Spark.", text: "visa sponsorship Spark Python", salary: "" },
      { id: "l1", source: "lba", title: "Alternance Data Engineer", company: "Banque X", location: "75008 Paris", url: "https://labonnealternance.apprentissage.beta.gouv.fr/x",
        posted: day(3), snippet: "", text: "alternance apprenticeship Python SQL", salary: "" },
      { id: "c1", source: "careerjet", title: "Data Engineer", company: "Cora", location: "Lyon", url: "https://jobviewtrack.com/x",
        posted: day(4), snippet: "", text: "Python", salary: "" },
    ] : b.page === 2 ? [{ id: "h2", source: "himalayas", title: "Senior Data Engineer", company: "Other", location: "Remote (Europe)", url: "https://himalayas.app/companies/z/jobs/w",
        posted: day(3), snippet: "", text: "full remote dbt", salary: "" }] : [];
    await route.fulfill(fake({ jobs, warnings: [] }));
  });
  await open(page, "#/offers");
  await page.locator("#searchForm").evaluate((f) => f.requestSubmit());
  const cards = page.locator("#results > li");
  await expect(cards).toHaveCount(4);
  await expect(cards.filter({ hasText: "Flaconi" })).toContainText("Visa sponsorship");
  await expect(page.locator("#sourceCredits")).toContainText("La bonne alternance");
  await expect(page.locator("#sourceCredits")).toContainText("Careerjet");
  await expect(cards.filter({ hasText: "Mutt Data" })).not.toContainText("Visa sponsorship");
  await expect(page.locator("#sourceCredits")).toContainText("Himalayas");
  await expect(page.locator("#sourceCredits")).toContainText("Arbeitnow");
  await page.locator("#moreBtn").click();
  await expect(cards).toHaveCount(5);
  expect(pages).toEqual([1, 2]);
  await page.locator("#moreBtn").click();
  await expect(page.locator("#searchMsg")).toContainText("No more offers");
  await expect(page.locator("#moreBtn")).toBeHidden();
});

test("job search in France: French titles with their English pair, both sent; titles outside the path hidden", async ({ page }) => {
  const sent = [];
  await page.route("**/functions/v1/job-search", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill(fake({ warnings: [], jobs: [
      { id: "1", source: "adzuna", title: "Ingénieur Data H/F", company: "Acme", location: "Paris", url: "https://example.com/1", posted: null, snippet: "", text: "Python SQL", salary: "" },
      { id: "2", source: "adzuna", title: "Comptable", company: "Beta", location: "Paris", url: "https://example.com/2", posted: null, snippet: "", text: "data", salary: "" },
    ] }));
  });
  await open(page, "#/offers");
  await page.evaluate(async () => {
    const { path } = await import("/js/state.js");
    const p = path(); p.job_titles = ["Data Engineer", "Ingénieur Data", "Analytics Engineer"]; p.job_titles_fr = ["Ingénieur Data", "Ingénieur Data", "Analytics Engineer"];
    const c = document.querySelector("#country"); c.value = "fr"; c.dispatchEvent(new Event("change"));
  });
  await expect(page.locator("#role option")).toHaveText(["Ingénieur Data · Data Engineer", "Analytics Engineer"]);
  await page.locator("#searchForm").evaluate((f) => f.requestSubmit());
  await expect(page.locator("#results > li")).toHaveCount(1); // "Comptable" is not a title of the path
  expect(sent[0]).toMatchObject({ query: "Ingénieur Data", alt: "Data Engineer", country: "fr" });
  await page.uncheck("#fTitle");
  await expect(page.locator("#results > li")).toHaveCount(2);
  await page.evaluate(() => { const c = document.querySelector("#country"); c.value = "gb"; c.dispatchEvent(new Event("change")); });
  await expect(page.locator("#role option").first()).toHaveText("Data Engineer");
});

// A source that fails (Adzuna's HTML error page, Careerjet's bad key): visitors see only which sources are unavailable.
test("job search: a failing source shows its name only, not the technical error", async ({ page }) => {
  await page.route("**/functions/v1/job-search", (route) => route.fulfill(fake({ jobs: [], warnings: [
    "Adzuna returned 503: <!DOCTYPE html> <html> <head> <title>Uh oh, something isn't right</title>",
    "Careerjet returned 401: Invalid API key provided"] })));
  await open(page, "#/offers");
  await page.locator("#searchForm").evaluate((f) => f.requestSubmit());
  await expect(page.locator("#searchMsg")).toContainText("Adzuna, Careerjet are unavailable right now.");
  await expect(page.locator("#searchMsg")).not.toContainText("401");
  await expect(page.locator("#searchMsg")).not.toContainText("<");
});

// Usage counters (usage.js): automated browsers never send them, so smoke tests do not inflate the admin page numbers.
test("usage counters are not sent by test runs", async ({ page }) => {
  const calls = [];
  page.on("request", (r) => { if (/\/rpc\/(count_feature|touch_seen)/.test(r.url())) calls.push(r.url()); });
  await open(page, "#/");
  await open(page, "#/cv");
  await page.waitForTimeout(500);
  expect(calls).toEqual([]);
});

// Location suggestions (places.js + offers.js initPlaceSuggest): our own list under the box (a <datalist> barely shows on
// iPhone), the country's cities, accents ignored, places searched before first for that country only; boards per country.
test("job search: the location box suggests the country's cities and places searched before", async ({ page }) => {
  const sent = [];
  await page.route("**/functions/v1/job-search", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill(fake({ warnings: [], jobs: [] })); });
  await open(page, "#/offers");
  const country = (c) => page.evaluate((v) => { const el = document.querySelector("#country"); el.value = v; el.dispatchEvent(new Event("change")); }, c);
  const options = page.locator("#locList [role=option]");
  await country("fr");
  await page.locator("#loc").fill("lil");
  await expect(options.first()).toHaveText("Lille");
  await expect(page.locator("#loc")).toHaveAttribute("aria-expanded", "true");
  await options.first().click();
  await expect(page.locator("#loc")).toHaveValue("Lille");
  await expect(page.locator("#locList")).toBeHidden();
  // Spain: its cities, accents ignored ("mala" → Málaga), and its job boards.
  await country("es");
  await page.locator("#loc").fill("mala");
  await expect(options.first()).toHaveText("Málaga");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#loc")).toHaveValue("Málaga");
  await expect(page.locator("#boards")).toContainText("InfoJobs");
  await expect(page.locator("#boards a", { hasText: "Indeed" })).toHaveAttribute("href", /^https:\/\/es\.indeed\.com\//);
  // A place searched before comes first for that country only.
  await country("fr");
  await page.locator("#loc").fill("Roubaix");
  await page.locator("#searchForm").evaluate((f) => f.requestSubmit());
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ location: "Roubaix", country: "fr" });
  await page.locator("#loc").fill("");
  await page.locator("#loc").focus();
  await expect(options.first()).toHaveText("Roubaix");
  await country("gb");
  await page.locator("#loc").fill("rou");
  await expect(page.locator("#locList [role=option]", { hasText: "Roubaix" })).toHaveCount(0);
});

test("remote jobs: Remote OK offers are listed, credited by name and linked with the referrer kept", async ({ page }) => {
  await page.route("https://remotive.com/**", (r) => r.fulfill(fake({ jobs: [] })));
  await page.route("https://jobicy.com/**", (r) => r.fulfill(fake({ jobs: [] })));
  await page.route("https://remoteok.com/**", (r) => r.fulfill(fake([{ legal: "API Terms of Service" },
    { id: "77", position: "Data Engineer", company: "Nomad Co", location: "", url: "https://remoteOK.com/remote-jobs/77",
      date: new Date().toISOString(), tags: ["data"], description: "<p>Python, SQL</p>", salary_min: 60000, salary_max: 80000 }])));
  await open(page, "#/offers");
  await page.evaluate(() => localStorage.removeItem("hk.remoteCache"));
  await page.locator("#tabRemote").click();
  await page.locator("#remoteBtn").click();
  const card = page.locator("#results > li").filter({ hasText: "Nomad Co" });
  await expect(card).toContainText("Remote OK");
  await expect(card.getByRole("link", { name: "View offer" })).toHaveAttribute("rel", "noopener");
  await expect(page.locator("#sourceCredits").getByRole("link", { name: "Remote OK" })).toHaveAttribute("href", "https://remoteok.com");
});

test("companies: Recruitee and Personio careers feeds are read", async ({ page }) => {
  await page.route("https://acme.recruitee.com/api/offers/", (r) => r.fulfill(fake({ offers: [{ id: 5, title: "Data Analyst", company_name: "Acme",
    careers_url: "https://acme.recruitee.com/o/data-analyst", published_at: "2026-11-01 10:00:00 UTC", location: "Amsterdam",
    description: "<p>SQL and Power BI</p>", requirements: "", remote: true }] })));
  await page.route("https://beta.jobs.personio.de/xml?language=en", (r) => r.fulfill(fake(`<?xml version="1.0" encoding="UTF-8"?><workzag-jobs>
    <position><id>42</id><subcompany>Beta GmbH</subcompany><office>Berlin</office><name>DevOps Engineer</name>
    <jobDescriptions><jobDescription><name>Tasks</name><value><![CDATA[<p>Kubernetes and Terraform</p>]]></value></jobDescription></jobDescriptions>
    <employmentType>permanent</employmentType><schedule>full-time</schedule><createdAt>2026-11-02T09:00:00+00:00</createdAt></position></workzag-jobs>`, "text/xml")));
  await open(page, "#/offers");
  const got = await page.evaluate(async () => {
    const { fetchCompanyJobs, parseCareersLink } = await import("/js/companies.js");
    const all = () => true;
    const r = await fetchCompanyJobs({ provider: "recruitee", slug: "acme", name: "Acme" }, all, "t");
    const p = await fetchCompanyJobs({ provider: "personio", slug: "beta", name: "Beta" }, all, "t");
    return { r: r.map((j) => [j.title, j.url, j.text.includes("Power BI")]), p: p.map((j) => [j.title, j.url, j.text.includes("Kubernetes")]),
      links: [parseCareersLink("https://acme.recruitee.com/o/x"), parseCareersLink("https://beta.jobs.personio.com/job/1")] };
  });
  expect(got.r).toEqual([["Data Analyst", "https://acme.recruitee.com/o/data-analyst", true]]);
  expect(got.p).toEqual([["DevOps Engineer", "https://beta.jobs.personio.de/job/42", true]]);
  expect(got.links).toEqual([{ provider: "recruitee", slug: "acme" }, { provider: "personio", slug: "beta" }]);
});

test("market pulse: offers seen on the Offers page feed the Home card", async ({ page }) => {
  await open(page, "#/offers");
  await expect(page.locator("#homePulse")).toContainText("Run a few searches"); // empty state (Home is hidden: text only)
  await page.evaluate(async () => {
    const { state, path } = await import("/js/state.js");
    const { renderOffers } = await import("/js/offers.js");
    const title = path().job_titles[0]; // offers must match the path to count
    state.jobs = Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, source: "jsearch", title, company: `Co${i}`,
      url: `https://example.com/${i}`, posted: new Date().toISOString(), snippet: "",
      text: i % 2 ? "Python and SQL. Full remote. 50 000 - 60 000 € par an." : "SQL and Excel. On site." }));
    renderOffers();
  });
  await page.click('#nav a[data-route="home"]');
  const card = page.locator("#homePulse");
  await expect(card).toContainText("From 6 offers you looked at");
  await expect(card).toContainText("50% full remote");
  await expect(card.locator("li").first()).toContainText("SQL");
  await expect(card.locator("li").first()).toContainText("100%");
});

test("course index matches the course files (time, lesson count, French copy)", async ({ page }) => {
  await page.goto("/index.html");
  const problems = await page.evaluate(async () => {
    const { courseTime } = await import("/js/coursetime.js");
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null));
    const index = await get("/content/courses/index.json"), out = [];
    for (const c of index) {
      const [en, fr] = await Promise.all([get(`/content/courses/${c.id}.json`), get(`/content/courses/fr/${c.id}.json`)]);
      if (!en) { out.push(`${c.id}: file missing`); continue; }
      const m = courseTime(en).total;
      if (c.minutes !== m) out.push(`${c.id}: index minutes ${c.minutes}, content gives ${m}`);
      if (c.lessonCount !== en.lessons.length) out.push(`${c.id}: lessonCount ${c.lessonCount}, lessons ${en.lessons.length}`);
      if (!fr || fr.lessons.length !== en.lessons.length) out.push(`${c.id}: French copy missing or with another lesson count`);
    }
    return out;
  });
  expect(problems).toEqual([]);
});

test("portfolio projects: every path has projects and a project page works", async ({ page }) => {
  await open(page, "#/training");
  const cards = page.locator("#projectList a");
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(3);
  await cards.first().click();
  const project = page.locator('section[data-page="project"]');
  await expect(project.locator("h1")).not.toBeEmpty();
  const box = project.locator("ol input[type=checkbox]").first();
  await box.check();
  await expect(project).toContainText("1/");
  for (const p of ["de", "da", "ba", "as", "do", "mk", "fa", "po", "pm", "grc", "sales"]) { // the AI Engineer path ("ai") has its projects in content/ai
    const n = await page.evaluate(async (id) => (await (await fetch(`/content/projects/${id}.json`)).json()).projects.length, p);
    expect(n, `projects for ${p}`).toBeGreaterThanOrEqual(3);
  }
});

test("AI track: the four languages match, the page and a course work", async ({ page }) => {
  await open(page, "#/ai");
  const problems = await page.evaluate(async () => {
    const { courseTime } = await import("/js/coursetime.js");
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null));
    const len = (x) => (x ? x.length : 0), out = [], LANGS = ["lat", "en", "fr"];
    for (const c of (await get("/content/ai/index.json")).filter((x) => x.status === "ready")) {
      for (const l of ["ar", ...LANGS]) if (!c.name?.[l] || !c.summary?.[l]) out.push(`${c.id}: no ${l} name or summary in the index`);
      const ar = await get(`/content/ai/ar/${c.id}.json`);
      if (!ar) { out.push(`${c.id}: the Arabic-letter file is missing`); continue; }
      if (c.minutes !== courseTime(ar).total || c.lessonCount !== ar.lessons.length) out.push(`${c.id}: index minutes / lessonCount out of date`);
      for (const l of LANGS) {
        const x = await get(`/content/ai/${l}/${c.id}.json`);
        if (!x) { out.push(`${c.id}: the ${l} file is missing`); continue; }
        for (const k of ["lessons", "cheatsheet", "exercises", "pitfalls", "interview"]) if (len(ar[k]) !== len(x[k])) out.push(`${c.id} ${l}: ${k} count differs`);
        ar.lessons.forEach((les, i) => { if ((les.example?.code || "") !== (x.lessons[i]?.example?.code || "")) out.push(`${c.id} ${l}: lesson ${i} code differs`); });
        if (/[\u0600-\u06FF]/.test(JSON.stringify(x))) out.push(`${c.id}: Arabic letters in the ${l} file`);
      }
    }
    return out;
  });
  expect(problems).toEqual([]);
  // English by default (the interface language), then Derja in Arabic letters (right to left) and 3arbizi.
  await expect(page.locator("#h-ai")).toHaveText("Become an AI engineer");
  const first = page.locator('#aiBody a[href^="#/course/ai-"]').first();
  await expect(first).toBeVisible();
  await first.click();
  const panel = page.locator("#courseBody [role=tabpanel]");
  await expect(panel).toHaveAttribute("dir", "ltr");
  await expect(panel).toHaveAttribute("lang", "en");
  await expect(panel.locator("article")).not.toBeEmpty();
  await page.locator("#courseBody").getByRole("tab", { name: "عربي" }).click();
  await expect(page.locator("#courseBody [role=tabpanel]")).toHaveAttribute("dir", "rtl");
  await page.locator("#courseBody").getByRole("tab", { name: "3arbizi" }).click();
  await expect(page.locator("#courseBody [role=tabpanel]")).toHaveAttribute("lang", "aeb-Latn");
  await page.locator("#courseBody").getByRole("tab", { name: "English" }).click();
  await expect(page.locator("#courseBody [role=tabpanel]")).toHaveAttribute("lang", "en");
});

test("AI track in French: the track follows the interface language", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hk.lang", "fr"));
  await open(page, "#/ai");
  await expect(page.locator("#h-ai")).toHaveText("Devenez AI engineer");
  await expect(page.locator("#aiBody")).toContainText("Le métier d’AI engineer");
  await expect(page.locator("#aiBody").getByRole("tab", { name: "Français" })).toHaveAttribute("aria-selected", "true");
});

test("AI Engineer path: its courses and projects are on Training", async ({ page }) => {
  await open(page, "#/training");
  // Every path can find the AI courses (under "Other courses" when another path is selected).
  await expect(page.locator('#courseList a[href="#/course/ai-engineer-basics"]')).toBeAttached();
  if (!(await page.locator('#pathSelect option[value="ai"]').count())) {
    test.skip(true, "the AI Engineer path is not in the database yet: run supabase/seed.sql");
  }
  await page.locator("#pathSelect").selectOption("ai");
  await expect(page.locator('#courseList > div a[href="#/course/ai-engineer-basics"]')).toBeVisible();
  await expect(page.locator('#projectList a[href^="#/project/ai-"]').first()).toBeVisible();
});

test("CV maker: the form fills the preview, saves a CV version, and the ATS score shows", async ({ page }) => {
  await open(page, "#/cv/maker");
  const form = page.locator("#cvmForm");
  await form.getByLabel("Full name").fill("Test Person");
  await form.getByLabel("Email").fill("test@example.com");
  await form.getByLabel("Job title", { exact: true }).first().fill("Data Engineer");
  await form.getByLabel("Company").first().fill("Acme");
  await form.getByLabel("Achievements").first().fill("Built 12 pipelines in Python and SQL\nReduced report time by 80%");
  await expect(page.locator("#cvPreview")).toContainText("Test Person");
  await expect(page.locator("#cvPreview")).toContainText("Reduced report time by 80%");
  await expect(page.locator("#cvmScore")).toContainText("ATS score");
  // "Download PDF" builds a real PDF in the browser (js/cvpdf.js + js/vendor/pdf-lib).
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.locator("#cvmActions").getByRole("button", { name: "Download PDF" }).click()]);
  expect(pdf.suggestedFilename()).toBe("Test-Person-CV.pdf");
  const bytes = await (await import("node:fs/promises")).readFile(await pdf.path());
  // A complete PDF: header and end-of-file marker (standard fonts are not embedded, so even a full CV is small).
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.subarray(-8).toString()).toContain("%%EOF");
  expect(bytes.length).toBeGreaterThan(800);
  await page.locator("#cvmActions").getByRole("button", { name: "Use as a CV version" }).click();
  await page.locator("#cvTabCheck").click();
  await expect(page.locator("#cv")).toHaveValue(/Test Person/);
  await page.fill("#jd", "Data Engineer\nSQL, Python, Airflow and dbt.");
  await page.click("#atsBtn");
  await expect(page.locator("#atsOut")).toContainText("ATS score");
  await expect(page.locator("#atsOut")).toContainText("Standard sections");
  // "Close the gaps": the offer asks for Airflow and dbt, the CV has neither: their HelloKhedma courses are proposed.
  await expect(page.locator("#atsOut")).toContainText("Close the gaps with HelloKhedma");
  const gaps = page.locator("#atsOut [data-gaps]");
  await expect(gaps.locator('a[href="#/course/airflow"]')).toBeVisible();
  await expect(gaps.locator('a[href="#/course/dbt"]')).toBeVisible();
});

// "Fill the form from my CV" (cvparse.js, 2026-11-18): a saved CV fills the CV maker in the browser (no AI): name, contact,
// jobs with their dates and bullets, education, skill groups and languages.
test("CV maker: fill the form from my CV", async ({ page }) => {
  await open(page, "#/cv");
  await page.fill("#cv", ["Lea Martin", "Data Engineer", "lea.martin@example.com | +33 6 12 34 56 78 | Paris, France | linkedin.com/in/leamartin",
    "SUMMARY", "Data engineer with 3 years of experience building pipelines.", "EXPERIENCE",
    "Data Engineer — Acme, Paris        03/2022 – Present", "- Built 12 Python and SQL pipelines on Airflow",
    "Junior Data Analyst", "Globex | Lyon | Sep 2020 - Feb 2022", "• Automated weekly KPI reports in Power BI",
    "EDUCATION", "MSc Data Science, Université Paris-Saclay, 2018 – 2020", "SKILLS", "Languages: Python, SQL", "Cloud: AWS, Snowflake",
    "LANGUAGES", "French (native), English (C1)"].join("\n"));
  await page.click("#cvSave");
  await page.goto("/index.html#/cv/maker");
  await page.locator("[data-fill-cv]").getByRole("button", { name: "📄 Fill the form from my CV" }).click();
  const preview = page.locator("#cvPreview");
  await expect(preview).toContainText("Lea Martin");
  await expect(preview).toContainText("lea.martin@example.com");
  await expect(preview).toContainText("Acme");
  await expect(preview).toContainText("Globex");
  await expect(preview).toContainText("09/2020");
  await expect(preview).toContainText("Built 12 Python and SQL pipelines on Airflow");
  await expect(preview).toContainText("Université Paris-Saclay");
  await expect(preview).toContainText("Cloud:");
  await expect(preview).toContainText("English (C1)");
});

// "Import from LinkedIn" (linkedin.js, ROADMAP 3.10, 2026-12-15): a LinkedIn data export (.zip, one entry deflated, one
// stored, inside a folder like LinkedIn's) fills the CV maker in the browser; a file that is not a zip is refused.
function zipOf(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text, deflate] of files) {
    const raw = Buffer.from(text, "utf8"), data = deflate ? deflateRawSync(raw) : raw, n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(deflate ? 8 : 0, 10);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data); centrals.push(ch, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
test("CV maker: import from LinkedIn (data export .zip)", async ({ page }) => {
  await open(page, "#/cv/maker");
  const box = page.locator("[data-linkedin]");
  await box.locator("summary").click();
  await expect(box).toContainText("Get a copy of your data");
  const zip = zipOf([
    ["Basic_LinkedInDataExport/Profile.csv", "\uFEFFFirst Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers\n" +
      'Lea,Martin,,,,Data Engineer,"Data engineer, 3 years of pipelines.",IT,,"Paris, France",,[PORTFOLIO:https://lea.example.com],\n', true],
    ["Basic_LinkedInDataExport/Positions.csv", "Company Name,Title,Description,Location,Started On,Finished On\n" +
      'Acme,Data Engineer,"Built 12 pipelines on Airflow\nCut cloud costs by 30%","Paris, France",Mar 2022,\nGlobex,Junior Data Analyst,,Lyon,Sep 2020,Feb 2022\n', true],
    ["Basic_LinkedInDataExport/Skills.csv", "Name\nPython\nSQL\nApache Airflow\n", false],
    ["Basic_LinkedInDataExport/Languages.csv", "Name,Proficiency\nEnglish,Full professional proficiency\n", true],
    ["Basic_LinkedInDataExport/Email Addresses.csv", "Email Address,Confirmed,Primary,Updated On\nlea@example.com,Yes,Yes,\n", true],
  ]);
  await box.locator('input[type="file"]').setInputFiles({ name: "Basic_LinkedInDataExport_12-15-2026.zip", mimeType: "application/zip", buffer: zip });
  const preview = page.locator("#cvPreview");
  await expect(preview).toContainText("Lea Martin");
  await expect(preview).toContainText("lea@example.com");
  await expect(preview).toContainText("Acme");
  await expect(preview).toContainText("03/2022");
  await expect(preview).toContainText("Cut cloud costs by 30%");
  await expect(preview).toContainText("Globex");
  await expect(preview).toContainText("Apache Airflow");
  await expect(preview).toContainText("English (fluent)");
  // Not a zip: a message, the form is kept.
  await box.locator('input[type="file"]').setInputFiles({ name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("not a zip") });
  await expect(page.getByText("This file could not be read as a .zip archive.")).toBeVisible();
  await expect(preview).toContainText("Lea Martin");
});

// "Improve my CV with AI" (tailor.js improveBox, 2026-11-18): under the CV score, no offer needed. A guest is asked to sign
// in; a signed-in learner (simulated; the function is answered by the test, nothing reaches Claude) sees the notice, then
// the improved CV opens in the CV maker. The request carries the CV, the path keywords and mode "improve", no offer.
test("improve my CV with AI: sign-in for guests, the improved CV opens in the CV maker", async ({ page }) => {
  const calls = [];
  await page.route("**/functions/v1/cv-tailor", async (route) => {
    calls.push(route.request().postDataJSON());
    await route.fulfill(fake({ model: "test", cv: { lang: "en", name: "Lea Martin", headline: "Data Engineer", email: "lea@example.com", phone: "",
      location: "Paris", links: "", summary: "Data engineer, 3 years.", skills: "Languages: Python, SQL",
      experience: [{ role: "Data Engineer", company: "Acme", location: "Paris", start: "2022", end: "", context: "", bullets: "Built 12 pipelines on Airflow" }],
      education: [], projects: [], involvement: [], certifications: "", languages: "",
      changes: ["Rewrote 3 bullets as achievements"], notes: ["Spark: not shown in your CV."] } }));
  });
  await open(page, "#/cv");
  await page.fill("#cv", "Data Engineer\nlea@example.com\nExperience\n- Built 12 Python and SQL pipelines on Airflow (2022-2025)");
  await page.click("#cvSave");
  const box = page.locator("[data-improve]");
  await expect(box).toContainText("Improve my CV with AI");
  await expect(box.getByRole("button", { name: "Sign in to use it" })).toBeVisible();
  // Signed in (simulated): the box is drawn again with the AI button.
  await page.evaluate(async () => { (await import("/js/state.js")).state.user = { id: "test-user" }; });
  await page.click("#cvSave");
  await box.getByRole("button", { name: "✨ Improve my CV" }).click();
  await expect(box).toContainText("Your CV will be sent to Claude");
  expect(calls).toHaveLength(0); // nothing sent before the second click
  await box.getByRole("button", { name: "Send and improve my CV" }).click();
  await expect(page).toHaveURL(/#\/cv\/maker$/);
  await expect(page.locator("#cvmForm")).toContainText("Spark: not shown in your CV.");
  await expect(page.locator("#cvmForm")).toContainText("Rewrote 3 bullets as achievements");
  expect(calls[0]).toMatchObject({ mode: "improve", lang: "en" });
  expect(calls[0].offer).toBeUndefined();
  expect(calls[0].cv).toContain("Built 12 Python and SQL pipelines");
});

// CV maker review 2026-12-03 (A7, A8): in a French interface, an English CV is sent with cvLang "en" (the AI keeps the
// CV's language); a CV longer than the AI reads is cut at a line end, and the notice before sending says what is not sent.
test("improve my CV with AI: the CV's language is sent, and a cut CV is announced", async ({ page }) => {
  const calls = [];
  await page.route("**/functions/v1/cv-tailor", async (route) => { calls.push(route.request().postDataJSON()); await route.fulfill(fake({ error: "stop", code: "busy" }, "application/json")); });
  await page.addInitScript(() => localStorage.setItem("hk.lang", "fr"));
  await open(page, "#/cv");
  const jobs = Array.from({ length: 75 }, (_, i) => `Support Engineer ${i}, Northwind Bank 2010 – 2011\n• Handled the incidents of the trading desks and the batch for the team, with the vendor and the risk managers of the bank`).join("\n");
  const cvText = `Alex Martin\nalex@example.com\nEXPERIENCE\n${jobs}\nEDUCATION\nMSc Computer Science, Paris-Saclay University 2016\nCERTIFICATIONS\nITIL 4 Foundation (Axelos), 2021`;
  expect(cvText.length).toBeGreaterThan(12000);
  await page.fill("#cv", cvText);
  await page.click("#cvSave");
  await page.evaluate(async () => { (await import("/js/state.js")).state.user = { id: "test-user" }; });
  await page.click("#cvSave");
  const box = page.locator("[data-improve]");
  await box.getByRole("button", { name: "✨ Améliorer mon CV" }).click();
  const cut = box.locator("[data-cv-cut]");
  await expect(cut).toContainText("Votre CV est trop long pour l’IA");
  await expect(cut).toContainText("EDUCATION, CERTIFICATIONS"); // the headings that are not sent
  await box.getByRole("button", { name: "Envoyer et améliorer mon CV" }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toMatchObject({ mode: "improve", lang: "fr", cvLang: "en" });
  expect(calls[0].cv.length).toBeLessThanOrEqual(12000);
  expect(cvText.startsWith(calls[0].cv)).toBe(true);
  expect(calls[0].cv.endsWith("bank")).toBe(true); // cut at the end of a line
});

// "Correct, tailor and create my CV" needs sign-in and the Claude API, so the function's answer is fed to the CV maker directly.
test("CV for an offer: an AI CV fills the CV maker with its notes and saves as a version named after the offer", async ({ page }) => {
  await open(page, "#/cv/maker");
  await page.evaluate(async () => {
    const { loadAiCv, renderCvMaker } = await import("./js/cvmaker.js");
    loadAiCv({ lang: "fr", name: "Test Person", headline: "Application Support Engineer", email: "test@example.com", phone: "", location: "Paris",
      links: "", summary: "Support L2/L3 en production.", skills: "SQL, Linux, Control-M",
      experience: [{ role: "Support Engineer", company: "Acme", location: "Paris", start: "06/2024", end: "",
        bullets: "Gestion des incidents via SQL et ELK ([number?] incidents par semaine)\nAutomatisation en Python" }],
      education: [{ degree: "Diplôme d'ingénieur", school: "EFREI", location: "", start: "", end: "2020", details: "" }],
      projects: [], certifications: "", languages: "Français, Anglais",
      changes: ["Fixed 2 spelling mistakes", "Moved incident bullets first"],
      notes: ["AWS: not shown in your CV.", "How many incidents a week?"], unknown: "ignored" }, "Support Engineer · LSEG");
    renderCvMaker();
  });
  await expect(page.locator("#cvmForm")).toContainText("Written by AI for: Support Engineer · LSEG");
  await expect(page.locator("#cvmForm")).toContainText("AWS: not shown in your CV.");
  await expect(page.locator("#cvmForm")).toContainText("What was corrected and tailored");
  await expect(page.locator("#cvmForm")).toContainText("Fixed 2 spelling mistakes");
  await expect(page.locator("#cvmForm")).toContainText("[number?]");
  await expect(page.locator("#cvPreview")).toContainText("Expérience professionnelle");
  await expect(page.locator("#cvPreview")).toContainText("Gestion des incidents via SQL et ELK");
  await page.locator("#cvmActions").getByRole("button", { name: "Use as a CV version" }).click();
  await page.locator("#cvTabCheck").click();
  await expect(page.locator("#cvVersions")).toContainText("CV · Support Engineer · LSEG");
});

// CV maker review 2026-12-03 (B): what the AI left out is listed by job under the AI notes; "↩ Restore" puts it back as a
// bullet in its job (found by "role, company", else by company or title), a new project or the skills; the item leaves
// the list, the preview and the score update; an item with no place says to add it by hand; "Hide these notes" clears it.
test("CV maker: what the AI removed is listed by job and restored in one click", async ({ page }) => {
  await open(page, "#/cv/maker");
  await page.evaluate(async () => {
    const { loadAiCv, renderCvMaker } = await import("./js/cvmaker.js");
    loadAiCv({ lang: "en", name: "Alex Martin", headline: "Application Support Engineer", email: "alex@example.com", phone: "", location: "Paris",
      links: "", summary: "Application support engineer.", skills: "Support: incident management\nData: SQL",
      experience: [{ role: "Application Support Engineer", company: "Northwind Bank", location: "", start: "01/2025", end: "", context: "", bullets: "Handle 20-30 incidents a week" },
        { role: "Technical Account Manager", company: "Contoso", location: "London", start: "03/2021", end: "08/2025", context: "", bullets: "Ran weekly service reviews with 4 bank clients" }],
      education: [], projects: [], involvement: [], certifications: "", languages: "", changes: ["Cut 2 bullets"], notes: [],
      removed: [{ section: "experience", entry: "Technical Account Manager, Contoso", text: "Answered each client complaint within a day", reason: "client-facing, kept short" },
        { section: "experience", entry: "Contoso", text: "Passed the client feedback to the product team", reason: "repeats" },
        { section: "projects", entry: "Risk dashboard", text: "Built a risk dashboard used by 3 desks", reason: "page budget" },
        { section: "skills", entry: "", text: "Generative AI: Claude for incident summaries", reason: "page budget" },
        { section: "other", entry: "", text: "Speaker at a support meetup", reason: "not related" },
        { section: "experience", entry: "Globex", text: "Wrote runbooks", reason: "older" }] }, "the Application Support path");
    renderCvMaker();
  });
  const removed = page.locator("[data-removed]");
  await expect(removed).toContainText("What was removed (6)");
  await expect(removed).toContainText("Technical Account Manager, Contoso");
  await expect(removed).toContainText("Project: Risk dashboard");
  await expect(removed.getByRole("button", { name: "↩ Restore" })).toHaveCount(4); // "other" and the unknown Globex job: by hand
  await expect(removed).toContainText("Add it by hand where it fits");
  const preview = page.locator("#cvPreview");
  await expect(preview).not.toContainText("Answered each client complaint within a day");
  await removed.getByRole("button", { name: "↩ Restore" }).first().click();
  await expect(preview.locator(".cvp-entry", { hasText: "Contoso" })).toContainText("Answered each client complaint within a day");
  await expect(removed).toContainText("What was removed (5)");
  await expect(page.locator("[data-restore]").first()).toBeFocused(); // focus moves to the next Restore
  await removed.getByRole("button", { name: "↩ Restore" }).first().click(); // matched by its company alone
  await expect(preview.locator(".cvp-entry", { hasText: "Contoso" })).toContainText("Passed the client feedback to the product team");
  await removed.getByRole("button", { name: "↩ Restore" }).first().click(); // a new project
  await expect(preview).toContainText("Risk dashboard");
  await expect(preview).toContainText("Built a risk dashboard used by 3 desks");
  await removed.getByRole("button", { name: "↩ Restore" }).first().click(); // a skill group
  await expect(preview).toContainText("Generative AI: Claude for incident summaries");
  await expect(removed).toContainText("What was removed (2)");
  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.cvmaker")));
  expect(draft.aiRemoved.map((x) => x.text)).toEqual(["Speaker at a support meetup", "Wrote runbooks"]);
  expect(draft.experience[1].bullets.split("\n")).toHaveLength(3);
  await page.getByRole("button", { name: "Hide these notes" }).click();
  await expect(page.locator("[data-removed]")).toHaveCount(0);
});

test("AI track projects: the four languages match and a project page works", async ({ page }) => {
  await open(page, "#/ai");
  const problems = await page.evaluate(async () => {
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null));
    const ar = await get("/content/ai/ar/projects.json");
    if (!ar || ar.projects.length < 3) return ["the Arabic-letter projects are missing"];
    const out = [], len = (x) => (x ? x.length : 0);
    for (const l of ["lat", "en", "fr"]) {
      const x = await get(`/content/ai/${l}/projects.json`);
      if (!x || x.projects.length !== ar.projects.length) { out.push(`${l}: project count`); continue; }
      ar.projects.forEach((p, i) => {
        const q = x.projects[i] || {};
        if (p.id !== q.id || !p.id.startsWith("ai-")) out.push(`${l} project ${i} id`);
        for (const k of ["data", "steps", "deliverables", "checklist", "stretch"]) if (len(p[k]) !== len(q[k])) out.push(`${l} ${p.id}: ${k} count differs`);
        p.data.forEach((d, j) => { if (d.url !== q.data?.[j]?.url) out.push(`${l} ${p.id}: link ${j} differs`); });
      });
      if (/[\u0600-\u06FF]/.test(JSON.stringify(x))) out.push(`Arabic letters in the ${l} projects`);
    }
    return out;
  });
  expect(problems).toEqual([]);
  const card = page.locator('#aiProjects a[href^="#/project/ai-"]').first();
  await expect(card).toBeVisible();
  await card.click();
  const project = page.locator('section[data-page="project"]');
  await expect(project.locator("h1")).toHaveAttribute("dir", "ltr");
  await project.locator("ol input[type=checkbox]").first().check();
  await expect(project).toContainText("1/");
  await project.getByRole("tab", { name: "عربي" }).click();
  await expect(page.locator('section[data-page="project"] h1')).toHaveAttribute("dir", "rtl");
  await expect(page.locator('section[data-page="project"]')).toContainText("1/"); // progress is shared by every language
});

test("account: CV sync needs an account, anonymous statistics can be turned on and off", async ({ page }) => {
  await open(page, "#/account");
  await expect(page.locator("#cvSyncPanel")).toContainText("Sign in to keep them in your account");
  const stats = page.locator("#insightsPanel");
  await expect(stats).toContainText("off by default");
  await stats.getByRole("button", { name: "Share anonymous statistics" }).click();
  await expect(stats).toContainText("You share anonymous statistics");
  await stats.getByRole("button", { name: "Stop sharing" }).click();
  await expect(stats).toContainText("off by default");
});

// Lessons (2026-11-09): read step by step (paragraphs, example, key points), coloured code that stays the same code,
// code words in the text, a quick check from the cheat sheet that schedules reviews, a celebration when the lesson is
// done, then the next lesson; "Show the whole lesson" is remembered.
test("a lesson is read step by step, with a quick check and a celebration", async ({ page }) => {
  await open(page, "#/course/sql");
  const lesson = page.locator('section[data-page="course"] article');
  const course = await page.evaluate(async () => (await fetch("content/courses/sql.json")).json());
  await expect(lesson.locator("[data-step]")).toHaveCount(1);
  await expect(lesson.locator(".lesson-p code.inline-code").first()).toBeVisible();
  const steps = await lesson.locator(".lseg > span").count();
  for (let i = 1; i < steps; i++) await lesson.locator("[data-continue]").click();
  await expect(lesson.locator("[data-step]")).toHaveCount(steps);
  await expect(lesson.locator("[data-continue]")).toHaveCount(0);
  await expect(lesson.locator("pre .tok-kw").first()).toHaveText("SELECT");
  expect(await lesson.locator("pre code").textContent()).toBe(course.lessons[0].example.code);
  // Quick check: every answer right, found in the cheat sheet.
  const pairs = course.cheatsheet.flatMap((g) => g.items), check = lesson.locator("[data-quick-check]");
  await expect(check).toBeVisible();
  for (let i = 0; await check.locator("[data-q]").nth(i).count(); i++) {
    const q = check.locator("[data-q]").nth(i), prompt = q.locator("[data-prompt]");
    const side = await prompt.getAttribute("data-prompt"), text = (await prompt.textContent()).trim();
    const pair = pairs.find((p) => (side === "front" ? p[0] : p[1]) === text);
    await q.getByRole("button", { name: side === "front" ? pair[1] : pair[0], exact: true }).click();
    await expect(q).toContainText("Correct");
  }
  const n = await check.locator("[data-q]").count();
  await expect(check).toContainText(`${n}/${n} right`);
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("hk.srs") || "{}").sql || {}).length)).toBe(n);
  // Done: the celebration, the lesson saved, then the next lesson from the start.
  await lesson.getByRole("button", { name: "✓ Complete lesson" }).click();
  await expect(lesson.locator(".celebrate")).toContainText("Lesson complete!");
  await expect(lesson.locator(".celebrate")).toContainText(`Quick check ${n}/${n}`);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("hk.lessons") || "[]"))).toContain("sql:0");
  await lesson.getByRole("button", { name: "Next lesson →" }).click();
  await expect(lesson.locator(".eyebrow").first()).toContainText("Lesson 2 of");
  await expect(lesson.locator("[data-step]")).toHaveCount(1);
  // The whole lesson at once, still so after a reload.
  await lesson.getByRole("button", { name: "Show the whole lesson" }).click();
  await expect(lesson.locator("[data-continue]")).toHaveCount(0);
  await page.reload();
  await expect(lesson.getByRole("button", { name: "Read step by step" })).toBeVisible();
  await expect(lesson.locator("[data-continue]")).toHaveCount(0);
});

test("a course opens with its tabs and the quiz", async ({ page }) => {
  await open(page, "#/course/sql");
  const tabs = page.locator('section[data-page="course"] [role=tablist] [role=tab]');
  await expect(tabs.first()).toBeVisible();
  await tabs.filter({ hasText: "Quiz" }).click();
  await expect(page.locator('section[data-page="course"] [role=tabpanel]')).not.toBeEmpty();
  // "Report a problem" opens preset to where the user is (the Quiz tab here).
  const report = page.locator('section[data-page="course"] [data-report]');
  await report.locator("summary").click();
  await expect(report.locator("select")).toHaveValue("quiz");
  await expect(report.getByRole("button", { name: "Send" })).toBeVisible();
});

test("runnable SQL exercise: a correct query written differently is accepted, a wrong one explained", async ({ page }) => {
  await open(page, "#/course/sql");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const runner = page.locator("[data-sql-runner]").first();
  await runner.locator("textarea").fill("select city, count(*) from customers group by city order by 2 desc limit 4");
  await runner.getByRole("button", { name: /Check my answer/ }).click();
  await expect(runner).toContainText("the expected result has 5", { timeout: 15_000 });
  await runner.locator("textarea").fill("select count(*) as n, city from customers group by city order by n desc limit 5");
  await runner.getByRole("button", { name: /Check my answer/ }).click();
  await expect(runner).toContainText("Correct!", { timeout: 15_000 });
  await expect(runner.locator("table")).toContainText("Paris");
});

// "Explain my mistake" (explain.js): the button appears after a wrong answer and goes away once solved; a guest is asked
// to sign in, so nothing is sent to the AI in this test.
test("explain my mistake: offered after a wrong answer, sign-in asked for guests, gone once solved", async ({ page }) => {
  await open(page, "#/course/sql");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const item = page.locator("li").filter({ has: page.locator("[data-sql-runner]") }).first();
  const help = item.locator("[data-explain]");
  await expect(help).toBeHidden();
  await item.locator("textarea").fill("select city, count(*) from customers group by city order by 2 desc limit 4");
  await item.getByRole("button", { name: /Check my answer/ }).click();
  await expect(help.getByRole("button", { name: /Explain my mistake/ })).toBeVisible({ timeout: 15_000 });
  await help.getByRole("button", { name: /Explain my mistake/ }).click();
  await expect(help).toContainText("Sign in to get an AI explanation");
  await item.locator("textarea").fill("select count(*) as n, city from customers group by city order by n desc limit 5");
  await item.getByRole("button", { name: /Check my answer/ }).click();
  await expect(item).toContainText("Correct!", { timeout: 15_000 });
  await expect(help).toBeHidden();
  // An auto-graded format reports its wrong answers too: pick a wrong option of the first "choice" exercise of Python.
  const pick = await page.evaluate(async () => {
    const c = await (await fetch("/content/courses/python.json")).json();
    const i = c.exercises.findIndex((x) => x.type === "choice");
    return { i, wrong: (c.exercises[i].correct + 1) % c.exercises[i].options.length };
  });
  await open(page, "#/course/python");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const drill = page.locator('section[data-page="course"] [role=tabpanel] ol.grid > li').nth(pick.i);
  await drill.locator("[data-drill] .opt").nth(pick.wrong).click();
  await expect(drill.locator("[data-explain]").getByRole("button", { name: /Explain my mistake/ })).toBeVisible();
});

// Saved explanations (explain.js, ROADMAP 4b row 4c): a signed-in learner (simulated; the explain-mistake function is
// answered by the test, nothing reaches Claude) gets the notice, then the answer; the same mistake later shows the copy
// saved on this device without a new call; "Ask the AI again" calls again with fresh: true.
test("explain my mistake: the answer is saved on the device and reused for the same mistake", async ({ page }) => {
  const calls = [];
  await page.route("**/functions/v1/explain-mistake", async (route) => {
    calls.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ text: `Explanation number ${calls.length}.`, model: "test", truncated: false, saved: false }) });
  });
  const pick = await (async () => {
    await open(page, "#/");
    return page.evaluate(async () => {
      const c = await (await fetch("/content/courses/python.json")).json();
      const i = c.exercises.findIndex((x) => x.type === "choice");
      return { i, wrong: (c.exercises[i].correct + 1) % c.exercises[i].options.length };
    });
  })();
  await open(page, "#/course/python");
  await page.evaluate(async () => { (await import("/js/state.js")).state.user = { id: "test-user" }; });
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const drill = page.locator('section[data-page="course"] [role=tabpanel] ol.grid > li').nth(pick.i);
  const help = drill.locator("[data-explain]");
  await drill.locator("[data-drill] .opt").nth(pick.wrong).click();
  await help.getByRole("button", { name: /Explain my mistake/ }).click();
  await help.getByRole("button", { name: "Send and explain" }).click();
  await expect(help).toContainText("Explanation number 1.");
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ kind: "choice", lang: "en" });
  expect(calls[0].fresh).toBeUndefined();
  // Same mistake on a fresh page: shown from this device, no new call.
  await page.reload();
  await ready(page);
  await page.evaluate(async () => { (await import("/js/state.js")).state.user = { id: "test-user" }; });
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  await drill.locator("[data-drill] .opt").nth(pick.wrong).click();
  await help.getByRole("button", { name: /Explain my mistake/ }).click();
  await expect(help).toContainText("Explanation number 1.");
  await expect(help).toContainText("Saved on this device");
  expect(calls).toHaveLength(1);
  await help.getByRole("button", { name: "Ask the AI again" }).click();
  await expect(help).toContainText("Explanation number 2.");
  expect(calls).toHaveLength(2);
  expect(calls[1].fresh).toBe(true);
});

// "Ask about this lesson" (asklesson.js): a guest is asked to sign in; a signed-in learner (simulated; the function is
// answered by the test, nothing reaches Claude) gets the notice, then the answer; the same question is answered from
// this device without a new call.
test("ask about this lesson: sign-in for guests, answer for signed-in learners, saved on the device", async ({ page }) => {
  const calls = [];
  await page.route("**/functions/v1/explain-mistake", async (route) => {
    calls.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ text: `Answer number ${calls.length}.`, model: "test", truncated: false }) });
  });
  await open(page, "#/course/sql");
  const box = page.locator("[data-ask]");
  await box.getByRole("button", { name: /Ask about this lesson/ }).click();
  await box.locator("textarea").fill("Why use WHERE before GROUP BY?");
  await box.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(box).toContainText("Sign in to ask the AI about this lesson");
  expect(calls).toHaveLength(0);
  await page.evaluate(async () => { (await import("/js/state.js")).state.user = { id: "test-user" }; });
  await box.getByRole("button", { name: "Ask", exact: true }).click();
  await box.getByRole("button", { name: "Send my question" }).click();
  await expect(box).toContainText("Answer number 1.");
  expect(calls[0]).toMatchObject({ mode: "ask", lang: "en", question: "Why use WHERE before GROUP BY?" });
  expect(calls[0].lesson.length).toBeGreaterThan(100);
  await box.locator("textarea").fill("  why use where before group by? ");
  await box.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(box).toContainText("Saved on this device");
  expect(calls).toHaveLength(1);
});

// Runnable Python (training step 5, pyrun.js + pyworker.js, Pyodide built into js/vendor/pyodide): a wrong function
// fails a hidden test and offers "Explain my mistake", the right one passes; ▶ Run shows what the code prints.
test("runnable Python: hidden tests reject a wrong answer and accept the right one", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "#/course/python");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const item = page.locator('section[data-page="course"] [role=tabpanel] ol.grid > li').filter({ has: page.locator("[data-py-runner]") }).first();
  const box = item.locator("textarea");
  await box.fill("def average_salary(jobs):\n    return sum(j['salary'] for j in jobs) / len(jobs)\n\nprint(average_salary([{'salary': 10}, {'salary': 20}]))");
  await item.getByRole("button", { name: "▶ Run" }).click();
  await expect(item.locator("pre").first()).toContainText("15.0", { timeout: 90_000 });
  await item.getByRole("button", { name: /Check my answer/ }).click();
  await expect(item).toContainText("Not yet: a test fails", { timeout: 30_000 });
  await expect(item.locator("[data-explain]").getByRole("button", { name: /Explain my mistake/ })).toBeVisible();
  await box.fill("def average_salary(jobs):\n    if not jobs:\n        return 0\n    return round(sum(j['salary'] for j in jobs) / len(jobs))");
  await item.getByRole("button", { name: /Check my answer/ }).click();
  await expect(item).toContainText("Correct! Your code passes every test.", { timeout: 30_000 });
});

// Excel formula exercises (drills.js "sheet", excelcheck.js): a typed result is refused, a wrong formula shows its value,
// the right formula passes.
test("excel formulas: a typed number is refused, the right formula passes", async ({ page }) => {
  await open(page, "#/course/excel");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const item = page.locator('section[data-page="course"] [role=tabpanel] ol.grid > li').filter({ has: page.locator('[data-drill="sheet"]') }).nth(1);
  const input = item.locator('[data-drill="sheet"] input');
  const check = item.getByRole("button", { name: /Check my answer/ });
  await input.fill("=99000"); await check.click();
  await expect(item).toContainText("Use the cells of the sheet");
  await input.fill('=SUMIFS(D2:D7,E2:E7,"Paris")'); await check.click();
  await expect(item).toContainText("not the expected result yet");
  await input.fill('=SUMIFS(D2:D7,D2:D7,">=47000",E2:E7,"paris")'); await check.click();
  await expect(item).toContainText("Correct! Your formula returns 99000");
});

// pandas in the browser (copy-pyodide.mjs downloads its files at build time; CI must have them, a local build without
// network skips this test): a pandas exercise passes its hidden tests.
test("runnable pandas: a pandas answer passes its hidden tests", async ({ page, request }) => {
  test.setTimeout(180_000);
  const lock = await (await request.get("/js/vendor/pyodide/pyodide-lock.json")).json();
  const wheel = (await request.get(`/js/vendor/pyodide/${lock.packages.pandas.file_name}`)).status();
  if (!process.env.CI) test.skip(wheel !== 200, "pandas files not downloaded in this local build");
  expect(wheel, "pandas file served by the site").toBe(200);
  await open(page, "#/course/pandas");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const item = page.locator('section[data-page="course"] [role=tabpanel] ol.grid > li').filter({ hasText: "top_companies" }).first();
  await item.locator("textarea").fill('import pandas as pd\n\ndef top_companies(df, n=3):\n    return df["company"].value_counts().head(n).index.tolist()');
  await item.getByRole("button", { name: /Check my answer/ }).click();
  await expect(item).toContainText("Correct! Your code passes every test.", { timeout: 150_000 });
});

// Password reset (js/auth.js): no e-mail is sent here (Supabase rate-limits them); the checks before sending and the
// new-password form are tested.
test("forgot password asks for the e-mail first; the new-password form checks length and match", async ({ page }) => {
  await open(page, "#/");
  await page.locator("#authOpen").click();
  await page.locator("#doForgot").click();
  await expect(page.locator("#authMsg")).toContainText("Enter your email address above first");
  await page.locator("#authClose").click();
  await open(page, "#/account");
  await expect(page.locator("#changePassword")).toBeHidden();
  await page.evaluate(() => document.querySelector("#pwDialog").showModal());
  await page.locator("#newPassword").fill("short");
  await page.locator("#newPassword2").fill("short");
  await page.locator("#pwSave").click();
  await expect(page.locator("#pwMsg")).toContainText("at least 8 characters");
  await page.locator("#newPassword").fill("Long enough-1");
  await page.locator("#newPassword2").fill("Long enough-2");
  await page.locator("#pwSave").click();
  await expect(page.locator("#pwMsg")).toContainText("two passwords are different");
});

// Admin page (js/admin.js): a guest gets the sign-in message, no statistics, and no Admin link on the Account page.
test("admin page: guests see no statistics and no admin link", async ({ page }) => {
  await open(page, "#/admin");
  await expect(page.locator("#h-admin")).toBeVisible();
  await expect(page.locator("#adminRoot")).toContainText("Sign in with an administrator account");
  await open(page, "#/account");
  await expect(page.locator("#adminLink")).toBeHidden();
});

// Training step 2e: "fix this query" opens on the broken query; a query plan exercise checks the index is used.
test("SQL practice: fix this query (NOT IN with NULL) and a query plan that must use an index", async ({ page }) => {
  await open(page, "#/course/sql");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
  const fix = page.locator("[data-sql-runner]").filter({ has: page.getByRole("button", { name: /Start again/ }) }).nth(2);
  await expect(fix.locator("textarea")).toHaveValue(/NOT IN/);
  await fix.getByRole("button", { name: /Check my answer/ }).click();
  await expect(fix).toContainText("your query returns no rows", { timeout: 15_000 });
  await fix.locator("textarea").fill("SELECT c.customer_id FROM dim_customer c WHERE c.is_current = 1 AND NOT EXISTS (SELECT 1 FROM fact_sales f WHERE f.customer_key = c.customer_key AND f.date_key >= 20250501)");
  await fix.getByRole("button", { name: /Check my answer/ }).click();
  await expect(fix).toContainText("Correct!", { timeout: 15_000 });
  await fix.getByRole("button", { name: /Start again/ }).click();
  await expect(fix.locator("textarea")).toHaveValue(/NOT IN/);

  const plan = page.locator("[data-sql-runner]").filter({ has: page.getByRole("button", { name: /Start again/ }) }).nth(3);
  await plan.getByRole("button", { name: /Check my answer/ }).click();
  await expect(plan).toContainText("does not use the index", { timeout: 15_000 });
  await plan.locator("textarea").fill("EXPLAIN QUERY PLAN SELECT SUM(amount) FROM fact_sales WHERE date_key BETWEEN 20250301 AND 20250331");
  await plan.getByRole("button", { name: /Check my answer/ }).click();
  await expect(plan).toContainText("Correct!", { timeout: 15_000 });
});

// Auto-graded formats (training steps 2b + 2c, js/drills.js): a wrong answer is explained, a right one marks the
// exercise solved.
const practice = async (page, id) => {
  await open(page, `#/course/${id}`);
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Practice" }).click();
};
const solvedBadge = (drill) => drill.locator("xpath=ancestor::li[1]").locator(".badge", { hasText: "Solved" });

test("practice formats for support and DevOps: regex, cron, log analysis, jq", async ({ page }) => {
  await practice(page, "linux-bash");
  const rx = page.locator('[data-drill="regex"]').first();
  await rx.getByLabel("Your regular expression").fill("5\\d\\d");
  await rx.getByRole("button", { name: /Check my answer/ }).click();
  await expect(rx).toContainText("should not be", { timeout: 10_000 });
  await rx.getByLabel("Your regular expression").fill('" 5\\d{2} ');
  await rx.getByRole("button", { name: /Check my answer/ }).click();
  await expect(rx).toContainText("Correct!", { timeout: 10_000 });
  await expect(solvedBadge(rx)).toBeVisible();

  const cron = page.locator('[data-drill="cron"]').first();
  await cron.getByLabel("Your cron expression").fill("*/15 8-17 * * *");
  await cron.getByRole("button", { name: /Check my answer/ }).click();
  await expect(cron).toContainText("other times");
  await cron.getByLabel("Your cron expression").fill("0,15,30,45 8-17 * * mon-fri");
  await cron.getByRole("button", { name: /Check my answer/ }).click();
  await expect(cron).toContainText("Same schedule");

  const logs = page.locator('[data-drill="logs"]').first();
  await logs.getByLabel("Filter the lines").fill("accepted");
  await expect(logs).toContainText("1 of 65 lines");
  await logs.getByLabel(/most failed logins/).fill("203.0.113.45");
  await logs.getByLabel(/in total/).fill("62");
  await logs.getByLabel(/logged in successfully/).fill("Deploy");
  await logs.getByRole("button", { name: /Check my answer/ }).click();
  await expect(logs).toContainText("1 answer is not right yet");
  await logs.getByLabel(/in total/).fill("63");
  await logs.getByRole("button", { name: /Check my answer/ }).click();
  await expect(logs).toContainText("Correct!");

  await practice(page, "kubernetes");
  const jq = page.locator('[data-drill="json"]').first();
  await jq.getByLabel("Your jq filter").fill(".items[] | .metadata.name");
  await jq.getByRole("button", { name: /Check my answer/ }).click();
  await expect(jq).toContainText("returns 8 values, the expected answer returns 2");
  await jq.getByLabel("Your jq filter").fill('[.items[] | select(.status.phase == "Running" | not)]');
  await jq.getByRole("button", { name: /Check my answer/ }).click();
  await expect(jq).toContainText("could not read this filter");
  await jq.getByLabel("Your jq filter").fill('.items[] | select(.status.phase != "Running") | .metadata.name');
  await jq.getByRole("button", { name: /Check my answer/ }).click();
  await expect(jq).toContainText("Same output");
});

// "Fix this file" (training step 2d, js/filecheck.js): the starting file fails its checks, the fixed one passes.
test("practice: fix a Dockerfile and a Kubernetes manifest", async ({ page }) => {
  await practice(page, "docker");
  const df = page.locator('[data-drill="fixfile"]').first();
  await expect(df).toContainText("The final image does not run as root");
  await df.getByRole("button", { name: /Check my file/ }).click();
  await expect(df).toContainText("4 checks still fail", { timeout: 10_000 });
  await expect(df).toContainText("CMD in shell form");
  await df.getByLabel("The file to fix").fill(["FROM node:22-alpine", "WORKDIR /app", "COPY package*.json ./", "RUN npm ci --omit=dev",
    "COPY . .", "USER node", "EXPOSE 3000", 'CMD ["node", "server.js"]'].join("\n"));
  await df.getByRole("button", { name: /Check my file/ }).click();
  await expect(df).toContainText("Every check passes");
  await expect(solvedBadge(df)).toBeVisible();

  await practice(page, "kubernetes");
  const k8s = page.locator('[data-drill="fixfile"]').first();
  await k8s.getByLabel("The file to fix").fill("kind: Deployment\nmetadata:\n\tname: api");
  await k8s.getByRole("button", { name: /Check my file/ }).click();
  await expect(k8s).toContainText("Line 3: the file cannot be read", { timeout: 10_000 });
  await k8s.getByRole("button", { name: /Start again/ }).click();
  await expect(k8s.getByLabel("The file to fix")).toHaveValue(/orders-api:latest/);
});

test("practice formats: order, match, spot the bug, scenario, fill in", async ({ page }) => {
  await practice(page, "terraform");
  const ord = page.locator('[data-drill="order"]').first();
  const want = ["Write the configuration in .tf files", "terraform init", "terraform validate", "terraform plan", "terraform apply"];
  for (let pos = 0; pos < want.length; pos++) { // move the right step up to each position
    const texts = await ord.locator("li").allInnerTexts();
    let from = texts.findIndex((x) => x.includes(want[pos]));
    while (from > pos) { await ord.locator("li").nth(from).getByRole("button", { name: "Move up" }).click(); from--; }
  }
  await ord.getByRole("button", { name: /Check my answer/ }).click();
  await expect(ord).toContainText("right order");
  const fill = page.locator('[data-drill="fill"]').first();
  await fill.getByLabel("Blank 1").fill(" Resource ");
  await fill.getByLabel("Blank 2").fill("aws_s3_bucket.logs.id");
  await fill.getByRole("button", { name: /Check my answer/ }).click();
  await expect(fill).toContainText("Correct!");

  await practice(page, "git");
  const m = page.locator('[data-drill="match"]').first();
  await m.getByLabel("git status").selectOption("Show what is staged, modified or untracked");
  await m.getByLabel("git diff").selectOption("Show the changes not staged yet, line by line");
  await m.getByLabel("git log --oneline").selectOption("Show the history, one commit per line");
  await m.getByLabel("git restore app.py").selectOption("Put uncommitted changes aside to get a clean working tree");
  await m.getByLabel("git stash").selectOption("Throw away the unstaged changes in app.py");
  await m.getByRole("button", { name: /Check my answer/ }).click();
  await expect(m).toContainText("3 of 5 right");
  await m.getByLabel("git restore app.py").selectOption("Throw away the unstaged changes in app.py");
  await m.getByLabel("git stash").selectOption("Put uncommitted changes aside to get a clean working tree");
  await m.getByRole("button", { name: /Check my answer/ }).click();
  await expect(m).toContainText("Every pair matches");

  await practice(page, "docker");
  const bug = page.locator('[data-drill="bug"]').first();
  await bug.getByRole("button", { name: "Line 2", exact: true }).click();
  await expect(bug).toContainText("Line 2 is fine");
  await bug.getByRole("button", { name: "Line 3", exact: true }).click();
  await expect(bug).toContainText("Found it");
  const li = bug.locator("xpath=ancestor::li[1]");
  await li.getByRole("button", { name: "Reveal the answer" }).click();
  await expect(li).toContainText("WORKDIR /app");

  await practice(page, "agile-scrum");
  const sc = page.locator('[data-drill="scenario"]').first();
  await sc.getByRole("button", { name: /starts on it right away/ }).click();
  await expect(sc).toContainText("Risky.");
  await sc.getByRole("button", { name: /Send the request to the Product Owner/ }).click();
  await sc.getByRole("button", { name: "Next →" }).click();
  await sc.getByRole("button", { name: /Add it to the Product Backlog/ }).click();
  await sc.getByRole("button", { name: "Next →" }).click();
  await sc.getByRole("button", { name: /Show the Increment/ }).click();
  await sc.getByRole("button", { name: "Finish" }).click();
  await expect(sc).toContainText("2 of 3 decisions right the first time");
});

// Learn smarter (training step 3): spaced-repetition reviews and the skill check (js/srs.js, review.js, skillcheck.js).
test("reviews: flashcards are scheduled, due cards show on Home and come back in a review session", async ({ page }) => {
  // Grading a card in a course's Flashcards schedules it.
  await open(page, "#/course/git");
  await page.locator('section[data-page="course"] [role=tab]').filter({ hasText: "Flashcards" }).click();
  await page.locator(".flip").first().click();
  await page.getByRole("button", { name: "✓ I knew it" }).click();
  const srs = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.srs") || "{}"));
  expect(Object.values(srs.git || {})[0]).toMatchObject({ box: 2 });
  // Two SQL cards overdue: Home lists them, the review session asks them, "Again" brings one back once more.
  await page.evaluate(() => localStorage.setItem("hk.srs", JSON.stringify({ sql: { "0:0": { box: 2, due: 0, at: 1 }, "0:1": { box: 2, due: 0, at: 1 } } })));
  await open(page, "#/");
  await expect(page.locator("[data-review-due]")).toContainText("2 flashcards to review today");
  await page.locator("[data-review-due]").getByRole("link", { name: /Review now/ }).click();
  const body = page.locator("#reviewBody");
  await expect(body).toContainText("Card 1 of 2");
  await body.locator(".flip").click();
  await body.getByRole("button", { name: "↻ Again" }).click();
  await body.locator(".flip").click();
  await body.getByRole("button", { name: "✓ I knew it" }).click();
  await expect(body).toContainText("Once more");
  await body.locator(".flip").click();
  await body.getByRole("button", { name: "✓ I knew it" }).click();
  await expect(body).toContainText("Review done");
  await expect(body).toContainText("1 of 2 cards known the first time");
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.srs")).sql);
  expect(Object.values(after).map((x) => x.box).sort()).toEqual([1, 3]); // missed → box 1, known → box 3
  await body.getByRole("link", { name: "Back home" }).click();
  await expect(page.locator("[data-review-due]")).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/review"; });
  await expect(page.locator("#reviewBody")).toContainText("Nothing to review today");
  await expect(page.locator("#reviewBody")).toContainText("come back tomorrow");
});

test("skill check: a skill proved with 3 of 4 right is marked known and skipped", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hk.path", "de"));
  await open(page, "#/skillcheck");
  const body = page.locator("#skillcheckBody");
  await body.getByRole("button", { name: "Clear" }).click();
  await expect(body.getByRole("button", { name: "Pick at least one skill" })).toBeDisabled();
  await body.locator('input[type=checkbox][value="sql"]').check();
  await body.getByRole("button", { name: "Start the check (1 skill)" }).click();
  // Answer from the course's cheat sheet (the right answer every time).
  const pairs = await page.evaluate(async () => (await (await fetch("content/courses/sql.json")).json()).cheatsheet.flatMap((g) => g.items));
  for (let i = 0; i < 4; i++) {
    await expect(body).toContainText(`Question ${i + 1} of 4`);
    const toMeaning = (await body.locator(".eyebrow").innerText()).includes("What does this do");
    const prompt = (await body.locator("p.text-lg").innerText()).trim();
    const want = toMeaning ? pairs.find(([f]) => f === prompt)[1] : pairs.find(([, b]) => b === prompt)[0];
    await body.locator("button.opt", { hasText: want }).filter({ hasText: new RegExp(`^${want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }).first().click();
    await body.getByRole("button", { name: i < 3 ? "Next question →" : "See my results" }).click();
  }
  await expect(body).toContainText("1 skill you already know");
  await expect(body).toContainText("4 of 4 right");
  await open(page, "#/training");
  await expect(page.locator('#courseList a[href="#/course/sql"]')).toContainText("Known");
});

// Offer coach (ROADMAP 2.8) and e-mail reminders (2.2): an offer in the tracker is compared with the market.
test("offer coach: an offer is placed on the market range, and the negotiation prompt is ready", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("hk.path", "de");
    const now = new Date().toISOString();
    localStorage.setItem("hk.applications.v1", JSON.stringify([{ id: "a1", path_id: "de", title: "Data Engineer", company: "Acme", stage: "offer",
      salary: "", history: [{ stage: "applied", at: now }, { stage: "offer", at: now }], created_at: now }]));
    // Salaries seen on the Offers page for the path (the coach's reference on a test server): 40 to 60 k€.
    const rows = [40, 44, 48, 50, 52, 56, 60].map((k, i) => ({ k: `o${i}`, at: Date.now(), s: [], r: null, l: null, p: 1, e: k * 1000 }));
    localStorage.setItem("hk.pulse.de", JSON.stringify(rows));
  });
  await open(page, "#/");
  const action = page.locator("#homeActions li", { hasText: "Offer received" });
  await expect(action).toBeVisible();
  await action.getByRole("button", { name: "Negotiate →" }).click();
  const coach = page.locator("#coachDialog");
  await expect(coach).toContainText("Market for");
  await coach.getByLabel("Salary offered").fill("49k €"); // market: middle half 48–56 k€, median 50 k€
  await expect(coach.locator("[data-verdict]")).toHaveAttribute("data-verdict", "lower");
  await coach.getByLabel("Salary offered").fill("3 000 € brut mensuel");
  await expect(coach).toContainText("Below the market");
  await expect(coach.getByLabel("Prompt")).toHaveValue(/Data Engineer at Acme[\s\S]*3 000 € brut mensuel/);
  await coach.getByRole("button", { name: "Save to the application" }).click();
  await expect(coach.getByRole("button", { name: "Save to the application" })).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("hk.applications.v1"))[0].salary)).toBe("3 000 € brut mensuel");
  await coach.getByRole("button", { name: "Close" }).click();
  // The tracker card has the coach too; e-mail reminders need an account.
  await page.evaluate(() => { location.hash = "#/applications"; });
  await expect(page.locator("#board button", { hasText: "💼 Negotiate" })).toBeVisible();
  await page.evaluate(() => { location.hash = "#/account"; });
  await expect(page.locator("#remindersPanel")).toContainText("Sign in to get them");
});

// Mock interview (#/mock, js/mock.js): a guest practises without AI and without a microphone (typed answers), as an HR
// screening with a challenging interviewer, asks a question at the end, gets the report (delivery checks, one card per
// question with its model answer, the questions asked with good questions to ask), then tries question 1 again (before /
// after). Kept in this browser. The room and the report pass axe in both themes (the set-up page is in the axe test above).
test("mock interview: Anna, the live video interviewer, needs an account; a saved Anna becomes Sarah for a guest", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hk.mock.prefs", JSON.stringify({ who: "Anna", voiceOn: false })));
  await open(page, "#/mock");
  await expect(page.locator("#mockStart")).toBeVisible();
  const anna = page.locator('input[name="who"][value="Anna"]');
  await expect(anna).toHaveCount(1);
  await expect(anna).toBeDisabled();
  await expect(page.locator('input[name="who"][value="Sarah"]')).toBeChecked();
  await expect(page.locator("#mockLiveNote")).toContainText("Sign in to talk live with Anna");
  await expect(page.locator(".mock-person img[src$='anna.webp']")).toHaveCount(1);
  // Nadhem's live conversation is for signed-in users too: no box for a guest.
  await page.locator('input[name="who"][value="Nadhem"]').check({ force: true });
  await expect(page.locator("#mockTalkBox")).toHaveCount(0);
});

// Anna's call ends on the written report (js/mock.js groupLive): her questions with the learner's answers, pieces of one
// speaker joined, lines without a question left out, at most 8 items (the shortest neighbours merged as a follow-up).
test("mock interview: Anna's transcript becomes questions and answers for the report", async ({ page }) => {
  await open(page, "#/mock");
  const r = await page.evaluate(async () => {
    const { groupLive } = await import("./js/mock.js");
    const I = (text) => ({ who: "interviewer", text }), C = (text, seconds = 10) => ({ who: "candidate", text, seconds });
    const one = groupLive([I("Hello, I'm Anna."), I(" Tell me about"), I(" yourself?"), C("I am a data"), C(" analyst.", 5),
      I("Thanks."), I("Why this role?"), C("Because I like data."), I("Great, that's all from me. Good luck!")]);
    const many = groupLive(Array.from({ length: 11 }, (_, i) => [I(`Question ${i}?`), C(`Answer ${i} ${"word ".repeat(i + 1)}`)]).flat());
    // A long answer with Anna's "Mm, I see." in between (no question): still one exchange line (the report took 9 at most).
    const chatty = groupLive([I("Tell me about an incident?"), ...Array.from({ length: 12 }, (_, i) => [C(`Part ${i}.`), I("I see.")]).flat()]);
    const { fitExchange } = await import("./js/mock.js");
    const old = fitExchange([I("Q?"), ...Array.from({ length: 14 }, (_, i) => C(`Old ${i}`))]); // saved before the fix
    return { one, many: many.map((it) => ({ q: it.question, n: it.answers.length, ex: it.exchange.length })),
      chatty: chatty[0].exchange, old: old.length };
  });
  expect(r.chatty).toHaveLength(2);
  expect(r.chatty[1].text).toBe(Array.from({ length: 12 }, (_, i) => `Part ${i}.`).join(" "));
  expect(r.old).toBe(10);
  expect(r.one.map((it) => it.question)).toEqual(["Hello, I'm Anna. Tell me about yourself?", "Thanks. Why this role?"]);
  expect(r.one[0].answers).toEqual([{ text: "I am a data analyst.", seconds: 15, voice: true }]);
  expect(r.one[1].exchange).toEqual([{ who: "interviewer", text: "Thanks. Why this role?" }, { who: "candidate", text: "Because I like data." }]);
  expect(r.many).toHaveLength(8);
  expect(r.many.reduce((n, it) => n + it.n, 0)).toBe(11);
  expect(r.many.every((it) => it.ex <= 10)).toBe(true);
  expect(r.many[0].q).toBe("Question 0?");
});

// Interview coach (#/coach, js/coach.js): signed-in users only; a guest sees the sign-in panel. The signed-in editor is
// checked with a stand-in user set in the page's own state (no sign-in in the smoke tests; no AI or live call is made):
// STAR boxes saved as you type, the checks on the device, an own question added, both themes through axe.
test("interview coach: sign-in panel for guests, STAR answer saved with checks, own question (signed-in view)", async ({ page }) => {
  const axe = async (where) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return r.violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((v) => `${where} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  };
  await page.emulateMedia({ reducedMotion: "reduce" }); // axe measures the final colours, not the page's fade-in
  await open(page, "#/interview");
  await page.locator("#ivCoachLink").click();
  await expect(page.locator("#coachSignedOut")).toBeVisible();
  const problems = await axe("guest");
  // The checks (pure).
  const checks = await page.evaluate(async () => {
    const { answerChecks } = await import("./js/coach.js");
    const star = { mode: "star", star: { situation: "Our payments API failed every night.", task: "I had to find why.", action: "We looked at logs. ".repeat(30), result: "" } };
    const free = { mode: "free", text: "I cut the report time from 4 hours to 20 minutes by rewriting the SQL. ".repeat(8) };
    return { star: answerChecks(star, "behavioral"), free: answerChecks(free, "behavioral"), empty: answerChecks({ mode: "free", text: "" }, "own") };
  });
  expect(checks.empty).toEqual([]);
  expect(checks.star.find((c) => c.id === "star")).toMatchObject({ ok: false, missing: ["result"] });
  expect(checks.star.find((c) => c.id === "i").ok).toBe(false); // "we" more than "I"
  expect(checks.free.every((c) => c.ok)).toBe(true);
  // The signed-in page with a stand-in user.
  await page.evaluate(async () => {
    const { state } = await import("./js/state.js");
    state.user = { id: "00000000-0000-0000-0000-000000000000", email: "test@example.com" };
    const { renderCoach } = await import("./js/coach.js");
    await renderCoach();
  });
  await expect(page.locator("#coachList button").first()).toBeVisible();
  await page.locator("#coachList button").first().click();
  await expect(page.locator("#coachQuestion")).not.toBeEmpty();
  await page.locator("#coach-situation").fill("Our nightly payments job failed twice a week.");
  await page.locator("#coach-action").fill("I read the logs, found a timeout and added a retry with a lock.");
  await expect(page.locator("#coachChecks")).toContainText("Missing STAR parts: Task, Result.");
  const saved = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("hk.coach") || "{}")));
  expect(saved[0].star.action).toContain("added a retry");
  problems.push(...await axe("editor light"));
  await page.locator("#coachOwn").fill("Why do you want to leave your current job?");
  await page.keyboard.press("Enter");
  await expect(page.locator("#coachQuestion")).toHaveText("Why do you want to leave your current job?");
  await expect(page.locator("#coachDeck")).toHaveValue("own");
  await page.emulateMedia({ colorScheme: "dark" });
  problems.push(...await axe("editor dark"));
  await page.emulateMedia({ colorScheme: "light" });
  expect(problems).toEqual([]);
});

test("mock interview: a guest practises with typed answers, asks a question, gets the report and tries again", async ({ page }) => {
  const axe = async (where) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return r.violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((v) => `${where} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  };
  await page.addInitScript(() => localStorage.setItem("hk.mock.prefs", JSON.stringify({ voiceOn: false })));
  await open(page, "#/interview");
  await page.locator("#ivMockLink").click();
  await expect(page.locator("#mockStart")).toBeVisible();
  await expect(page.locator('input[name="ai"][value="true"]')).toBeDisabled(); // the AI interviewer needs an account
  await page.locator('input[name="answer"][value="type"]').check();
  await page.locator('input[name="length"][value="3"]').check();
  await page.locator('input[name="focus"][value="behavioral"]').check(); // HR screening
  await page.locator('input[name="style"][value="challenging"]').check();
  await page.locator("#mockStart").click();
  await expect(page.locator(".mock-caption")).toContainText("first HR interview");
  const problems = [];
  for (let i = 0; i < 3; i++) {
    await expect(page.locator("#mockAnswer")).toBeVisible();
    await expect(page.locator(".mock-caption")).not.toBeEmpty();
    await expect(page.locator(".mock-room .chip")).toHaveText(`Question ${i + 1} of 3`);
    if (i === 0) problems.push(...await axe("room"));
    await page.locator("#mockAnswer").fill(`I led the move of 3 reports to a new pipeline and cut the refresh time by 40%. Answer ${i + 1}.`);
    await page.getByRole("button", { name: "Send my answer" }).click();
  }
  // "Do you have any questions for us?": one question, then no more.
  await expect(page.locator(".mock-room .chip")).toHaveText("Your questions");
  await expect(page.locator(".mock-caption")).toContainText("do you have any questions for us?");
  await page.locator("#mockAnswer").fill("How is the data team organised?");
  await page.getByRole("button", { name: "Send my answer" }).click();
  await expect(page.locator(".mock-caption")).toContainText("Good question, noted.");
  await page.getByRole("button", { name: "No more questions" }).click();
  await expect(page.locator("#mockReportTitle")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("How you came across")).toBeVisible();
  await expect(page.locator("#mockReview")).toContainText("What went well");
  await expect(page.locator("#mockReview").getByRole("button", { name: "Sign in for the AI review" })).toBeVisible();
  await expect(page.locator("#mockBody article")).toHaveCount(4); // 3 questions + the questions asked
  await expect(page.locator("#mockBody article").first()).toContainText("Answer 1.");
  await expect(page.locator("#mockBody summary", { hasText: "Model answer" }).first()).toBeVisible();
  await expect(page.locator("#mockQa")).toContainText("How is the data team organised?");
  await expect(page.locator("#mockQa")).toContainText("Good questions to ask");
  await expect(page.locator("#mockBody .chip", { hasText: "HR screening" })).toBeVisible();
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.mock") || "[]"));
  expect(saved).toHaveLength(1);
  expect(saved[0].items).toHaveLength(3);
  expect(saved[0]).toMatchObject({ ai: false, focus: "behavioral", style: "challenging" });
  expect(saved[0].qa.map((e) => e.who)).toEqual(["interviewer", "candidate", "interviewer"]);
  problems.push(...await axe("report"));
  // Second try at question 1: what to improve is shown, then before / after on its card.
  await page.locator("#mockQ0").getByRole("button", { name: "↻ Try this question again" }).click();
  await expect(page.locator(".mock-room .chip")).toHaveText("Second try");
  await expect(page.getByText("What to improve this time")).toBeVisible();
  await expect(page.locator("#mockAnswer")).toBeVisible();
  await page.locator("#mockAnswer").fill("Today I build data pipelines for 2 teams; before that I automated 12 weekly reports, saving 6 hours a week, and I want to grow as a Data Engineer here.");
  await page.getByRole("button", { name: "Send my answer" }).click();
  await expect(page.locator("#mockQ0 [data-attempt]")).toContainText("Second try", { timeout: 10_000 });
  await expect(page.locator("#mockQ0 [data-attempt]")).toContainText("Length:");
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.mock") || "[]"));
  expect(saved).toHaveLength(1);
  expect(saved[0].items[0].retries).toHaveLength(1);
  problems.push(...await axe("report after a retry"));
  // Colours fade for .15s after a theme switch: no transitions, so axe reads the final colours.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("#themeToggle").click();
  problems.push(...await axe("report, other theme"));
  expect(problems).toEqual([]);
  // The interview is in the history of the set-up page.
  await page.getByRole("button", { name: "New interview" }).click();
  await expect(page.getByRole("button", { name: "Open the report" })).toHaveCount(1);
});

// Owner's test 2026-12-03 (Mehdi's mouth out of sync, a data analyst's "Tell me about yourself" for a support engineer):
// with a stand-in browser voice that starts 0.4 s after it is asked and sends word events, the mouth opens only while a
// sentence is heard (between its start and end events), per syllable, and is closed when the question is on screen;
// the Application Support path gets its own model answer for "Tell me about yourself", and the other behavioral
// answers say they come from a data role.
test("mock interview: the mouth follows the voice, and the path has its own introduction answer", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hk.path", "as");
    localStorage.setItem("hk.mock.prefs", JSON.stringify({ voiceOn: true, naturalVoice: false }));
    const voice = { name: "Stand-in voice", lang: "en-US", localService: true, default: true, voiceURI: "stand-in" };
    const queue = [], said = (window.__said = []), mouth = (window.__mouth = []);
    let busy = false;
    const next = () => {
      if (busy || !queue.length) return;
      busy = true;
      const u = queue.shift(), words = [...u.text.matchAll(/\S+/g)];
      setTimeout(() => {
        const at = performance.now();
        u.onstart?.({});
        words.forEach((m, i) => setTimeout(() => u.onboundary?.({ name: "word", charIndex: m.index, charLength: m[0].length }), i * 240));
        setTimeout(() => { said.push([at, performance.now(), u.text]); busy = false; u.onend?.({}); next(); }, words.length * 240 + 80);
      }, 400);
    };
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } }; // takes the stand-in voice
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { getVoices: () => [voice], addEventListener() {},
      speak: (u) => { queue.push(u); next(); }, cancel: () => { queue.length = 0; }, pause() {}, resume() {}, speaking: false, pending: false, paused: false } });
    setInterval(() => { const el = document.querySelector(".mock-them"); if (el) mouth.push([performance.now(), el.dataset.mouth === "open"]); }, 15);
  });
  await open(page, "#/mock");
  const r = await page.evaluate(async () => {
    const { syllables } = await import("./js/mock.js");
    const { pathBehavioral } = await import("./js/catalog.js");
    const common = { behavioral: [{ id: "b-intro", q: "Tell me about yourself.", model: "data" }, { id: "b-team", q: "Team?", model: "data" }] };
    const own = { behavioral: [{ id: "b-intro", model: "support" }] };
    return { syl: ["Tell", "me", "about", "yourself", "incident", "make", "the", "application"].map(syllables),
      as: pathBehavioral(common, own, "as").map((q) => [q.model, q.example || ""]), da: pathBehavioral(common, {}, "da").map((q) => q.example || "") };
  });
  expect(r.syl).toEqual([1, 1, 2, 2, 3, 1, 1, 4]);
  expect(r.as).toEqual([["support", ""], ["data", "data"]]);
  expect(r.da).toEqual(["", ""]);
  await page.locator('input[name="answer"][value="type"]').check();
  await page.locator('input[name="length"][value="3"]').check();
  await page.locator('input[name="focus"][value="behavioral"]').check();
  await page.locator("#mockStart").click();
  await expect(page.locator("#mockAnswer")).toBeVisible({ timeout: 30_000 }); // the greeting and the first question were said
  const { said, mouth } = await page.evaluate(() => ({ said: window.__said, mouth: window.__mouth }));
  const heard = said.filter((x) => x[2].trim());
  expect(heard.length).toBeGreaterThan(1);
  const opened = mouth.filter((m) => m[1]);
  expect(opened.length).toBeGreaterThan(10);
  const outside = opened.filter(([at]) => !said.some(([a, b]) => at >= a - 20 && at <= b + 60)); // a sampling margin
  expect(outside).toEqual([]); // never open before the voice starts, nor after it ends
  expect(await page.locator(".mock-them").getAttribute("data-mouth")).not.toBe("open");
  // The rest without the voice (faster), then the report.
  await page.getByRole("button", { name: "🔊 Voice on" }).click();
  for (let i = 0; i < 3; i++) {
    await expect(page.locator("#mockAnswer")).toBeVisible();
    await page.locator("#mockAnswer").fill(`I restored the end-of-day batch in 40 minutes. Answer ${i + 1}.`);
    await page.getByRole("button", { name: "Send my answer" }).click();
  }
  await page.getByRole("button", { name: "I have no questions" }).click();
  await expect(page.locator("#mockReportTitle")).toBeVisible({ timeout: 10_000 });
  const cards = page.locator("#mockBody article");
  await expect(cards.first()).toContainText("Tell me about yourself");
  await expect(cards.first()).toContainText("I'm an application support engineer with three years");
  await expect(cards.first()).not.toContainText("An example from a data role");
  await expect(cards.nth(1)).toContainText("An example from a data role: keep its structure and tell your own story.");
});

// Nadhem (owner's choice 2026-12-03, in place of the drawn Mehdi): a 3D avatar of HelloKhedma's founder (js/interviewer3d.js,
// TalkingHead + three.js served by the site). A saved "Mehdi" becomes Nadhem. Where the browser has WebGL, the 3D face
// loads and its mouth shapes move while the stand-in voice speaks, and rest after; without WebGL (the CI's headless
// browser) his still picture stays. Either way the room works and the page has no error.
test("mock interview: Nadhem in 3D, or his picture without WebGL", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hk.path", "as");
    localStorage.setItem("hk.mock.prefs", JSON.stringify({ who: "Mehdi", voiceOn: true, naturalVoice: false }));
    const voice = { name: "Stand-in Daniel", lang: "en-US", localService: true, default: true, voiceURI: "stand-in" };
    const queue = [];
    let busy = false;
    const next = () => {
      if (busy || !queue.length) return;
      busy = true;
      const u = queue.shift(), words = [...u.text.matchAll(/\S+/g)];
      setTimeout(() => {
        u.onstart?.({});
        words.forEach((m, i) => setTimeout(() => u.onboundary?.({ name: "word", charIndex: m.index, charLength: m[0].length }), i * 240));
        setTimeout(() => { busy = false; u.onend?.({}); next(); }, words.length * 240 + 80);
      }, 300);
    };
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { getVoices: () => [voice], addEventListener() {},
      speak: (u) => { queue.push(u); next(); }, cancel: () => { queue.length = 0; }, pause() {}, resume() {}, speaking: false, pending: false, paused: false } });
    window.__mouthMax = 0;
    setInterval(() => {
      const mt = window.__face3d?.head?.mtAvatar;
      if (mt) window.__mouthMax = Math.max(window.__mouthMax, ...["viseme_aa", "viseme_E", "viseme_I", "viseme_O", "viseme_U", "viseme_PP", "viseme_DD", "viseme_nn"].map((k) => mt[k]?.realtime || 0));
    }, 20);
  });
  await open(page, "#/mock");
  await expect(page.locator('input[name="who"][value="Nadhem"]')).toBeChecked(); // the saved Mehdi
  await expect(page.locator('input[name="who"][value="Mehdi"]')).toHaveCount(0);
  await page.locator('input[name="answer"][value="type"]').check();
  await page.locator('input[name="length"][value="3"]').check();
  await page.locator("#mockStart").click();
  await expect(page.locator(".mock-them .mock-name")).toContainText("Nadhem");
  const webgl = await page.evaluate(() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } });
  if (webgl) await expect(page.locator(".mock-them-3d canvas")).toBeVisible({ timeout: 30_000 });
  else await expect(page.locator('.mock-them img[src$="nadhem.webp"]')).toBeVisible();
  await expect(page.locator(".mock-caption")).toContainText("Nadhem", { timeout: 30_000 }); // "Hi, I'm Nadhem…"
  await expect(page.locator("#mockAnswer")).toBeVisible({ timeout: 40_000 });
  if (webgl) {
    expect(await page.evaluate(() => window.__mouthMax)).toBeGreaterThan(0.3); // mouth shapes moved with the words
    const now = await page.evaluate(() => Math.max(...["viseme_aa", "viseme_O", "viseme_E"].map((k) => window.__face3d.head.mtAvatar[k]?.realtime || 0)));
    expect(now).toBe(0); // and rest once the question is said
  }
  await page.getByRole("button", { name: "End the interview" }).click();
  await expect(page.locator(".mock-them")).toHaveCount(0);
});

// Amal (2026-12-05): a second 3D interviewer, Amal's own Avaturn avatar (js/mock.js INTERVIEWERS, scripts/prep-avatar.mjs),
// run like Nadhem: the same checks with her model and picture.
test("mock interview: Amal in 3D, or her picture without WebGL", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hk.path", "as");
    localStorage.setItem("hk.mock.prefs", JSON.stringify({ who: "Amal", voiceOn: true, naturalVoice: false }));
    const voice = { name: "Stand-in Samantha", lang: "en-US", localService: true, default: true, voiceURI: "stand-in" };
    const queue = [];
    let busy = false;
    const next = () => {
      if (busy || !queue.length) return;
      busy = true;
      const u = queue.shift(), words = [...u.text.matchAll(/\S+/g)];
      setTimeout(() => {
        u.onstart?.({});
        words.forEach((m, i) => setTimeout(() => u.onboundary?.({ name: "word", charIndex: m.index, charLength: m[0].length }), i * 240));
        setTimeout(() => { busy = false; u.onend?.({}); next(); }, words.length * 240 + 80);
      }, 300);
    };
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { getVoices: () => [voice], addEventListener() {},
      speak: (u) => { queue.push(u); next(); }, cancel: () => { queue.length = 0; }, pause() {}, resume() {}, speaking: false, pending: false, paused: false } });
    window.__mouthMax = 0;
    setInterval(() => {
      const mt = window.__face3d?.head?.mtAvatar;
      if (mt) window.__mouthMax = Math.max(window.__mouthMax, ...["viseme_aa", "viseme_E", "viseme_I", "viseme_O", "viseme_U", "viseme_PP", "viseme_DD", "viseme_nn"].map((k) => mt[k]?.realtime || 0));
    }, 20);
  });
  await open(page, "#/mock");
  await expect(page.locator('input[name="who"][value="Amal"]')).toBeChecked();
  await page.locator('input[name="answer"][value="type"]').check();
  await page.locator('input[name="length"][value="3"]').check();
  await page.locator("#mockStart").click();
  await expect(page.locator(".mock-them .mock-name")).toContainText("Amal");
  const webgl = await page.evaluate(() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } });
  if (webgl) await expect(page.locator(".mock-them-3d canvas")).toBeVisible({ timeout: 30_000 });
  else await expect(page.locator('.mock-them img[src$="amal.webp"]')).toBeVisible();
  await expect(page.locator(".mock-caption")).toContainText("Amal", { timeout: 30_000 }); // "Hi, I'm Amal…"
  await expect(page.locator("#mockAnswer")).toBeVisible({ timeout: 40_000 });
  if (webgl) {
    expect(await page.evaluate(() => window.__mouthMax)).toBeGreaterThan(0.3); // mouth shapes moved with the words
    const now = await page.evaluate(() => Math.max(...["viseme_aa", "viseme_O", "viseme_E"].map((k) => window.__face3d.head.mtAvatar[k]?.realtime || 0)));
    expect(now).toBe(0); // and rest once the question is said
  }
  await page.getByRole("button", { name: "End the interview" }).click();
  await expect(page.locator(".mock-them")).toHaveCount(0);
});

// Camera and recording (js/bodylang.js, js/mockrecord.js): with a stand-in camera that shows no face, the body language
// is measured on the device (the face model is served by the site) and the report says the face was out of the picture;
// the recording is kept in this browser and played back with a chapter per question.
test("mock interview: body language and the recording stay on the device", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    localStorage.setItem("hk.path", "da");
    localStorage.setItem("hk.mock.prefs", JSON.stringify({ voiceOn: false, answer: "type", length: 3, camera: true, record: true }));
    navigator.mediaDevices.getUserMedia = async () => {
      const cv = Object.assign(document.createElement("canvas"), { width: 320, height: 240 });
      const ctx = cv.getContext("2d");
      setInterval(() => { ctx.fillStyle = `hsl(${Date.now() / 20 % 360} 40% 50%)`; ctx.fillRect(0, 0, 320, 240); }, 100);
      return cv.captureStream(10);
    };
  });
  await open(page, "#/mock");
  await page.locator("#mockStart").click();
  await expect(page.locator(".mock-video")).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await expect(page.locator("#mockAnswer")).toBeVisible();
    await page.waitForTimeout(2500); // the face is looked for while the learner answers
    await page.locator("#mockAnswer").fill(`Answer ${i + 1}: I cut the report time by 40%.`);
    await page.getByRole("button", { name: "Send my answer" }).click();
  }
  await page.getByRole("button", { name: "I have no questions" }).click();
  await expect(page.locator("#mockBodyLang")).toContainText("Face in the picture: 0% of the time", { timeout: 15_000 });
  await expect(page.locator("#mockReplay")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#mockReplay video")).toHaveCount(1);
  await expect(page.locator("#mockReplay").getByRole("button", { name: "Question 1" })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.mock"))[0].body);
  expect(saved.frames).toBeGreaterThan(11);
  expect(saved.face).toBe(0);
  await page.locator("#mockReplay").getByRole("button", { name: "Delete the recording" }).click();
  await expect(page.locator("#mockReplay")).toHaveCount(0);
});

// "Your progress" (two interviews or more): the score trend of AI-reviewed interviews, the weak spots that come back
// (delivery checks, STAR parts) and the course behind a weak technical answer.
test("mock interview: progress across interviews and recurring weak spots", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hk.path", "da");
    const star = { applies: true, situation: "At Acme", task: "Speed up reports", action: "I rewrote the queries", result: "" };
    const item = (kind, id, text, course) => ({ id, kind, course, question: "Q?", exchange: [{ who: "interviewer", text: "Q?" }, { who: "candidate", text }],
      answers: [{ text, seconds: 0, pauses: 0, voice: false }] });
    const rec = (n, score) => ({ id: n, at: new Date(Date.now() - n * 3600_000).toISOString(), pathId: "da", pathName: "Data Analyst", who: "Sarah", level: "junior",
      focus: "mixed", style: "friendly", ai: true, items: [item("behavioral", "b-team", "We did it together."), item("tech", "tech:sql:0", "Not sure.", { id: "sql", name: "SQL" })],
      report: { overall: { verdict: "v", strengths: ["s"], improve: ["i"] }, answers: [
        { structure: score, relevance: score, evidence: 2, clarity: score, feedback: "f", better: "b", star },
        { structure: 2, relevance: 2, evidence: 1, clarity: 2, feedback: "f", better: "b", star: { applies: false, situation: "", task: "", action: "", result: "" } }] } });
    localStorage.setItem("hk.mock", JSON.stringify([rec(1, 4), rec(2, 3)])); // newest first
  });
  await open(page, "#/mock");
  const panel = page.locator("#mockProgress");
  await expect(panel).toContainText("Your progress");
  await expect(panel).toContainText("since your first AI-reviewed interview");
  await expect(panel.locator(".mock-trend > span")).toHaveCount(2);
  await expect(panel).toContainText("Too few numbers or results: in 2 of your last 2 interviews");
  await expect(panel).toContainText("Result missing in 2 of 2 stories");
  await expect(panel.getByRole("link", { name: "SQL" })).toHaveAttribute("href", "#/course/sql");
});

// Weak answers come back in "Review today" (roadmap mock #15): an AI-scored answer at 3/5 or below becomes a card (the
// question; the feedback and the stronger answer on the back), counted on Home's reviews; "I knew it" schedules it later.
test("mock interview: weak answers come back in Review today", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("hk.path", "da");
    const item = (id, q, text) => ({ id, kind: "behavioral", question: q, exchange: [{ who: "interviewer", text: q }, { who: "candidate", text }],
      answers: [{ text, seconds: 0, pauses: 0, voice: false }] });
    const s = (n, better) => ({ structure: n, relevance: n, evidence: n, clarity: n, feedback: `feedback ${n}`, better,
      star: { applies: false, situation: "", task: "", action: "", result: "" } });
    localStorage.setItem("hk.mock", JSON.stringify([{ id: 7, at: new Date().toISOString(), pathId: "da", pathName: "Data Analyst", who: "Sarah",
      level: "junior", focus: "mixed", style: "friendly", ai: true,
      items: [item("b-team", "Tell me about a conflict in a team.", "Not sure."), item("b-fail", "Tell me about a failure.", "At Acme I cut report time by 40%.")],
      report: { overall: { verdict: "v", strengths: ["s"], improve: ["i"] }, answers: [s(2, "In my last project, two analysts disagreed…"), s(5, "Already strong.")] } }]));
  });
  await open(page, "#/mock");
  await page.getByRole("button", { name: "Open the report" }).click();
  const later = page.locator("#mockReviewLater");
  await expect(later).toContainText("Your weakest answer comes back in Review today");
  const cards = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.srs.mock")));
  expect(Object.keys(cards)).toEqual(["7:0"]); // only the weak answer
  await later.getByRole("link", { name: "Review them →" }).click();
  await expect(page.locator("#h-review")).toBeVisible();
  const card = page.locator("[data-mock-card]");
  await expect(card).toContainText("Tell me about a conflict in a team.");
  await card.getByRole("button", { name: "Show the stronger answer" }).click();
  await expect(card).toContainText("In my last project, two analysts disagreed");
  await expect(card).toContainText("feedback 2");
  await page.getByRole("button", { name: "✓ I knew it" }).click();
  await expect(page.getByText("Review done 🎉")).toBeVisible();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.srs.mock"))["7:0"]);
  expect(after.box).toBe(2);
});

// "⏱️ 60-second pitch": "Tell me about yourself" alone with a countdown; a typed answer longer than a minute spoken gets
// the hint; the report shows "Your pitch" (time used) and the history says "60-second pitch".
test("mock interview: the 60-second pitch drill", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hk.path", "da");
    localStorage.setItem("hk.mock.prefs", JSON.stringify({ voiceOn: false, answer: "type" }));
  });
  await open(page, "#/mock");
  await page.locator("#mockPitchStart").click();
  await expect(page.locator(".mock-room .chip")).toHaveText("60-second pitch");
  await expect(page.locator("#mockAnswer")).toBeVisible();
  await expect(page.locator(".mock-room .tabular-nums")).toHaveText(/^[01]:[0-5]\d$/); // the countdown
  const long = Array.from({ length: 160 }, (_, i) => `word${i}`).join(" ");
  await page.locator("#mockAnswer").fill(`I am a data analyst. ${long}`);
  await expect(page.getByText("words: more than a minute spoken")).toBeVisible();
  await page.locator("#mockAnswer").fill("I am a junior data analyst: I built 12 dashboards in Power BI at Acme and cut the reporting time by 40%. Next, I want to grow in a product team like yours.");
  await page.getByRole("button", { name: "Send my answer" }).click();
  await expect(page.locator("#mockPitch")).toContainText("Your pitch", { timeout: 10_000 });
  await expect(page.locator("#mockPitch")).toContainText("Too short");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.mock"))[0]);
  expect(saved.mode).toBe("pitch");
  expect(saved.items).toHaveLength(1);
  await page.getByRole("button", { name: "New interview" }).click();
  await expect(page.locator("#mockBody li", { hasText: "60-second pitch" })).toHaveCount(1);
});

// "🎙️ Practise" on an interview in the tracker and in "Your interviews" (#/interview): the mock interview opens on that
// job (offerpick.js practiseFor / takePractice); "Not for this job" drops it.
test("tracker: an interview opens the mock interview on that job", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("hk.path", "de");
    const now = new Date().toISOString();
    localStorage.setItem("hk.applications.v1", JSON.stringify([{ id: "a1", path_id: "de", title: "Data Engineer", company: "Acme", stage: "interview",
      source: "adzuna", external_id: "42", history: [{ stage: "interview", at: now }], created_at: now }]));
    localStorage.setItem("hk.trackedOffers", JSON.stringify({ "adzuna:42": { title: "Data Engineer", company: "Acme", location: "Paris",
      text: "We build Airflow pipelines on GCP.", at: Date.now() } }));
  });
  await open(page, "#/applications");
  await page.locator("#board button", { hasText: "🎙️ Practise" }).click();
  await expect(page.locator("#mockTarget")).toContainText("Practising for: Data Engineer · Acme");
  expect(await page.evaluate(() => localStorage.getItem("hk.mock.for"))).toBeNull(); // read once
  await page.locator("#mockTarget").getByRole("button", { name: "Not for this job" }).click();
  await expect(page.locator("#mockTarget")).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/interview"; });
  await page.locator("#ivUpcoming").getByRole("button", { name: "🎙️ Practise" }).click();
  await expect(page.locator("#mockTarget")).toContainText("Data Engineer · Acme");
});

// Interview prep plan (#/prep/<card id>, js/prep.js, owner 2026-12-09, extended 2026-12-11): a card moved to Interview
// opens its plan by itself; eight steps tick themselves off (date, pasted offer, research, pitch + stories, answers
// ticked by a guest, a rehearsal from a mock record with this card's id, questions picked, the day-before checklist);
// the cheat sheet fills itself; the card shows "📋 Prep n/8". No AI call (guest). Both themes through axe. The
// morning e-mail's "still to prepare" lines (follow-up-reminders/left.mjs) follow the same record.
test("tracker: moving a card to Interview opens its preparation plan, steps tick themselves off", async ({ page }) => {
  const axe = async (where) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return r.violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((v) => `${where} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("hk.path", "de");
    const now = new Date().toISOString();
    localStorage.setItem("hk.applications.v1", JSON.stringify([{ id: "p1", path_id: "de", title: "Data Engineer", company: "Acme", stage: "applied",
      history: [{ stage: "applied", at: now }], created_at: now }]));
  });
  await open(page, "#/applications");
  await page.locator("#board").getByRole("button", { name: "Move forward" }).click();
  await expect(page).toHaveURL(/#\/prep\/p1$/);
  await expect(page.locator("#h-prep")).toHaveText("Prepare for this interview");
  await expect(page.locator("#prepBody .prep-step")).toHaveCount(8);
  await expect(page.locator("#prepProgress")).toHaveText("0 of 8 steps done.");
  await expect(page.locator("#prepQuestions li").first()).toBeVisible(); // the path's questions, before any AI
  const problems = await axe("prep light");
  const done = (k) => expect(page.locator(`[data-step="${k}"]`)).toHaveAttribute("data-done", "1");
  // 1. The date, the format.
  await page.locator("#prepDate").fill("2030-01-15T10:00");
  await page.locator('[data-step="date"]').getByRole("button", { name: "Save" }).click();
  await done("date");
  await page.locator("#prepFormat").selectOption("onsite");
  await expect(page.locator("#prepDay li")).toHaveCount(5); // route, bag, contact, outfit, sheet
  // 2. The offer, pasted.
  await page.locator("#prepOffer").fill("Data Engineer at Acme: build batch pipelines with Airflow, SQL and Python on GCP; dbt models, data quality checks.");
  await page.locator('[data-step="job"]').getByRole("button", { name: "Save the offer" }).click();
  await done("job");
  await expect(page.locator("#prepSkills")).toContainText("Airflow");
  await expect(page.locator("#prepAi")).toContainText("Sign in"); // the AI needs an account
  // 3. Research: three ticks, each with a search link.
  await expect(page.locator("#prepResearch a").first()).toHaveAttribute("href", /google\.com\/search\?q=Acme/);
  for (const id of ["site", "news", "people"]) await page.locator(`#prepR-${id}`).check();
  await done("research");
  // 4. The pitch and three stories (the offer's skills are the requirements without the AI).
  await page.locator("#prepPitch").fill("I am a data engineer with three years of experience building batch pipelines for an online retailer. ".repeat(3));
  await page.locator("#prepPitch").blur();
  for (const i of [0, 1, 2]) {
    await page.locator(`#prepNote-${i}`).fill(`Rebuilt the nightly load (${i}): runs went from 4 hours to 40 minutes.`);
    await page.locator(`#prepNote-${i}`).blur();
  }
  await done("stories");
  // 5 and 7. Answers ticked by a guest; two questions picked.
  await page.locator("#prepAnswered").check();
  await done("questions");
  await page.locator("#prepAsk-0").check();
  await page.locator("#prepAsk-1").check();
  await done("ask");
  // 8. The day before.
  for (const id of ["route", "bag", "contact", "outfit", "sheet"]) await page.locator(`#prepDay-${id}`).check();
  await done("day");
  await expect(page.locator("#prepProgress")).toHaveText("7 of 8 steps done.");
  // 6. A mock interview on this job (its record carries the card id).
  await page.evaluate(() => localStorage.setItem("hk.mock", JSON.stringify([{ at: Date.now(), card: "p1", items: [{ q: "Tell me about yourself.", answer: "…" }] }])));
  await page.evaluate(async () => { const { renderPrep } = await import("./js/prep.js"); await renderPrep("p1"); });
  await expect(page.locator("#prepProgress")).toHaveText("All 8 steps done: you are ready. Good luck!");
  // The cheat sheet: pitch, stories, the two questions picked, the place.
  await page.locator("#prepSheetBox summary").click();
  await expect(page.locator("#prepSheet")).toContainText("My pitch");
  await expect(page.locator("#prepSheet")).toContainText("runs went from 4 hours to 40 minutes");
  await expect(page.locator("#prepSheet")).toContainText("On site");
  problems.push(...await axe("prep sheet light"));
  await page.emulateMedia({ colorScheme: "dark" });
  problems.push(...await axe("prep dark"));
  await page.emulateMedia({ colorScheme: "light" });
  expect(problems).toEqual([]);
  // Kept on the device; the morning e-mail would say everything is prepared.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("hk.prep")).p1);
  expect(saved).toMatchObject({ answered: true, format: "onsite", picked: [0, 1] });
  expect(saved.offer).toContain("Airflow");
  expect(prepLeft({ "hk.prep": JSON.stringify({ p1: saved }) }, "p1")).toEqual(["Everything is prepared: read your cheat sheet once more."]);
  const fresh = prepLeft({}, "p1", "fr");
  expect(fresh).toHaveLength(6);
  expect(fresh[5]).toContain("tester le lien de la visio"); // video by default
  // The card and Home show the count.
  await page.evaluate(() => { location.hash = "#/applications"; });
  await expect(page.locator("#board [data-prep=p1]")).toHaveText("📋 Prep 8/8");
  await page.locator("#board [data-prep=p1]").click();
  await expect(page).toHaveURL(/#\/prep\/p1$/);
  // A reload on the plan's address draws it once the cards are loaded.
  await page.reload();
  await ready(page);
  await expect(page.locator("#prepProgress")).toHaveText("All 8 steps done: you are ready. Good luck!");
  // The rules (pure): requirements without AI, the day-before list per format, the countdown.
  const r = await page.evaluate(async () => {
    const m = await import("./js/prepsteps.js");
    const now = new Date(2030, 0, 13, 9);
    return {
      ai: m.requirementsOf({ ai: { requirements: [{ req: "Ran batch pipelines", skill: "Airflow" }] } }, ["SQL"]).map((x) => x.text),
      skills: m.requirementsOf({}, ["SQL", "Airflow"]).map((x) => x.skill),
      basics: m.requirementsOf({}, []).map((x) => x.basic),
      phone: m.dayChecklist("phone").map((x) => x.id),
      soon: [m.countdown(new Date(2030, 0, 13, 18).toISOString(), now), m.countdown(new Date(2030, 0, 14, 8).toISOString(), now),
        m.countdown(new Date(2030, 0, 16, 8).toISOString(), now), m.countdown(new Date(2030, 0, 12, 8).toISOString(), now)],
    };
  });
  expect(r).toEqual({ ai: ["Ran batch pipelines"], skills: ["SQL", "Airflow"], basics: ["teamwork", "problem", "learning"],
    phone: ["signal", "number", "outfit", "sheet"], soon: ["today", "tomorrow", "in 3 days", ""] });
});

// Interviewer voice (js/mock.js chooseVoice, owner's choice 2026-12-03): the browser's natural voice when allowed (Edge's
// "Online (Natural)", Chrome's Google voices), with the interviewer's gender; installed voices only when "Natural voice"
// is off; "Female" is never taken for "male".
test("mock interview: the interviewer's voice is a natural one with the right gender", async ({ page }) => {
  await open(page, "#/mock");
  const r = await page.evaluate(async () => {
    const { chooseVoice } = await import("./js/mock.js");
    const v = (name, lang, localService, isDefault = false) => ({ name, lang, localService, default: isDefault });
    const edge = [v("Microsoft David - English (United States)", "en-US", true, true), v("Microsoft Zira - English (United States)", "en-US", true),
      v("Microsoft Ava Online (Natural) - English (United States)", "en-US", false), v("Microsoft Andrew Online (Natural) - English (United States)", "en-US", false),
      v("Microsoft Denise Online (Natural) - French (France)", "fr-FR", false), v("Microsoft Henri Online (Natural) - French (France)", "fr-FR", false),
      v("Microsoft Hortense - French (France)", "fr-FR", true)];
    const chrome = [v("Google US English", "en-US", false), v("Google UK English Female", "en-GB", false), v("Google UK English Male", "en-GB", false)];
    const name = (x) => x?.name || null;
    return {
      edgeSarah: name(chooseVoice(edge, "Sarah", "en", true)), edgeMehdi: name(chooseVoice(edge, "Mehdi", "en", true)),
      edgeMehdiFr: name(chooseVoice(edge, "Mehdi", "fr", true)), edgeSarahInstalled: name(chooseVoice(edge, "Sarah", "en", false)),
      chromeMehdi: name(chooseVoice(chrome, "Mehdi", "en", true)), chromeInstalled: name(chooseVoice(chrome, "Sarah", "en", false)),
    };
  });
  expect(r).toEqual({ edgeSarah: "Microsoft Ava Online (Natural) - English (United States)",
    edgeMehdi: "Microsoft Andrew Online (Natural) - English (United States)", edgeMehdiFr: "Microsoft Henri Online (Natural) - French (France)",
    edgeSarahInstalled: "Microsoft Zira - English (United States)", chromeMehdi: "Google UK English Male", chromeInstalled: null });
});

// Speech detection (js/speech.js): a person already talking when the microphone opens (the first sound sets the
// background level) is heard within a second, at the first word after a short gap. Frames of ~43 ms: words at 0.1 and
// gaps at 0.002, 250 ms each, loud first. A steady sound (a fan) is never taken for speech.
test("mock interview: speech is detected even when the person talks as the microphone opens", async ({ page }) => {
  await open(page, "#/mock");
  const r = await page.evaluate(async () => {
    const { nextFloor, isSpeech } = await import("./js/speech.js");
    const firstSpeech = (rmsAt) => {
      let floor = null;
      for (let i = 0; i < 70; i++) { const rms = rmsAt(i); floor = nextFloor(floor, rms); if (isSpeech(rms, floor)) return i; }
      return -1;
    };
    return { talking: firstSpeech((i) => (Math.floor(i / 6) % 2 === 0 ? 0.1 : 0.002)), fan: firstSpeech(() => 0.03) };
  });
  expect(r.talking).toBeGreaterThan(0);
  expect(r.talking).toBeLessThan(24);
  expect(r.fan).toBe(-1);
});

// The microphone is never played back (owner's echo, 2026-12-03): with voice answers and the camera on (a stand-in
// microphone and camera), the camera tile has no sound (muted, video tracks only) and the microphone tap reaches the
// speakers only through a gain of 0. "Check my microphone" hears the stand-in microphone, and Start keeps that same
// microphone (one audio request, then the camera alone).
test("mock interview: microphone check, voice and camera, the microphone is never played back", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hk.path", "da");
    localStorage.setItem("hk.mock.prefs", JSON.stringify({ voiceOn: false }));
    window.__toSpeakers = [];
    window.__asked = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest instanceof AudioDestinationNode) window.__toSpeakers.push(this instanceof GainNode ? `gain ${this.gain.value}` : this.constructor.name);
      return connect.call(this, dest, ...rest);
    };
    navigator.mediaDevices.getUserMedia = async (c) => {
      window.__asked.push(Object.keys(c).filter((k) => c[k]).join("+"));
      const tracks = [];
      if (c.video) {
        const cv = Object.assign(document.createElement("canvas"), { width: 64, height: 48 });
        cv.getContext("2d").fillRect(0, 0, 64, 48);
        tracks.push(...cv.captureStream(5).getVideoTracks());
      }
      if (c.audio) { // a tone switched on and off 4 times a second, loud first, like words and the gaps between them
        const ac = new AudioContext(), d = ac.createMediaStreamDestination(), o = ac.createOscillator(), g = ac.createGain();
        const lfo = Object.assign(ac.createOscillator(), { type: "square" }), depth = ac.createGain(), base = ac.createConstantSource();
        lfo.frequency.value = 2; depth.gain.value = 0.5; base.offset.value = 0.5; g.gain.value = 0;
        lfo.connect(depth).connect(g.gain); base.connect(g.gain);
        o.connect(g).connect(d); o.start(); lfo.start(); base.start();
        tracks.push(...d.stream.getAudioTracks());
      }
      return new MediaStream(tracks);
    };
  });
  await open(page, "#/mock");
  await page.locator('input[name="answer"][value="voice"]').check();
  await page.locator('input[name="camera"]').check();
  await page.locator('input[name="length"][value="3"]').check();
  await page.getByRole("button", { name: "🎙️ Check my microphone" }).click();
  await expect(page.getByText("✓ I can hear you")).toBeVisible();
  await page.locator("#mockStart").click();
  const video = page.locator(".mock-video");
  await expect(video).toBeVisible();
  expect(await video.evaluate((v) => ({ muted: v.muted, volume: v.volume, audio: v.srcObject.getAudioTracks().length,
    video: v.srcObject.getVideoTracks().length }))).toEqual({ muted: true, volume: 0, audio: 0, video: 1 });
  expect(await page.evaluate(() => window.__asked)).toEqual(["audio", "video"]);
  const toSpeakers = await page.evaluate(() => window.__toSpeakers);
  expect(toSpeakers.length).toBeGreaterThan(0); // the microphone tap ran (the check)
  expect(toSpeakers.filter((x) => x !== "gain 0")).toEqual([]);
  await page.getByRole("button", { name: "End the interview" }).click();
  await expect(page.locator(".mock-video")).toHaveCount(0);
});

test("French interface and back to English", async ({ page }) => {
  await open(page);
  await page.click("#langToggle");
  await expect(page.locator('#nav a[data-route="home"]')).toContainText("Accueil", { timeout: 15_000 });
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.click("#langToggle");
  await expect(page.locator('#nav a[data-route="home"]')).toContainText("Home", { timeout: 15_000 });
});

// In English and in French (longer words: "Connexion", "Aucun parcours pour l’instant" once made Home 50 px too wide).
for (const lang of ["en", "fr"]) {
  test(`phone width (${lang}): no page scrolls sideways`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("hk.lang", l), lang);
    await page.setViewportSize({ width: 375, height: 812 });
    for (const route of ["", "offers", "training", "ai", "cv", "interview", "mock", "applications", "skillcheck", "review"]) {
      await open(page, `#/${route}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `#/${route} is wider than the screen (${lang})`).toBeLessThanOrEqual(0);
    }
  });
}

// Static pages for search engines (scripts/gen-pages.mjs, written into _site by deploy.yml): a course page and a career
// page in both languages, the interview questions pages, the sitemap, and the link into the app, which opens in the
// page's language and path.
test("static pages: course, career and interview questions pages, sitemap, and the link into the app keeps language and path", async ({ page, request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("https://hellokhedma.io/learn/grc-iso27001/");
  expect(sitemap).toContain("https://hellokhedma.io/fr/metiers/grc/");
  expect(sitemap).toContain("https://hellokhedma.io/interview-questions/da/");
  expect(sitemap).toContain("https://hellokhedma.io/fr/questions-entretien/da/");
  expect(sitemap).toContain("<loc>https://hellokhedma.io/fr/</loc>");

  // The French twin of Home (/fr/) and the app's own head: hreflang both ways, a real title, the large link preview.
  await page.goto("/fr/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.locator("h1")).toHaveText("L’outil tout-en-un pour décrocher votre prochain poste.");
  await expect(page.locator('link[hreflang="en"]')).toHaveAttribute("href", "https://hellokhedma.io/");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://hellokhedma.io/icons/og-fr.png");
  expect(await page.locator('main a[href^="/fr/metiers/"]').count()).toBeGreaterThan(10);
  await expect(page.locator("a.btn").first()).toHaveAttribute("href", "/?lang=fr");
  expect((await request.get("/icons/og.png")).ok()).toBe(true);
  await page.goto("/index.html#/");
  await expect(page.locator('link[hreflang="fr"]')).toHaveAttribute("href", "https://hellokhedma.io/fr/");
  await expect(page).toHaveTitle(/^HelloKhedma: job offers, CV score/);

  // Interview questions page: role, behavioural and technical questions, FAQPage data, links to the mock and the coach.
  await page.goto("/interview-questions/da/");
  await expect(page.locator("h1")).toHaveText("Data Analyst interview questions and answers");
  await expect(page.locator('link[hreflang="fr"]')).toHaveAttribute("href", "https://hellokhedma.io/fr/questions-entretien/da/");
  const faq = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(faq["@type"]).toBe("FAQPage");
  expect(faq.mainEntity.length).toBeGreaterThan(20);
  expect(await page.locator("details").count()).toBeGreaterThan(20);
  await expect(page.locator("main h2")).toContainText(["Interview questions with model answers", "Behavioural questions", "Technical questions", "Questions to ask the recruiter"]);
  await expect(page.locator('a.btn[href="/?lang=en&path=da#/coach"]').first()).toBeVisible();
  await page.goto("/fr/questions-entretien/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  expect(await page.locator('main a[href^="/fr/questions-entretien/"]').count()).toBeGreaterThan(10);

  await page.goto("/learn/grc-iso27001/");
  await expect(page.locator("h1")).toHaveText("ISO 27001 and audits in practice");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://hellokhedma.io/learn/grc-iso27001/");
  await expect(page.locator('link[hreflang="fr"]')).toHaveAttribute("href", "https://hellokhedma.io/fr/formation/grc-iso27001/");
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(ld["@type"]).toBe("Course");
  expect(await page.locator("main ol > li").count()).toBeGreaterThan(5);

  await page.goto("/fr/metiers/grc/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.locator("h1")).toContainText("Analyste GRC");
  expect(await page.locator("details").count()).toBe(3); // the first interview questions, then the full page
  await expect(page.locator('main a[href="/fr/questions-entretien/grc/"]')).toContainText("questions d’entretien");
  const course = page.locator('main a[href="/fr/formation/grc-iso27001/"]');
  await expect(course).toBeVisible();
  await course.click();
  await page.locator("a.btn").first().click(); // "Commencer ce cours, gratuitement"
  await expect(page.locator("#pathSelect")).toHaveValue("grc", { timeout: 15_000 });
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page).toHaveURL(/\/#\/course\/grc-iso27001$/); // the ?lang=&path= query is removed
  expect(await page.evaluate(() => localStorage.getItem("hk.guide.path"))).toBe("1"); // newcomer: role step already done
});

// Home: the CV card invites a score before any CV and shows the score once one is saved; "See an example score"
// scores a made-up CV for the path without saving anything (samplecv.js). Empty blocks stay hidden.
test("home: CV score card, example score, and no empty blocks for a newcomer", async ({ page }) => {
  await open(page);
  await expect(page.locator('#homeSummary [data-home-cv="invite"]')).toContainText("Score my CV");
  await expect(page.locator("#homeSummary")).not.toContainText("Open tracker"); // nothing tracked yet
  await expect(page.locator("#homeActions")).toBeEmpty();

  await page.goto("/index.html#/cv");
  await page.locator("#cvScore").getByRole("button", { name: "See an example score" }).click();
  const ex = page.locator("[data-cv-example]");
  await expect(ex).toContainText("Example: a made-up junior CV");
  await expect(ex).toContainText("ATS score");
  expect(await page.evaluate(() => localStorage.getItem("hk.cvs"))).toBeNull(); // nothing saved

  await page.fill("#cv", "Data Engineer\nBuilt Python and SQL pipelines on Airflow\nDocker and Git every day");
  await page.click("#cvSave");
  await page.goto("/index.html#/");
  await expect(page.locator('#homeSummary [data-home-cv="score"]')).toContainText(/\d+\/100/);
});

// CV ↔ offer fit (js/fit.js, audit 2026-11-23 section 1): 2 of 2 skills is not 100%; the real "Développeur Java
// Fullstack Senior" offer of the audit (Adzuna, 500 characters) is not a perfect fit for a support CV that only shares
// Java and Oracle with it, but is one for a developer CV, whatever path is selected; unscored offers come last.
test("fit score: minimum of skills, job-title skills weigh more, unscored offers last", async ({ page }) => {
  await open(page, "#/offers");
  const r = await page.evaluate(async () => {
    const { offerFit, fitRank } = await import("/js/fit.js");
    const { extractSkills } = await import("/js/ats.js");
    const names = (txt) => new Set(extractSkills(txt).map((s) => s.name));
    const support = names("Application support analyst. SQL, Linux, Java, Oracle, Git, Python, ITIL, ServiceNow, Bash, incident management");
    const dev = names("Java developer in capital markets: Spring Boot, Angular, fullstack and backend development, Oracle, Git");
    const title = "Développeur Java Fullstack Senior / Oracle – Finance de Marché (H/F) (IT)";
    const text = "Contexte de la mission Dans le cadre de la maintenance évolutive et de l'amélioration d'une application stratégique de refinancement des filiales d'un grand groupe bancaire, nous recherchons un Développeur Java Fullstack confirmé / senior, à forte dominante Backend.";
    const two = offerFit({ title: "Analyste support applicatif", text: "SQL et Linux.", cvNames: support });
    const javaSupport = offerFit({ title, text, cvNames: support });
    const javaDev = offerFit({ title, text, cvNames: dev });
    const sup = offerFit({ title: "Support Applicatif N2", text: "SQL, Linux, ITIL, ServiceNow, Bash.", cvNames: dev });
    return { two, javaSupport, javaDev, sup, order: [two, javaSupport, javaDev].sort((a, b) => fitRank(b) - fitRank(a)).map((f) => f.score) };
  });
  expect(r.two.score).toBeNull(); // 2/2 is not a 100% fit
  expect(r.two.reason).toBe("few");
  expect(r.javaSupport.skills).toEqual(expect.arrayContaining(["Java", "Fullstack development", "Backend development", "Oracle"]));
  expect(r.javaSupport.missingCore).toContain("Fullstack development");
  expect(r.javaSupport.score).toBeLessThanOrEqual(60); // shares Java and Oracle only
  expect(r.javaDev.score).toBe(100); // a developer CV fits the developer offer…
  expect(r.sup.score).toBeLessThan(50); // …and is judged on skills for a support offer too, not on its title
  expect(r.order).toEqual([100, r.javaSupport.score, null]); // the unscored offer comes last

  // On the page: the unscored offer says so and stays below the scored ones when sorting by best fit.
  await page.evaluate(async () => {
    const { state } = await import("/js/state.js");
    const { extractSkills } = await import("/js/ats.js");
    const { renderOffers } = await import("/js/offers.js");
    state.cv = { ...state.cv, text: "x", skills: extractSkills("Python SQL Airflow Docker Git Spark"),
      names: new Set(extractSkills("Python SQL Airflow Docker Git Spark").map((s) => s.name)) };
    state.jobs = [
      { id: "few", source: "jsearch", title: "Data Engineer", company: "A", url: "https://example.com/a", snippet: "", text: "Python and SQL." },
      { id: "full", source: "jsearch", title: "Data Engineer", company: "B", url: "https://example.com/b", snippet: "", text: "Python, SQL, Airflow, Docker and Spark." },
    ];
    renderOffers();
  });
  await page.selectOption("#sortBy", "fit");
  const cards = page.locator("#results > li");
  await expect(cards.nth(0).locator('[data-fit="scored"]')).toContainText("100% fit");
  await expect(cards.nth(1).locator('[data-fit="few"]')).toHaveText("Not enough information");
});

// Skill dictionary, batch A of the 2026-11-30 course review: tools and certifications are not read as a different one, and
// the terms Sales, GRC, Product Owner and Project Manager offers ask for are known (they were "Not enough information").
test("skills: no certification or tool read as another one, Sales / GRC / PO / PM terms known", async ({ page }) => {
  await open(page, "#/offers");
  const r = await page.evaluate(async () => {
    const { extractSkills, SKILLS } = await import("/js/ats.js");
    const { offerFit } = await import("/js/fit.js");
    const names = (txt) => extractSkills(txt).map((s) => s.name);
    return {
      duplicates: SKILLS.map(([n]) => n).filter((n, i, all) => all.indexOf(n) !== i),
      cism: names("Certification CISM appréciée"), cissp: names("CISSP"),
      hubspot: names("Maîtrise de HubSpot"), pipedrive: names("Pipedrive"),
      finance: names("Cost of equity with the CAPM and the WACC"), capm: names("CAPM certification"),
      sales: names("Prospection par appels sortants (Aircall, Lemlist), démonstrations produit, réponse aux appels d’offres, CRM Pipedrive"),
      grc: names("Analyse de risques EBIOS RM, ISO 27001, ISO 22301, SecNumCloud, HDS, revue des habilitations, AI Act"),
      po: names("Critères d’acceptation en Gherkin, wireframes, PI planning"),
      pm: names("Animation des COPIL, plan de charge, suivi budgétaire, pilotage des prestataires, RACI, PowerPoint"),
      traps: names("Une bonne notion de BDD, un ERP (enterprise resource planning) et le capacity planning des serveurs. I am motivated."),
      fit: offerFit({ title: "Business Developer", text: "Appels sortants, appels d’offres, HubSpot, démonstrations produit.",
        cvNames: new Set(names("Business developer: cold calling, tenders, HubSpot, product demos")) }).score,
    };
  });
  expect(r.duplicates).toEqual([]);
  expect(r.cism).toEqual(["CISM"]);
  expect(r.cissp).toEqual(["CISSP"]);
  expect([...r.hubspot].sort()).toEqual(["CRM", "HubSpot"]); // no "Marketing automation" asked of a sales CV
  expect([...r.pipedrive].sort()).toEqual(["CRM", "Pipedrive"]);
  expect(r.finance).toEqual(["Corporate finance"]); // the asset pricing model, not a project management certification
  expect(r.capm).toEqual(["CAPM (PMI)"]);
  expect(r.sales).toEqual(expect.arrayContaining(["Sales prospecting", "Sales engagement tools", "Sales demos", "Tender management", "Pipedrive", "CRM"]));
  expect(r.grc).toEqual(expect.arrayContaining(["IT risk management", "EBIOS RM", "ISO 27001", "Business continuity", "SecNumCloud", "HDS",
    "Identity and access management", "AI governance"]));
  expect([...r.po].sort()).toEqual(["Acceptance criteria", "Gherkin", "SAFe", "Wireframing"]);
  expect([...r.pm].sort()).toEqual(["Budgeting", "PowerPoint", "RACI", "Steering committees", "Vendor management", "Workload planning"]);
  expect(r.traps).toEqual([]);
  expect(r.fit).toBe(100); // the same skills in French and in English
});

test("nice-to-have skills: found in the offer, half weight, listed apart on the CV page", async ({ page }) => {
  await open(page, "#/cv");
  const r = await page.evaluate(async () => {
    const { optionalSkills, matchSkills, extractSkills } = await import("/js/ats.js");
    const { offerFit } = await import("/js/fit.js");
    const list = (txt) => [...optionalSkills(txt)].sort();
    const names = (txt) => new Set(extractSkills(txt).map((s) => s.name));
    const sections = "Requirements:\n- Python\n- SQL\n- Airflow\nNice to have:\n- Kafka\n- Spark\nWhat we offer:\n- Docker training";
    const cv = names("Python SQL Airflow Docker");
    return {
      sections: list(sections),
      inline: list("We need SQL and Python. Experience with Kafka or Spark is a plus. Docker is required."),
      fr: list("Profil recherché :\nMaîtrise de SQL et Python.\nUne expérience sur Kafka serait un atout.\nIdéalement, vous connaissez Spark."),
      must: list("Must have: SQL, Python. Kafka preferred but required for seniors."),
      both: list("Kafka is a plus. You will build Kafka pipelines in Python and SQL."),
      frPlus: list("Il a plus de 5 ans de SQL et Python."),
      plain: matchSkills(["SQL", "Kafka"], names("SQL")).score,
      weighted: matchSkills(["SQL", "Kafka"], names("SQL"), new Set(["Kafka"])),
      fit: offerFit({ title: "Data Engineer", text: sections, cvNames: cv }),
      titled: offerFit({ title: "Kafka Engineer", text: sections, cvNames: cv }),
    };
  });
  expect(r.sections).toEqual(["Kafka", "Spark"]); // Docker under "What we offer" is not optional
  expect(r.inline).toEqual(["Kafka", "Spark"]);
  expect(r.fr).toEqual(["Kafka", "Spark"]);
  expect(r.must).toEqual([]); // "required" in the same sentence wins
  expect(r.both).toEqual([]); // named elsewhere as a real task: required
  expect(r.frPlus).toEqual([]); // "a plus de" is French "has more than"
  expect(r.plain).toBe(50);
  expect(r.weighted.score).toBe(67);
  expect(r.weighted.missingNice).toEqual(["Kafka"]);
  expect(r.weighted.missingMust).toEqual([]);
  expect(r.fit.missingNice.sort()).toEqual(["Kafka", "Spark"]);
  expect(r.fit.score).toBe(Math.round((100 * 4) / 5)); // 4 required found, 2 nice missing at 0.5
  expect(r.titled.nice).not.toContain("Kafka"); // a skill in the title is never optional

  // On the CV page: the missing nice-to-have skills have their own row.
  await page.evaluate(async () => {
    const { state } = await import("/js/state.js");
    const { extractSkills } = await import("/js/ats.js");
    const text = "Data engineer. Python SQL Airflow Docker";
    state.cv = { ...state.cv, text, skills: extractSkills(text), names: new Set(extractSkills(text).map((s) => s.name)) };
  });
  await page.evaluate(() => {
    document.querySelector("#jd").value = "Data Engineer\nRequirements:\n- Python\n- SQL\n- dbt\nNice to have:\n- Kafka";
    document.querySelector("#atsBtn").click();
  });
  await expect(page.locator('#atsOut [data-missing="nice"]')).toContainText("Kafka");
  await expect(page.locator('#atsOut [data-missing="must"]')).toContainText("dbt");
  await expect(page.locator('#atsOut [data-missing="must"]')).not.toContainText("Kafka");
});

// Where an offer really is (js/offerplace.js, audit 2026-11-23 section 2): the two offers of the audit, a business trip
// that is not the workplace, and the card that shows the offer's place with the source's in a note.
test("offer place: the place written in the offer wins over a wrong source, trips are ignored", async ({ page }) => {
  await open(page, "#/offers");
  const r = await page.evaluate(async () => {
    const { offerPlace } = await import("/js/offerplace.js");
    return {
      nexton: offerPlace({ title: "Support applicatif N1/N2 F/H", location: "Paris, Ile-de-France", searchCountry: "fr",
        text: "NEXTON recrute un Support applicatif N1/N2 H/F , en CDI , à Lille ! Ton futur environnement de travail : Tu rejoins l'équipe support." }),
      lisbon: offerPlace({ title: "Technicien Support Applicatif SQL Francophone (H/F) – Lisbonne, Portugal", location: "Paris, FR", searchCountry: "fr", text: "" }),
      trip: offerPlace({ title: "Technicien Support Applicatif H/F", location: "Paris, Ile-de-France", searchCountry: "fr",
        text: "CONTEXTE DE LA MISSION- Déplacements à Nantes environ toutes les 6 semaines (2 à 3 jours)" }),
      none: offerPlace({ title: "Analyste support", location: "", searchCountry: "fr", text: "Missions variées." }),
    };
  });
  expect(r.nexton).toMatchObject({ place: "Lille", conflict: true, source: "Paris, Ile-de-France", abroad: false });
  expect(r.lisbon).toMatchObject({ place: "Lisbonne, Portugal", conflict: true, abroad: true });
  expect(r.trip).toMatchObject({ place: "Paris, Ile-de-France", conflict: false });
  expect(r.none.place).toBeNull();

  await page.evaluate(async () => {
    document.querySelector("#fTitle").checked = false; // the test path is Data Engineer: show the support offers too
    const { state } = await import("/js/state.js");
    const { renderOffers } = await import("/js/offers.js");
    state.jobs = [
      { id: "lis", source: "jsearch", title: "Technicien Support Applicatif SQL Francophone (H/F) – Lisbonne, Portugal", company: "A",
        location: "Paris, FR", url: "https://example.com/l", snippet: "", text: "Support applicatif." },
      { id: "nol", source: "adzuna", title: "Analyste support", company: "B", location: "", url: "https://example.com/n", snippet: "", text: "Missions variées." },
    ];
    renderOffers();
  });
  const cards = page.locator("#results > li");
  await expect(cards.nth(0).locator('[data-place="conflict"]')).toContainText("Lisbonne, Portugal");
  await expect(cards.nth(0)).toContainText("the source says Paris, FR");
  await expect(cards.nth(0).locator("[data-abroad]")).toHaveText("Outside the country searched");
  await expect(cards.nth(1).locator('[data-place="none"]')).toContainText("Location not stated");
});

// Session and sign-out (js/auth.js, audit 2026-11-23 section 4). Tests never sign in, so they check what a guest sees on
// a device where an account was used, and that the sign-in and sign-out dialogs are accessible.
test("session: a guest is told the applications are in the account; sign-in and sign-out dialogs are accessible", async ({ page }) => {
  await open(page, "#/applications");
  await page.evaluate(() => localStorage.setItem("hk.accountUsed", "1"));
  await page.reload();
  await ready(page);
  const hint = page.locator("#accountHint");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("your applications are in your account");
  await hint.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await expect(page.locator("#authNotice")).toBeHidden(); // opened by the visitor: no "you were signed out" notice
  await page.locator("#authClose").click();

  // Without a past account on this device, no hint.
  await page.evaluate(() => localStorage.removeItem("hk.accountUsed"));
  await page.reload();
  await ready(page);
  await expect(page.locator("#accountHint")).toBeHidden();

  // The sign-out dialog: the "clear this device" choice has a label and the dialog passes axe.
  await page.evaluate(() => document.querySelector("#signOutDialog").showModal());
  await expect(page.getByLabel(/Also delete my CVs/)).not.toBeChecked();
  const r = await new AxeBuilder({ page }).include("#signOutDialog").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);
  await page.locator("#signOutCancel").click();
  await expect(page.locator("#signOutDialog")).toBeHidden();
});

// Sign-up checks (js/auth.js, bug from the auth logs 2026-12-10: empty fields became an anonymous sign-up). Nothing is
// sent to Supabase Auth while the e-mail or the password is missing or the password breaks the project's rules.
test("sign-in dialog: empty fields and weak passwords are caught before Supabase", async ({ page }) => {
  const sent = [];
  page.on("request", (r) => { if (r.url().includes("/auth/v1/signup") || r.url().includes("/auth/v1/token") || r.url().includes("/auth/v1/otp")) sent.push(r.url()); });
  await open(page, "#/");
  await page.evaluate(() => document.querySelector("#authDialog").showModal());
  const msg = page.locator("#authMsg");
  await page.locator("#doSignUp").click();
  await expect(msg).toHaveText("Enter a valid e-mail address.");
  await page.locator("#doSignIn").click();
  await expect(msg).toHaveText("Enter a valid e-mail address.");
  await page.locator("#email").fill("someone@example.com");
  await page.locator("#doSignUp").click();
  await expect(msg).toHaveText("Enter your password.");
  await page.locator("#password").fill("password1");
  await page.locator("#doSignUp").click();
  await expect(msg).toHaveText("The password needs: a capital letter, a symbol.");
  await page.locator("#password").fill("Mot de passé 1");
  await page.locator("#doSignUp").click();
  await expect(msg).toHaveText("The password needs: a symbol.");
  await expect(page.locator("#pwRules")).toBeVisible();
  const r = await new AxeBuilder({ page }).include("#authDialog").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);
  expect(sent).toEqual([]);
});

// Supabase's answers are simulated: a double click sends one request, the message does not tell whether the address
// already has an account (Supabase then answers with a user without identities), and errors are in our own words.
test("sign-in dialog: one sign-up request at a time, no account disclosed, clear errors", async ({ page }) => {
  let signups = 0;
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*" };
  await page.route("**/auth/v1/signup**", async (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    signups++;
    await new Promise((ok) => setTimeout(ok, 500));
    return r.fulfill({ status: 200, headers: cors, json: { id: "00000000-0000-4000-8000-000000000000", aud: "authenticated", email: "someone@example.com", identities: [] } });
  });
  await page.route("**/auth/v1/token**", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors })
    : r.fulfill({ status: 400, headers: cors, json: { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" } }));
  await open(page, "#/");
  await page.evaluate(() => document.querySelector("#authDialog").showModal());
  await page.locator("#email").fill("someone@example.com");
  await page.locator("#password").fill("Long-enough-1");
  await page.evaluate(() => { const b = document.querySelector("#doSignUp"); b.click(); b.click(); });
  await expect(page.locator("#doSignUp")).toBeDisabled();
  await expect(page.locator("#authMsg")).toContainText("You may already have an account");
  expect(signups).toBe(1);
  await page.locator("#doSignIn").click();
  await expect(page.locator("#authMsg")).toHaveText("Wrong e-mail or password. New here? Use Create account.");
  await expect(page.locator("#doSignIn")).toBeEnabled();
});

// No stray "null" or "undefined" printed in a page (audit 2026-11-23, P2: "null" under "Your CVs" on the Account page,
// from replaceChildren(null)). Checks the visible text nodes of every main page, as a guest.
test("no page prints null or undefined", async ({ page }) => {
  const found = [];
  for (const route of ["#/", "#/offers", "#/training", "#/course/sql", "#/cv", "#/cv/maker", "#/interview", "#/mock", "#/applications", "#/account", "#/ai", "#/review", "#/skillcheck"]) {
    await open(page, route);
    await page.waitForTimeout(400);
    const bad = await page.evaluate(() => {
      const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode, el = n.parentElement;
        if (/(^|\s)(null|undefined|NaN)(\s|$)/.test(n.textContent) && el && el.closest("section:not([hidden]), header, nav, dialog[open]") && !el.closest("pre, code, script, style")) out.push(n.textContent.trim().slice(0, 60));
      }
      return out;
    });
    bad.forEach((b) => found.push(`${route}: ${b}`));
  }
  expect(found).toEqual([]);
});

// "Start with an action verb" (js/atsscore.js, audit 2026-11-23 P2): "Provided L2/L3…" was flagged by mistake.
test("CV score: action verbs at the start of a line are recognised in English and French", async ({ page }) => {
  await open(page, "#/cv");
  const r = await page.evaluate(async () => {
    const { startsWithAction } = await import("/js/atsscore.js");
    const yes = ["Provided L2/L3 production application support for 12 trading applications", "Handled 40 incidents a week",
      "Investigated settlement fails with the back office", "Ran the end-of-day batch", "Oversaw the migration to Murex",
      "Géré les incidents N2 sur 15 applications", "Fourni un support fonctionnel aux traders", "Mise en place de la supervision",
      "Gestion des incidents et des problèmes", "Pilotage de la recette", "- Automated the monthly report"];
    const no = ["Experienced support analyst", "Team player", "Responsible for team meetings", "Missions variées", "Motivated and curious"];
    return { yes: yes.filter((l) => !startsWithAction(l)), no: no.filter((l) => startsWithAction(l)) };
  });
  expect(r.yes).toEqual([]); // every action line is recognised
  expect(r.no).toEqual([]); // adjectives and descriptions are not
});

// CV maker review 2026-12-03 (D0): a phone number is found in its usual forms, never in a date range, a year list or an
// amount; bullets drawn with the usual symbols of Word and design templates count as achievement lines.
test("CV score: phone numbers and bullet symbols", async ({ page }) => {
  await open(page, "#/cv");
  const r = await page.evaluate(async () => {
    const { findPhone } = await import("/js/cvparse.js");
    const { atsReport } = await import("/js/atsscore.js");
    const yes = ["+33 6 12 34 56 78", "06 12 34 56 78", "+216 22 123 456", "22 123 456", "(555) 123-4567", "+1 555 123 4567",
      "0033 6 12 34 56 78", "Tél. : 06.12.34.56.78", "+33612345678", "0612345678"];
    const no = ["2016 - 2019", "03/2021 - 08/2026", "2019 2020 2021", "12 000 €", "45 000 000 €", "1 200 users", "ISO 27001 2022",
      "01.01.2020", "20 30 40 50 incidents"];
    const cv = (b) => `Jane Doe\njane@example.com\nExperience\n${["Built 12 dashboards", "Cut the batch from 3 h to 1 h", "Led 4 releases"].map((x) => `${b} ${x}`).join("\n")}`;
    const bullets = ["■", "➢", "►", "✓", "○", "·", "»", "—"].filter((b) => atsReport(cv(b)).checks.find((c) => /have a number/.test(c.text))?.text !== "3 of 3 achievement lines have a number");
    return { missed: yes.filter((x) => !findPhone(x)), wrong: no.filter((x) => findPhone(x)), bullets,
      dateRangeIsPhone: atsReport("Jane Doe\njane@example.com\n2016 - 2019 Analyst").checks.some((c) => c.text === "Email and phone found") };
  });
  expect(r).toEqual({ missed: [], wrong: [], bullets: [], dateRangeIsPhone: false });
});

// CV maker review 2026-12-03 (D1-D5): the CV score reads present and base verb forms, headings with qualifiers, a summary
// paragraph with no heading (half its points and a tip), a CV in columns (layout fails, the fix opens the CV maker), and a
// bullet wrapped over several lines of pasted text as one line.
test("CV score: present tense, qualified headings, summary without heading, columns, wrapped bullets", async ({ page }) => {
  await open(page, "#/cv");
  const r = await page.evaluate(async () => {
    const { startsWithAction, sectionOf, atsReport } = await import("/js/atsscore.js");
    const yes = ["Handle incident analysis and resolution", "Handles 30 incidents a week", "Run the daily health checks",
      "Coordinate major incidents with the vendor", "Leading the migration to Murex", "Lead the migration of 3 desks", "Run SQL checks",
      "Gère les incidents N2", "Pilote la recette", "Assure le support des traders", "Conçois les tableaux de bord", "Développer les rapports",
      "Analysing settlement fails", "Coordonne les mises en production"];
    const no = ["Lead Data Engineer, Acme", "Reporting: Power BI, Tableau", "Support Analyst, Acme", "Je suis motivé", "Team player"];
    const heads = ["DETAILED EXPERIENCE", "Expériences professionnelles détaillées", "Profil professionnel", "Professional experience",
      "Education and certifications", "Compétences techniques", "Work history", "Summary of qualifications", "Formation", "Key skills:"];
    const notHeads = ["Experienced support analyst", "Professional", "Key achievements", "Skills in SQL and Python for reporting work"];
    const body = "\nDETAILED EXPERIENCE\nAnalyst, Acme 2020 - 2023\n• Built 12 dashboards\n• Cut the batch from 3 h to 1 h\n• Led 4 releases\nEDUCATION\nMSc, Uni 2018\nSKILLS\nSQL, Python";
    const top = "Alex Martin\nApplication Support Engineer\nalex@example.com | linkedin.com/in/alex\n";
    const para = "Application support engineer with 5 years in capital markets: incident management, batch monitoring and\n"
      + "client service for trading and post-trade applications. Calm under pressure, clear with traders and vendors, and\nkeen to automate what can be automated.";
    const bare = atsReport(top + para + body), none = atsReport(top + body), headed = atsReport(`${top}SUMMARY\n${para}${body}`);
    const pick = (rep, re) => rep.checks.find((c) => re.test(c.text));
    const sec = (rep) => rep.parts.find((p) => p.key === "sections").got;
    const flat = atsReport(top + para + body), cols = atsReport(top + para + body, { columns: true });
    const wrapped = atsReport(`${top}EXPERIENCE\n• Handled incident analysis and resolution for the trading\ndesks, 30 incidents a week\n`
      + "• Automated the end-of-day checks of the batch in Python and Control-\nM, from 40 minutes to 5\n• Trained the new joiners of the support team on the\nrunbooks, 6 people in 2025");
    return { yes: yes.filter((l) => !startsWithAction(l)), no: no.filter((l) => startsWithAction(l)),
      heads: heads.filter((l) => !sectionOf(l)), notHeads: notHeads.filter((l) => sectionOf(l)),
      bare: { missing: pick(bare, /^Missing sections/)?.text || "", tip: pick(bare, /summary has no heading/)?.gain || 0, sec: sec(bare) },
      none: { missing: pick(none, /^Missing sections/)?.text || "", sec: sec(none) }, headedSec: sec(headed),
      cols: pick(cols, /uses columns/), layoutDrop: flat.parts.find((p) => p.key === "layout").got - cols.parts.find((p) => p.key === "layout").got,
      flatCols: Boolean(pick(flat, /uses columns/)),
      wrapped: pick(wrapped, /have a number/)?.text, wrappedWeak: wrapped.weak.map((w) => w.line) };
  });
  expect(r.yes).toEqual([]);
  expect(r.no).toEqual([]);
  expect(r.heads).toEqual([]);
  expect(r.notHeads).toEqual([]);
  expect(r.bare.missing).toBe(""); // the paragraph under the name counts as a summary
  expect(r.bare.tip).toBeGreaterThan(0); // … with a tip to add its heading
  expect(r.none.missing).toBe("Missing sections: Summary");
  expect(r.bare.sec).toBeGreaterThan(r.none.sec); // half the points
  expect(r.bare.sec).toBeLessThan(r.headedSec);
  expect(r.cols).toMatchObject({ ok: false, action: { href: "#/cv/maker" } });
  expect(r.layoutDrop).toBe(2);
  expect(r.flatCols).toBe(false);
  expect(r.wrapped).toBe("3 of 3 achievement lines have a number"); // the number on the second line counts
  expect(r.wrappedWeak).toEqual([]);
});

// CV maker review 2026-12-03 (E): one date when an entry starts and ends on the same date, an issuer is not repeated in a
// certification, a hint under the empty Phone field (never a number filled in), and the preview, the PDF and the plain
// text give the same words in the same order (the PDF read back with pdf.js and ats.js pdfLayout: one column).
test("CV maker: same-year dates, issuer, phone hint, preview = PDF = text", async ({ page }) => {
  for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) {
    await page.route(`https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/${f}`, (route) => route.fulfill({
      path: `node_modules/pdfjs-dist/build/${f}`, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" } }));
  }
  await page.addInitScript(() => localStorage.setItem("hk.cvmaker", JSON.stringify({ lang: "en", name: "Alex Martin",
    headline: "Application Support Engineer", email: "alex.martin@example.com", phone: "", location: "Paris, France",
    links: "linkedin.com/in/alex-martin-example", summary: "Application support engineer with 5 years in capital markets.",
    skills: "Support: incident management, Control-M\nData: SQL, Python",
    experience: [{ role: "Application Support Engineer", company: "Northwind Bank", location: "Paris", start: "01/2025", end: "",
      context: "", bullets: "Handle 20-30 incidents a week on the trading platforms\nAutomated the morning checks of the end-of-day batch in Python and Control-M, so failures are fixed before the desks open" },
    { role: "Technical Account Manager", company: "Contoso", location: "London", start: "03/2021", end: "08/2025", context: "",
      bullets: "Ran weekly service reviews with 4 bank clients" }],
    education: [{ degree: "MSc Computer Science", school: "Paris-Saclay University", location: "", start: "2016", end: "2016", details: "" }],
    certifications: "Microsoft Certified: Azure Fundamentals (Microsoft), 2023\nITIL 4 Foundation (Axelos), 2021", languages: "French: native\nEnglish: C1" })));
  await open(page, "#/cv/maker");
  await expect(page.locator("#cvPreview")).toContainText("Alex Martin");
  const phone = page.locator("#cvmForm input[type=tel]");
  const hint = page.getByText("Recruiters often call before they write");
  await expect(hint).toBeVisible(); // empty phone: the hint
  await expect(phone).toHaveValue(""); // never filled in for the user
  const r = await page.evaluate(async () => {
    const { cvModel, cvText, noRepeatedIssuer } = await import("/js/cvmaker.js");
    const { cvPdf } = await import("/js/cvpdf.js");
    const { pdfLayout } = await import("/js/ats.js");
    const pdfjs = await import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs";
    const doc = await pdfjs.getDocument({ data: await cvPdf(cvModel()) }).promise;
    const laid = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const pg = await doc.getPage(p);
      laid.push(pdfLayout((await pg.getTextContent()).items, { width: pg.view[2] - pg.view[0] }));
    }
    const words = (s) => s.toLowerCase().match(/[\p{L}\d]+/gu) || [];
    const text = cvText();
    return { text, textWords: words(text), previewWords: words(document.querySelector("#cvPreview").innerText),
      pdfWords: words(laid.map((x) => x.text).join("\n")), pdfColumns: laid.some((x) => x.columns),
      issuer: ["Microsoft Certified: Azure Fundamentals (Microsoft), 2023", "ITIL 4 Foundation (Axelos), 2021", "AZ-900 (Microsoft)",
        "Certification Google Analytics (google), 2024"].map(noRepeatedIssuer) };
  });
  expect(r.text).toContain("MSc Computer Science | 2016\n"); // not "2016 – 2016"
  expect(r.text).not.toContain("2016 – 2016");
  expect(r.text).toContain("• Microsoft Certified: Azure Fundamentals | 2023");
  expect(r.text).toContain("Application Support Engineer | 01/2025 – Present");
  expect(r.issuer).toEqual(["Microsoft Certified: Azure Fundamentals, 2023", "ITIL 4 Foundation (Axelos), 2021", "AZ-900 (Microsoft)",
    "Certification Google Analytics, 2024"]);
  expect(r.previewWords).toEqual(r.textWords);
  expect(r.pdfWords).toEqual(r.textWords);
  expect(r.pdfColumns).toBe(false); // the CV maker's one-column PDF, with dates on the right, is not "columns"
  await phone.fill("+33 6 12 34 56 78");
  await expect(hint).toBeHidden();
});

// CV maker review 2026-12-03 (A5): the cv-tailor function checks the AI's CV without AI (supabase/functions/cv-tailor/
// checks.mjs, run here in Node): numbers, years, employers, certifications and contact details that the CV does not
// have, the CV's language, present tense on a job that has ended, a CV cut to half its words; invented contact details
// and certifications are removed, invented numbers become [number?], a missing phone is asked for. Fictional CV.
test("CV AI rewrite: output checks find invented facts, wrong tense and lost words", () => {
  const input = ["Alex Martin", "alex@example.com | linkedin.com/in/alex", "Application support engineer with 5 years in capital markets.",
    "DETAILED EXPERIENCE", "Support Engineer, Northwind Bank 01/2025 – Present", "• Handle 20–30 incidents a week for a team of 5",
    "• Consolidated three applications into one, retiring 2 servers", "Technical Account Manager, Contoso 03/2021 – 08/2025",
    "• Ran weekly service reviews with 4 bank clients", "• Answered each complaint within a day", "EDUCATION", "MSc, Paris-Saclay University 2016",
    "CERTIFICATIONS", "Microsoft Certified: Azure Fundamentals (Microsoft), 2023", ...Array(60).fill("• Wrote the runbooks of the trading platforms")].join("\n");
  const job = (role, company, start, end, bullets) => ({ role, company, location: "", start, end, context: "", bullets });
  const base = { lang: "en", name: "Alex Martin", headline: "Support Engineer", email: "alex@example.com", phone: "", location: "", links: "linkedin.com/in/alex",
    summary: "Application support engineer with 7 years in capital markets.", skills: "Support: incidents",
    experience: [job("Support Engineer", "Northwind Bank", "01/2025", "", "Handle 20-30 incidents a week for a team of 5\nConsolidated 3 applications into one, retiring 2 servers"),
      job("Technical Account Manager", "Contoso", "03/2021", "08/2025", "Ran weekly service reviews with 4 bank clients")],
    education: [{ degree: "MSc", school: "Paris-Saclay University", location: "", start: "2016", end: "2016", details: "" }], projects: [], involvement: [],
    certifications: "Microsoft Certified: Azure Fundamentals, 2023", languages: "", changes: [], notes: [], removed: [] };
  const kinds = (out) => checkCv(input, out, { today: "2026-12-03" }).problems.map((p) => `${p.kind}${p.severe ? "!" : ""}:${p.value}`);
  // Faithful (a spelled-out number written as a digit, "7 years" from the dates, the issuer left out): no problem but length.
  expect(kinds(base)).toEqual([`short:${checkCv(input, base, { today: "2026-12-03" }).outWords}/${checkCv(input, base, { today: "2026-12-03" }).inWords}`]);
  const bad = { ...base, summary: "Leading a team of 12 engineers, 40% faster.", phone: "+33 6 11 22 33 44", links: "linkedin.com/in/alex\ngithub.com/alexm",
    experience: [base.experience[0], job("Technical Account Manager", "Contoso", "03/2021", "08/2025", "Run weekly service reviews with 4 bank clients\nAnswers each complaint within a day\nPasses feedback to the product team"),
      job("Analyst", "Fabrikam", "2014", "2015", "Built reports")],
    certifications: "Microsoft Certified: Azure Fundamentals, 2023\nPMP (PMI), 2022" };
  const problems = checkCv(input, bad, { today: "2026-12-03" }).problems;
  expect(problems.filter((p) => p.kind !== "short").map((p) => `${p.kind}${p.severe ? "!" : ""}:${p.value}`)).toEqual(["number!:12", "number!:40", "year!:2014", "year!:2015",
    "entity!:Fabrikam", "entity!:PMP (PMI)", "contact:+33 6 11 22 33 44", "contact:github.com/alexm",
    "tense!:Run weekly service reviews with 4 bank clients", "tense!:Answers each complaint within a day", "tense!:Passes feedback to the product team"]);
  expect(retryPrompt(problems.filter((p) => p.severe))).toContain('- The number "40" (summary) is not in the CV.');
  const fixed = finish(input, bad, problems, "en");
  expect(fixed.summary).toBe("Leading a team of [number?] engineers, [number?]% faster.");
  expect([fixed.phone, fixed.links, fixed.certifications]).toEqual(["", "linkedin.com/in/alex", "Microsoft Certified: Azure Fundamentals, 2023"]);
  expect(fixed.notes).toContain("Your CV has no phone number: add the one you answer (recruiters often call first).");
  expect(finish(input.replace("linkedin.com/in/alex", ""), base, [], "fr").notes.some((n) => /LinkedIn/.test(n))).toBe(true);
  // The CV's own language, and present tense detection (French present vs participle; English base and -s forms).
  expect([cvLanguage(input), cvLanguage("Gestion des incidents et pilotage de la recette pour les équipes du support")]).toEqual(["en", "fr"]);
  expect(checkCv(input, { ...base, lang: "fr" }).problems.some((p) => p.kind === "language" && p.severe)).toBe(true);
  const fr = ["Gère les incidents", "Géré les incidents", "Assure le support", "Assuré le support", "Gestion des incidents", "Conçois les tableaux"];
  expect(fr.map((x) => presentStart(x, "fr"))).toEqual([true, false, true, false, false, true]);
  const en = ["Run the checks", "Runs the checks", "Ran the checks", "Handled 30 incidents", "Set up the alerts", "Root cause analysis"];
  expect(en.map((x) => presentStart(x, "en"))).toEqual([true, true, false, false, false, false]);
});

// CV maker review 2026-12-03 (C): PDF reading. Pure functions on hand-made pdf.js items: line-end hyphens, two columns
// with a header band read in order, a one-column CV with dates on the right is not "columns", wrapped bullets become one
// line each, bullets drawn as shapes get "• ".
test("CV reading: hyphens, columns, wrapped lines and shape bullets", async ({ page }) => {
  await open(page, "#/cv");
  const r = await page.evaluate(async () => {
    const { dehyphen, pdfLayout } = await import("/js/ats.js");
    const hy = [["appli", "cation"], ["es", "calations"], ["for", "wards"], ["post", "trade"], ["front", "office"], ["dé", "ploiement"],
      ["market", "data"], ["end", "of"]].map(([a, b]) => dehyphen(a, b));
    const it = (str, x, y, w = str.length * 5, size = 10) => ({ str, transform: [size, 0, 0, size, x, y], width: w, height: size });
    // Two columns drawn side column first, header last.
    const two = [
      ...["SKILLS", "SQL, Unix", "Control-M", "LANGUAGES", "French: native", "English: C1", "Spanish: B1", "Italian: A2", "German: A1"]
        .map((t, i) => it(t, 420, 640 - i * 14)),
      it("EXPERIENCE", 40, 640), it("Support Engineer, Acme", 40, 626),
      ...["Handled 25 incidents a week across the trading desks and the", "middle office", "Automated 12 checks", "Led 3 releases",
        "Cut the batch by 2 hours", "Trained 4 analysts"].map((t, i) => it(t, 54, 612 - i * 13, t.length * 5)),
      it("Jane Doe", 240, 800, 60, 20), it("jane@example.com | Paris | linkedin.com/in/jane", 120, 776, 360),
    ];
    const lay2 = pdfLayout(two, { width: 595 });
    // One column: dates on the right of each entry title, bullets with a glyph and wrapped lines.
    const one = [it("Jane Doe", 40, 800, 60, 20), it("EXPERIENCE", 40, 770),
      ...[0, 1, 2, 3, 4].flatMap((k) => [it(`Analyst ${k}, Firm ${k}`, 40, 750 - k * 60), it(`0${k + 1}/2020 – 0${k + 2}/2021`, 480, 750 - k * 60, 70),
        it("• Built the monthly report for the finance team and the risk managers of the", 40, 736 - k * 60, 380),
        it("bank, from 2 days to 2 hours", 50, 723 - k * 60, 150), it("• Ran the close", 40, 710 - k * 60, 80)])];
    const lay1 = pdfLayout(one, { width: 595 });
    // Bullets drawn as shapes: indented lines that start a sentence get "• ", wrapped lines are joined.
    const shapes = pdfLayout([it("EXPERIENCE", 40, 700), it("Analyst, Firm", 40, 686),
      it("Reconciled the trades of the credit and rates desks every evening with the", 54, 672, 330),
      it("back office", 54, 660, 60), it("Wrote 8 SQL controls", 54, 648, 100), it("Trained the new joiners", 54, 636, 110)], { width: 595 });
    return { hy, cols: lay2.columns, lines2: lay2.text.split("\n"), cols1: lay1.columns, bullets1: lay1.text.split("\n").filter((l) => l.startsWith("• ")),
      shapes: shapes.text.split("\n") };
  });
  expect(r.hy).toEqual(["application", "escalations", "forwards", "post-trade", "front-office", "déploiement", "market-data", "end-of"]);
  expect(r.cols).toBe(true);
  expect(r.lines2.slice(0, 2)).toEqual(["Jane Doe", "jane@example.com | Paris | linkedin.com/in/jane"]); // the header band first
  expect(r.lines2.indexOf("EXPERIENCE")).toBeLessThan(r.lines2.indexOf("SKILLS")); // then the main column, then the side one
  expect(r.lines2).toContain("• Handled 25 incidents a week across the trading desks and the middle office"); // shape bullets, wrapped line joined
  expect(r.cols1).toBe(false); // dates on the right are not a second column
  expect(r.bullets1).toHaveLength(10);
  expect(r.bullets1[0]).toBe("• Built the monthly report for the finance team and the risk managers of the bank, from 2 days to 2 hours");
  expect(r.shapes).toEqual(["EXPERIENCE", "Analyst, Firm",
    "• Reconciled the trades of the credit and rates desks every evening with the back office", "• Wrote 8 SQL controls", "• Trained the new joiners"]);
});

// The synthetic two-column CV (tests/fixtures/cv-two-columns.pdf, scripts/gen-test-cv.mjs; fictional) uploaded on the CV
// page: read in order, words rejoined, shape bullets found, and the version remembers it came from a PDF with columns.
// pdf.js is served from the devDependency pdfjs-dist (the same 4.4.168 the site loads from cdnjs), so the test is local.
test("CV reading: a two-column PDF CV is read in order", async ({ page }) => {
  for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) {
    await page.route(`https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/${f}`, (route) => route.fulfill({
      path: `node_modules/pdfjs-dist/build/${f}`, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" } }));
  }
  await open(page, "#/cv");
  await page.locator("#cvFile").setInputFiles("tests/fixtures/cv-two-columns.pdf");
  await expect(page.locator("#cvFileMsg")).toContainText("read", { timeout: 20_000 });
  const text = await page.locator("#cv").inputValue();
  const lines = text.split("\n");
  expect(lines[0]).toBe("Alex Martin");
  expect(lines.findIndex((l) => l.startsWith("Application support engineer with 5 years"))).toBeLessThan(lines.indexOf("DETAILED EXPERIENCE"));
  expect(lines.indexOf("DETAILED EXPERIENCE")).toBeLessThan(lines.indexOf("SKILLS"));
  for (const w of ["trading application", "escalations to", "front-office trading", "post-trade reconciliations", "feedback forwards", "in Python and Control-M, so failures"]) {
    expect(text).toContain(w);
  }
  expect(lines.filter((l) => l.startsWith("• "))).toHaveLength(8);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("hk.cvs"))[0].columns)).toBe(true);
  // The score (D): the columns check fails and opens the CV maker; "DETAILED EXPERIENCE" is a heading; the summary with no
  // heading is found; present-tense bullets start with an action verb (only "Root cause analysis…" does not).
  const score = page.locator("#cvScore");
  await expect(score).toContainText("Your CV uses columns: ATS often read them out of order");
  await expect(score.getByRole("link", { name: "Open the CV maker" })).toHaveAttribute("href", "#/cv/maker");
  await expect(score).toContainText("Your summary has no heading");
  await expect(score).not.toContainText("Missing sections");
  await expect(score).toContainText("7 of 8 lines start with an action verb");
});

// Training figures agree (audit 2026-11-23 P2): header weeks = study plan weeks, "Next up" hours = the step's hours,
// week 1 is the current week; "Resume" shows a course of the active path, with lessons done, not another path's course.
test("training: one source for hours and weeks, plan starts this week, resume stays on the path", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("hk.path", "as"); localStorage.setItem("hk.lastCourse", JSON.stringify({ id: "ai-tools-agents", lesson: 6 })); });
  await open(page, "#/training");
  await expect(page.locator("#studyPlan summary")).toBeVisible({ timeout: 15_000 });
  const header = await page.locator("#progress").textContent();
  const plan = await page.locator("#studyPlan summary").textContent();
  const hw = header.match(/roughly (\d+) weeks?/)?.[1], pw = plan.match(/(\d+) weeks? at/)?.[1];
  expect(hw).toBeTruthy();
  expect(hw).toBe(pw);
  // "Next up" shows the same hours as that step's own card when it is not started.
  const nextHours = (await page.locator("#nextUp").textContent()).match(/· ([\d.]+) h/)?.[1];
  const nextTitle = (await page.locator("#nextUp b").first().textContent()).trim();
  const card = page.locator("#tracks li", { hasText: nextTitle }).first();
  await expect(card).toContainText(`${nextHours} h`);
  // Week 1 starts this week's Monday.
  const monday = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); });
  await expect(page.locator("#studyPlan")).toContainText(`Week 1 · from ${monday}`);
  // The AI-track course opened last is not offered to resume on the Application Support path.
  await expect(page.locator("#learnHub")).not.toContainText("Tools, MCP and agents");
});

// Duplicate offers (js/dedupe.js, audit 2026-11-23 P2): the audit's three pairs appear once; a bare title shared by two
// companies stays twice.
test("duplicate offers: same offer under another company spelling or a job board's name appears once", async ({ page }) => {
  await open(page, "#/offers");
  const r = await page.evaluate(async () => {
    const { dedupeJobs } = await import("/js/dedupe.js");
    const j = (id, title, company, location, text = "") => ({ id, source: "x", title, company, location, url: `https://example.com/${id}`, text });
    const out = dedupeJobs([
      j(1, "Product Designer", "Collective", "Paris"), j(2, "Product Designer (H/F)", "Collective.work", "Paris, France"),
      j(3, "Agent de sûreté", "Brink's", "Lyon"), j(4, "Agent de sûreté H/F", "Brinks Careers", "Lyon"),
      j(5, "Développeur C++ IT Quant", "Free-Work", "Paris", "short"), j(6, "Développeur C++ IT Quant (H/F)", "INGENIANCE", "Paris", "the full description"),
      j(7, "Data Engineer", "Acme", "Paris"), j(8, "Data Engineer", "Globex", "Paris"),
    ]);
    return out.map((x) => x.company);
  });
  expect(r).toEqual(["Collective", "Brink's", "INGENIANCE", "Acme", "Globex"]);
});

// Broken characters from the sources (js/dedupe.js fixText, audit 2026-11-23 P2: « au c?ur »).
test("broken characters: lost œ and apostrophes are repaired, real question marks and links kept", async ({ page }) => {
  await open(page, "#/offers");
  const r = await page.evaluate(async () => {
    const { fixText } = await import("/js/dedupe.js");
    return ["au c?ur des activités", "l?expert et d?un poste, qu?il", "C?ur de métier, man?uvre", "Pourquoi ? Parce que", "https://youtube.com/watch?v=abc"].map(fixText);
  });
  expect(r).toEqual(["au cœur des activités", "l’expert et d’un poste, qu’il", "Cœur de métier, manœuvre", "Pourquoi ? Parce que", "https://youtube.com/watch?v=abc"]);
});

// Unknown address (router.js) and the first visit of Offers (offers.js maybeAutoSearch), audit 2026-11-23 P2.
test("unknown address shows home with a message; Offers searches by itself on the first visit", async ({ page }) => {
  await open(page, "#/page-qui-nexiste-pas");
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator("#toast, [role=status]").filter({ hasText: "Page not found" }).first()).toBeVisible();

  let searches = 0;
  await page.route("**/functions/v1/job-search", async (route) => {
    searches++;
    await route.fulfill(fake({ jobs: [{ id: "a", source: "jsearch", title: "Data Engineer", company: "Acme", location: "Lyon",
      url: "https://example.com/a", snippet: "", text: "Python SQL Airflow Docker", salary: "" }], warnings: [] }));
  });
  await page.evaluate(() => localStorage.setItem("hk.autoSearch", "1")); // allowed in this automated browser
  await page.reload();
  await ready(page);
  await page.goto("/index.html#/offers");
  await expect(page.locator("#results > li")).toHaveCount(1, { timeout: 15_000 });
  await page.goto("/index.html#/");
  await page.goto("/index.html#/offers");
  await page.waitForTimeout(500);
  expect(searches).toBe(1); // once per visit, not on every return to the page
});

test("French texts: skill labels, real plurals, CV copy names (audit P2 content)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hk.lang", "fr"));
  await open(page, "#/cv");
  const r = await page.evaluate(async () => {
    const { skillLabel, tn } = await import("/js/i18n.js");
    const { extractSkills } = await import("/js/ats.js");
    const { copyName } = await import("/js/cvs.js");
    const list = [{ name: "New" }, { name: "New (2)" }];
    return {
      labels: ["Incident management", "Requirements gathering", "Account management", "SQL"].map(skillLabel),
      // A French CV using the French label is matched to the English skill id.
      found: extractSkills("Gestion des incidents et recueil des besoins").map((s) => s.name),
      weeks: [1, 12].map((n) => tn(n, "{done}/{all} steps done · about {left} h left · roughly {n} week at {perWeek} h/week",
        "{done}/{all} steps done · about {left} h left · roughly {n} weeks at {perWeek} h/week", { done: 1, all: 3, left: 10, perWeek: 5 })),
      saved: [1, 3].map((n) => tn(n, "one|{n} saved, not sent", "{n} saved, not sent")),
      copies: [copyName("New", list), copyName("New (copy) (copy)", list), copyName("CV", [])],
    };
  });
  expect(r.labels).toEqual(["Gestion des incidents", "Recueil des besoins", "Gestion de comptes", "SQL"]);
  expect(r.found).toEqual(expect.arrayContaining(["Incident management", "Requirements gathering"]));
  expect(r.weeks).toEqual(["1/3 étapes faites · environ 10 h restantes · environ 1 semaine à 5 h/semaine",
    "1/3 étapes faites · environ 10 h restantes · environ 12 semaines à 5 h/semaine"]);
  expect(r.saved).toEqual(["1 sauvegardée, non envoyée", "3 sauvegardées, non envoyées"]);
  expect(r.copies).toEqual(["New (3)", "New (3)", "CV (2)"]);
  // No generic "(s)" plural on the French pages.
  for (const route of ["#/", "#/training", "#/applications", "#/offers"]) {
    await page.goto(`/${route}`);
    await page.waitForTimeout(400);
    expect(await page.locator("main").innerText(), route).not.toMatch(/\p{L}\(s\)/u);
  }
});

test("start-up: Home loads only its own code, and the path cards show before the database answers (audit P3)", async ({ page }) => {
  const loaded = new Set();
  page.on("request", (r) => { const m = r.url().match(/\/js\/(.+\.js)$/); if (m) loaded.add(m[1]); });
  // The database answers late: the cards come from content/paths.json first.
  await page.route(/supabase\.co/, async (r) => { await new Promise((ok) => setTimeout(ok, 3000)); await r.continue().catch(() => {}); });
  await page.addInitScript(() => localStorage.setItem("hk.lang", "en"));
  await page.goto("/index.html#/");
  await expect(page.locator("#paths button").first()).toBeAttached({ timeout: 2500 });
  await ready(page);
  for (const f of ["courses.js", "practice.js", "drills.js", "admin.js", "interview.js", "review.js", "skillcheck.js",
    "cvmaker.js", "cvpdf.js", "letters.js", "offercoach.js", "i18n-fr.js", "fr/offers.js"]) expect(loaded, f).not.toContain(f);
  // A sub-page loads its code when opened.
  await page.goto("/index.html#/course/sql");
  await expect(page.locator("#h-course")).toBeVisible({ timeout: 15_000 });
  expect(loaded).toContain("courses.js");
});

// Internships (owner request 2026-11-28): "Job type" in the search form sends the contract to the sources and keeps the
// offers that name an internship, including one that offers « stage ou alternance ».
test("offers: internships from the search form, sent to the sources and kept when the text names one", async ({ page }) => {
  const sent = [];
  const job = (id, title, text) => ({ id, source: "adzuna", title, company: `Co ${id}`, location: "Paris", url: `https://example.com/${id}`, text, snippet: text });
  await page.route("**/functions/v1/job-search", (route) => {
    sent.push(route.request().postDataJSON()?.filters?.contract);
    return route.fulfill(fake({ jobs: [
      job("a", "Stage - Data Engineer (H/F)", "Stage de 6 mois, Paris."),
      job("b", "Data Engineer (H/F)", "Nous proposons ce poste en stage ou alternance, convention de stage obligatoire."),
      job("c", "Data Engineer (H/F)", "CDI, Paris. Our international team."),
    ], warnings: [] }));
  });
  await open(page, "#/offers");
  await page.selectOption("#jobKind", "Internship");
  await page.locator("#searchForm").evaluate((f) => f.requestSubmit());
  await expect(page.locator("#results > li")).toHaveCount(2);
  expect(sent.at(-1)).toBe("Internship");
  await expect(page.locator("#fContract")).toHaveValue("Internship");
  // Back to all jobs from the Contract filter: the form follows and the CDI shows again.
  await page.selectOption("#fContract", "");
  await expect(page.locator("#jobKind")).toHaveValue("");
  await expect(page.locator("#results > li")).toHaveCount(3);
});

// Tunisia (2026-12-02): country TN with French titles, the sources that do not cover it greyed out, Tunisian job boards,
// salaries in dinars (monthly) and PFE as an internship.
test("offers in Tunisia: French titles, sources that cover it, Tunisian boards, dinars and PFE", async ({ page }) => {
  const sent = [];
  const job = (id, title, text) => ({ id, source: "jooble", title, company: `Société ${id}`, location: "Tunis", url: `https://example.com/${id}`, text, snippet: text });
  await page.route("**/functions/v1/job-search", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill(fake({ jobs: [
      job("a", "Data Engineer (PFE) - Tunis", "Stage PFE de 6 mois, Les Berges du Lac."),
      job("b", "Data Engineer confirmé", "CDI à Tunis. Salaire : 2 500 DT net par mois."),
    ], warnings: [] }));
  });
  await open(page, "#/offers");
  await page.selectOption("#country", "tn");
  // French titles with their English pair, as for France.
  await expect(page.locator("#role option").first()).toHaveAttribute("data-alt", /.+/);
  for (const src of ["adzuna", "arbeitnow", "lba"]) await expect(page.locator(`#provider option[value="${src}"]`)).toBeDisabled();
  await expect(page.locator('#provider option[value="careerjet"]')).toBeEnabled(); // optioncarriere.tn
  await expect(page.locator('#provider option[value="jooble"]')).toBeEnabled();
  // No pay reference in Tunisia (salaries rarely published): no market figure for the offer coach.
  expect(await page.evaluate(async () => { const m = await import("/js/pulse.js"); return [m.payReferenceHere(), await m.marketPay()]; })).toEqual([false, null]);
  const boards = await page.evaluate(async () => (await import("/js/boards.js")).boardLinks("data engineer", "Tunis", "tn").map(([n]) => n));
  expect(boards).toEqual(expect.arrayContaining(["LinkedIn", "Keejob", "Farojob", "Bayt", "Tanitjobs"]));
  expect(boards).not.toContain("Indeed");
  await page.locator("#searchForm").evaluate((f) => f.requestSubmit());
  await expect(page.locator("#results > li")).toHaveCount(2);
  expect(sent.at(-1).country).toBe("tn");
  // Dinars, monthly, read as a salary; PFE kept by the internship filter.
  const pay = await page.evaluate(async () => { const { parseSalary } = await import("/js/salary.js"); const x = parseSalary("Salaire : 2 500 DT net par mois"); return [x.currency, x.period, x.yearMin]; });
  expect(pay).toEqual(["TND", "month", 30000]);
  await page.selectOption("#fContract", "Internship");
  await expect(page.locator("#results > li")).toHaveCount(1);
  await expect(page.locator("#results > li").first()).toContainText("PFE");
});

// Companies hiring in Tunisia (2026-12-03): with country TN, "Companies I follow" suggests them first, and a followed
// entry keeps only its Tunisian jobs (SmartRecruiters asked with country=tn, Lever filtered on the job's location).
test("companies hiring in Tunisia: suggested with TN, only their Tunisian jobs", async ({ page }) => {
  const asked = [];
  await page.route("https://api.smartrecruiters.com/**", (route) => {
    asked.push(route.request().url());
    const u = route.request().url();
    if (/\/postings\/\w+$/.test(new URL(u).pathname)) return route.fulfill(fake({ jobAd: { sections: {} }, postingUrl: "https://jobs.smartrecruiters.com/Devoteam/1" }));
    return route.fulfill(fake({ totalFound: 1, content: [{ id: "1", name: "Data Engineer", company: { name: "Devoteam" }, location: { city: "Tunis", fullLocation: "Tunis, Tunisia" }, releasedDate: "2026-12-01" }] }));
  });
  await page.route("https://api.lever.co/**", (route) => route.fulfill(fake([
    { id: "a", text: "Data Engineer", categories: { location: "Tunis" }, hostedUrl: "https://jobs.lever.co/Yassir/a", createdAt: Date.now() },
    { id: "b", text: "Data Engineer", categories: { location: "Algiers" }, hostedUrl: "https://jobs.lever.co/Yassir/b", createdAt: Date.now() },
  ])));
  await open(page, "#/offers");
  await page.selectOption("#country", "tn");
  await page.click("#tabCompanies");
  const sugg = page.locator("#companySuggest");
  await expect(sugg).toContainText("Hiring in Tunisia");
  await sugg.getByRole("button", { name: "+ Devoteam Tunisie" }).click();
  await sugg.getByRole("button", { name: "+ Yassir (Tunisie)" }).click();
  await expect(page.locator("#companyList")).toContainText("Devoteam Tunisie");
  await expect.poll(() => asked.some((u) => u.includes("country=tn"))).toBe(true);
  // Yassir's Algiers job is left out; Tunis jobs from both companies are shown.
  await expect(page.locator("#results > li")).toHaveCount(2);
  await expect(page.locator("#results")).not.toContainText("Algiers");
});

// Signed in from a saved session (as on the owner's phone, 2026-12-03): the CV score is drawn at start-up before the
// session is known, and must be drawn again once it is: "Improve my CV with AI" offers the button, not "Sign in".
test("a saved session: the CV page offers the AI improvement, not a sign-in", async ({ page }) => {
  // Career content (paths, resources, tracks, steps) comes from the database as for a guest (the test's session token is
  // not a real one, so the public key goes instead); account tables are answered by the test.
  await page.route(/\/rest\/v1\/(career_paths|path_resources|training_tracks|training_steps)/, (route) => {
    const hd = route.request().headers();
    return route.continue({ headers: { ...hd, authorization: `Bearer ${hd.apikey}` } });
  });
  await page.route(/\/rest\/v1\/(?!career_paths|path_resources|training_tracks|training_steps)/, (route) => route.request().method() === "GET"
    ? route.fulfill(fake([])) : route.fulfill({ status: 201, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: "[]" }));
  await page.route("**/auth/v1/**", (route) => route.fulfill(fake({ id: "00000000-0000-0000-0000-000000000002", email: "sami@example.com", aud: "authenticated" })));
  await page.goto("/index.html#/cv");
  const url = await page.evaluate(async () => (await import("/js/supabase.js")).CONFIG.SUPABASE_URL);
  const ref = new URL(url).hostname.split(".")[0];
  await page.evaluate(([k]) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem(k, JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp,
      user: { id: "00000000-0000-0000-0000-000000000002", email: "sami@example.com", aud: "authenticated" } }));
    localStorage.setItem("hk.cvs", JSON.stringify([{ id: "c1", name: "My CV", text: "Sami Ben Ali\nsami@example.com\nApplication support engineer\nExperience\nManaged incidents with ITIL and ServiceNow, SQL, Linux\nEducation\nSkills: SQL, Linux, ITIL", path_id: null, updated_at: new Date().toISOString() }]));
    localStorage.setItem("hk.cv.active", "c1");
  }, [`sb-${ref}-auth-token`]);
  await page.reload();
  await ready(page);
  const box = page.locator("[data-improve]");
  await expect(box.getByRole("button", { name: "✨ Improve my CV" })).toBeVisible({ timeout: 10_000 });
  await expect(box).not.toContainText("Sign in to use it");
});

// The newcomer's landing (welcome.js, mock-up A "Safran", 2026-12-05): the promise as the page's one h1, one primary
// button, product cards made of the real product (the example CV's real score, the sources, the path's own first
// interview question) that the tabs bring into view, the sections below, and nothing else of Home. "Start" closes it for
// good, gives Home back its greeting and puts the focus on the guide's first step; on a phone the top bar is lighter.
test("landing: promise, one primary button, real product cards, gone after Start", async ({ page }) => {
  await open(page, "#/");
  const w = page.locator("[data-welcome]");
  await expect(w).toBeVisible();
  await expect(page.locator("h1:visible")).toHaveCount(1);
  await expect(w.locator("h1#h-home")).toHaveText("The all-in-one toolkit to land your next role.");
  await expect(w.locator(".btn-primary")).toHaveCount(1);
  await expect(page.locator("#homeGuide")).toBeHidden(); // the rest of Home waits for "Start"
  await expect(page.locator("#pathsFold")).toBeHidden();
  await expect(page.locator("#welcomePanel-cv")).toContainText("ATS score"); // the example CV's score, from the real scoring
  await expect(page.locator("#welcomePanel-cv .land-ring")).toHaveText(/^\d+$/);
  await w.getByRole("tab", { name: "Interview" }).click();
  await expect(w.getByRole("tab", { name: "Interview" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#welcomePanel-interview .land-bubble")).toContainText("«");
  await w.getByRole("tab", { name: "Offers" }).click();
  await expect(page.locator("#welcomePanel-offers")).toContainText("Careerjet");
  await expect(w).toContainText("Made for");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#pathSelect")).toBeHidden(); // phone: logo, language and sign-in only
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.goto("/index.html#/offers");
  await expect(page.locator("#pathSelect")).toBeVisible(); // only on the landing
  // A real phone widens the page to fit anything too wide, whatever body's overflow says (iPhone Safari, 2026-12-05:
  // the card rail did it): measured in a phone context, with the page's own overflow clip turned off.
  const phone = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pp = await phone.newPage();
  await pp.goto(page.url().replace(/#.*$/, "#/"));
  await ready(pp);
  await pp.addStyleTag({ content: "html[data-landing] body { overflow-x:visible !important; }" });
  expect(await pp.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await phone.close();
  await page.goto("/index.html#/");
  await page.setViewportSize({ width: 1280, height: 800 });
  await w.locator(".btn-primary").click();
  await expect(page.locator("#homeWelcome")).toBeEmpty();
  await expect(page.locator("#h-home")).toHaveText(/Good (morning|afternoon|evening)/);
  await expect(page.locator("#homeLead")).toBeVisible();
  await expect(page.locator("#homeGuide button").first()).toBeFocused();
  await page.reload();
  await ready(page);
  await expect(page.locator("#homeWelcome")).toBeEmpty(); // "Start" is remembered
});

// The service worker must define its cache name (2026-12-05: a version bump blanked the line, so it failed to install).
test("service worker: defines VERSION and parses", async ({ request }) => {
  const src = await (await request.get("/sw.js")).text();
  expect(src).toMatch(/^const VERSION = "hk-v\d+";$/m);
  expect(() => new Function("self", "caches", "fetch", src)).not.toThrow();
});

// A first visit shows the landing at once, not after the start-up's Supabase requests (owner 2026-12-05: a new browser
// showed the old Home first). Every database read is held here: the landing must still come, from the paths' copy.
test("landing: shown before Supabase answers", async ({ page }) => {
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route("**/rest/v1/**", async (route) => { await held; await route.continue().catch(() => {}); });
  await page.goto("/index.html#/");
  const w = page.locator("[data-welcome]");
  await expect(w).toBeVisible();
  await expect(w.locator("h1#h-home")).toHaveText("The all-in-one toolkit to land your next role.");
  expect(await page.evaluate(() => document.documentElement.dataset.ready)).toBeUndefined(); // start-up still waiting
  release();
  await ready(page);
  await expect(w.locator("h1#h-home")).toHaveText("The all-in-one toolkit to land your next role."); // kept after start-up
  await expect(page.locator("#welcomePanel-cv .land-ring")).toHaveText(/^\d+$/);
  const fresh = await page.context().browser().newContext();
  const fp = await fresh.newPage();
  await fp.goto(new URL("/index.html?path=grc#/", page.url()).href);
  await ready(fp);
  await expect(fp.locator("#homeWelcome")).toBeEmpty(); // a newcomer from a "?path=" link skips it, as before
  await fresh.close();
});

// Interview briefing (#/briefing/<card id>, js/briefing.js, owner 2026-12-13): a narrated walk-through played in the page.
// A seeded AI script (rec.briefing), voice off: each scene stays for its reading time; a question stops on "Your turn",
// Continue gives the example answer; chapters jump; the end panel. Without the AI, scriptOf() uses the path's model answers.
test("interview briefing: narrated scenes, your-turn pause, chapters, end", async ({ page }) => {
  const axe = async (where) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return r.violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((v) => `${where} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("hk.path", "de");
    const now = new Date().toISOString();
    localStorage.setItem("hk.applications.v1", JSON.stringify([{ id: "p1", path_id: "de", title: "Data Engineer", company: "Acme", stage: "interview",
      history: [{ stage: "interview", at: now }], created_at: now }]));
    localStorage.setItem("hk.briefing.prefs", JSON.stringify({ who: "Sarah", voiceOn: false }));
    localStorage.setItem("hk.prep", JSON.stringify({ p1: { at: Date.now(), format: "video", briefing: {
      intro: "Acme hires a data engineer to run its batch pipelines.",
      situations: [{ title: "A nightly load that kept failing", situation: "The nightly load failed twice a week.", task: "Make it reliable.",
        action: "I added retries and data checks in Airflow.", result: "No failure in three months.", lesson: "Reliability and ownership." }],
      answers: [{ q: "Why Acme?", answer: "Your data platform is growing and I have built one.", adapt: "Name one Acme product you use." },
        { q: "How do you test a pipeline?", answer: "Unit tests on transforms and data checks on every load.", adapt: "" }],
      close: "Ask about the team. Good luck!", at: Date.now() } } }));
  });
  await open(page, "#/prep/p1");
  await expect(page.locator("#prepBriefing")).toBeVisible();
  await page.locator("#prepBriefing").click();
  await expect(page).toHaveURL(/#\/briefing\/p1$/);
  await expect(page.locator("#h-briefing")).toHaveText("Interview briefing");
  await expect(page.locator("#briefingAi")).toContainText("Written by the AI");
  await expect(page.locator("#briefingBody")).toContainText("7 scenes"); // role, 1 situation, 2 × (question + answer), close
  const problems = await axe("briefing start light");
  await page.locator("#briefingStart").click();
  await expect(page.locator("#briefingTitle")).toHaveText("Data Engineer · Acme");
  await expect(page.locator("#briefingCaption")).toContainText("batch pipelines");
  await page.locator("#briefingPlay").click(); // pause
  await expect(page.locator("#briefingPlay")).toHaveAttribute("aria-label", "Play");
  await page.locator("#briefingNext").click();
  await expect(page.locator("#briefingTitle")).toHaveText("A nightly load that kept failing");
  await expect(page.locator("#briefingPoints")).toContainText("Result: No failure in three months.");
  await expect(page.locator("#briefingCount")).toHaveText("2 / 7");
  // A question: asked, then "Your turn" once it has been read, then the example answer.
  await page.locator('[data-chapter="questions"]').click();
  await expect(page.locator("#briefingTitle")).toHaveText("Question 1 of 2");
  await expect(page.locator('[data-chapter="questions"]')).toHaveAttribute("aria-current", "true");
  await page.locator("#briefingPlay").click(); // play
  await expect(page.locator("#briefingTurn")).toBeVisible({ timeout: 10000 });
  problems.push(...await axe("briefing player light"));
  await page.locator("#briefingContinue").click();
  await expect(page.locator("#briefingTitle")).toHaveText("An example answer");
  await expect(page.locator("#briefingPoints")).toContainText("Make it yours: Name one Acme product you use.");
  await page.locator("#briefingPlay").click(); // pause
  await page.locator('[data-chapter="close"]').click();
  await expect(page.locator("#briefingTitle")).toHaveText("Before you go");
  await page.locator("#briefingNext").click();
  await expect(page.locator("#briefingEnd")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  problems.push(...await axe("briefing dark"));
  await page.emulateMedia({ colorScheme: "light" });
  expect(problems).toEqual([]);
  // Leaving the page stops it; without the AI the script uses the path's model answers.
  await page.locator("#briefingEnd a").click();
  await expect(page).toHaveURL(/#\/prep\/p1$/);
  const s = await page.evaluate(async () => {
    const { scriptOf } = await import("./js/briefing.js");
    return scriptOf({ card: { title: "Data Engineer" }, questions: [{ q: "Tell me about a pipeline.", model: "I built one." }, { q: "No model" }], ask: ["What is the team like?"] })
      .map((x) => [x.chapter, x.title, !!x.turn]);
  });
  expect(s).toEqual([["role", "Data Engineer", false], ["questions", "Question 1 of 1", true], ["questions", "An example answer", false], ["close", "Before you go", false]]);
});

// Android app (apps/android/, scripts/gen-assetlinks.mjs): the file that ties the app to hellokhedma.io.
test("Android app: assetlinks.json from the certificate fingerprints, a malformed one stops the build", () => {
  const print = Array(32).fill("ab").join(":");
  expect(assetLinks("")).toBeNull();
  const [link] = assetLinks(`${print}, ${print.toUpperCase()}`);
  expect(link.target).toEqual({ namespace: "android_app", package_name: "io.hellokhedma.app", sha256_cert_fingerprints: [print.toUpperCase()] });
  expect(() => assetLinks("AB:CD")).toThrow(/not a SHA-256/);
});

// Hidden offers synced to the account (js/learnsync.js, 2027-01-02): "Unhide" must not be undone by the account's older
// copy, and nothing hidden on another device may be lost.
test("learning sync: a list merged with the account keeps additions and removals of both sides", async ({ page }) => {
  await open(page, "#/offers");
  const r = await page.evaluate(async () => {
    const { mergeSet } = await import("/js/learnsync.js");
    const m = (a, b, base) => { const v = mergeSet(JSON.stringify(a), JSON.stringify(b), base && JSON.stringify(base)); return v && JSON.parse(v); };
    return {
      unhidden: m(["a"], ["a", "b"], ["a", "b"]),
      elsewhere: m(["a", "b"], ["a"], ["a", "b"]),
      both: m(["a", "c"], ["a", "b", "d"], ["a", "b"]),
      hiddenAgain: m(["a", "b"], ["a"], ["a"]),
      firstSync: m(["a"], ["b"], null),
    };
  });
  expect(r.unhidden).toEqual(["a"]);
  expect(r.elsewhere).toEqual(["a"]);
  expect(r.both).toEqual(["a", "c", "d"]);
  expect(r.hiddenAgain).toEqual(["a", "b"]);
  expect(r.firstSync).toBeNull(); // no base yet: the lists are united
});
