# Friendlier Money Tracking: the try-out

**The owner tried it on 28 December 2026 and said yes. It has been the app's arrangement since 1.36.0**, and the softer look is a switch in Settings → Look that starts off. In this file "today's arrangement" means the one long page from before 1.36.0. This folder is kept for its checks, and for trying the next idea with made-up money.

**Since 30 December 2026 the try-out shows Household money.** The bar switches between Family (two linked phones, answered by `proto/family.ts` inside the page), No family and Empty. The Today / New switch is gone from the bar; the checks still compare both arrangements.

## What the owner asked for

"Is it to make money tracking look more friendly and easier to use? I want you to build a prototype for me to try and test. Also read the design principle espescially for complex app in Central memories."

The guide was `DESIGN-PRINCIPLES.md` in `popo54321/central-working-memory-for-ai`, B14 to B21 above all, and his answer to the first Tally redesign the same day: use the same design, keep everything, make the pages shorter and less complex.

## What is in it

The try-out is the real app with made-up money. A bar at the top switches between:

- **Today / New:** the released arrangement and the new one.
- **Full / Empty:** an example person, or somebody who has just started. Full also puts changed figures back.
- **Softer look:** off at first. Warm cream ground, rounder shapes, and pictures instead of initials such as DI and CO. Financial theme only. It is separate, so the arrangement can be judged in the present look.
- **Phone layout** (computers only).

The new arrangement:

- **Tabs on a phone** on Home, Account, Card, Entries, Summary, Month close, Budget, Investments, Bill split, Trip and Settings. The app remembers the tab, and links and the tour open the right one.
- **A computer layout** from 900 px: a sidebar with every tool, two columns, and pop-ups in the middle.
- **Lists start short,** with a button for the rest. Home shows 3 days, other lists 7, Update history 6 versions.
- **Categories:** wherever one is picked on a phone, the 8 used most come first and "All categories" shows the rest. On Add entry they sit right under the keypad.
- **More** fits about one screen, with the same tools and words.
- **Small things put right:** the top card's figures no longer touch the "Liquid" line, scheduled rows are as dark as the others, and small buttons have a larger area to press.

## How it works

- `src/ui/layout.ts`: `old` or `new`, computer or phone, softer look or not. The released app uses `new` (`src/main.tsx` turns it on); only the try-out and the checks still offer `old`.
- `src/components/Panes.tsx`: a page's parts, stacked (`old`), as tabs or as columns (`new`). `NewBox` is a box that only the new arrangement has.
- `src/styles/newlayout.css`: every rule starts with `.nl`, `.wide` or `.soft`, so it never affects the old arrangement.
- `proto/`: the try-out itself. It keeps its own data and can't reach the family sharing service.

```bash
npm ci
npx vite build -c vite.proto.config.ts   # makes dist-proto/
python3 -m http.server 4199 -d dist-proto
```

## Checks, and how to run them again

They run the real app without a browser, in jsdom, which isn't one of the app's packages: `npm install --no-save jsdom`.

```bash
# every page's controls and text into a file: LOOK=old|new, WIDE=1, WHO=new, SOFT=1
OUT=/tmp/new.json LOOK=new npx vitest run -c vitest.proto.config.ts proto/tools/survey.test.tsx
# press every button in both arrangements and compare (a few minutes: split it with SHARD=1/4)
SHARD=1/4 OUT=/tmp/press.json npx vitest run -c vitest.proto.config.ts proto/tools/press.test.tsx
# money already on a phone and old backup files open the same: see the top of the file
STEP=open LOOK=new FILE=/tmp/backup.json OUT=/tmp/x.json npx vitest run -c vitest.proto.config.ts proto/tools/olddata.test.tsx
# the released app starts in tabs, and the softer look switch works
npx vitest run -c vitest.proto.config.ts proto/tools/start.test.tsx
# the guided tour points at the same things
npx vitest run -c vitest.proto.config.ts proto/tools/tour.test.tsx
```

With a browser at hand, `proto/tools/survey.cjs` measures and photographs every page (Playwright).

### Results, 28 December 2026

- **Today's arrangement** builds the same page as release 1.35.2 on all 35 pages, with data and as a new person, and its style files haven't changed.
- **Nothing is missing.** Today's pages have 1,465 controls and 4,908 lines of text with data, and 540 and 1,597 for a new person. All are in the new arrangement, on a phone and on a computer. The three folding headings (Limits, Scheduled, Charts) became tabs, and "Show more" became "Show older entries".
- **Every button does the same.** 633 with data and 332 as a new person, each pressed in both arrangements from a fresh start, phone and computer. Rows of the same kind count as two.
- **The tour** finds the same steps in both, except the calculator's, which weren't checked.
- **Lengths on a phone,** in screens:

| Page | Today | New |
| --- | --- | --- |
| Update history | 29.2 | 2.7 |
| All entries | 17.5 | 2.7 |
| Card | 12.4 | 1.1 |
| Account | 11.9 | 2.1 |
| Home | 10.3 | 1.6 |
| Month close | 5.1 | 1.1 |
| Bill split | 4.0 | 1.8 |
| Settings | 3.3 | 1.0 |
| Categories | 3.0 | 1.2 |
| Budget | 2.7 | 1.3 |
| Summary | 2.5 | 2.3 |
| Trip | 2.5 | 1.0 |
| Add entry | 2.2 | 1.5 |
| More | 1.6 | 1.1 |

The lengths come from a document renderer, not a browser. For today's arrangement they agree with the ones measured in a browser earlier the same day (Home 9.9, Account 11.7, Add entry 2.2).

**Not checked:** a real browser, a real phone, a screen reader, and sideways scrolling. The session that built this had no browser. The built page was opened in jsdom, and its bar and storage fallback worked there. The calculator was checked before the release (see `PROJECT-REPORT.md`). The Excel export was built with the older `xlsx` 0.18.5 from npm, for the try-out only, because the project's own copy couldn't be downloaded there.
