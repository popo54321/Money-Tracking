# Money Tracking: handover for a new chat

Read this first. It is everything a new session needs to fix bugs or add features without asking the owner to explain again.

## The owner's standing instructions

- **Handle every pull request yourself, without asking:** commit, push, open the PR, squash-merge it, then watch until the new version is live (see "Releasing"). Then reply with the PR link and these two share links:
  - iPhone: https://popo54321.github.io/Money-Tracking/ (Safari → Share → Add to Home Screen)
  - Android: https://github.com/popo54321/Money-Tracking/releases/latest (download the .apk and allow it to install)
- **Big features:** propose the design first and wait for a yes. Bug fixes and small changes go straight ahead.
- **Writing style for replies:**
  - British English, direct and factual, conversational, no praise or filler.
  - Plain words. If a technical term is unavoidable, explain it in a one-line glossary at the end, not mid-sentence.
  - Metric units.
- **The owner's names:** Popo (the owner) and Qiqi (Popo’s fiancée) are the two people in the app.

## Never

- Commit the Android signing key. It lives only in the GitHub secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`.
- Put real amounts from the owner's finance workbook into code, tests or commits. Use made-up numbers.
- Paste or ask for the owner's email or the Cloudflare secrets (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`). They are already set in GitHub.
- Put AI model names in commits, PRs or code.
- Skip or weaken a test to get green.

## What the app is

- **What it does:** a personal money app for daily logging, offline first, in Thai baht with other currencies too. Summary adds up any month, year or dates, and Household money adds up the whole family. (Month close and its Excel file went in 1.39.0: the owner no longer copies numbers into a workbook.)
- **Android:** a Capacitor app (a web app wrapped as a real Android app). The APK comes from GitHub Releases.
- **iPhone:** the same web app on GitHub Pages, added to the home screen.
- **Data:** kept on the phone (IndexedDB through Dexie). Optional family sync goes through a small Cloudflare service.
- **Stack:** React 19, TypeScript, Vite, Dexie, Capacitor 8, Vitest, Prettier. Playwright with Chromium is used for browser checks.

## Folder map

| Path | What is there |
| --- | --- |
| `src/domain/` | All the maths, no UI, with tests (`*.test.ts`): balances, repeating entries, credit cards, limits, payday, splits, debts and interest, budget, goals, wealth and investments, owned-together investments (`coown.ts`), FX |
| `src/db/` | Dexie schema (`db.ts`, with versioned upgrades), saving helpers (`repo.ts`), starting categories and accounts (`seed.ts`) |
| `src/screens/` | One file per screen. Main ones: `Home`, `Accounts`, `AccountDetail`, `AccountEdit`, `Entry` (add or edit income/spending/transfer), `Summary`, `Wealth` (investments, BTC, gold), `Family` (sharing), `Settings` |
| `src/components/` | Shared pieces: `ui.tsx` (Sheet, Field, AmountField with calculator keypad, Seg, ToggleRow…), `Tour.tsx` (guided tours), `UnitsCost.tsx` (units, cost per unit, "＋ Add a buy") |
| `src/ui/layout.ts`, `src/components/Panes.tsx`, `src/styles/newlayout.css` | How pages are arranged since 1.36.0: tabs on a phone, a sidebar and two columns on a computer, and the softer look. See "Pages and tabs" below |
| `src/services/` | `sync.ts` (family sync), `autoUpdate.ts` and `updater.ts` (updates), `backup.ts`, `export.ts`, `prices.ts` (FX and BTC price), `periodEnd.ts` (balances and charts in Summary), `demo.ts` (example-money tour) |
| `src/state/` | `app.tsx` (app context: `useApp`, `useData`), `me.ts` (which phone am I, `canChangeAmounts`) |
| `src/changelog.ts` | "What's new" list, newest first. **Every release adds an entry.** |
| `src/sw-template.js` | iPhone offline service worker (filled in at build time by `vite.config.ts`) |
| `sync/` | Cloudflare Worker + D1 database for family sync (`src/index.ts`, `migrations/`). Deployed by `.github/workflows/sync.yml` when `sync/**` changes. Live at `https://money-tracking-sync.r-artikhun.workers.dev`, health check `/health` reports the version (now 4). |
| `android/` | Capacitor Android project |
| `public/retire/` | The built-in "Will my money be enough?" calculator, English only. **Never edit it here:** change it in `popo54321/will-my-money-be-enough`, then run `python3 scripts/sync_retire.py <that checkout>` |
| `proto/` | The try-out with made-up money (never part of the released app) and the checks that compare the arrangement before 1.36.0 with the one now. Start at `proto/HANDOVER.md` |
| `.github/workflows/` | `android.yml` (APK + release), `pages.yml` (iPhone web app), `sync.yml` (Cloudflare) |

## Commands

```bash
npm ci
npm run dev       # http://localhost:5173
npm run check     # type check + formatting check + all tests (must pass before every push)
npm run format    # fix formatting (Prettier)
npm run check:layout  # opens every page in Chromium: nothing may overlap, touch, be cut off or leave the screen
npm run build     # dist/
```

## Releasing (every change the owner will see)

1. Add an entry at the **top** of `CHANGELOG` in `src/changelog.ts`: version, date, title, plain-English notes. A test checks that the newest entry's version equals `package.json`'s.
2. Raise `version` in `package.json` (patch for fixes, minor for features).
3. Run `npm run check` and `npm run build`. For screen changes, run `npm run check:layout` too (about a minute; it must find 0 faults, and `POPUPS=1` adds the pop-ups), then try it in Chromium with Playwright at phone size (393 × 851) and look for page errors.
4. Commit on the session's branch.
5. Before pushing, merge `origin/main` in.
   - Earlier PRs were squash-merged, so conflicts in files you also changed are normal. Keep your branch's version (`git checkout --ours <file>`).
   - **Then grep for leftover `<<<<<<<` / `>>>>>>>` markers and run `npm run check` again before committing.**
6. Push, then open and merge the PR with `gh api` (GraphQL `gh pr` commands are refused in these sessions):

   ```bash
   gh api repos/popo54321/Money-Tracking/pulls -f title="1.x.y: …" -f head=<branch> -f base=main -F body=@pr.md --jq .number
   gh api -X PUT repos/popo54321/Money-Tracking/pulls/<N>/merge -f merge_method=squash -f commit_title="1.x.y: … (#<N>)" --jq '.merged,.sha'
   ```

   End the PR body with the attribution lines the session asks for.

7. Watch until both are live (about 1–3 minutes after merging):
   - `https://popo54321.github.io/Money-Tracking/version.json` shows the new version.
   - Release `v1.x.y` has the APK: `gh api repos/popo54321/Money-Tracking/releases/tags/v1.x.y --jq '.assets[].name'`.
8. Reply with the PR link and the two share links.

## How updates reach the phones

- **iPhone:** the service worker checks each time the app is opened. It downloads the new files in the background and switches at a quiet moment.
- **Android:** the app fetches `version.json` from the Pages site (at most every 30 minutes, or straight away from Settings → Updates). It downloads the new files into `web/<build>/` and switches without reinstalling.
  - A new APK is only needed when `android/` or a Capacitor plugin changes.
  - In that case raise `config.minNativeVersion` in `package.json`, so older APKs are told to install the new one.
- **Speed (since 1.30.4):** every file has a fingerprint in `version.json` / `sw.js`. Files that haven't changed are copied from the phone's current copy; only changed files are downloaded, six at a time.

## Things worth knowing before changing code

- **Money and balances:**
  - Amounts are positive. `kind` (`income` / `expense` / `transfer` / `adjust`) decides the direction.
  - "Money back" is a spending entry with a negative amount.
  - Each entry stores the exchange rate used, so past months don't shift.
- **Account edit page:** its Save must keep fields that other cards on the same page save straight away: opening balance, `capital`, `shared`, `coOwn`… Bugs here happened twice (1.29.4, 1.30.1).
- **Family sharing (`services/sync.ts`):**
  - Shared accounts push your own entries and pull others' entries.
  - Entries from other phones carry `remoteAuthor` and are left out of summaries and limits.
  - Pushes go in batches of 10, because D1 allows about 50 queries per request.
  - **Household money** (`domain/household.ts`, `services/household.ts`, `screens/Household.tsx`) adds up everyone's income and spending. It keeps a copy of the other phones' entries in a separate `money-tracking-household` database, fetched from the same family backups as Family view, never in this phone's own backups, and cleared on leaving. Each category is guessed into one of 11 shared types; choices made by hand are in `kv` under `householdTypes`, travel in the family backup, and the newest wins.
  - Family view (seeing another phone read-only) swaps `db` for a separate `money-tracking-view` database. Sync always uses `mainDb`.
- **Investments:**
  - `investmentStatus` uses the average-cost method: money moved out takes out capital in the same share as value.
  - Owned-together accounts (`coOwn`) split value by units, like a fund (`coOwnStatus`).
  - Each person's starting part can be real broker units (`coOwn.start.parts[].units`).
- **Calculator (`screens/Retire.tsx`):** the page asks the app through `window.mtCalcHost`. `holdings()` (maths in `domain/calcHoldings.ts`) gives each investment on its own, the whole of an owned-together one plus `mine` (only my part; the calculator lets the person pick, whole first), and the usual monthly amount (middle one of the last 3 full months). During the tour `demo` gives example numbers that the page never saves.
- **Pages and tabs:**
  - A long page gives its parts to `Panes`, each with an `id` and a `label`. They become tabs on a phone and columns on a computer (`col: 1 | 2`). Every part stays on the page while another is open.
  - To link to one part of a page, call `openPane(page, pane)` before `go(...)`.
  - Don't write "listed below" or "at the top" in a page's text: the thing may be on another tab. Name the tab.
  - `layout` is always `new` in the app. The `old` branches are the one long page from before 1.36.0, kept so the checks in `proto/tools` can prove nothing went missing.
  - The owner's rule for tidying: keep every feature and number, and make pages shorter by arranging them.
- **Tours:** guided tours live in `components/Tour.tsx` and use example money from `services/demo.ts`. When you add a visible feature, consider adding a tour step.
- **Known flaky outside things:**
  - The GitHub API sometimes returns 500/502. Check whether the merge actually happened before retrying.
  - Maven Central sometimes returns 429 during the APK build. The workflow already caches Gradle and retries.

## Po's rules for every AI (updated 29 December 2026)

The full guide is `PO-WORKING-GUIDE.md` in the private repository `popo54321/central-working-memory-for-ai`. Read it first if you can open it. If you can't, these are the core rules. This project's own rules win where they differ.

- **Keep `PROJECT-REPORT.md` up to date** in the same pull request or push as the work: what was asked, added, changed, removed and kept, each decision with its reason, what was checked and what wasn't. Newest first. Never guess a reason.
- **Don't wait for permission on technical work.** Po gave it for every project on 29 December 2026: code, commit, pull, push, open and merge pull requests, build the Android APK, put the new version live and check it. "They should just do it right ahead instead of pause and wait for me." Fix failing tests before you merge. Talk to him about the design, the look, what gets built and how it works, and ask before anything that costs money, affects other people or can't be undone. If only he can do a step, finish the rest and put that step at the top of your last message. This replaces older notes here that say to wait for his word before merging or building.
- Po is he/him.
- Finish the whole job. Look things up before asking. Ask in one numbered list, each with your suggestion.
- Show a big design and wait for a yes. Do fixes and small changes straight away.
- Done means a new person can use it, live, on a phone and a computer. Say what you didn't check.
- Before designing or moving anything, read `DESIGN-PRINCIPLES.md` in the same repository. In short: what is used most stays whole and near the top; what people look for always shows; controls go by the thumb and beside what they change; the answer comes first; it looks like its subject, not like software; warm, soft light colours and no dark mode, unless people stare at it for a long time; a redesign loses no feature; a complex app is made shorter by arranging it, never by thinning it out.
- When one fault is found, look for every fault like it and add a test.
- Everyday words, no jargon on its own. British English, metric, no praise or filler.
- No secrets, emails, real money amounts, birth details or health details in the repository. No AI model names.

**This app keeps both its light and dark modes.** Po, 27 December 2026: "by design because a lot of people using it".
