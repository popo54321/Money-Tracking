# Handover: friendlier Money Tracking, try-out version

Stopped part-way on 28 December 2026, when the owner asked for Claude Duet to take over.

## What the owner asked for

"Is it to make money tracking look more friendly and easier to use? I want you to build a prototype for me to try and test. Also read the design principle espescially for complex app in Central memories."

So: a working prototype to try on a phone and a computer, following `DESIGN-PRINCIPLES.md` in `popo54321/central-working-memory-for-ai` (above all B14 to B21, the part on complex apps; also B1 to B3, B8, B12, B13, C4a, C10). It is a proposal. The owner has not yet approved the design, and merging to `main` releases it to the phones.

## How it works

- `src/ui/layout.ts` holds the arrangement, `old` or `new`. The released app stays on `old`; only the try-out offers `new`. A computer is 900 px or wider (`html.wide`).
- `src/components/Panes.tsx`: in `old` it stacks the parts as before; in `new` it is tabs on a phone (remembered in `nl.tab.<page>`) and two columns on a computer. `openPane()` is for links, `revealPane()` for the tour.
- `proto/` is the real app with made-up data and a bar at the top: Today/New, Full/Empty, and Phone layout on a computer.

```bash
npm ci
npx vite build -c vite.proto.config.ts   # makes dist-proto/
python3 -m http.server 4199 -d dist-proto
```

## Written, type-checked, not yet looked at in a browser

- Tabs on Home, Account, Card, Entries, Summary, Month close, Budget, Settings, Bill split and Trip.
- Lists start short with "Show older entries". Update history starts with 6 versions. On a phone, category groups after the first start folded.
- Pictures instead of initials (DI, CO) in the Finance theme, new arrangement only.
- The tour opens the tab that holds the thing it points at.

## Still to do

1. **Styles:** `src/styles/newlayout.css` is an empty placeholder. Nothing styles `.ptabs`, `.pbadge`, `.panes`, `.cols`, `.col1`, `.col2`, `.wpane`, `.wpane-title`, `.show-more` or `.pane-body[data-empty]` yet.
2. **Look:** warm cream ground, softer blue top card, rounded font, larger corners, pastel bubbles behind the pictures, scheduled rows that can be read (now 55% faint). Dark mode and all other themes stay.
3. **Icons:** `src/ui/newIcons.tsx` is written but not used. Put it in the tab bar and on the More page.
4. **More:** compact tiles, about one screen.
5. **Add entry:** a row of the 8 most used categories after the keypad, account and date on one row, the full list last, Save always in reach.
6. **Computer:** a left sidebar in place of the tab bar (keep the `data-tour` marks), content up to about 1180 px, sheets as centred dialogs.
7. **Accounts:** smaller Add and Arrange buttons, a grid on a computer. Month close button on Summary always in view.
8. **Fault in the made-up data (`proto/seed.ts`):** December pay is counted three times (the tour's "Pay", the 25th, and the automatic payday). Keep one.
9. **Fault in today's app:** on Home the figures and buttons in the top card touch the "Liquid" line.

## Then check

- Every control and line of text, old against new, with data and empty, on a phone (393 × 851) and a computer. Today's arrangement must be unchanged.
- Every button in every tab, the tour, contrast 4.5:1, 44 px tap targets, no sideways scrolling, `npm run check`.
- Page lengths again: `cd proto/tools && FLOW=./flow_old.mjs node survey.cjs old shots/old`. The second word is the arrangement (`old` or `new`), the third the folder. The steps in `flow_old.mjs` need extra taps to open tabs in the new arrangement.

## Today's lengths, to beat (phone, made-up data, in screens)

Home 9.9 · Account 11.7 · Card 11.8 · Entries 16.8 · Month close 4.9 · Update history 28.5 · Bill 3.9 · Settings 3.3 · Categories 2.9 · Budget 2.7 · Summary 2.4 · Trip 2.4 · Add entry 2.2 · More 1.6. These include the 44 px try-out bar.

Not measured: today's app on a computer, and with an empty app.

## Showing it to the owner

The plan was a private page built from `dist-proto/`, about 3.2 MB in 80 files, so the owner can switch between Today and New. It has not been published.
