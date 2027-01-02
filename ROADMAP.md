# HelloKhedma roadmap

Goal: one place where a job hunter **finds the right offers, knows how well they fit, closes the skill gap, and
keeps every application moving**, without juggling five tools.

Effort: **S** ≈ under a day · **M** ≈ 1–3 days · **L** ≈ a week or more. Each phase ends with a deploy.

## Phase 0: done
| # | Item | Status |
|---|---|---|
| 0.1 | Light / dark theme toggle (remembers the choice, follows the system by default) | ✅ live |
| 0.2 | 17 HelloKhedma courses with lessons, printable cheat sheets, exercises, common mistakes and interview questions; missing skills link to them | ✅ live. Still missing: Spark, Kafka, Snowflake/BigQuery, cloud (AWS/Azure/GCP), CI/CD, Tableau, Looker, ServiceNow, Jira deep-dive, data storytelling (see 4.1) |

## Phase 1: ready for real users (trust, legal, reliability)
Done in code: 1.2 legal notice + privacy policy (contact email via the `CONTACT_EMAIL` variable), 1.3 Account & data page
(export JSON, delete account / device data), 1.4 source credits, 1.5 friendly error messages + optional Sentry (`SENTRY_DSN`),
1.6 SEO tags and favicon. IP addresses for rate limiting are now hashed and purged after 24 h.
Still to do by you: 1.1 SMTP, own domain, cookie-free analytics (optional). 1.9 accessibility pass done 2026-11-09 (axe-core: every page, both themes, all path colours, EN/FR,
phone width: no WCAG 2.1 A/AA problem left; contrast tokens, skip link, arrow keys in tab bars, focusable code blocks;
smoke tests keep it).
Done (2026-10-29): 1.8 installable app (manifest, icons, service worker; works offline for training, courses, interview
prep and the guest tracker; "Install the app" link in the footer).
Done (2026-10-29): 1.7 French / English interface (FR/EN button, browser language by default, French legal notice and
privacy policy).
Done (2026-10-29): 1.7b French content: 17 courses and the interview prep (content/…/fr/, translated by Claude,
not reviewed yet: CHECKLIST O11), career paths, tracks, steps, tools and tips (`_fr` columns, migration O14).

| # | Item | Why | Effort |
|---|---|---|---|
| 1.1 | Custom email (Resend/Brevo SMTP) + "Confirm email" back on | Sign-up emails reach real people | S |
| 1.2 | Privacy policy, *mentions légales*, cookie-free analytics (Plausible/Umami) | Required in the EU; know what is used | S |
| 1.3 | Account page: delete my account, export my data (JSON/CSV) | GDPR rights, user trust | M |
| 1.4 | Source attribution ("Jobs by Adzuna", JSearch) | Provider terms | S |
| 1.5 | Error monitoring (Sentry free tier) + friendly error states | Know when something breaks before users tell you | S |
| 1.6 | Custom domain (hellokhedma.com), social preview image, SEO meta | Credibility, shareable links | S |
| 1.7 | French / English interface | Main audience is French-speaking | M |
| 1.7b | French content: path names, tracks, tools and tips (seed: add `_fr` columns or a translations table), courses and interview questions (content/…/fr/ JSON) | The interface is French, the learning content is not yet | L |
| 1.8 | Installable app (PWA) with offline tracker and courses | Feels like an app on the phone | M |
| 1.9 | Accessibility pass (keyboard, contrast in both themes, screen reader labels) | Usable by everyone | S |

## Phase 2: a tracker that actually manages the hunt
Done (2026-10-29): 2.1 details (notes, salary, contact, next action), 2.2 follow-up dates with in-app reminders
(Home "Next actions", card badges; email reminders still to do), 2.3 interview dates + .ics, 2.4 timeline,
2.5 stats + weekly goal, 2.6 CSV export/import. Signed-in sync of the new fields needs migration O6 (CHECKLIST.md).
Done (2026-10-29): 2.7 CV version sent per application (recorded on Track / Add, editable in the details, card badge,
response rate per CV, CSV column; signed-in sync needs migration O13). Still to do: cover letter per application (2.7b).
Done (2026-11-08): 2.2 e-mail reminders, opt-in on the Account page (signed in): one e-mail on the days a follow-up is
due or an interview is within 36 h, in the interface language (follow-up-reminders function, Resend, scheduled daily by
.github/workflows/reminders.yml; "Send me a test e-mail now"). Needs CHECKLIST O33 + O34. Since 2026-12-22 (CHECKLIST
O82) Supabase's scheduler can send them on time: GitHub's started 5 to 20 hours late. 2.8 offer coach
(js/offercoach.js): offer-stage cards ("💼 Negotiate", details dialog, Home's Next actions for 14 days) compare the
offered salary with the path's market (Adzuna advertised salaries, else the offers seen here): range bar, verdict,
negotiation tips and a prompt to copy.

| # | Item | Why | Effort |
|---|---|---|---|
| 2.1 | Notes, salary, contact person, next action per application | Everything about an application in one card | M |
| 2.2 | Follow-up dates + reminders (email, daily digest) | The #1 reason applications die: no follow-up | M |
| 2.3 | Interview dates + "add to calendar" (.ics) | No missed interviews | S |
| 2.4 | Timeline per application (moved to Applied on…, Interview on…) | See how long things take | S |
| 2.5 | Dashboard: applications/week, response rate, interview rate, weekly goal | Motivation and honest feedback on the strategy | M |
| 2.6 | CSV export / import | Bring an existing spreadsheet in, take data out | S |
| 2.7 | Attach the CV version + cover letter used per application | Know what was sent to whom | M |
| 2.7b | Cover letter used per application (text kept locally like the CV, or a short note) | Know what was sent to whom | S |
| 2.8 | Offer coach: when a card reaches "Offer", compare the offered salary with the salaries already seen for that path and region (low / typical / high), negotiation tips and a prompt to copy | Negotiate with data, not guesses | M |

## Phase 3: find better offers faster
Done (2026-10-30): 3.1 date and level filters and 3.8 offer trust check (js/offercheck.js, in the browser): "Posted N
days ago" chip (orange after 45 days), date filter (offers without a date are left out), level from the title or the
years of experience asked (offers with no level stay in when filtering), "⚠ Check this offer" (WhatsApp / Telegram
contact, personal email address, fees or money transfers, easy-money wording) and "🕒 Worth checking" (no company,
older than 45 days) with the reasons, and a filter to hide them. Reposted offers: done 2026-12-16 (branch
claude/happy-hopper-6nmuqz): "hk.offerHistory" keeps the earliest posting date seen per company + title + city in this
browser; an offer posted 21+ days after it gets "Seen before: this company first posted the same job on …" (🕒 Worth checking).
Done (2026-10-30): 3.9 path market pulse (js/pulse.js): a "Your market" card on Home built from the offers the user
looked at for the path (last 60 days, up to 400, in this browser only): typical salary (middle half of the euro
salaries given by employers; estimates and other currencies left out), % remote / hybrid, % stating a salary, top 10
skills with CV gaps and course links, levels asked. Next: the same from France Travail "Marché du travail" (3.6) for
figures beyond the user's own searches.
Done (2026-10-29): 3.1 contract and remote filters (detected from the offer text),
3.3 hide / "not interested", seen marker, "Tracked ✓", 3.4 minimum CV-fit filter, saved searches (this browser).
Done (2026-11-09): 3.2 e-mail alerts: 🔔 on a saved search (signed in, 3 per account), each morning the search-alerts
function e-mails the new offers (one e-mail per user, newest 10 per alert, never the same offer twice). Next: phone
notifications (web push) for the installed app.
Done (2026-10-29): "Companies I follow" (career pages on Greenhouse, Lever, Ashby, Workable, SmartRecruiters; full descriptions,
"New since last visit"). Done (2026-10-29): "Remote jobs" tab (Jobicy by category + Remotive; Himalayas blocks browser
calls and Arbeitnow has no search, so they are not used). Next sources to consider: Jooble / Careerjet
(key on request, France + Tunisia), La Bonne Alternance, Recruitee / Teamtailor career pages, syncing the watchlist to the account.
Done (2026-12-15, branch claude/happy-hopper-e4v6w4): 3.10 "Import from LinkedIn" in the CV maker: the steps to get the
LinkedIn data export, then its .zip (Profile, Positions, Education, Skills, Certifications, Languages, Projects, Volunteering,
e-mail and phone CSVs) is read in the browser by js/linkedin.js and fills the form; the profile PDF ("Save to PDF") goes
through the CV upload and "Fill the form from my CV". Nothing is sent.
Done (2026-11-09): "Choose an offer" on the CV page: match without pasting (offers seen, tracked offers with their text kept
in this browser, "The market" = the 10 skills asked most in the offers seen). js/offerpick.js.
Done (2026-10-29): 3.7 several CV versions (named, one can be linked to each path and becomes active with it; switch
the scoring CV on the Offers page; the CV match compares every version). Local only, like the CV itself.

| # | Item | Why | Effort |
|---|---|---|---|
| 3.1 | Filters: contract type, remote, salary, date posted ("posted N days ago" chip + filter), seniority (junior / mid / senior / lead, detected from the title and text) | Cut noise | M |
| 3.2 | Saved searches + email alerts for new matching offers | The app works while you sleep | M |
| 3.3 | Hide / "not interested", mark as seen, no duplicates across sources | Never read the same offer twice | S |
| 3.4 | Minimum fit filter ("show offers ≥ 60% fit") | Focus on realistic applications | S |
| 3.5 | Spontaneous applications: companies likely to hire (France Travail "La Bonne Boite", available on your account) | Hidden job market | M |
| 3.6 | Salary and demand by job and region (France Travail "Marché du travail", available on your account) | Negotiate and target regions with data | M |
| 3.7 | Several CV versions (one per path) and pick which one scores offers | Different roles, different CVs | M |
| 3.8 | Offer trust check: "⚠ check this offer" when an offer is older than 45 days or reposted, asks to contact on WhatsApp / Telegram or a personal email, mentions fees or paid training, or has no company name (in the browser only) | Fake and stale offers waste applications | S–M |
| 3.9 | Path market pulse on Home, from your own search results: typical salary range, top 10 requested skills (with your CV gaps), % remote, % with a salary | Know the market for your path at a glance | M |
| 3.10 | Import from LinkedIn: guide to "Save to PDF" from your profile (the existing CV upload reads it), then read the LinkedIn data export (.zip: Positions, Skills, Education CSV) in the browser to prefill a CV version; nothing is sent | Start from what is already on LinkedIn without retyping | M |

Done (2026-11-09): guided first visit (js/guide.js): a newcomer gets 3 steps on Home (role, CV, first search) that tick
themselves off, with a reminder line on the CV and Offers pages; existing users never see it.

## Phase 3b: job sources plan (owner request, 2026-11-08)
Goal: more offers, more relevant, for France first and then Tunisia / remote. Rules for every new source: read its terms
first (attribution, caching, reuse), keys only in Supabase secrets, credit shown under the results, privacy policy and
legal notice updated (FR + EN). Sources called from the browser receive the visitor's IP: prefer the server function.

| Priority | Source | What it adds | Access | Effort | Status |
|---|---|---|---|---|---|
| Done | Offers filters sent to the sources | Contract, remote, "posted within" applied by Adzuna / JSearch (and France Travail) themselves: 20 matching offers instead of 20 filtered down to a few; changing a filter searches again | — | S | **Done 2026-11-08** |
| Done | Smarter duplicates | The same offer from 2–3 sources shown once ("(H/F)", accents, "SAS"… ignored) | — | S | **Done 2026-11-08** |
| Done | Adzuna salary statistics | Home: median advertised salary, middle half, 12-month trend and distribution for the path's main title | Adzuna keys (have) | S | **Done 2026-11-08** |
| Done | Jooble | Large aggregator (many boards); key works on jooble.org | Free key (have) | S | **Done 2026-11-08** |
| 1 | La bonne alternance (French government) | Work-study offers (alternance, apprenticeship) and companies likely to take apprentices: juniors and career changers | Free token (account on api.apprentissage.beta.gouv.fr, to confirm) | M | **Done 2026-11-09** (job-search function, ROME codes per path, France only) |
| 2 | Recruitee + Personio career pages | "Companies I follow" for many French / German start-ups and SMEs (public feeds, no key) | None | S | **Done 2026-11-09** (bunq, tado° suggested) |
| 3 | Adzuna "top companies" + "what's hot" for the path | Home: who hires most for the path, and the volume trend of offers | Adzuna keys (have) | S | **Done 2026-11-09**: "Who's hiring" (top 5 companies with offers and average salary, top regions, offers of the last 7 days; Adzuna has no volume-trend endpoint) |
| 4 | Arbeitnow | Europe, English-speaking and remote tech jobs, visa-sponsorship flag | Free, no key (check terms) | S | **Done 2026-11-09** (job-search function, visa-sponsorship badge; no visa field in its data: read from its visa_sponsorship=true page) |
| 5 | Himalayas + Remote OK | "Remote jobs" tab: more remote offers, salary ranges, time zones (Remote OK asks for a link back) | Free (check terms) | S | **Done 2026-11-09** (Himalayas in the job-search function: no CORS; Remote OK in Remote jobs) |
| 6 | Search quality | Synonyms per path ("data engineer" OR "ingénieur data", Adzuna what_or), several pages for "All sources", JSearch experience filter, "new since last visit" badge | — | M | **Done 2026-11-09**: "More offers", "new since your last search", DevOps / AI title terms, French titles with their English pair (country France: Adzuna twice, JSearch with OR), "Only titles for my path", quota savings (Adzuna 50 a call, JSearch page 1 only, Jooble as a backup) |
| 7 | France Travail Offres d'emploi v2 (+ La bonne boîte) | Best French coverage, full descriptions; companies that hire without posting | Closed to new users: request via francetravail.io/contact (draft given 2026-11-08); code ready, option hidden | — | Waiting for France Travail |
| 8 | Careerjet publisher API | Another aggregator, many countries incl. Tunisia | Publisher account (check terms) | S | **Done 2026-11-09** (job-search function; no Tunisia site in its list) |
| Done | Fewer API calls | Each source's answer saved on its own (24 h JSearch / Jooble, 12 h Adzuna / LBA, 6 h others), normalised titles and places, savings on the admin page | — | S | **Done 2026-11-09** (job-search function, migration 20261109000400) |
| 9 | Bundesagentur für Arbeit (Germany) | Germany's public job board, full descriptions | Public key value, terms to check first | S | Idea (2026-11-09) |
| 10 | Choisir le Service Public (France, open data) | Public-sector data / IT jobs | Weekly CSV (127 MB, Licence Ouverte): needs a weekly filter job | M | Idea (2026-11-09) |
| 11 | Breezy HR / Teamtailor career pages | More companies in "Companies I follow" | Public feeds (Teamtailor only if the company enables it); CORS to check | S | Idea (2026-11-09) |
| — | LinkedIn, Indeed, Welcome to the Jungle, APEC, Tanitjobs, Keejob | — | No public jobs API; scraping breaks their terms | — | Not planned (job-board links stay) |

## Phase 4: learning that leads to a job
Done (2026-10-30), after an honest review of the content: course and lesson times are now computed from the content
(js/coursetime.js: reading at 200 words/min + practice: examples, exercises, interview questions, quiz); the old
hand-written hours were 3 to 5 times too high (SQL said 14 h, the content is about 3 h). 4 new courses (Spark,
Kafka, cloud data warehouses, Tableau / Looker Studio / data storytelling) and deeper courses (SQL and Python 10
lessons, Power BI 9, Docker 8, Kubernetes 8, monitoring 7 with Prometheus and Grafana): 25 courses, every path keyword
has a course except Confluence. 4.5 portfolio projects: 3 per path (15, EN + FR) with steps, self-check, data links and
a CV line (Training page, #/project/<id>). Same day, second pass: the 15 remaining 4-lesson courses brought to 8
lessons (intermediate topics, more exercises, interview questions and cheat-sheet items): every course now has 7-10
lessons, about 2.5-3.5 h of reading and practice each. Done (2026-11-06, training step 1): learning progress synced to
the account (js/learnsync.js: lessons, quizzes, flashcards, exercises, projects, XP, interview prep), "Report a problem"
on courses and projects (content_reports), content checks in CI (scripts/check-content.mjs). Next (training plan):
runnable SQL exercises (done 2026-11-06: 7 SQL-course exercises on the "shop" dataset, SQLite in a Web Worker, result
compared with the course answer's, answers executed in CI), spaced repetition + placement test, AI "explain my
mistake" (Sonnet 5.5), runnable Python (Pyodide), project starter repos with automatic checks + public portfolio.
Earlier "still to do": sync lesson and project progress to the account (done 2026-11-06),
expert review (CHECKLIST O11), advanced level for the core courses if users ask for it.
Done (2026-10-29): 4.4 Interview prep page: 55 questions per path on average (14 behavioral, 8 role-specific, plus the
technical questions of the path's courses) with example answers, 2-minute timer, "got it / to review" decks; STAR story
builder linked to question themes; before/during/after checklist, questions to ask, salary tips; upcoming interviews from
the tracker and "Prepare" buttons. Still to do: sync stories and ratings to the account, AI feedback on answers (Phase 5.3).
Done (2026-10-29): 4.3 weekly study plan on the Training page (courses for CV gaps first, then track steps, packed by h/week).
| # | Item | Why | Effort |
|---|---|---|---|
| 4.1 | Courses for every path keyword (continue Phase 0.2) | Close every gap in-app | L |
| 4.2 | Quizzes per course + course progress synced to the account | Check understanding; keep progress across devices | M |
| 4.3 | Weekly study plan from your hours/week and your missing skills | Turns tracks into a schedule | M |
| 4.4 | Interview prep per path: question bank, STAR story builder, model answers | Interviews are where offers are won | M |
| 4.4b | Interview stages and take-home tasks per path (screen → technical → case → final), common take-home exercises, red flags on the employer side (EN + FR content) | Know what each round looks like before it happens | M |
| 4.5 | Portfolio project briefs per path with evaluation checklist | Proof beats certificates | M |
| 4.6 | Certifications tracker (planned, booked, passed) | Clear goals | S · **Built 2026-12-13** (branch claude/happy-hopper-yrb60x: "My certifications" on Training, js/certs.js) |
| 4.7 | Skill check per path: a short placement test built from the course quizzes; passed skills count as known and the study plan skips them | Learn only what you are missing | M |

## Phase 4b: training plan (owner-approved direction, 2026-11-06)
Steps 1, 2, 2b, 2c, 2d and 2e are done; continue in this order unless the owner chooses otherwise. Each step: branch → CI (content
check + smoke tests) → publish; migrations tested on a local PostgreSQL 16 with Supabase-like roles first; EN + FR.

| Step | What | How | Owner part | Status |
|---|---|---|---|---|
| 1 | Learning progress synced, "⚑ Report a problem", content checks in CI | learnsync.js, report.js, scripts/check-content.mjs | Migration (O23) | **Done 2026-11-06** |
| 2 | Runnable SQL exercises checked against the expected result | sqlrun.js (sql.js in a Worker), sqlgrade.js, content/sql/shop.sql | — | **Done 2026-11-06** (7 SQL-course exercises) |
| 2b | Generic exercise formats for every course (no engine): predict the output, fill in the blank (accepted answers / regex), put steps in order (drag & drop), match pairs, sort into groups, spot the bug, branching scenarios | New `practice` item types in course JSON + one renderer module; check-content validates them | — | **Done 2026-11-06** (js/drills.js; 53 auto-graded exercises, 2-3 in each of the 25 courses, EN + FR) |
| 2c | App Support / DevOps practice: log analysis on real log files ("top 5 errors", "when did the outage start"), regex extraction, cron expressions, JSON/API parsing | Plain JS checks (no engine), log files in content/ | — | **Done 2026-11-06** (12 of them: 3 log analysis on content/logs, 2 regex, 3 cron, 4 jq on content/data; plus bug hunts and an incident scenario) |
| 2d | DevOps validators: fix a Kubernetes manifest / GitHub Actions workflow (YAML parser + rule checks), Dockerfile review (lint rules in JS) | Self-hosted YAML parser (MIT) | — | **Done 2026-11-06** (js/filecheck.js + js-yaml 4.1.0; 24 rules; 7 "fix this file" exercises: 3 Dockerfiles, 2 Kubernetes manifests, 2 GitHub Actions workflows, EN + FR) |
| 2e | More SQL: star-schema dataset for data modeling, data-quality checks, "fix this query", EXPLAIN QUERY PLAN; take-home cases per path (DA sales analysis, Support incident from logs) | New content/sql datasets + run specs | — | **Done 2026-11-06** (datasets dwh + payments; 28 exercises EN + FR: 6 star schema / SCD2 / grain in Data modeling, 4 data tests in dbt, 3 "fix this query" + 2 query plans in SQL, take-home cases: Data Analyst (SQL, 5 steps), Data Engineer quality gate (Airflow, 4), Application Support incident (ITIL, 4: logs + SQL + summary). BA and DevOps cases added 2026-11-09: Business Analyst click & collect in Requirements, 5 steps; DevOps bad release in CI/CD, 5 steps: logs + 2 fix-this-file + choice + post-incident summary) |
| 3 | Learn smarter: spaced-repetition flashcards ("Review today" on Home), placement test per path (4.7) from the quizzes; passed skills skipped by the study plan and Close the gaps | Local + learnsync | — | **Done 2026-11-08** (js/srs.js, #/review, #/skillcheck: Leitner boxes 1-3-7-14-30-60 days, 4 questions per skill, 3 right = known) |
| 4 | AI help: "Explain my mistake" on exercises (Claude **Sonnet 5.5**, ~0.5 ct; keep Opus 5.5 for the CV rewrite), later "Ask about this lesson" | New cv-tailor mode or function, daily limit, notice | Deploy function (button) | **"Explain my mistake" done 2026-11-08** (explain-mistake function, 30 a day, notice; SQL, auto-graded and written exercises, answer in the course's language). **"Ask about this lesson" done 2026-11-09** (mode "ask" of explain-mistake, 20 a day, answers saved on the device) |
| 4c | Save "Explain my mistake" answers (owner request 2026-11-08): **a.** on the device: keep each explanation in localStorage keyed by exercise + attempt + language, shown at once on the same mistake, no AI call, not counted in the daily limit, no privacy change; **b.** shared on the server, only for fixed-choice formats (choice, order, match, groups, bug line): table keyed by course + exercise index + normalized attempt + language + content version, filled by explain-mistake, read before calling Claude, not counted in the limit. Free-text answers (SQL, regex, written) never stored on the server | js/explain.js, explain-mistake function, new migration (RLS: read by the function only), privacy policy FR + EN, smoke test | Run migration, redeploy explain-mistake | **Done 2026-11-08** (device + shared for fixed-choice formats, migration 20261109000100) |
| 5 | Runnable Python / pandas (Pyodide, ~15 MB first load, hidden tests); Excel formulas with formula.js (MIT; **not** HyperFormula: GPL) | Self-hosted, loaded on demand | — | **Done 2026-11-09**: Python (Pyodide 314.0.7, 8 runnable exercises), pandas (downloaded at build time, SHA-256 checked, 4 runnable exercises) and Excel formulas (fast-formula-parser + our Excel-rule functions, 6 exercises on a sheet); CI runs every answer |
| 6 | Projects that prove something: starter GitHub repos per project with automatic checks (badge), opt-in public portfolio page `#/p/<name>`, optional AI project review | GitHub org + migration | Create GitHub org, run migration | Planned |
| 7 | Content from data: insights_skill_gaps → which courses to write; advanced levels; capstone per path; expert review (O11: volunteers via Report a problem, paid freelancers, or credited reviewers) | Ongoing | Find reviewers | Ongoing |

AI-feedback exercises (later, signed-in, daily limit, Sonnet 5.5): BA user stories + Given/When/Then (format checked
free, content by AI), App Support incident message / post-mortem, interview answers (5.3), AI-track prompts checked
against a JSON schema. Engagement add-ons: weekly study goal with .ics sessions, badges, streak freeze, push reminders
(needs a server part). Bigger formats: App Support incident simulator (timeline of alerts / logs / tickets), Git
branching playground. Things that cannot run in a browser (Docker, Kubernetes, Terraform, real shells) stay as
fill-in / scenario exercises.

## Phase 5: apply faster with AI (Claude API through an Edge Function)
| # | Item | Why | Effort |
|---|---|---|---|
| 5.1 | Letters pack: cover letter tailored to an offer + your CV, thank-you email when a card moves to Interview, follow-up email when a reminder is due (prompt to copy first, in-app AI later with the cv-tailor rules) | Hours saved per week | M |
| 5.2 | CV tailoring suggestions per offer (which skills to put forward, honest rewording) | Better match without lying | M |
| 5.3 | Mock interview chat for a given offer | Practice anytime | M |
| 5.4 | Smarter skill extraction (synonyms, seniority, must-have vs nice-to-have) | Better fit scores | M |
| 5.5 | Professional summary: prompt turning your CV + path into a 3–4 line summary (CV top or LinkedIn "About") | A strong first impression in seconds | S |
Built (2026-12-20, scheduled run, branch claude/happy-hopper-61d893): 5.4 must-have vs nice-to-have. js/ats.js
optionalSkills() finds the skills an offer names only as a plus ("Nice to have:" / "Bonus" / "Atouts" sections, sentences
with "is a plus", "preferred", "idéalement", "serait un atout"…; a sentence that also says required / must stays required;
a skill also named elsewhere, or in the job title, stays required). They weigh half in the Offers fit score and the CV
page's match %, and the CV page lists them apart ("Only nice to have"). No AI, nothing sent. Still to do in 5.4: synonyms
and seniority.
Note: these have a cost per use; add per-user limits (like the search rate limit) before launching them.
Done (2026-10-30): 5.1 letters pack, first stage (js/letters.js): "✉ Cover letter" on offers and the CV match (prompt
to copy with honesty rules, letter language EN/FR, default = offer language); "✉ Email" on applied / interview cards
and "Write the email" on Home follow-ups (thank-you and follow-up templates in EN/FR filled from the card, copy or open
in the email app). Still to do: "Write with AI" in the app (same rules as cv-tailor), keep the letter sent per
application (2.7b).
Done (2026-10-29): 5.2, "Tailor my CV" on offers and the CV match: gap analysis + a prompt to copy into your own AI (CV stays local), and "Rewrite with AI" in the app (cv-tailor function, Claude Opus 5.5 at medium effort, signed-in users only, 5 a day per account, notice before every send, nothing stored). Needs the owner's Anthropic API key and the function deployed (CHECKLIST O16, done 2026-11-06).
Done (2026-11-06): "Create my CV for this offer": the same function (mode "cv", structured output) writes the whole CV for
the offer in the CV maker's fields, with notes (gaps, [number?] to fill in); it opens in the CV maker to check, print
or save as a version named after the offer. Same notice and daily limit. Then the same day: one button "Correct, tailor
and create my CV" (also fixes spelling, grammar, tense, dates and wording, and lists the changes); "Rewrite only" keeps
the text answer.

## Tunisian AI Teacher (live on main since 2026-11-05)
A learning track to become an AI engineer (build apps with Claude and other AI tools, run them in production, maintain
and improve them), taught only in Tunisian Derja, in Arabic letters and in 3arbizi (switch, remembered). Page #/ai,
entry card on Training; courses use the normal player (right to left in Arabic letters, code left to right).
Plan, 9 courses: 1 the job and how LLMs work, 2 prompt engineering, 3 Claude API in Python, 4 tools/MCP/agents, 5 RAG
and embeddings, 6 AI coding tools, 7 evaluation and tests, 8 production (security, monitoring, cost), 9 maintenance and
continuous improvement. Done (2026-10-31, pilot): courses 1 and 3. Done (2026-11-05, at the owner's request before the
Derja review): the other 7 courses. All 9 have 8 lessons in both scripts (about 3-4 h of reading and practice each);
Claude API details checked against the official reference. Merged into main and published on 2026-11-05 (preview
branch removed from PREVIEW_BRANCHES). Done (2026-11-05): 3 AI portfolio projects in both scripts on #/ai (documentation
assistant with RAG and citations, document-to-JSON extraction, support agent with tools in production), opened in the
normal project page. Next: owner review of the Derja of the courses and projects (CHECKLIST O18).

## Digital Marketing path ("mk", started 2026-11-09)
Target jobs: Digital Marketing Specialist, Marketing Analyst, Growth Marketer, SEO Specialist, Performance Marketing
Manager (French titles: Chargé de Marketing Digital, Chargé d’Études Marketing, Growth Marketer, Chargé de Référencement,
Traffic Manager). A data-minded marketing path: it fits the app (CV keywords, offers, tracker) and reuses the analytics courses.

| Step | What | Status |
|---|---|---|
| A | Path in seed.sql (EN + FR: titles, tools, tips, keywords, 3 learning tracks on official free material), 14 marketing skills in js/ats.js (category "Marketing"), 8 role interview questions (EN + FR), 3 portfolio projects on real public data (SEO audit, UCI bank marketing campaigns, GA4 e-commerce sample in BigQuery), path card illustration; existing SQL, Excel, statistics and BI tools courses linked | **Done 2026-11-09** (owner: re-run seed.sql, O44) |
| B | Marketing courses (EN + FR, course format, 7-10 lessons, cheat sheet, exercises incl. auto-graded ones, interview questions): 1 Digital marketing foundations (funnel, channels, KPIs), 2 SEO, 3 Paid search and paid social (Google Ads, Meta), 4 Web analytics with GA4 and Tag Manager, 5 E-mail marketing, CRM and automation, 6 Marketing analytics and experiments (attribution, A/B tests, SQL on campaign data) | **Done 2026-11-09** (6 courses, 42 lessons, 41 exercises of which 35 auto-graded, 35 interview questions) |
| C | Practice on marketing data: a fictional campaigns dataset for runnable SQL exercises (content/sql/), log-like GA4 event files for "logs"/"json" drills, take-home case "Marketing Analyst" | **Done**: dataset content/sql/marketing.sql + take-home case in marketing-analytics (2026-11-27); GA4 BigQuery-export file content/data/ga4-events.json with 3 jq exercises in the ga4 course (duplicate transaction_id, purchase without revenue, an e-mail address in page_location; EN + FR, 2026-12-19) |
| D | Expert review by a marketer (part of O11) | Owner |

## Financial Analyst path ("fa", 2026-11-17)
Target jobs: Financial Analyst, FP&A Analyst, Financial Planning Analyst, Finance Business Partner, Corporate Finance
Analyst (French titles: Analyste Financier, Analyste FP&A, Contrôleur de Gestion, Business Partner Finance, Analyste
Corporate Finance). Reuses the Excel, SQL, Power BI, Python and statistics courses.

| Step | What | Status |
|---|---|---|
| A | Path in seed.sql (EN + FR: titles, tools, tips, keywords, 3 learning tracks fa-foundations / fa-modeling / fa-fpa on free material, roadmap steps opening our courses), 14 finance skills in js/ats.js (category "Finance"), 8 role interview questions, 3 portfolio projects on public data (three-statement model + DCF from SEC filings, budget vs actual pack, peer ratios from EDGAR XBRL), path card illustration, NPV / IRR / PV / FV / PMT in the Excel checker | **Done 2026-11-17** (owner: re-run seed.sql, O48) |
| B | Four courses (EN + FR): Accounting and financial statements, Financial modelling in Excel, FP&A (budgets, forecasts, variances), Corporate finance and valuation | **Done 2026-11-17** |
| C | Practice on finance data: a fictional general ledger / budget dataset for runnable SQL exercises, a take-home case "Financial Analyst" | Take-home case done 2026-11-27 (fpa). **SQL done 2026-12-17** (branch claude/happy-hopper-xbslis): content/sql/finance.sql (Verdal SAS, Q1 2026 ledger with debit / credit lines + monthly budget, scripts/gen-finance-sql.mjs), 6 runnable exercises "SQL on the ledger" in fpa (EN + FR): unbalanced journal, duplicate invoice, monthly P&L, budget vs actual without the fan-out trap, cost centres Favourable / Unfavourable, YTD with window functions |
| D | Expert review by a finance professional (part of O11) | Owner |

## Course review against job offers (2026-11-19)
Four reviewers listed what offers ask for (France / Europe, junior → mid) before reading the courses, then compared. Verdict:
every path teaches the core of its job; the gaps are tools and topics French offers ask for, and practice on the newer paths.

| Batch | What | Status |
|---|---|---|
| 1 | Errors (marketing CAC SQL, Fable 5.2, Bloctel, ingress-nginx, PMBOK 8, UML skill), course tags, roadmap steps, certifications by level (junior first, senior labelled) | **Done 2026-11-19** (owner: O56) |
| 2 | Done 2026-11-26 (the 7 most needed, owner: "do the 7 first"): sql L11 cohorts / retention / funnels (5 runnable exercises, events table in shop.sql), requirements L9 test plan and recette + L10 functional spec (SFD), finance-foundations L9 SIG / EBE / CAF / FR-BFR, pm-planning L9 test phases, cutover and go-live, grc-iso27001 L9 ITGC and IT audit, AI track (4 languages) ai-tools-agents L9 frameworks and other providers + ai-engineer-basics L9 EU AI Act (first auto-graded exercises of the AI track). The 4 "useful" ones done 2026-11-27: po-backlog L9 working with developers (APIs, environments, technical stories), sales-prospecting L9 field and SMB sales (territory, visits, trade shows, quotes), seo L8 CMS / HTML + L9 AI search, logs-monitoring L8 batch schedulers + L9 enterprise supervision. The skipped ones done 2026-11-30: pandas L9 charts (matplotlib, seaborn), kubernetes L9 GitOps with Argo CD, ci-cd L9 GitLab CI, pm-stakeholders L9 PMO analyst, spark L8 Delta Lake / Iceberg, logs-monitoring L10 Tomcat and the JVM (new content/logs/tomcat-catalina.log) | **Done** |
| 3 | Done 2026-11-27: new courses ansible (do, as), azure-data (de), market-research (mk); take-home cases for po (po-roadmap), pm (pm-stakeholders), grc (grc-risk), fa (fpa), mk (marketing-analytics, runnable SQL on the new content/sql/marketing.sql) and sales (sales-pipeline); 12 runnable Python exercises in the AI track (check-content now runs them); a roadmap step per new course (O62). Terraform "fix this file" done 2026-11-30: an HCL reader and 7 rules in js/filecheck.js (versions, backend, secrets, sensitive, for_each, SSH open, S3 public), 4 exercises in the terraform course | **Done** |

## Second course review: Sales, GRC, PO, PM (2026-11-30, waiting for the owner's go)
Four reviewers read current offers (France then Europe) before the courses. Verdict: every path teaches the core of its
job; practice is strong (50-65 exercises a path, take-home cases). Gaps are tool work, suppliers and French specifics.

| Batch | What | Status |
|---|---|---|
| A | Errors: grc-regulations NIS2 France (Assemblée adopted the transposition 2026-11-17; check promulgation), DORA pillar 5 wording and report deadlines; pm-stakeholders new PMP exam (July 2026, People 33 / Process 41 / Business Environment 26), PRINCE2 7 "people"; pm-budget ROM range labelled a rule of thumb; po-backlog SAFe epic → feature → story, POPM next to PSPO / CSPO. ats.js: "hubspot" counted as marketing in sales offers, CISM read as CISSP, ~40 missing tools / terms (Pipedrive, Aircall, Lemlist, tenders, vendor management, COPIL, workload plan, PowerPoint, ISO 22301 / 27701 / 42001, HDS, SecNumCloud, EBIOS, Gherkin, Figma…). Seed: titles Chargé d'affaires, Technico-commercial, Account Executive; keywords and certifications (CISM, ISO 27005 Risk Manager, Lead Auditor, PMI-ACP, PM²); PRINCE2 Foundation link | **Built 2026-12-25** (branch claude/happy-hopper-y4f9mj, which contains the js/ats.js part, w3rhq4, and the course texts, n3t5g7; NIS2 updated to the law adopted on 2026-12-15). Seed done: titles, keywords, certifications, PRINCE2 link (owner: O83). Left: NIS2 again once its decrees are out (law of 2026-12-23, in the courses since 2026-12-29) |
| B | 8 lessons: sales-pipeline CRM in practice; sales-prospecting AI in prospecting; grc-risk EBIOS RM workshops; grc-regulations homologation and French requirements; po-backlog Jira for the PO; po-metrics product analytics + runnable SQL on a product-events dataset; pm-budget suppliers and contracts; pm-planning workload plan | **Started 2026-12-26** (branch claude/happy-hopper-5s3oem): po-metrics L9 product analytics done, with the dataset content/sql/product.sql, 5 runnable SQL exercises, a tracking-plan exercise and a written one. 2026-12-27 (branch claude/happy-hopper-qqzbte, which contains the first one): pm-planning L10 workload plan (3 Excel exercises, 1 choice, 1 sorting, 1 scenario, 1 steering-committee note). 2026-12-28 (branch claude/happy-hopper-5hh803, which contains both): pm-budget L9 suppliers and contracts (3 Excel exercises, 1 sorting, 1 choice, 1 scenario, 1 recommendation between two bids). 2026-12-29 (branch claude/happy-hopper-ed5il4, which contains the three): grc-risk L9 EBIOS RM, the five workshops on one case (2 Excel exercises, 1 matching, 1 sorting, 1 ordering, 1 choice, 1 scenario, 1 written). 4 lessons left: CRM in practice, AI in prospecting, homologation, Jira for the PO |
| C | Useful later: inbound / ABM, tenders, selling in English, pay plans; PSSI writing, security questionnaires, AI Act / ISO 42001, Cyber Resilience Act, SQL access review; SAFe for the PO, prototyping; hybrid project in practice (burndown), business case NPV, SAFe, AI in project work | Later |

## Tunisia (saved 2026-12-02; steps 1-6 shipped the same day by another session, main 219c2ef, CHECKLIST O64 / O65)
Left: step 7 (companies hiring in Tunisia), the owner's Jooble quota (O65), Morocco / Algeria, the "Working in France /
Europe from Tunisia" content. The plan as saved: before it, a Tunisian visitor could not search Tunisia: it is not in the Offers country menu (offers.js COUNTRIES, 11 countries),
Adzuna, Careerjet and France Travail do not cover it, Himalayas' location filter does not know it, places.js has no
Tunisian cities and salary.js does not read dinars. Plan:
1. Offers: add "tn" to the country menu; search with the French titles as for France (frenchMarket()).
2. Sources: Jooble (Tunisia site: add "Tunisia" to COUNTRY_NAMES in job-search), JSearch with country tn (coverage to
   test), remote boards (Himalayas, Remotive, Jobicy, Remote OK) kept when open to Tunisia / Africa / MENA / EMEA /
   worldwide.
3. boards.js: "open the same search on…" Tanitjobs, Keejob, Emploi.nat (ANETI), Farojob, Bayt, LinkedIn Tunisia (no
   public API known; no scraping); CI link check.
4. places.js: Tunis, Ariana, Ben Arous, La Marsa, Sfax, Sousse, Monastir, Nabeul, Bizerte, Gabès, Kairouan…
5. salary.js: DT / TND / dinars, usually monthly → yearly.
6. Internship words for tn: "PFE" (final-year project internship); check the SIVP contract for first jobs.
7. companies.js: companies hiring in Tunisia whose career-page APIs are public (checked from CI before listing).
Owner: ask Jooble for a production quota (500 calls for the key's life today; check whether the key is tied to one
country site); optionally ask Tanitjobs / Keejob for an XML job feed (partnership); decide on Morocco and Algeria
(Rekrute, Emploitic). Later content: "Working in France / Europe from Tunisia" (work permits, passeport talent, diploma
recognition, work-study), official sources only. New source = terms + CORS, CREDITS, privacy policy (FR + EN).

## Mock interview (owner request 2026-12-02: "like Yoodli", "why can't it be a live video interview?")
A video-call style interview room (#/mock), built in two steps. Claude reads text (no audio in, no live voice), so the
"live" interview is: speech → text on the device → Claude → the device's own voice.
| Step | What | Status |
|---|---|---|
| 1 | Room with an illustrated interviewer who speaks (local voices), voice answers transcribed on the device (Whisper base, self-hosted, ~100 MB once; pieces transcribed at pauses so the wait at the end is short) or typed, optional camera tile, AI follow-up questions and questions adapted to a job offer (signed in, 3 a day), report: 1-5 scores (structure, relevance, evidence, clarity), feedback, a stronger version of each answer, delivery measures (pace, filler words, hedging, I/we, numbers, length); practice mode without AI for guests | Built 2026-12-02 (CHECKLIST O66) |
| 2 | Body language from the camera on the device (eye contact, posture, smiles: MediaPipe face landmarks, nothing uploaded), replay of the answers with the transcript, progress across interviews | Later, after the owner tries step 1 |
Improvements (owner's picks 2026-12-03, from the list "what can we enhance in the AI mock interview"):
| # | Improvement | Status |
|---|---|---|
| 1 | "🎙️ Practise" on an interview in the tracker / Interview prep: the mock interview opens on that job, offer prefilled | Built 2026-12-03 |
| 2 | "Do you have any questions for us?" at the end: AI answers in role, the report rates the questions | Built 2026-12-03 |
| 3 | Salary expectations question judged against the market range (pulse.js / Adzuna statistics) | Next |
| 4 | Interview type (HR screening, technical, hiring manager) and interviewer style (friendly, challenging) | Built 2026-12-03 |
| 5 | Faster turn-taking: an instant "mm-hmm" while the AI prepares its follow-up | Built 2026-12-03 |
| 6 | Questions about the learner's CV ("Ask me about my CV", opt-in each interview: the third case where CV text leaves the browser, owner's decision 2026-12-03) | Built 2026-12-03 |
| 7 | "↻ Try this question again" from the report, before / after scores | Built 2026-12-03 |
| 8 | STAR breakdown of each answer (missing part highlighted) | Built 2026-12-03 |
| 9 | Progress across interviews, recurring weak points, links from weak technical answers to their course | Built 2026-12-03 |
| 10 | Honest filler counts. Tested 2026-12-03 with synthetic speech (Piper): Whisper base already keeps clear "um / uh / euh"; the prompt trick changed nothing in English and lost one "euh" in French, so not shipped. Instead: "Long pauses mid-answer" measured from the audio | Built 2026-12-03 |
| 11 | Answer timer ("wrap up" at 2 minutes) and a 60-second "Tell me about yourself" pitch drill | Built 2026-12-03 |
| 12 | Step 2: body language from the camera on the device (MediaPipe), replay of a local recording by question | Built 2026-12-03 |
| + | "Your review" on every report (what went well, points to work on, weak spots) and the AI review of a practice interview (owner: "a review that tells what was good, the points to work on and the weak spots") | Built 2026-12-03 |
Still to do (proposed 2026-12-03, in the order recommended):
| # | Improvement | Effort |
|---|---|---|
| 13 | Debrief a real interview: from a tracker card after the interview date, note the questions asked; AI comments; "Practise these questions" opens a mock interview with exactly them | Medium |
| 14 | Technical round with a live exercise: in a technical interview, one question becomes a short SQL / Python / Excel task in the course runners (already in the site), scored with the answer | Medium |
| 3 | Salary expectations question judged against the market range (pulse.js / Adzuna statistics, offer coach) | Small |
| 15 | Weak answers come back in "Review today" (spaced repetition with the feedback and the stronger answer) | **Built 2026-12-06** (branch claude/happy-hopper-p83236: answers at 3/5 or below, srs.js "hk.srs.mock", #/review/mock; a good retry retires the card) |
| 16 | Interview language independent of the interface (an English interview with a French interface, for international jobs) | Small |
| 17 | Panel interview: Sarah (HR) and Mehdi (team lead) take turns | Medium |
| 18 | Voice delivery from the audio: monotone (pitch variation), volume too low | Medium |
| 19 | Prompt caching on the AI turns (the system prompt and transcript repeat every turn): lower cost per interview | **Built 2026-12-07** (branch claude/happy-hopper-ji85t7: explain-mistake "turn", "qa" and "retry" send the system prompt, role, offer and questions as a cached prefix, read at 0.05× the input price on Sonnet 5.5; admin cost estimate uses Sonnet 5.5's $0.10 cache reads) |
| 20 | HelloKhedma's own interviewer voice (plan below) | Large, owner's choice |
Interviewer voice: the browser's natural voice when it has one (owner's choice 2026-12-03, after "the voice is very robotic"
with the old installed Windows voices), installed voices when the option is off or the online voice fails.
Later, HelloKhedma's own voice (owner question 2026-12-03), suggested path:
1. The voice: a voice actor (or the owner) records about 30 min to 2 h of clean speech, with a signed consent and a
   contract for this use; French and English (a Derja voice would set the Tunisian AI track apart; test it first).
2. A cloud voice service that clones a voice with consent (ElevenLabs professional voice cloning; Azure custom neural
   voice needs Microsoft's approval). Compare quality in French and prices at that time.
3. Fixed lines generated once as audio files served by the site (greetings, acknowledgements, every question of
   content/interview/ in EN + FR): no cost per interview, cached offline. Only the AI follow-ups are voiced live, through
   a new `tts` Supabase function (key in Supabase secrets, daily limit, cache by text hash), signed-in users.
4. Say it is a synthetic voice (EU AI Act transparency), add the provider to the privacy policy (FR + EN).
Fully on-device alternative: train an open voice (Piper) on the same recordings, run in the browser like Whisper:
private and free per use, but less natural.
Known limits: Whisper drops hesitations ("euh", "um"), so filler counts are a minimum (said in the report); browser voices
vary by device (no voice installed = captions only); the first voice interview downloads ~100 MB (Wi-Fi advised).

Live video interviewer, Anna (beta, owner's choice 2026-12-04): a third interviewer for signed-in users, a real-time spoken
call with a Simli avatar driven by Google's Gemini Live (js/livecall.js). Unlike option B below, it runs on paid / free
third-party APIs and the learner's voice leaves the device (consent each time). Next: a still picture of her face, the
transcript into the usual report (scores, history, progress), a paid Gemini key before opening it to everyone.

Photo-real interviewer (owner's choice 2026-12-03, "option B", after the 3D avatars TalkingHead / Rocketbox were shown):
a real-looking face animated by open models, in a separate project (repository `hellokhedma-avatars`, created by the
owner; GPU work on Google Colab or a rented GPU, run by the owner from notebooks Claude writes).
Licences checked 2026-12-03 (to re-check on each model's own page before shipping; not legal advice):
| Part | Model | Licence | Use |
|---|---|---|---|
| Face picture | FLUX.1 [schnell] | Apache-2.0 (commercial use) | Generate candidates, the owner picks Sarah and Mehdi; or a real person with signed consent |
| Natural idle / listening video | Wan 2.2 image-to-video (5B: 8-24 GB GPU) | Apache-2.0 | 5-10 s loops from the picture |
| Lips from audio | MuseTalk 1.5 | Code MIT; weights "any purpose incl. commercial" (card) vs OpenRAIL-M (metadata, also commercial with use limits) | Lip-sync each spoken line onto the loop |
| Head motion (alternative) | LivePortrait, Ditto | Code MIT / Apache-2.0, but their default face detector (InsightFace) is non-commercial | Only with the detector swapped for MediaPipe |
| Voice | Kokoro-82M | Apache-2.0 (espeak-ng phonemizer GPLv3) | English good; French one voice, weaker: test, else another voice for French |
Plan: 1. faces (the owner picks); 2. idle and listening loops; 3. every fixed line (greeting, transitions, the common
questions, acknowledgements, closing; EN + FR) rendered once as short clips, hosted outside the Pages site if large;
4. in #/mock a "realistic interviewer (beta)" plays the clips, "AI-generated interviewer" label (EU AI Act
transparency), the drawing as fallback; lines that cannot be pre-rendered (AI follow-ups, path questions) play the
speaking loop with the same voice (Kokoro in the browser, kokoro-js, a ~90-325 MB first download) or captions;
5. later, only if worth it: live lip-sync on a GPU server (paid per hour, even with no visitors).

## Phase 6: grow

- App stores (owner request 2026-12-27): Google Play and Microsoft Store packages, then an iPhone app. Plan: APPS.md.
| # | Item | Why | Effort |
|---|---|---|---|
| 6.1 | More paths (DevOps, Product Owner, Cybersecurity, QA, Cloud…) | More audience | M each |
| 6.2 | Admin page to edit paths, tracks and courses without SQL | Content updates without a developer | L |
| 6.3 | Premium plan (AI features, alerts) | Pays for APIs | L |
| 6.4 | Mentors / referrals / community | Network effects | L |
| 6.5 | **Pro version only (once HelloKhedma is a company, CHECKLIST O21):** opt-in "Visible to recruiters" profile. The candidate chooses what recruiters see (a CV version, skills, path, availability), can pause or delete it at any time, and is contacted through HelloKhedma first. Needs: terms of use for candidates and recruiters, explicit consent separate from CV sync, recruiter accounts and verification, a data processing agreement, possibly a DPIA (large-scale profiling), and a business model (recruiters pay). Never built on the CVs saved for sync or on the anonymous statistics without asking each user again | Business model; candidates found by recruiters | XL |

## Engineering hygiene (ongoing)
- Done (2026-10-30): smoke tests (Playwright, 15 tests, ~30 s) in the deploy workflow; a failure stops the deploy.
  They cover start-up, every page, the guest tracker, CV + letters, offer checks, a course, FR/EN and phone width.
  Not covered: signed-in flows (would need a test account in Supabase), the job search itself (paid quotas),
  the Edge Functions.
- Done (2026-10-29): js/app.js split into one module per page (state, router, home, offers, training, cvpage,
  applications, account); app.js keeps start-up, path selection and sign-in (~200 lines).
- Done (2026-12-21, branch claude/happy-hopper-hd48a7): followed companies, saved searches and hidden / seen offers synced
  to the account through learning_sync (learnsync.js, no new migration), like lesson progress, interview ratings, STAR
  stories and goals before them; "last checked" per company stays per device. CV versions stay local by design.
- Done (2026-11-06): fonts and supabase-js self-hosted (no Google Fonts, no esm.sh); a page load reaches only Supabase.
- Database backups (Supabase Pro) once real users rely on it.
- Watch API quotas (JSearch free plan, Adzuna) and the rate limits in the Supabase dashboard.
- Done (2026-12-13): supabase/setup-all.sql regenerated with every migration (the two December ones, mock interview and
  live interview usage, were missing). Regenerate it after each new migration.

## Decisions log (so they are not reopened by accident)

- 2026-11-23: Search engines get static pages generated at deploy time (scripts/gen-pages.mjs) rather than a
  rewrite of the app's hash routes: one page per course and career path in EN + FR, content from the same JSON and seed,
  buttons into the app with ?lang= and ?path=. Lesson texts stay in the app; the pages show titles, key points and Q&A.
- 2026-11-19: Paths for job seekers outside tech stay in the same app (owner: "more inclusive", "job hunters from other
  fields"): a new field is a new career path (seed, skills in js/ats.js, interview questions, 3 projects), its roadmap
  pointing first to the existing HelloKhedma courses and to free outside training and certifications; new full courses
  only for the most-used paths. First: Product Owner ("po") and Project Manager ("pm").
- 2026-11-19: GRC Analyst path ("grc", owner: "governance risk and conformity"): IT and cyber GRC (ISO 27001, NIST CSF,
  GDPR, NIS2, DORA, audits), not financial compliance (AML / KYC). Roadmap on existing courses + outside resources and
  certifications; own GRC courses (foundations, risk management, ISO 27001, GDPR) are the next step if the path is used.
- 2026-11-19: own courses for the Product Owner, Project Manager and GRC paths (owner: "do all three"), EN + FR, 8 lessons
  each: po-discovery, po-backlog, po-metrics, po-roadmap; pm-planning, pm-budget (earned value), pm-risks, pm-stakeholders;
  grc-basics, grc-risk, grc-iso27001, grc-regulations (GDPR, NIS2, DORA). Each gets a "HelloKhedma course" step on its
  path's roadmap (seed; supabase/seed-po-pm-grc-courses.sql for a phone paste).
- 2026-11-19: Sales path ("sales", owner: "add a sales path"): B2B sales (SDR / business developer, account executive, key
  account manager), not retail. Roadmap on existing courses (marketing foundations, CRM, Excel) + HubSpot Academy, Trailhead,
  a negotiation course and practice. Same day (owner: "write the sales courses"): four courses EN + FR, Prospecting and
  outbound sales, Discovery qualification and demos, Negotiation and closing, Pipeline forecast and key accounts; the
  roadmap steps open them first (seed course_id rows).

- 2026-11-12: Owner approved anonymous feature counters for every visitor, guests included (feature_daily: day +
  feature + count, no account, no IP, no identifier; once per feature per day per browser). They are audience
  measurement like the job-search counter, so they run without the "hk.insights" consent; anything richer (skills,
  course ids, free text) stays behind that consent. Signed-in accounts also get profiles.last_seen_at for "Active accounts".

- 2026-11-09: Lessons are read step by step by default (owner feedback: "the courses looked dull, I couldn't keep
  attention"): one paragraph at a time, then the example, key points and a quick check, with coloured code and a
  celebration at the end; the owner confirmed step by step as the default. "Show the whole lesson" stays one click
  away and is remembered. Built from the existing
  course JSON (no content rewrite); the quick check is generated from the cheat sheet, so a lesson whose items match no
  cheat sheet entry simply has none.

- 2026-11-09: Logo = lowercase h + dot (picked among 4 minimal options after a legibility check at 16 px; HK ligature,
  speech bubble and door rejected). Site palette only: charcoal / ivory, dot in the path colour in the top bar.
- 2026-10-29: Courses and interview content are static JSON in content/ (deployed with the site), not database rows.
- 2026-10-29: The CV text never leaves the browser (localStorage only), even for signed-in users.
- 2026-11-06: Owner chose to add two opt-in options, both off by default: "Save my CVs to my account" (cv_sync, own RLS
  row, merge between devices, deleted when turned off) and "Help improve HelloKhedma" (anonymous statistics: skill
  names, course ids, path; no CV/offer text, no account id, no IP; day only; kept 2 years). Without opt-in, the
  2026-10-29 rule still holds. Reusing these data for any other purpose needs a new, explicit consent.
- 2026-10-29: France Travail "Offres d'emploi" API is supported in code but unused: the owner's francetravail.io
  account does not offer it. La Bonne Boite and Marché du travail are available on that account (see 3.5, 3.6).
- 2026-10-29: Owner declined a bookmarklet ("Analyze with HelloKhedma" from any job page). Do not propose it again.
- 2026-10-29: Remote boards: Himalayas blocks browser calls (no CORS) and Arbeitnow has no search; not used.
  Remotive's free feed is ~a dozen jobs; Jobicy by category is the useful one.
- 2026-10-29: Adzuna returns only ~500 characters per offer, so many Adzuna offers show "Fit: n/a" and few tags;
  JSearch and career pages give full descriptions.
- 2026-10-29: Interface translation: English is the source language and the key (js/i18n-fr.js maps English → French,
  missing keys fall back to English); no i18n library, no build step. Switching language reloads the page. The choice
  is kept in this browser only ("hk.lang"), not in the profile, to avoid a migration. CSV columns and .ics files stay English.
- 2026-10-29: Salary (3.1): read from the provider's field (France Travail, Adzuna, JSearch, Jobicy, Remotive) or from
  the description, in the browser (js/salary.js). Company figures, bonuses and benefits are ignored. Yearly amount =
  12 months, 218 days, 1,607 hours (French references). The "≥ N k€" filter compares euros only (no currency
  conversion); Adzuna estimates are marked "≈". Rights tip based on EU directive 2023/970 (France: expected 2027).
- 2026-10-29: CV tailoring (5.2): owner chose a copy-paste prompt first (the CV never leaves the browser through
  HelloKhedma). In-app AI comes later, for signed-in users only, with a per-account daily limit and an explicit notice
  each time before the CV and offer are sent to Claude.
- 2026-10-29: In-app AI rewrite (5.2): Claude Opus 5.5 (the recommended default; CV_TAILOR_MODEL can switch to
  claude-sonnet-5-5 at about half the cost), effort medium, server-side refusal fallback on. Plain-text answer in four
  sections rather than structured output. Daily limit counted before the call (failed calls count) to bound costs.
  Privacy policy (FR + EN) lists Anthropic as a processor; the CV leaves the browser only on that confirmed click.
- 2026-10-30: Review of jobicy.com added 2.8, 3.8–3.9, 4.4b, 4.7, 5.5 and widened 3.1 and 5.1. Not copied: talent
  profiles, company directory, cost-of-living guides, employer job posting and ads (outside a path coach that puts
  privacy first); browser autofill extension (too large for now).
- 2026-10-30: LinkedIn (3.10): no API connection. "Sign In with LinkedIn" (OpenID) only gives name, email and photo;
  positions and skills need LinkedIn partner programs, closed to small apps; scraping breaks LinkedIn's terms. Use the
  user's own "Save to PDF" or data export, read in the browser.
- 2026-11-08: Owner chose to make AI Engineer a 6th career path (id "ai") whose courses are the AI engineer track, and
  to offer the track in English and French as well as Derja: English or French follow the interface language by
  default, with a switch to Derja in Arabic letters or 3arbizi. The Derja (Arabic letters) files stay the reference.
- 2026-12-02: Mock interview: speech-to-text runs on the device (Whisper, served by HelloKhedma) rather than a cloud
  speech API, so the learner's voice never leaves the browser and no new processor is needed; only the answers' text
  goes to Claude, for signed-in users who chose the AI interviewer. Interviewer voices: the device's own (local voices
  only). Body language analysis is step 2, on the device too.
- 2026-12-03: Mock interview voice: the browser's natural voices (Edge "Online (Natural)", Chrome's Google voices), on by
  default with a "Natural voice" switch and a note on the set-up page (the browser sends the interviewer's lines, never
  the learner's voice, to Microsoft or Google), privacy policy updated; installed voices otherwise. Owner's choice over a
  cloud voice through HelloKhedma (account and key, cost) and an on-device neural voice (another ~100 MB, French uncertain).
- 2026-12-03: CV text may leave the browser in a third opt-in case: "Ask me about my CV" in the mock interview (owner's
  choice of improvement 6), signed-in users with the AI interviewer, a tick-box whose label is the notice, never
  remembered; sent with the interview's start only, to adapt up to two questions; the function stores nothing.
- 2026-12-03: CV maker review (owner's real 3-page CV test): an AI-rewritten CV keeps the CV's own language in both
  modes ("Correct, tailor and create my CV" used to write it in the offer's language), past tense for jobs that have
  ended, a 2-page budget used in full (4-6 bullets on the two latest jobs), and lists what it left out for a one-click
  Restore. The function checks the answer against the CV without AI and asks Claude once more, in the same request and
  without counting it again, when a number, date, employer, school or certification is not in the CV.
- 2026-12-04: Nadhem gets a live conversation too (owner: "Simli is not free"): Gemini Live's voice drives his existing
  3D face in the browser, no Simli, so the only cost is Gemini (free key for now); LIVE_3D_DAILY_LIMIT (default 3).
- 2026-12-04: Anna, a live video interviewer (Simli + Gemini Live), is added as a beta for signed-in users next to Sarah
  and Nadhem, with a daily limit (LIVE_DAILY_LIMIT, default 2), an "AI-generated interviewer" label and a consent box each
  time saying the voice goes to Google and Simli; the Gemini free key for now (owner's choice), a paid key and a terms
  check before opening it to everyone (CHECKLIST O71). Option B stays on the roadmap.
- 2026-12-03: Mock interview body language and replay stay on the device: the face tracker (MediaPipe, ~19 MB) is served
  by HelloKhedma and only percentages are kept; the recording (opt-in) is kept in IndexedDB, never uploaded.
- 2026-12-27: Design: the owner looked at a Mediterranean restyle (sea blue, yellow, arched doors) and refused it: the
  current colour palette stays. The apps for the stores use it as it is.
- 2026-12-29: The daily robot's 15 non-training branches, Claude's sorting (each still needs the owner's go). Next: yb7r96
  (daily e-mails on time), 6nmuqz (reposted offers), 61d893 (nice-to-have skills), hd48a7 (offers sync), e4v6w4 (LinkedIn
  import), yrb60x (certifications). Fix first: mqhzql (sign-up errors, a test fails; repaired
  2026-12-30 on ioog4k, which replaces it). Later, together (same files):
  4n5ygz, dgskdn, dh63cg, aat4od (mock interview). Not now: zfygb5 (voice tone), q78sq9 (cover letters). Drop: we10r0
  (its Careerjet pause is on main) and ji85t7 (an old note).
- 2027-01-02: The "Next" branches above and the sign-up fix (ioog4k) are combined and tested on claude/happy-hopper-iijueh: merge
  that one instead of the seven (still needs the owner's go). Waiting on their own: e41eri (interview rounds), awbj1n
  (professional summary), then the mock interview group.
