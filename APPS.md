# HelloKhedma in the app stores

Started 2026-12-27 (owner's go for Google Play and the Microsoft Store; the Apple part below is a plan, not started).
One rule for every store: hellokhedma.io stays the only code base.

**Before any store page: choose the design.** Four directions are waiting for the owner's choice. Icons, screenshots and
the Apple app's screens all depend on it; doing them twice costs more than waiting for it.

| Store | How | Cost | State |
|---|---|---|---|
| Google Play | The site full screen in an Android app (Trusted Web Activity) | $25 once (to confirm) | Builds; waits for the account |
| Microsoft Store | PWABuilder package of the same site | Free for a person (to confirm) | Site ready; waits for the account |
| Samsung Galaxy Store | The same Android .apk | To confirm | After Google Play |
| Apple App Store | A real iOS app: the site's pages inside, plus native features | 99 USD a year | Plan below |

"To confirm": read on other sites, not on the store's own page.

## 1. Google Play (owner steps)

1. **Account**: play.google.com/console. A new *personal* account has to run a closed test (reported: 12 testers for 14
   days in a row) before going public: start listing 15 people with an Android phone. An organisation account avoids it
   but needs a registered business (D-U-N-S number).
2. **Upload key**, once, in Google Cloud Shell (shell.cloud.google.com, works in a phone's browser): sign in with
   `gh auth login`, download scripts/android-key.sh, run it. It writes both GitHub secrets by itself. Never send the key
   or its password to anyone, Claude included.
3. **Build**: GitHub → Actions → "Build Android app" → Run workflow (on main). Download "hellokhedma-android".
4. **Create the app** in the Play Console, keep "Play App Signing" on, upload the .aab to *Internal testing*.
5. **Remove the address bar**: Play Console → App integrity → App signing → copy the SHA-256 fingerprint → GitHub →
   Settings → Actions → Variables → `ANDROID_CERT_SHA256`, then re-run "Deploy to GitHub Pages" on main.
6. Store page, "Data safety", closed test, then production.

The package name `io.hellokhedma.app` is final after the first upload.

## 2. Microsoft Store (owner steps)

1. Partner Center account, reserve the name HelloKhedma.
2. pwabuilder.com → hellokhedma.io → Package for Stores → Windows, with the three identifiers Partner Center shows.
3. Upload the package, store page, submit.

## 3. Apple App Store: the project

### Why the site cannot simply be wrapped
Apple's guidelines (page updated 2026-10-16) ask for an app that goes "beyond a repackaged website" (4.2). Developers
report refusals even with one or two small native features added. So the iOS version has to do things the site cannot.

### What the iPhone app would add
| Feature | Why it is worth it | Needs |
|---|---|---|
| **Share to HelloKhedma** from LinkedIn, Indeed, Safari | Saves an offer in the tracker in two taps: the most useful gain | iOS share extension |
| **Notifications**: interview tomorrow, prep steps left, follow-up due | Reminders are e-mail only today | Local notifications: no server, work signed out |
| **New offers** notification from an alert | Same alerts as the e-mail | Apple push key, a device-token table (RLS), a change in search-alerts |
| **Home Screen widget**: countdown to the next interview, prep n/8, streak | Seen every day without opening the app | A small Swift widget |
| **Offline**: courses, flashcards, tracker, cheat sheet | Learning in the metro | Pages and courses inside the app |
| **Add the interview to the calendar** | One tap instead of an .ics file | Calendar permission |

First version: the share extension, local notifications, the widget and offline. Push for new offers comes second.

### How it would be built
Capacitor 9 (iOS 16 or later), in `apps/ios/`. The built site is copied **into** the app at build time instead of being
loaded from hellokhedma.io: that gives offline use and avoids an app that is only a remote page. Consequence: a site
change reaches iPhones with the next app version, not at once. Accounts, offers and AI keep using Supabase, live.

### What the code audit found (must change for iOS)
| Today | Problem inside an iOS app | Change |
|---|---|---|
| Sign-up, magic link and reset e-mails return to `location.origin` (js/auth.js) | The app's address is not a web address: the e-mail link would lead nowhere | Always return to hellokhedma.io, opened in the app by universal links |
| Guest data and the session are in localStorage | iOS may clear a web view's storage when space is short: a guest could lose their tracker | Mirror the important keys in native storage |
| Speech-to-text downloads ~100 MB (Whisper) | Too heavy to ship, slow on older iPhones | Apple's own speech recognition, **on-device only** so the privacy promise holds; typed answers where the language is not available on the device |
| CV PDF, .csv, .ics, .txt downloads and `window.print()` | Do nothing in a web view | Native share sheet ("Save to Files", print) |
| Service worker (sw.js) | Does not run at the app's address | Not needed: files are inside; skip its registration |
| Python and SQL exercises (Pyodide, sql.js) | Apple forbids downloading code that changes an app (2.5.2), with an exception for teaching apps when the learner sees and edits the code | Ship the engines inside the app; explain it in the review notes |
| Nadhem / Amal in 3D, Gemini and Simli calls, camera | Expected to work, not proven | First thing to test on a real iPhone |

### Apple's rules against what exists
- **Account deletion in the app** (5.1.1): done (Account page).
- **Permission before personal data is shared** (5.1.2): done; each AI feature shows a notice first. Read them again
  with the final wording of the rule.
- **AI answers** (1.2 names AI content apps): "Report a problem" exists on courses and projects; add it under AI answers.
- **Sign in with Apple** (4.8): not required, there is no Google or LinkedIn sign-in.
- **Payments**: none, the app is free. Selling anything digital later means Apple's in-app purchase.
- **Notifications** must stay optional and carry no private detail (4.5.4): a company name on a locked screen is a choice
  the user makes.
- **Privacy labels, age rating, EU trader status**: forms in App Store Connect; Claude drafts them from the privacy policy.
- Built with Xcode 26 or later, required since 2026-04-28.

### Stages
| | What | Ends when |
|---|---|---|
| A | **Proof on the owner's iPhone**: the app opens; sign-in, microphone, camera, Nadhem in 3D, a live call and Python are tried | We know nothing essential is blocked. If something is, the plan changes here, cheaply |
| B | The audit table above | Everything the site does works in the app, as a guest and signed in |
| C | Share extension, notifications, widget, offline | The app does what the site cannot |
| D | TestFlight with 10 to 20 people, FR and EN | No crash, feedback handled |
| E | Store page, privacy labels, review notes with a demo account | Accepted. Plan for one refusal and an answer |
| F | Push notifications for new offers | |

**No Mac is needed**: GitHub's macOS machines build and send the app to TestFlight. Stage A does need the paid Apple
account, because an iPhone only installs signed apps.

### Owner decisions and steps
1. The design direction.
2. Apple Developer Program (developer.apple.com/programs): as a person, the store is expected to show your legal name as
   the seller; as a company, the company's name, with a D-U-N-S number. Moving later is possible but slow.
3. After enrolling: an App Store Connect API key, put directly in GitHub's secrets (steps given then).

### Risks, in order
1. Refusal under 4.2: answered by stage C; do not submit before it.
2. Live calls or 3D misbehaving in the web view: stage A tells.
3. Two release rhythms (site at once, app after review): keep the app's own code small.
4. AI cost: more users, same daily limits per account; watch the admin page.
