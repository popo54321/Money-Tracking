# Project report: Money Tracking

What was asked, decided, added, changed, removed and kept in this project, from the first day. **Update it in every pull request or push** (the rule is in `CLAUDE.md`). To catch up, read as far as "Complete log"; the log is for looking things up.

## What this project is

Money Tracking is a personal money app for a phone. You log spending, income and moves between accounts, and it works out balances, bills, limits, saving targets, debts, shared bills, investments and month-end totals. It works offline and keeps its data on the phone. Its main currency is Thai baht, with others supported.

- **Android:** an installed app (APK) from the Releases page.
- **iPhone:** a web app at https://popo54321.github.io/Money-Tracking/, added to the Home Screen.
- **Optional family sharing** goes through a small Cloudflare service in `sync/`.
- **Built with** React, TypeScript, Vite, Dexie (storage on the phone) and Capacitor (which wraps the web app for Android). `CLAUDE.md` is the handover for anyone working on it, and `README.md` explains installing and features.

*How to read this report: it was put together afterwards from commits, pull requests, release notes and project files. The owner gave most instructions in chats that aren't stored here, so a decision is marked "owner" only where the project says so.*

## Where it stands now

As of 2 January 2027:

- **Version:** 1.41.0, released 2 January 2027.
- **Unmerged work:** none. All pull requests were merged. Six old branches remain on GitHub, but their work is already in `main`.
- **Issues and review comments:** none on GitHub.
- **Known problems and gaps:**
  - The README is behind the app. It still describes "Wealth preserve" and "Hold in full", which became "Investments & wealth" (PR #70) and a three-way choice (PR #41).
  - iPhone web apps can't vibrate, so keypad feedback works only on Android (PR #20).
  - An iPhone may clear a website's data if it isn't on the Home Screen. The app asks for protection and warns when it hasn't got it (PR #56).
  - Outside services sometimes fail during a release: GitHub with 500 errors, and the Android library server with 429 errors (`CLAUDE.md`).

## Latest changes

Newest first. Every pull request or push adds an entry here, with what was asked, added, changed, removed and kept, the decisions and their reasons, and what was and wasn't checked.

### 2027-01-02: Limits and entries together (1.41.0)

- **Asked for:** remove the Prices tab from Home, because it does "almost nothing" there and people who invest look on Investments anyway. Merge Limits with Entries, with a tap to show and hide as in the old version, so that what is left shows as soon as the app opens. Coming up keeps its own tab. He then added that the spending accounts' amount shows by default and the category limits "are behind that".
- **Added:** nothing new.
- **Changed:** on a phone, Home has two tabs: Limits & entries, and Coming up. Free to spend always shows above the entries. Category limits are behind one line under it, closed at first; the line says how many there are and if any is over, and the app remembers whether it is open. The price strip moved to Investments, where it takes the place of the "Update BTC & gold prices" button.
- **Removed:** the Prices tab and the separate Limits tab on a phone.
- **Kept:** the change since the last day, the currencies you watch, and Settings → Live prices. On a computer, limits stay open beside the entries, because there is room (not asked; the AI's choice).
- **Decision (made while building):** the strip was moved, not deleted, because watched currencies and the change since the last day were shown nowhere else.
- **Checked:** the type check, formatting, all tests and the build. In a browser with made-up money, at phone and computer size: the fold and that it is remembered, someone who last used the removed tab, the tour step, a new person. The layout check on every page: no faults.
- **Not checked:** a real phone.

### 2027-01-02: Free to spend (1.40.0)

- **Asked for:** limits are set per category, but some people keep an account just for spending. He wanted to tick one or more accounts and see, with the limits, how much is left to spend this month and how much a day. Not just the sum of the accounts: locked money and money waiting to pay the credit card must come off, to "just show how truly free liquid we have".
- **Added:** "Free to spend" at the top of Home → Limits. Tapping it opens the list of accounts to tick and a table of what was taken off. A step in the tour.
- **Changed:** nothing in how limits, entries or Free are worked out.
- **Removed:** nothing.
- **Kept:** limits on categories and groups, and Liquid · Free in the top card.
- **Decision (owner):** the amount left for the whole month is the main figure, with the amount per day as a help under it.
- **Decisions (made while building, not by the owner):**
  - It uses the same set-aside figures as the account pages, and a test holds the two together. On top, it takes off what is still to come this month and isn't set aside, so it can be lower than Free on the account page.
  - The days run to the end of the calendar month, like the monthly limits. Pay that hasn't arrived isn't counted.
  - Cards can't be ticked. What is owed on a card comes off when a ticked account pays it. A card with no paying account is named, because the app can't know where the money will come from.
  - A planned move between two ticked accounts takes nothing off.
  - No account is ticked at the start.
- **Checked:** the type check, formatting, all tests (9 new) and the build. In a browser with made-up money, at phone and computer size: ticking, unticking, reopening the app, the tour step. The layout check on every page with example money and as a new person, and the new pop-up at 320, 360, 412 and 1,280 px: no faults.
- **Not checked:** a real phone, and a second linked phone looking at it.

### 2027-01-01: Correcting a balance on an earlier day (1.39.2)

- **Asked for:** he spent money on the 5th, corrected the balance on the 10th, and logged the difference as income on the 3rd. "Somehow the overall sum of the account gonna come out wrong".
- **Found:** the page showed the right difference, but saving worked it out again from the balance on the chosen day, so entries between that day and today were missed. It did the same for spending, plain adjustments, other currencies in an account, and the value typed before money moves in an owned-together account.
- **Changed:** the difference is always worked out from today's balance; the chosen day only says where it is logged. The date box no longer takes a day after today, and says that today's total will be the one typed.
- **Removed:** nothing.
- **Kept:** corrections saved earlier keep their amounts. The app can't tell which of them are wrong, so What's new says how to put one right.
- **Checked:** new tests for income, an adjustment and another currency, which failed before the fix; the same steps in the try-out in a browser.
- **Not checked:** a real phone.

### 2027-01-01: Nothing on top of anything else (1.39.1)

- **Asked for:** he sent a picture of the Summary highlight running into the ＋ button. "Ui overlap. Check the app make sure sloppy part like this never happened".
- **Found:** the places in the bottom bar took all the room up to the button, and the ring round the button was drawn over them, in every theme and on every phone size. Looking for the same kind of fault everywhere else found: the two date boxes in Summary pushed the page sideways and touched the card below; long category names lost their ending on Add entry; "up" and "down" on Edit account touched; on small phones or with large letters, amounts were cut off or left the screen.
- **Added:** `npm run check:layout` (`proto/tools/overlap.cjs`), which opens every page and tab in a browser and measures it, and a GitHub check that runs it on every pull request. It needs `playwright-core`, for development only.
- **Changed:** spacing in the bottom bar; the tabs inside a page line up with the rest of it; three figures in a row become two when they don't fit; the stray dot in Summary's "compared with" line is gone.
- **Removed:** nothing.
- **Kept:** page titles and account names in a picker still end in "…" when they are too long, because people can name them at any length.
- **Checked:** every page in all six themes and the softer look at 360 px wide, and at 320, 412 and 1280 px in Financial and Space, with normal and 30% larger letters, with example money and as a new person. 73 pop-ups opened from those pages' buttons, at 320, 360 and 412 px. No faults left.
- **Not checked:** a real iPhone or Android phone, pop-ups that open from inside another pop-up, other people's real names and amounts.

### 2026-12-30: Household money (1.39.0)

- **Asked for:** a summary of the whole household's money, with charts by person and by category as well as the list, that works even when two people log differently. He also asked whether Month close was redundant, and said its Excel export isn't needed any more.
- **Found:** Month close's income and spending lists were the same sums as Summary. Its balances at a past date and its two charts were nowhere else.
- **Added:** Household money, opened from Summary and More, with the tabs Who, What and Over time. Balances and Charts tabs in Summary, which now also work for a year or chosen dates. A tour step.
- **Changed:** nothing in how entries, accounts or categories are stored. The sharing service is unchanged.
- **Removed:** the Month close page, its Excel and CSV buttons, copying category numbers one by one, and the list of empty categories (owner: "no need").
- **Kept:** tap to copy on balances, the export of every entry as CSV in Settings, and reading a budget from an Excel workbook.
- **Decisions:**
  - 11 shared types, with eating out and groceries in one (owner said yes). The app guesses from the name, then the group's name; what it can't place counts under Other and is named, so the total is always whole.
  - A category named after someone in the household counts as Family & gifts, because the owner's is for gifts (owner).
  - Household net worth is left out (owner).
  - Money sent to each other is left out only when someone marks the category "Between us". The app can't tell it from a gift or pay.
  - The page follows "Who can see", and says whose money is missing and why.
- **Design:** the owner tried it with made-up money and said yes on 30 December 2026.
- **Checked:** the type check, formatting, all tests (17 new) and the build. In a browser with made-up money, at 393, 340 and 1,280 px wide: with a family, without one and as a new person; sorting a category; the tour step; dark mode. **Not checked:** two real phones, and a family of more than two.

### 2026-12-29: Technical work never waits for Po

- **Asked for (Po):** AIs should do the coding, merging, building and other production work "right ahead instead of pause and wait for me". He asked for this rule in every project.
- **Changed:** the block "Po's rules for every AI" in `CLAUDE.md` is now the newest shared version. It adds this standing permission and a short summary of his design rules. A line under it records that the app keeps both light and dark modes, as he decided on 27 December.
- **Kept:** the app and this project's own rules. Money, other people and anything that can't be undone still need his yes.
- **Checked:** only `CLAUDE.md` and this report changed.

### 2026-12-29: No units needed when you log a buy (1.38.1)

- **Asked for:** the owner said looking up the units of each buy is a hassle. Buys should be logged without them, and the final units and worth should correct everything on one day.
- **Added:** "Whoever moved money" in "Match broker", picked by default when money moved since the last match with no units typed. The difference is shared by how much each person moved.
- **Changed:** the hint under "Units bought" says it can be left empty and corrected later.
- **Removed:** nothing.
- **Kept:** typing units on a buy (optional), and picking one person or everyone.
- **Decisions:** the app picks who gets the difference, because it already knows who moved money. If several people bought at different prices between two matches, the total is exact but the share-out between them is close, not exact; typing the units on those buys avoids that.
- **Checked:** the type check, formatting, 197 tests (2 new) and the build. In a browser at phone size with made-up amounts: a buy logged without units, then matched with the final units, correcting only the buyer. **Not checked:** the owner's own phones, a match reaching a second linked phone, and computer width.

### 2026-12-29: Type the units you bought (1.38.0)

- **Asked for:** the owner pointed out that units go wrong because people can't remember what an account was worth just before more money was added, so a fix that relies on it doesn't help.
- **Added:** "Units bought" (or "Units sold") on a move or income for an investment owned together with units. It's copied from the broker's order, and can be added later by opening the entry.
- **Changed:** when units are typed, they are used exactly and shared between people by their amounts. Left empty, they are estimated from the last worth, as before.
- **Removed:** "Worth just before" on accounts with units, because the units replace it.
- **Kept:** "Worth just before" on accounts without units, "Match broker", and every past entry.
- **Decisions:** units, not a past worth, because a broker keeps them in its order history. The box is hidden on entries from before the parts were last set or matched, because those are already counted in the parts.
- **Checked:** the type check, formatting, 195 tests (2 new) and the build. One new test follows the owner's own example: a buy logged without updating the value, then the value updated 5 days later. In a browser at phone size with made-up amounts: units added to an old buy, the new parts, and the box on a new move. **Not checked:** the owner's own phones, units reaching a second linked phone, and computer width. A linked phone still on an older version shows estimated units until it updates.

### 2026-12-29: Match your broker's app (1.37.0)

- **Asked for:** the app's unrealised loss on an investment owned together wasn't the same as the broker's. The owner asked how to fix it, and suggested a manual way inside the app.
- **Found:** the account's worth was right, but the app's total cost and total units were both slightly off. The app works out the units of a buy from the account's last typed worth, so an old worth gives slightly wrong units. That is the likely cause for the units; the small gap in cost could be a fee or rounding, which can't be told from here.
- **Added:** "Match broker" in the 💰 sheet of an investment owned together. The broker's worth, units and total cost for the whole account are typed, the difference goes to everyone by part or to one person, and each part is shown before and after.
- **Changed:** profit percentages on investments, Bitcoin and gold show two decimals, not one, so they can be compared with a broker's app. 💰 on the Investments page opens on "Match broker" once the parts are set.
- **Removed:** nothing.
- **Kept:** "Units & cost" and "Amounts", past entries, and how later moves are worked out. An investment with one owner already lets its cost be typed under 💰.
- **Decisions:** the person chooses who gets the difference, because the app can't know whose buy it came from. A match that would leave someone below zero is refused.
- **Checked:** the type check, formatting, 193 tests (5 new, on the matching) and the build. In a browser at phone size with made-up amounts: opening 💰, typing new totals, the before-and-after list, a refused match, saving, and the totals afterwards. **Not checked:** the owner's own phones, a match reaching a second linked phone, and computer width.

### 2026-12-28: Shorter pages, with tabs (1.36.0)

- **Asked for:** the owner tried the prototype below and said: "Yeah I like it build money tracking". He gave permission to merge and release it.
- **Added:**
  - The new arrangement in the released app: tabs on a phone, a list of tools and two columns on a computer, short lists with a button for the rest, and the 8 categories used most first.
  - "Softer look", a switch in Settings → Look for the Financial theme. It starts off, and works on Light, Dark and Auto.
  - A tour step about the tabs.
- **Changed:**
  - The split list on an account says "see Coming up" instead of "listed below", and the tour says entries are "under Entries", because those are tabs now.
  - A phone turned on its side keeps the phone layout: the computer layout also needs a screen at least 600 px on its shorter side.
- **Removed:** no feature, number or button. The one long page can no longer be seen in the app.
- **Kept:** how money is stored, worked out and backed up. The only new thing saved is the Softer look setting.
- **Decisions:** the old arrangement stays in the code, not in Settings, so the checks can compare against it. The Softer look starts off, because the owner approved the arrangement in the look he has now.
- **Checked:**
  - The type check, formatting and 188 tests.
  - A backup from 1.35.2 and one made by version 1.5.0's own code: opened with 1.35.2 and 1.36.0, then every main page and account opened. The same rows were stored and the same totals shown.
  - Every control and line of text, and every button, as below, run again on this version.
  - The released app itself starts in tabs, keeps them on a phone turned on its side, and remembers the Softer look switch.
  - "Will my money be enough?" in both arrangements, phone and computer: same content, the short setup, changing a number, bringing in investments, leaving and coming back, and the tour's 13 steps.
  - After the release, the live website in a real browser, at computer width and at 500 px: Home, the tour's first steps, More, Add entry, Settings, the Softer look on Auto, and the calculator. The published Android app holds 1.36.0 and none of the try-out.
- **Not checked:** a real phone, a screen reader, an update from 1.35.2 on a phone, and the other pages in a real browser.

### 2026-12-28: Friendlier, shorter pages: the try-out

- **Asked for:** a prototype of a friendlier, easier Money Tracking to try, following the design principles for complex apps. The work started in one chat and was passed to Claude Duet the same evening.
- **Added:** a second arrangement of the whole app, and a try-out of it with made-up money and a switch between Today and New. On a phone, long pages are split into tabs, lists start short, and the 8 categories used most come first. On a computer there is a sidebar with every tool, and two columns. An optional softer look has warm colours and pictures instead of initials. `proto/HANDOVER.md` has the details.
- **Changed:** nothing in the released app at that point.
- **Removed:** nothing. Every control and line of text of today's app is in the new arrangement.
- **Kept:** all features, wording and themes. The present look is what the try-out opens with.
- **Decisions:**
  - Arrange, don't cut: the owner turned down a thinned-out redesign of Tally the same day and approved one that kept everything.
  - The softer look is a separate switch, so he can judge the arrangement and the colours one at a time. His request was "more friendly" to look at, and settled apps aren't repainted without asking.
  - It waits for the owner's yes before release, because it is a big change.
- **Checked:** the type check, formatting and 188 tests; every control, line of text and button in both arrangements, with data and as a new person, at phone and computer width; the guided tour; and page lengths (Home about 10 screens to 1.6). **Not checked:** a real browser, a real phone, a screen reader, and the calculator inside the try-out.
- **Next:** the owner said yes the same evening. See the entry above.

### 2026-12-26: Commas while typing in the calculator (1.35.2)

- **Asked for:** amounts were hard to read while typing without commas.
- **Added:** commas as you type in every amount box of the calculator, built in its own repository first. The rest of this app already showed them.
- **Changed, removed:** nothing else.
- **Checked:** tests in both repositories and the build. **Not checked:** real phone keyboards.

### 2026-12-26: "What if I stop" is easy to find in the calculator (1.35.1)

- **Asked for:** the owner couldn't find "what if I stop at age X". It was hidden on plans below a 75% chance.
- **Added:** "What if I stop work at another age?" under the graph.
- **Changed:** "What if I stop adding money?" always shows, and its slider gives the chance for the age picked.
- **Removed:** nothing.
- **Decisions:** built as a fix, in the calculator's own repository first; its report has the details.
- **Checked:** tests in both repositories and the build. **Not checked:** real phones.

### 2026-12-26: A plainer answer and a shaded graph in the calculator (1.35.0)

- **Asked for:** a savings graph that shows where the 10,000 futures gather, so people who don't understand percentages aren't scared by them.
- **Added:** one plain sentence at the top of the plan, buttons for 70, 80, 90 and 100, ten steps of shade, and an orange strip for futures that have run out. Built in the calculator's own repository first, then copied here.
- **Changed:** the exact chance is small, under the graph. The shade covers 98 of every 100 futures; before, 80.
- **Removed:** the big percentage and the separate line about bad years.
- **Kept:** every chance, the list of steps, and the encouraging text for plans under 50%.
- **Decisions:** the stepped shade, the orange, no dots, and seeing a prototype first (owner). The calculator's own report has the details.
- **Checked:** tests in both repositories, the build, and the plan inside the built app in a browser at phone size with made-up amounts. **Not checked:** real phones.

### 2026-12-26: Whole account or only my part, in the calculator (1.34.0)

- **Asked for:** the owner saw a much smaller amount in "Will my money be enough?" than on the Accounts page and thought the conversion was wrong. It was only their own part of an investment owned together. They asked for the whole sum, then for a choice on each shared account.
- **Added:** "How much to count" on each investment owned together: the whole account or only my part, with both amounts shown. The calculator's own repository was changed first, then copied here.
- **Changed:** the whole account counts at first; before, only one's own part did. The suggested monthly amount follows the choice.
- **Removed:** nothing.
- **Kept:** the currency conversion, which was right. Plans already saved keep their old amount until the person accepts the update the calculator offers.
- **Decisions:** a choice for each account (owner). The whole account comes first because the owner had just asked for the whole sum.
- **Checked:** tests in both repositories, the build, and the list in the app in a browser at phone size with made-up amounts. **Not checked:** the owner's own phones.

### 2026-12-24: This report

- **Asked for:** a report of all the movement of the project, kept from now on by every AI, and written backwards for everything done so far.
- **Added:** `PROJECT-REPORT.md`; Po's rules for every AI in `CLAUDE.md`; `AGENTS.md`, which points other AI tools to it.
- **Changed:** nothing in the app.
- **Removed:** nothing.
- **Decisions:** the past is written only from what the repository holds. Where no reason was written down, it says "reason not recorded".
- **Checked:** every pull request, release and commit is in the log at the end. **Not checked:** the chats where most instructions were given, because GitHub doesn't hold them.

## The story so far

**1. First version and look (3 November, 0.2.0 to 1.0.1, PRs #1 to #6).** The app was built around the owner's monthly workbook, so month-end numbers come out in the same order. It began with one fairy-tale theme. The same day brought five themes, drawn mascots, press and hold to edit, a familiar calculator keypad and a code tidy-up for 1.0.0. Decorative corner icons were taken out in 1.0.1.

**2. Everyday use (3 to 6 November, 1.0.2 to 1.7.2, PRs #7 to #22).** Early use showed what was missing. Future repeating entries were being recorded at once, and pop-ups hid behind the tab bar; both were fixed. Bill splitting, "Who owes me", remembered notes, account splits, monthly limits, undo, charts, a currency converter and tips were added. The app also learned to update itself (1.3.0). A serious fault in that updater was fixed the next day (1.5.1).

**3. Numbers you can trust (9 to 12 November, 1.8.0 to 1.12.0, PRs #23 to #34).** Card debt is kept aside in the account that pays it. Saving targets got firm rules for when money leaves. Version 1.10.0 set one order for every account: bills, then splits, then targets, and what's left is "Free". Overdue cards, odd dates and bills in another currency now give warnings. Payday records a full salary and its deductions.

**4. Calculator, themes and a tour (12 to 13 November, 1.13.0 to 1.14.4, PRs #35 to #40).** The retirement calculator from `will-my-money-be-enough` was built in. The final six themes arrived, and the plain Financial theme became the default. The first "How to use" guide was pages of text; within the day it became a tour that points at the real buttons.

**5. Cards, currencies and a full logic review (13 to 18 November, 1.15.0 to 1.23.4, PRs #41 to #66).** This phase added instalment plans, card debt, quarterly and yearly limits, custom account groups, and several currencies in one account. A review of the app's logic produced a lettered list of faults, fixed in three releases (1.20.0, 1.21.0, 1.21.1). "Money back" separated refunds and friends' paybacks from income. Travel split became Trip split.

**6. Investments and family sharing (24 to 25 November, 1.23.5 to 1.29.5, PRs #67 to #86).** Nineteen pull requests were merged on 25 November alone. Bitcoin and gold tracking grew into "Investments & wealth", with money put in, value and profit. Family sharing was planned as four releases and finished in three (PRs #74, #75, #77). It covers linked phones, shared accounts, backup and recovery of a lost phone. Family view shows another phone's money, read only. The tour moved to made-up example money.

**7. Investments owned together (30 November to 17 December, 1.30.0 to 1.32.0, PRs #87 to #97).** One account can belong to several people, each with their own capital, units and profit, worked out like units in a fund. Later releases made it easier to enter real units, share one move between people, and see everyone's part. Updates became much smaller (1.30.4), and the handover file `CLAUDE.md` was written.

**8. New calculator (23 December, 1.33.0 and 1.33.1, PRs #98 and #99).** The redesigned calculator replaced the old one. It can bring in each investment separately.

## Decisions

| Date | Decision | Who made it | Why | Source | Still in force? |
|---|---|---|---|---|---|
| 3 Nov | Offline first, data on the phone | Not recorded | Reason not recorded | PR #1, README | Yes, with optional sharing |
| 3 Nov | Android app plus iPhone web app | Not recorded | Reason not recorded | PR #1 | Yes |
| 3 Nov | A remembered note fills in only its words | Not recorded | The same thing is paid for in different ways and at different prices | PR #13 | Yes |
| 3 Nov | Updates install themselves at a quiet moment | Not recorded | So nothing being typed is lost | PR #11 | Yes |
| 10 Nov | A lowered saving target stays lowered, with Put back | Not recorded | Money is added back by hand; Put back is for mistakes | PR #26 | Yes; replaced the rule in PR #24 |
| 12 Nov | One order for all money: bills, splits, targets, Free | Not recorded | One figure that means the same everywhere | PR #29 | Yes |
| 13 Nov | Financial is the default theme | Not recorded | Reason not recorded | PR #40 | Yes |
| 13 Nov | On entry, account, note and date come before category | Not recorded | The long category grid pushed them down the page | PR #47 | Yes |
| 16 Nov | Money back is not income | Not recorded | Refunds and shares should lower the spending they belong to | PR #62 | Yes |
| 25 Nov | Only the writer of an entry on a shared account can change it | Not recorded | Reason not recorded | PR #77 | Yes |
| 30 Nov | Owned-together accounts use units, like a fund | Not recorded | Adding money later doesn't change anyone else's capital or profit | PR #87 | Yes |
| 7 Dec | The AI handles pull requests and releases itself | Owner | Recorded as a standing instruction | `CLAUDE.md`, PR #91 | Yes |
| 7 Dec | Big features need a design and a yes first; small changes go ahead | Owner | Recorded as a standing instruction | `CLAUDE.md` | Yes |
| 7 Dec | Only made-up numbers in code, tests and commits | Owner | Privacy | `CLAUDE.md` | Yes |
| 23 Dec | The calculator is changed only in its own repository, then copied in | Not recorded | One place to work on it | `CLAUDE.md`, PR #98 | Yes |

## Added

- **Logging:** calculator keypad, any currency, remembered notes, duplicate, undo, press and hold menus (PRs #4, #9, #13, #14).
- **Bills and pay:** repeating entries, money set aside, yearly bills that build up, payday, bills priced in another currency (PRs #1, #33, #34, #93).
- **Cards:** statements, instalments, card debt, extra paid in (PRs #1, #43 to #45).
- **Planning:** limits, account splits, saving targets, budget plan, month close with charts (PRs #1, #14, #48).
- **With other people:** Bill split, Trip split, Who owes me, money back (PRs #1, #8, #62, #64).
- **Investments:** capital, value and profit; owned together; units and cost per unit (PRs #70, #87, #89).
- **Family:** linked phones, shared accounts, backup and recovery, read-only view (PRs #75, #77, #79).
- **Help and updates:** tour with example money, What's new, update history (PRs #37, #52, #81).

## Changed

- **Saving targets** went from recovering by themselves (PR #24) to staying down until money is put back (PR #26) within a day.
- **Themes:** Cute became Queen Bee, Cat and Frog became Wildlife, and Space was added (PR #36).
- **Names:** Travel split became Trip split (PR #65). Wealth preserve became Investments & wealth (PR #70). "Reserved", "kept for bills" and "keeping ready" all became "set aside" (PR #29).
- **How to use:** text pages (PR #36), then a pointing tour (PR #37), then example money (PR #81).
- **Set new balance** moved from the account page to Edit (PR #66).
- **Account groups** went from a fixed list based on the workbook to the user's own (PR #49), and any group can be deleted (PR #86).
- **Amount boxes:** the first digit typed replaces the old amount (PR #67).

## Removed or reverted

| When | What | Why |
|---|---|---|
| 3 Nov, 0.5.0 | Fold-out Settings and "More options" from 0.4.0 | Every setting is now visible (PR #4); further reason not recorded |
| 3 Nov, 1.0.1 | Decorative corner icons | They were decoration only (PR #6) |
| 3 Nov, 1.4.1 | Quick-pick note buttons, and autofill of amount, category and account | The list must stay usable with hundreds of notes, and prices differ (PR #13) |
| 12 Nov | Cute, Cat and Frog themes | Replaced (PR #36); reason not recorded |
| 12 Nov | Text guide pages | Replaced by the tour (PR #37) |
| 13 Nov | "Hold in full" switch | Became Build up, All now or Just before (PR #41) |
| 25 Nov | "Example money" bar during the tour | It covered the screen and couldn't be tapped (PR #83) |
| 17 Dec | "Add a buy" in each person's part | Buys are logged as moves (PR #97) |
| 23 Dec | The old calculator | Replaced by the redesigned one (PR #98) |

The 💰 button on owned-together investments was missing for a time and came back in 1.31.3 (PR #96).

## What stayed the same

- Data on the phone, offline use, and one code base for both platforms.
- Bitcoin and gold tracked by amount at live prices.
- Month close follows the user's own order and copies only the number.
- One APK signing key, kept outside the repository, so updates install over the old app.
- Every release has a plain-English note, and a test checks that it exists (from 1.19.0, PR #52).

## Problems found and how they were fixed

| Problem | Fix |
|---|---|
| Future repeating entries were recorded at once | They are only scheduled until their day (1.0.2, PR #7) |
| An Android update deleted the files it was running from | The folder in use is always recognised, and the app repairs itself (1.5.1, PR #15) |
| Lowered targets could add up to 0.01 less than the account | Rounding is shared out exactly (1.8.2, PR #25) |
| Home showed only five scheduled payments | It lists everything in the next 31 days (1.9.2, PR #28) |
| Leftover merge markers got into the code (8640303) | `CLAUDE.md` now says to search for them and run the checks again |
| Budget moves into another currency were skipped, with a wrong message | They are recorded, and skipped ones say why (1.23.6, PR #68) |
| The page stopped scrolling after nested pop-ups | One shared count of open pop-ups (1.25.3, PR #73) |
| Save undid changes made elsewhere on the Edit page, twice | Save keeps those fields (1.29.4, PR #85; 1.30.1, PR #88) |
| Entries from other phones could be invisible, and big pushes failed | Correct user matching and smaller batches (1.29.1, PR #82) |
| Releases 1.29.3 and 1.29.4 failed on outside servers, so neither has a tag | Downloads are cached and retried, and 1.29.5 carried the changes (PRs #85, #86) |
| Updates downloaded the whole app | Only changed files are fetched: 0.7 MB in a test, down from 2.75 MB (1.30.4, PR #91) |

## Open questions and next steps

- Bring the README up to date with the app.
- Pull request #88 carries the description of #87, so its own story is only in the release notes.
- The project asks for no AI model names in commits, but many commit messages have an attribution line naming one. The owner needs to say which rule wins.
- After any change to the calculator's own repository, copy it in with `scripts/sync_retire.py` and release.
- No other planned features are recorded.

## Complete log

Newest first, up to 24 December 2026, made by script from GitHub and the git history. Later work goes under "Latest changes" above.

### Every pull request

| # | Opened | Outcome | Title | Branch |
|---|---|---|---|---|
| [99](https://github.com/popo54321/Money-Tracking/pull/99) | 2026-12-23 | merged 2026-12-23 | 1.33.1: clearer settings heading in the calculator | `claude/gifted-hopper-i64st4` |
| [98](https://github.com/popo54321/Money-Tracking/pull/98) | 2026-12-23 | merged 2026-12-23 | 1.33.0: the new "Will my money be enough?" | `claude/gifted-hopper-i64st4` |
| [97](https://github.com/popo54321/Money-Tracking/pull/97) | 2026-12-17 | merged 2026-12-17 | 1.32.0: share one move between people | `claude/relaxed-galileo-6p4sjd` |
| [96](https://github.com/popo54321/Money-Tracking/pull/96) | 2026-12-13 | merged 2026-12-13 | Easier parts for investments owned together (1.31.3) | `claude/capital-button-shared` |
| [95](https://github.com/popo54321/Money-Tracking/pull/95) | 2026-12-13 | merged 2026-12-13 | Units on the Investments page, filled-in parts sheet (1.31.2) | `claude/units-on-investments` |
| [94](https://github.com/popo54321/Money-Tracking/pull/94) | 2026-12-13 | merged 2026-12-13 | 1.31.1: fractions of a share keep up to 8 decimals | `claude/share-unit-decimals` |
| [93](https://github.com/popo54321/Money-Tracking/pull/93) | 2026-12-07 | merged 2026-12-07 | 1.31.0: repeating bills in another currency | `claude/epic-meitner-aszo89` |
| [92](https://github.com/popo54321/Money-Tracking/pull/92) | 2026-12-07 | merged 2026-12-07 | 1.30.5: small update to try faster downloads | `claude/epic-meitner-aszo89` |
| [91](https://github.com/popo54321/Money-Tracking/pull/91) | 2026-12-07 | merged 2026-12-07 | 1.30.4: faster updates; CLAUDE.md handover | `claude/epic-meitner-aszo89` |
| [90](https://github.com/popo54321/Money-Tracking/pull/90) | 2026-12-01 | merged 2026-12-01 | 1.30.3: owned-together capital on Investments | `claude/epic-meitner-aszo89` |
| [89](https://github.com/popo54321/Money-Tracking/pull/89) | 2026-12-01 | merged 2026-12-01 | 1.30.2: units, cost per unit and buys added up | `claude/epic-meitner-aszo89` |
| [88](https://github.com/popo54321/Money-Tracking/pull/88) | 2026-12-01 | merged 2026-12-01 | 1.30.1: Owned together stays on; set each person's part | `claude/epic-meitner-aszo89` |
| [87](https://github.com/popo54321/Money-Tracking/pull/87) | 2026-11-30 | merged 2026-11-30 | 1.30.0: investments owned together | `claude/epic-meitner-aszo89` |
| [86](https://github.com/popo54321/Money-Tracking/pull/86) | 2026-11-25 | merged 2026-11-25 | 1.29.5: delete any account group | `claude/epic-meitner-aszo89` |
| [85](https://github.com/popo54321/Money-Tracking/pull/85) | 2026-11-25 | merged 2026-11-25 | 1.29.4: balance and shared investments | `claude/epic-meitner-aszo89` |
| [84](https://github.com/popo54321/Money-Tracking/pull/84) | 2026-11-25 | merged 2026-11-25 | 1.29.3: delete account groups | `claude/epic-meitner-aszo89` |
| [83](https://github.com/popo54321/Money-Tracking/pull/83) | 2026-11-25 | merged 2026-11-25 | 1.29.2: tidier tour | `claude/epic-meitner-aszo89` |
| [82](https://github.com/popo54321/Money-Tracking/pull/82) | 2026-11-25 | merged 2026-11-25 | 1.29.1: review fixes for sharing, tour and performance | `claude/epic-meitner-aszo89` |
| [81](https://github.com/popo54321/Money-Tracking/pull/81) | 2026-11-25 | merged 2026-11-25 | 1.29.0: a tour with example money | `claude/epic-meitner-aszo89` |
| [80](https://github.com/popo54321/Money-Tracking/pull/80) | 2026-11-25 | merged 2026-11-25 | 1.28.1: tour of Will my money be enough? | `claude/epic-meitner-aszo89` |
| [79](https://github.com/popo54321/Money-Tracking/pull/79) | 2026-11-25 | merged 2026-11-25 | 1.28.0: Family view | `claude/epic-meitner-aszo89` |
| [78](https://github.com/popo54321/Money-Tracking/pull/78) | 2026-11-25 | merged 2026-11-25 | 1.27.1: repayments from the list | `claude/epic-meitner-aszo89` |
| [77](https://github.com/popo54321/Money-Tracking/pull/77) | 2026-11-25 | merged 2026-11-25 | 1.27.0: shared accounts and family backup | `claude/epic-meitner-aszo89` |
| [76](https://github.com/popo54321/Money-Tracking/pull/76) | 2026-11-25 | merged 2026-11-25 | 1.26.1: a fuller How to use | `claude/epic-meitner-aszo89` |
| [75](https://github.com/popo54321/Money-Tracking/pull/75) | 2026-11-25 | merged 2026-11-25 | 1.26.0: Sharing 2/4: link phones | `claude/epic-meitner-aszo89` |
| [74](https://github.com/popo54321/Money-Tracking/pull/74) | 2026-11-25 | merged 2026-11-25 | Sharing 1/4: sync service groundwork | `claude/epic-meitner-aszo89` |
| [73](https://github.com/popo54321/Money-Tracking/pull/73) | 2026-11-25 | merged 2026-11-25 | 1.25.3: scrolling fix | `claude/epic-meitner-aszo89` |
| [72](https://github.com/popo54321/Money-Tracking/pull/72) | 2026-11-25 | merged 2026-11-25 | 1.25.2: change an account's currency | `claude/epic-meitner-aszo89` |
| [71](https://github.com/popo54321/Money-Tracking/pull/71) | 2026-11-25 | merged 2026-11-25 | 1.25.1: fill the pot in one tap | `claude/epic-meitner-aszo89` |
| [70](https://github.com/popo54321/Money-Tracking/pull/70) | 2026-11-25 | merged 2026-11-25 | 1.25.0: Investments & wealth | `claude/epic-meitner-aszo89` |
| [69](https://github.com/popo54321/Money-Tracking/pull/69) | 2026-11-25 | merged 2026-11-25 | 1.24.0: overall capital | `claude/epic-meitner-aszo89` |
| [68](https://github.com/popo54321/Money-Tracking/pull/68) | 2026-11-25 | merged 2026-11-25 | 1.23.6: budget moves into Bitcoin | `claude/epic-meitner-aszo89` |
| [67](https://github.com/popo54321/Money-Tracking/pull/67) | 2026-11-24 | merged 2026-11-24 | 1.23.5: type over amounts | `claude/epic-meitner-aszo89` |
| [66](https://github.com/popo54321/Money-Tracking/pull/66) | 2026-11-18 | merged 2026-11-18 | 1.23.4: balance in Edit | `claude/epic-meitner-aszo89` |
| [65](https://github.com/popo54321/Money-Tracking/pull/65) | 2026-11-16 | merged 2026-11-16 | 1.23.3: Travel split is now Trip split | `claude/epic-meitner-aszo89` |
| [64](https://github.com/popo54321/Money-Tracking/pull/64) | 2026-11-16 | merged 2026-11-16 | 1.23.2: trip bills on their own days | `claude/epic-meitner-aszo89` |
| [63](https://github.com/popo54321/Money-Tracking/pull/63) | 2026-11-16 | merged 2026-11-16 | 1.23.1: clearer payback names | `claude/epic-meitner-aszo89` |
| [62](https://github.com/popo54321/Money-Tracking/pull/62) | 2026-11-16 | merged 2026-11-16 | 1.23.0: money back | `claude/epic-meitner-aszo89` |
| [61](https://github.com/popo54321/Money-Tracking/pull/61) | 2026-11-15 | merged 2026-11-15 | 1.22.2: settle bill splits and trips | `claude/epic-meitner-aszo89` |
| [60](https://github.com/popo54321/Money-Tracking/pull/60) | 2026-11-15 | merged 2026-11-15 | 1.22.1: plainer debt summaries | `claude/epic-meitner-aszo89` |
| [59](https://github.com/popo54321/Money-Tracking/pull/59) | 2026-11-15 | merged 2026-11-15 | 1.22.0: paybacks as income, and Who owes me summaries | `claude/epic-meitner-aszo89` |
| [58](https://github.com/popo54321/Money-Tracking/pull/58) | 2026-11-15 | merged 2026-11-15 | 1.21.3: Split this bill in detail on the trip's Edit bill screen | `claude/epic-meitner-aszo89` |
| [57](https://github.com/popo54321/Money-Tracking/pull/57) | 2026-11-15 | merged 2026-11-15 | 1.21.2: bill split shows service charge and VAT apart | `claude/epic-meitner-aszo89` |
| [56](https://github.com/popo54321/Money-Tracking/pull/56) | 2026-11-15 | merged 2026-11-15 | 1.21.1: data kept safe on iPhone; spreadsheet text stays text | `claude/epic-meitner-aszo89` |
| [55](https://github.com/popo54321/Money-Tracking/pull/55) | 2026-11-15 | merged 2026-11-15 | 1.21.0: trip bills in detail, and more accurate cards (review fixes, second part) | `claude/epic-meitner-aszo89` |
| [54](https://github.com/popo54321/Money-Tracking/pull/54) | 2026-11-15 | merged 2026-11-15 | 1.20.0: safer numbers (review fixes, first part) | `claude/epic-meitner-aszo89` |
| [53](https://github.com/popo54321/Money-Tracking/pull/53) | 2026-11-15 | merged 2026-11-15 | 1.19.1: a small release to try the update screens | `claude/epic-meitner-aszo89` |
| [52](https://github.com/popo54321/Money-Tracking/pull/52) | 2026-11-15 | merged 2026-11-15 | 1.19.0: What's new after an update, and the full update history | `claude/epic-meitner-aszo89` |
| [51](https://github.com/popo54321/Money-Tracking/pull/51) | 2026-11-15 | merged 2026-11-15 | 1.18.1: a clear update – download percentage, Updating screen, Updated note | `claude/epic-meitner-aszo89` |
| [50](https://github.com/popo54321/Money-Tracking/pull/50) | 2026-11-15 | merged 2026-11-15 | 1.18.0: several currencies in cash and top-up cards, exchanges and move fees | `claude/epic-meitner-aszo89` |
| [49](https://github.com/popo54321/Money-Tracking/pull/49) | 2026-11-15 | merged 2026-11-15 | 1.17.1: your own account groups | `claude/epic-meitner-aszo89` |
| [48](https://github.com/popo54321/Money-Tracking/pull/48) | 2026-11-14 | merged 2026-11-14 | 1.17.0: quarterly and yearly spending limits | `claude/epic-meitner-aszo89` |
| [47](https://github.com/popo54321/Money-Tracking/pull/47) | 2026-11-13 | merged 2026-11-13 | 1.16.3: account, note, date and repeat before the category | `claude/epic-meitner-aszo89` |
| [46](https://github.com/popo54321/Money-Tracking/pull/46) | 2026-11-13 | merged 2026-11-13 | 1.16.2: record pay early any time | `claude/epic-meitner-aszo89` |
| [45](https://github.com/popo54321/Money-Tracking/pull/45) | 2026-11-13 | merged 2026-11-13 | 1.16.1: extra paid into a card counts as money to spend | `claude/epic-meitner-aszo89` |
| [44](https://github.com/popo54321/Money-Tracking/pull/44) | 2026-11-13 | merged 2026-11-13 | 1.16.0: card instalment plans and card debt | `claude/epic-meitner-aszo89` |
| [43](https://github.com/popo54321/Money-Tracking/pull/43) | 2026-11-13 | merged 2026-11-13 | 1.15.2: card spending after the statement goes on the next statement | `claude/epic-meitner-aszo89` |
| [42](https://github.com/popo54321/Money-Tracking/pull/42) | 2026-11-13 | merged 2026-11-13 | 1.15.1: set small bills aside in the same month they are due | `claude/epic-meitner-aszo89` |
| [41](https://github.com/popo54321/Money-Tracking/pull/41) | 2026-11-13 | merged 2026-11-13 | 1.15.0: card bills set aside in the paying bank; small bills set aside just before | `claude/epic-meitner-aszo89` |
| [40](https://github.com/popo54321/Money-Tracking/pull/40) | 2026-11-13 | merged 2026-11-13 | 1.14.4: Financial is the default theme | `claude/epic-meitner-aszo89` |
| [39](https://github.com/popo54321/Money-Tracking/pull/39) | 2026-11-13 | merged 2026-11-13 | 1.14.3: chubby fairy and tycoon trio mascots | `claude/epic-meitner-aszo89` |
| [38](https://github.com/popo54321/Money-Tracking/pull/38) | 2026-11-12 | merged 2026-11-12 | 1.14.2: install steps in the tour, pressed buttons that show, slimmer How to use | `claude/epic-meitner-aszo89` |
| [37](https://github.com/popo54321/Money-Tracking/pull/37) | 2026-11-12 | merged 2026-11-12 | 1.14.1: "How to use" tour that shows where to tap | `claude/epic-meitner-aszo89` |
| [36](https://github.com/popo54321/Money-Tracking/pull/36) | 2026-11-12 | merged 2026-11-12 | 1.14.0: six themes for the app and calculator, plus a "How to use" guide | `claude/epic-meitner-aszo89` |
| [35](https://github.com/popo54321/Money-Tracking/pull/35) | 2026-11-12 | merged 2026-11-12 | 1.13.0: built-in "Will my money be enough?" calculator | `claude/epic-meitner-aszo89` |
| [34](https://github.com/popo54321/Money-Tracking/pull/34) | 2026-11-12 | merged 2026-11-12 | 1.12.0: yearly bills build up month by month | `claude/epic-meitner-aszo89` |
| [33](https://github.com/popo54321/Money-Tracking/pull/33) | 2026-11-12 | merged 2026-11-12 | 1.11.0: Payday | `claude/epic-meitner-aszo89` |
| [32](https://github.com/popo54321/Money-Tracking/pull/32) | 2026-11-12 | merged 2026-11-12 | 1.10.3: link to the retirement calculator in More | `claude/epic-meitner-aszo89` |
| [31](https://github.com/popo54321/Money-Tracking/pull/31) | 2026-11-12 | merged 2026-11-12 | 1.10.2: Tidier Home | `claude/epic-meitner-aszo89` |
| [30](https://github.com/popo54321/Money-Tracking/pull/30) | 2026-11-12 | merged 2026-11-12 | 1.10.1: Bills you can trust | `claude/epic-meitner-aszo89` |
| [29](https://github.com/popo54321/Money-Tracking/pull/29) | 2026-11-12 | merged 2026-11-12 | 1.10.0: One true Free (bills → splits → targets → Free) | `claude/epic-meitner-aszo89` |
| [28](https://github.com/popo54321/Money-Tracking/pull/28) | 2026-11-12 | merged 2026-11-12 | 1.9.2: every scheduled payment on Home; limits count what is still to come | `claude/epic-meitner-aszo89` |
| [27](https://github.com/popo54321/Money-Tracking/pull/27) | 2026-11-10 | merged 2026-11-10 | 1.9.1: free money shown in red when below zero | `claude/epic-meitner-aszo89` |
| [26](https://github.com/popo54321/Money-Tracking/pull/26) | 2026-11-10 | merged 2026-11-10 | 1.9.0: saving target drops are permanent, with Put back | `claude/epic-meitner-aszo89` |
| [25](https://github.com/popo54321/Money-Tracking/pull/25) | 2026-11-10 | merged 2026-11-10 | Saving targets: lowered amounts add up to exactly the account (1.8.2) | `claude/epic-meitner-aszo89` |
| [24](https://github.com/popo54321/Money-Tracking/pull/24) | 2026-11-10 | merged 2026-11-10 | Saving targets: two-layer rule when the account goes down (1.8.1) | `claude/epic-meitner-aszo89` |
| [23](https://github.com/popo54321/Money-Tracking/pull/23) | 2026-11-09 | merged 2026-11-09 | Card debt kept ready, tip on its own with rounding, liquid money, foldable saving targets (1.8.0) | `claude/epic-meitner-aszo89` |
| [22](https://github.com/popo54321/Money-Tracking/pull/22) | 2026-11-06 | merged 2026-11-06 | Saving targets: always show the linked account's balance (1.7.2) | `claude/epic-meitner-aszo89` |
| [21](https://github.com/popo54321/Money-Tracking/pull/21) | 2026-11-05 | merged 2026-11-05 | Bill split: tip by percentage (1.7.1) | `claude/epic-meitner-aszo89` |
| [20](https://github.com/popo54321/Money-Tracking/pull/20) | 2026-11-05 | merged 2026-11-05 | Vibrate when typing (1.7.0) | `claude/epic-meitner-aszo89` |
| [19](https://github.com/popo54321/Money-Tracking/pull/19) | 2026-11-04 | merged 2026-11-04 | Month close: each category's share of spending and income (1.6.2) | `claude/epic-meitner-aszo89` |
| [18](https://github.com/popo54321/Money-Tracking/pull/18) | 2026-11-04 | merged 2026-11-04 | More: even tile groups, titles line up (1.6.1) | `claude/epic-meitner-aszo89` |
| [17](https://github.com/popo54321/Money-Tracking/pull/17) | 2026-11-04 | merged 2026-11-04 | Currency converter in More (1.6.0) | `claude/epic-meitner-aszo89` |
| [16](https://github.com/popo54321/Money-Tracking/pull/16) | 2026-11-04 | merged 2026-11-04 | Fill two gaps: watch list in Settings, account split on Saving targets (1.5.2) | `claude/epic-meitner-aszo89` |
| [15](https://github.com/popo54321/Money-Tracking/pull/15) | 2026-11-04 | merged 2026-11-04 | Fix: Android update deleted the files it was running (1.5.1) | `claude/epic-meitner-aszo89` |
| [14](https://github.com/popo54321/Money-Tracking/pull/14) | 2026-11-04 | merged 2026-11-04 | Splits, limits, undo, charts and a tidier Home (1.5.0) | `claude/epic-meitner-aszo89` |
| [13](https://github.com/popo54321/Money-Tracking/pull/13) | 2026-11-03 | merged 2026-11-03 | Remembered notes: words only, in a scrolling drop-down (1.4.1) | `claude/epic-meitner-aszo89` |
| [12](https://github.com/popo54321/Money-Tracking/pull/12) | 2026-11-03 | merged 2026-11-03 | Remembered notes and a separate Cash group (1.4.0) | `claude/epic-meitner-aszo89` |
| [11](https://github.com/popo54321/Money-Tracking/pull/11) | 2026-11-03 | merged 2026-11-03 | Updates install themselves; plain buttons look tappable (1.3.0) | `claude/epic-meitner-aszo89` |
| [10](https://github.com/popo54321/Money-Tracking/pull/10) | 2026-11-03 | merged 2026-11-03 | Arrange groups, even split by item, pay for someone (1.2.0) | `claude/epic-meitner-aszo89` |
| [9](https://github.com/popo54321/Money-Tracking/pull/9) | 2026-11-03 | merged 2026-11-03 | Press and hold everywhere, pop-ups never hidden (1.1.1) | `claude/epic-meitner-aszo89` |
| [8](https://github.com/popo54321/Money-Tracking/pull/8) | 2026-11-03 | merged 2026-11-03 | Bill split: several payers and Who owes me (1.1.0) | `claude/epic-meitner-aszo89` |
| [7](https://github.com/popo54321/Money-Tracking/pull/7) | 2026-11-03 | merged 2026-11-03 | Fix: repeating entries starting in the future were recorded at once (1.0.2) | `claude/epic-meitner-aszo89` |
| [6](https://github.com/popo54321/Money-Tracking/pull/6) | 2026-11-03 | merged 2026-11-03 | Remove decorative corner icons (1.0.1) | `claude/epic-meitner-aszo89` |
| [5](https://github.com/popo54321/Money-Tracking/pull/5) | 2026-11-03 | merged 2026-11-03 | Money Tracking 1.0.0: tidy-up, readable themes, final keypad | `claude/epic-meitner-aszo89` |
| [4](https://github.com/popo54321/Money-Tracking/pull/4) | 2026-11-03 | merged 2026-11-03 | Press and hold to edit, familiar calculator, Settings all visible (v0.5.0) | `claude/epic-meitner-aszo89` |
| [3](https://github.com/popo54321/Money-Tracking/pull/3) | 2026-11-03 | merged 2026-11-03 | Dinosaur and Frog mascots, Frog theme, cleaner layout (v0.4.0) | `claude/epic-meitner-aszo89` |
| [2](https://github.com/popo54321/Money-Tracking/pull/2) | 2026-11-03 | merged 2026-11-03 | Five themes: Financial, Cute, Fantasy, Dinosaur, Cat (v0.3.0) | `claude/epic-meitner-aszo89` |
| [1](https://github.com/popo54321/Money-Tracking/pull/1) | 2026-11-03 | merged 2026-11-03 | Money Tracking app v0.2.0: Android + iPhone, fairy-tale theme | `claude/epic-meitner-aszo89` |

### Every release

| Date | Version | Title |
|---|---|---|
| 2026-12-23 | v1.33.1 | Money Tracking 1.33.1 |
| 2026-12-23 | v1.33.0 | Money Tracking 1.33.0 |
| 2026-12-17 | v1.32.0 | Money Tracking 1.32.0 |
| 2026-12-13 | v1.31.3 | Money Tracking 1.31.3 |
| 2026-12-13 | v1.31.2 | Money Tracking 1.31.2 |
| 2026-12-13 | v1.31.1 | Money Tracking 1.31.1 |
| 2026-12-07 | v1.31.0 | Money Tracking 1.31.0 |
| 2026-12-07 | v1.30.5 | Money Tracking 1.30.5 |
| 2026-12-07 | v1.30.4 | Money Tracking 1.30.4 |
| 2026-12-01 | v1.30.3 | Money Tracking 1.30.3 |
| 2026-12-01 | v1.30.2 | Money Tracking 1.30.2 |
| 2026-12-01 | v1.30.1 | Money Tracking 1.30.1 |
| 2026-11-30 | v1.30.0 | Money Tracking 1.30.0 |
| 2026-11-25 | v1.29.5 | Money Tracking 1.29.5 |
| 2026-11-25 | v1.29.2 | Money Tracking 1.29.2 |
| 2026-11-25 | v1.29.1 | Money Tracking 1.29.1 |
| 2026-11-25 | v1.29.0 | Money Tracking 1.29.0 |
| 2026-11-25 | v1.28.1 | Money Tracking 1.28.1 |
| 2026-11-25 | v1.28.0 | Money Tracking 1.28.0 |
| 2026-11-25 | v1.27.1 | Money Tracking 1.27.1 |
| 2026-11-25 | v1.27.0 | Money Tracking 1.27.0 |
| 2026-11-25 | v1.26.1 | Money Tracking 1.26.1 |
| 2026-11-25 | v1.26.0 | Money Tracking 1.26.0 |
| 2026-11-25 | v1.25.3 | Money Tracking 1.25.3 |
| 2026-11-25 | v1.25.2 | Money Tracking 1.25.2 |
| 2026-11-25 | v1.25.1 | Money Tracking 1.25.1 |
| 2026-11-25 | v1.25.0 | Money Tracking 1.25.0 |
| 2026-11-25 | v1.24.0 | Money Tracking 1.24.0 |
| 2026-11-25 | v1.23.6 | Money Tracking 1.23.6 |
| 2026-11-24 | v1.23.5 | Money Tracking 1.23.5 |
| 2026-11-18 | v1.23.4 | Money Tracking 1.23.4 |
| 2026-11-16 | v1.23.3 | Money Tracking 1.23.3 |
| 2026-11-16 | v1.23.2 | Money Tracking 1.23.2 |
| 2026-11-16 | v1.23.1 | Money Tracking 1.23.1 |
| 2026-11-16 | v1.23.0 | Money Tracking 1.23.0 |
| 2026-11-15 | v1.22.2 | Money Tracking 1.22.2 |
| 2026-11-15 | v1.22.1 | Money Tracking 1.22.1 |
| 2026-11-15 | v1.22.0 | Money Tracking 1.22.0 |
| 2026-11-15 | v1.21.3 | Money Tracking 1.21.3 |
| 2026-11-15 | v1.21.2 | Money Tracking 1.21.2 |
| 2026-11-15 | v1.21.1 | Money Tracking 1.21.1 |
| 2026-11-15 | v1.21.0 | Money Tracking 1.21.0 |
| 2026-11-15 | v1.20.0 | Money Tracking 1.20.0 |
| 2026-11-15 | v1.19.1 | Money Tracking 1.19.1 |
| 2026-11-15 | v1.19.0 | Money Tracking 1.19.0 |
| 2026-11-15 | v1.18.1 | Money Tracking 1.18.1 |
| 2026-11-15 | v1.18.0 | Money Tracking 1.18.0 |
| 2026-11-15 | v1.17.1 | Money Tracking 1.17.1 |
| 2026-11-14 | v1.17.0 | Money Tracking 1.17.0 |
| 2026-11-13 | v1.16.3 | Money Tracking 1.16.3 |
| 2026-11-13 | v1.16.2 | Money Tracking 1.16.2 |
| 2026-11-13 | v1.16.1 | Money Tracking 1.16.1 |
| 2026-11-13 | v1.16.0 | Money Tracking 1.16.0 |
| 2026-11-13 | v1.15.2 | Money Tracking 1.15.2 |
| 2026-11-13 | v1.15.1 | Money Tracking 1.15.1 |
| 2026-11-13 | v1.15.0 | Money Tracking 1.15.0 |
| 2026-11-13 | v1.14.4 | Money Tracking 1.14.4 |
| 2026-11-13 | v1.14.3 | Money Tracking 1.14.3 |
| 2026-11-12 | v1.14.2 | Money Tracking 1.14.2 |
| 2026-11-12 | v1.14.1 | Money Tracking 1.14.1 |
| 2026-11-12 | v1.14.0 | Money Tracking 1.14.0 |
| 2026-11-12 | v1.13.0 | Money Tracking 1.13.0 |
| 2026-11-12 | v1.12.0 | Money Tracking 1.12.0 |
| 2026-11-12 | v1.11.0 | Money Tracking 1.11.0 |
| 2026-11-12 | v1.10.3 | Money Tracking 1.10.3 |
| 2026-11-12 | v1.10.2 | Money Tracking 1.10.2 |
| 2026-11-12 | v1.10.1 | Money Tracking 1.10.1 |
| 2026-11-12 | v1.10.0 | Money Tracking 1.10.0 |
| 2026-11-12 | v1.9.2 | Money Tracking 1.9.2 |
| 2026-11-10 | v1.9.1 | Money Tracking 1.9.1 |
| 2026-11-10 | v1.9.0 | Money Tracking 1.9.0 |
| 2026-11-10 | v1.8.2 | Money Tracking 1.8.2 |
| 2026-11-10 | v1.8.1 | Money Tracking 1.8.1 |
| 2026-11-09 | v1.8.0 | Money Tracking 1.8.0 |
| 2026-11-06 | v1.7.2 | Money Tracking 1.7.2 |
| 2026-11-05 | v1.7.1 | Money Tracking 1.7.1 |
| 2026-11-05 | v1.7.0 | Money Tracking 1.7.0 |
| 2026-11-04 | v1.6.2 | Money Tracking 1.6.2 |
| 2026-11-04 | v1.6.1 | Money Tracking 1.6.1 |
| 2026-11-04 | v1.6.0 | Money Tracking 1.6.0 |
| 2026-11-04 | v1.5.2 | Money Tracking 1.5.2 |
| 2026-11-04 | v1.5.1 | Money Tracking 1.5.1 |
| 2026-11-04 | v1.5.0 | Money Tracking 1.5.0 |
| 2026-11-03 | v1.4.1 | Money Tracking 1.4.1 |
| 2026-11-03 | v1.4.0 | Money Tracking 1.4.0 |
| 2026-11-03 | v1.3.0 | Money Tracking 1.3.0 |
| 2026-11-03 | v1.2.0 | Money Tracking 1.2.0 |
| 2026-11-03 | v1.1.1 | Money Tracking 1.1.1 |
| 2026-11-03 | v1.1.0 | Money Tracking 1.1.0 |
| 2026-11-03 | v1.0.2 | Money Tracking 1.0.2 |
| 2026-11-03 | v1.0.1 | Money Tracking 1.0.1 |
| 2026-11-03 | v1.0.0 | Money Tracking 1.0.0 |
| 2026-11-03 | v0.5.0 | Money Tracking 0.5.0 |
| 2026-11-03 | v0.4.0 | Money Tracking 0.4.0 |
| 2026-11-03 | v0.3.0 | Money Tracking 0.3.0 |
| 2026-11-03 | v0.2.0 | Money Tracking 0.2.0 |

### Every commit on the main branch (129)

| Date | Commit | What | Files | Lines added | Lines removed |
|---|---|---|---|---|---|
| 2026-12-23 | `e6d6f7b` | 1.33.1: clearer settings heading in the calculator (#99) | 6 | 18 | 5 |
| 2026-12-23 | `ea0c260` | 1.33.0: the new "Will my money be enough?" (#98) | 30 | 3948 | 1549 |
| 2026-12-17 | `1c4a0b8` | 1.32.0: share one move between people (#97) | 10 | 241 | 21 |
| 2026-12-13 | `0734358` | Easier parts for investments owned together (1.31.3) (#96) | 6 | 116 | 9 |
| 2026-12-13 | `97e0b3c` | Show units per owner on Investments and fill in the parts sheet (#95) | 5 | 40 | 13 |
| 2026-12-13 | `c11abfc` | 1.31.1: fractions of a share keep up to 8 decimals (#94) | 8 | 57 | 14 |
| 2026-12-07 | `faa4952` | 1.31.0: repeating bills in another currency (#93) | 6 | 109 | 6 |
| 2026-12-07 | `f288538` | 1.30.5: small update to try faster downloads (#92) | 2 | 7 | 1 |
| 2026-12-07 | `c0a70cb` | 1.30.4: faster updates; CLAUDE.md handover (#91) | 7 | 259 | 18 |
| 2026-12-02 | `3743fcd` | 1.30.3: owned-together capital on Investments (#90) | 4 | 57 | 1 |
| 2026-12-01 | `d3406cb` | 1.30.2: units, cost per unit and buys added up (#89) | 9 | 369 | 53 |
| 2026-12-01 | `4affb8b` | 1.30.1: Owned together stays on; set each person's part (#88) | 6 | 137 | 3 |
| 2026-11-30 | `550f7b1` | 1.30.0: investments owned together (#87) | 11 | 391 | 21 |
| 2026-11-25 | `e7636b1` | 1.29.5: delete any account group (#86) | 3 | 52 | 12 |
| 2026-11-25 | `348de83` | 1.29.4: balance and shared investments (#85) | 6 | 40 | 15 |
| 2026-11-25 | `205b0d0` | 1.29.3: delete account groups (#84) | 5 | 38 | 5 |
| 2026-11-25 | `de71fd0` | 1.29.2: tidier tour (#83) | 3 | 12 | 13 |
| 2026-11-25 | `df0a5af` | 1.29.1: review fixes for sharing, tour and performance (#82) | 11 | 118 | 52 |
| 2026-11-25 | `4f0ecba` | 1.29.0: a tour with example money (#81) | 18 | 771 | 134 |
| 2026-11-25 | `c4b8e07` | 1.28.1: tour of Will my money be enough? (#80) | 4 | 189 | 10 |
| 2026-11-25 | `8355cd7` | 1.28.0: Family view (#79) | 17 | 559 | 89 |
| 2026-11-25 | `1591d5d` | 1.27.1: repayments from the list (#78) | 5 | 29 | 12 |
| 2026-11-25 | `4be362a` | 1.27.0: shared accounts and family backup (#77) | 17 | 1136 | 63 |
| 2026-11-25 | `e79505f` | 1.26.1: a fuller How to use (#76) | 14 | 407 | 86 |
| 2026-11-25 | `92ddadb` | 1.26.0: Sharing 2/4: link phones (#75) | 11 | 717 | 17 |
| 2026-11-25 | `03f9072` | Sharing 1/4: sync service groundwork (#74) | 5 | 187 | 0 |
| 2026-11-25 | `c4a4568` | 1.25.3: scrolling fix (#73) | 3 | 26 | 4 |
| 2026-11-25 | `6018049` | 1.25.2: change an account's currency (#72) | 6 | 178 | 8 |
| 2026-11-25 | `6fba6cc` | 1.25.1: fill the pot in one tap (#71) | 4 | 48 | 3 |
| 2026-11-25 | `53916e9` | 1.25.0: Investments & wealth (#70) | 10 | 328 | 22 |
| 2026-11-25 | `50ce860` | 1.24.0: overall capital (#69) | 6 | 167 | 13 |
| 2026-11-25 | `b16d344` | 1.23.6: budget moves into Bitcoin (#68) | 3 | 45 | 9 |
| 2026-11-24 | `12e2131` | 1.23.5: type over amounts (#67) | 4 | 34 | 8 |
| 2026-11-18 | `7abd016` | 1.23.4: balance in Edit (#66) | 5 | 224 | 164 |
| 2026-11-16 | `9d691fb` | 1.23.3: Travel split is now Trip split (#65) | 10 | 24 | 14 |
| 2026-11-16 | `a9d8406` | 1.23.2: trip bills on their own days (#64) | 4 | 122 | 51 |
| 2026-11-16 | `9a5f415` | 1.23.1: clearer payback names (#63) | 6 | 58 | 5 |
| 2026-11-16 | `37553b3` | 1.23.0: money back (#62) | 21 | 821 | 92 |
| 2026-11-15 | `0afff8f` | 1.22.2: settle bill splits and trips (#61) | 5 | 61 | 7 |
| 2026-11-15 | `534240a` | 1.22.1: plainer debt summaries (#60) | 4 | 14 | 4 |
| 2026-11-15 | `8ef3d9d` | 1.22.0: paybacks as income, and Who owes me summaries (#59) | 5 | 231 | 14 |
| 2026-11-15 | `b95b9a2` | 1.21.3: Split this bill in detail on the trip's Edit bill screen (#58) | 3 | 56 | 32 |
| 2026-11-15 | `ce55595` | 1.21.2: bill split shows service charge and VAT apart (#57) | 4 | 26 | 7 |
| 2026-11-15 | `bf4afc2` | 1.21.1: data kept safe on iPhone; spreadsheet text stays text (#56) | 8 | 92 | 8 |
| 2026-11-15 | `f6758f6` | 1.21.0: trip bills in detail, and more accurate cards (review fixes, second part) (#55) | 22 | 377 | 38 |
| 2026-11-15 | `87e7f9d` | 1.20.0: safer numbers (review fixes, first part) (#54) | 20 | 702 | 93 |
| 2026-11-15 | `2139825` | 1.19.1: a small release to try the update screens (#53) | 2 | 10 | 1 |
| 2026-11-15 | `f470322` | 1.19.0: What's new after an update, and the full update history (#52) | 8 | 523 | 7 |
| 2026-11-15 | `f194b47` | 1.18.1: a clear update – download percentage, Updating screen, Updated note (#51) | 7 | 225 | 7 |
| 2026-11-15 | `ed6de49` | 1.18.0: several currencies in cash and top-up cards, exchanges and move fees (#50) | 17 | 654 | 93 |
| 2026-11-15 | `8c908d5` | 1.17.1: your own account groups (#49) | 12 | 182 | 24 |
| 2026-11-14 | `b0e9904` | 1.17.0: quarterly and yearly spending limits (#48) | 8 | 196 | 47 |
| 2026-11-13 | `1c7ed5d` | 1.16.3: account, note, date and repeat before the category (#47) | 2 | 16 | 17 |
| 2026-11-13 | `c991cb0` | 1.16.2: record pay early any time (#46) | 2 | 23 | 19 |
| 2026-11-13 | `d4e632e` | 1.16.1: extra paid into a card counts as money to spend (#45) | 6 | 48 | 9 |
| 2026-11-13 | `e5a63bb` | 1.16.0: card instalment plans and card debt (#44) | 13 | 275 | 19 |
| 2026-11-13 | `317d311` | 1.15.2: card spending after the statement goes on the next statement (#43) | 5 | 67 | 15 |
| 2026-11-13 | `702fc74` | 1.15.1: set small bills aside in the same month they are due (#42) | 6 | 45 | 20 |
| 2026-11-13 | `0643670` | 1.15.0: card bills set aside in the paying bank; small bills set aside just before (#41) | 6 | 152 | 18 |
| 2026-11-13 | `fe15984` | 1.14.4: Financial is the default theme (#40) | 4 | 4 | 4 |
| 2026-11-13 | `e197aba` | 1.14.3: chubby fairy and tycoon trio mascots (#39) | 6 | 303 | 8 |
| 2026-11-12 | `dc2d96d` | 1.14.2: install steps in the tour, pressed buttons that show, slimmer How to use (#38) | 9 | 301 | 20 |
| 2026-11-12 | `e642687` | 1.14.1: "How to use" tour that shows where to tap (#37) | 10 | 300 | 198 |
| 2026-11-12 | `5c9841f` | 1.14.0: six themes for the app and calculator, plus a "How to use" guide (#36) | 25 | 1507 | 391 |
| 2026-11-12 | `36da6b5` | 1.13.0: built-in "Will my money be enough?" calculator (#35) | 19 | 3797 | 15 |
| 2026-11-12 | `da2878f` | 1.12.0: yearly bills build up month by month (#34) | 8 | 89 | 7 |
| 2026-11-12 | `77b448f` | 1.11.0: Payday (#33) | 13 | 746 | 4 |
| 2026-11-12 | `03c836a` | 1.10.3: link to the retirement calculator in More (#32) | 4 | 17 | 4 |
| 2026-11-12 | `32fabdf` | 1.10.2: Tidier Home (#31) | 7 | 160 | 34 |
| 2026-11-12 | `a7d084d` | 1.10.1: Bills you can trust (#30) | 7 | 140 | 5 |
| 2026-11-12 | `5ecc0b3` | 1.10.0: One true Free (bills → splits → targets → Free) (#29) | 15 | 274 | 49 |
| 2026-11-12 | `c70a134` | 1.9.2: every scheduled payment on Home; limits count what is still to come (#28) | 8 | 172 | 21 |
| 2026-11-10 | `d71507e` | 1.9.1: free money shown in red when below zero (#27) | 3 | 21 | 6 |
| 2026-11-10 | `c35e0a0` | Saving targets: drops are permanent, with Put back for mistakes (#26) | 6 | 85 | 9 |
| 2026-11-10 | `5fa8bc6` | Merge pull request #25 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-10 | `65c3c15` | Saving targets: lowered amounts add up to exactly the account (1.8.2) | 3 | 51 | 3 |
| 2026-11-10 | `26e5f1a` | Merge pull request #24 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-10 | `8fe2885` | Saving targets: two-layer rule when the account goes down (1.8.1) | 5 | 100 | 5 |
| 2026-11-09 | `7cad8bb` | Merge pull request #23 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-09 | `0ae0d3e` | Card debt kept ready, tip on its own with rounding, liquid money, foldable saving targets (1.8.0) | 14 | 364 | 112 |
| 2026-11-06 | `c6eaedf` | Merge pull request #22 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-06 | `bf8d3a1` | Saving targets: always show the linked account's balance (1.7.2) | 2 | 11 | 2 |
| 2026-11-05 | `bd6314d` | Merge pull request #21 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-05 | `46e7c39` | Bill split: tip by percentage (1.7.1) | 6 | 81 | 14 |
| 2026-11-05 | `5b20c99` | Merge pull request #20 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-05 | `1d9ea0f` | Vibrate when typing (1.7.0) | 11 | 63 | 10 |
| 2026-11-04 | `4b9f0c9` | Merge pull request #19 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-04 | `9e32a00` | Month close: each category's share of spending and income (1.6.2) | 4 | 90 | 7 |
| 2026-11-04 | `2341b8c` | Merge pull request #18 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-04 | `2b83d34` | More: even tile groups, titles line up (1.6.1) | 4 | 20 | 6 |
| 2026-11-04 | `44fdcfc` | Merge pull request #17 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-04 | `51c9f18` | Currency converter in More (1.6.0) | 8 | 206 | 2 |
| 2026-11-04 | `53b12d2` | Merge pull request #16 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-04 | `08bea1c` | Fill two gaps: watch list in Settings, account split on Saving targets (1.5.2) | 4 | 67 | 6 |
| 2026-11-04 | `dac4824` | Merge pull request #15 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-04 | `a2c78f3` | Fix: Android update deleted the files it was running (1.5.1) | 6 | 158 | 17 |
| 2026-11-04 | `2bd1439` | Merge pull request #14 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-04 | `e99196a` | Splits, limits, undo, charts and a tidier Home (1.5.0) | 51 | 2171 | 243 |
| 2026-11-04 | `12479ef` | Ignore Python cache folders | 1 | 3 | 0 |
| 2026-11-03 | `a538297` | Merge pull request #13 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `c2e35c3` | Remembered notes: words only, in a scrolling drop-down (1.4.1) | 7 | 146 | 118 |
| 2026-11-03 | `7ee7292` | Merge pull request #12 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `1f0436a` | Remembered notes and a separate Cash group (1.4.0) | 8 | 164 | 4 |
| 2026-11-03 | `e353977` | Merge pull request #11 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `f03a3e4` | Updates install themselves; plain buttons look tappable (1.3.0) | 14 | 543 | 31 |
| 2026-11-03 | `1445e13` | Merge pull request #10 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `578ee77` | Arrange groups, even split by item, pay for someone (1.2.0) | 16 | 596 | 128 |
| 2026-11-03 | `1b74e5c` | Merge pull request #9 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `75b8398` | Press and hold everywhere, pop-ups never hidden (1.1.1) | 14 | 630 | 88 |
| 2026-11-03 | `9ccc6d1` | Merge pull request #8 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `40d43c1` | Bill split: several payers and Who owes me (1.1.0) | 11 | 476 | 46 |
| 2026-11-03 | `c73f39c` | Merge pull request #7 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `3c61fbd` | Fix: repeating entries starting in the future were recorded at once (1.0.2) | 12 | 304 | 105 |
| 2026-11-03 | `f0845c0` | Merge pull request #6 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `ea23f93` | Remove decorative corner icons (1.0.1) | 4 | 1 | 33 |
| 2026-11-03 | `e8a1536` | Merge pull request #5 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `25b54b1` | Keypad top row: ( ) C ⌫ | 1 | 2 | 2 |
| 2026-11-03 | `57614ff` | Readable text in every theme, calculator order (1.0.0) | 2 | 36 | 25 |
| 2026-11-03 | `04caa92` | Tidy-up and 1.0.0 | 60 | 3954 | 2213 |
| 2026-11-03 | `1dedf70` | Merge pull request #4 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `0e668a4` | Press and hold to edit, familiar calculator, Settings all visible (v0.5.0) | 13 | 312 | 117 |
| 2026-11-03 | `b72b42b` | Merge pull request #3 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `c6f4980` | Dinosaur and Frog mascots, Frog theme, cleaner layout (v0.4.0) | 13 | 554 | 191 |
| 2026-11-03 | `0de0617` | Merge pull request #2 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `3cb5cd1` | Five themes: Financial, Cute, Fantasy, Dinosaur, Cat (v0.3.0) | 22 | 685 | 175 |
| 2026-11-03 | `6682d22` | Merge pull request #1 from popo54321/claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-03 | `e9d9e0d` | Fairy-tale theme, any number of users, Wealth preserve group (v0.2.0) | 52 | 322 | 166 |
| 2026-11-03 | `d3a4fd0` | Add Money Tracking app for Android and iPhone | 126 | 14660 | 2 |
| 2026-11-03 | `4580896` | Initial commit | 1 | 2 | 0 |

Commits below sit only on side branches. Many are the original steps of a pull request that was squashed into one commit on the main branch, so they aren't necessarily lost work.

### Commits only on side branches (148)

| Date | Commit | What | Files | Lines added | Lines removed |
|---|---|---|---|---|---|
| 2026-12-23 | `d7ad7ba` | 1.33.1: clearer settings heading in the calculator | 6 | 18 | 5 |
| 2026-12-17 | `6d86f80` | 1.32.0: share one move between people | 10 | 241 | 21 |
| 2026-12-13 | `20753d7` | Show units not given to anyone yet, for three or more people | 2 | 12 | 0 |
| 2026-12-13 | `52183e7` | Work out the last person's part from what's left | 4 | 75 | 4 |
| 2026-12-13 | `6991dc4` | Bring back the capital button on investments owned together | 4 | 30 | 6 |
| 2026-12-13 | `9112698` | Show units per owner on Investments and fill in the parts sheet | 5 | 40 | 13 |
| 2026-12-13 | `94036ee` | 1.31.1: fractions of a share keep up to 8 decimals | 8 | 57 | 14 |
| 2026-12-07 | `f30c512` | 1.31.0: repeating entries priced in another currency, converted on each payment day | 6 | 109 | 6 |
| 2026-12-07 | `f1f63fd` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-12-07 | `1218fa9` | 1.30.5: small update to try the faster downloads | 2 | 7 | 1 |
| 2026-12-07 | `9fe00f5` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-12-07 | `4709428` | Merge remote branch | 0 | 0 | 0 |
| 2026-12-07 | `1bc84e7` | 1.30.4: faster updates (reuse unchanged files, download in parallel); add CLAUDE.md handover | 7 | 259 | 18 |
| 2026-12-01 | `b5d298d` | 1.30.3: owned-together capital on Investments is the parts added up | 4 | 57 | 1 |
| 2026-12-01 | `b3d94bb` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-12-01 | `aceaff2` | Merge main | 0 | 0 | 0 |
| 2026-12-01 | `c0aa5bf` | 1.30.2: units and cost per unit, buys added up, for owned-together parts and any investment's capital | 9 | 369 | 53 |
| 2026-12-01 | `c287992` | Fix merge: keep the 1.30.1 versions of the conflicted files | 5 | 0 | 22 |
| 2026-11-30 | `398cdd4` | Merge main | 0 | 0 | 0 |
| 2026-11-30 | `0fd86e3` | 1.30.1: Owned together stays on through Save; set each person's part of money already in it | 6 | 137 | 3 |
| 2026-11-30 | `84fce33` | 1.30.0: changelog entry and read-only wording for owner-only accounts | 2 | 16 | 2 |
| 2026-11-30 | `846c701` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-30 | `31872e6` | 1.30.0: investments owned together (unit-based split of capital and profit) | 10 | 375 | 19 |
| 2026-11-25 | `875a023` | 1.29.5: delete any account group | 2 | 10 | 2 |
| 2026-11-25 | `4351dff` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `7b9a461` | Groups: delete any group, choosing where its accounts go; new accounts default to an existing group | 2 | 43 | 11 |
| 2026-11-25 | `c6d021c` | Android build: cache Gradle downloads and retry when a download server is busy | 1 | 6 | 5 |
| 2026-11-25 | `ca4b2d5` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `f430b3d` | 1.29.4: Save never undoes Balance now; shared investments show on other phones | 5 | 34 | 10 |
| 2026-11-25 | `b31aea1` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `2210c05` | 1.29.3: account groups used only by archived or deleted accounts can be deleted | 5 | 38 | 5 |
| 2026-11-25 | `5322e38` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `be0fc4b` | 1.29.2: no example-money bar during the tour | 3 | 12 | 13 |
| 2026-11-25 | `38fab1d` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `a57f99b` | 1.29.1: review fixes for sharing, tour and performance | 11 | 118 | 52 |
| 2026-11-25 | `d4d4647` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `d276842` | 1.29.0: How to use runs on example money, much more in depth | 18 | 771 | 134 |
| 2026-11-25 | `e75d4ed` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `4de47d7` | 1.28.1: How to use part for Will my money be enough? | 4 | 189 | 10 |
| 2026-11-25 | `7c9e578` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `746a5cd` | 1.28.0: Family view, who-can-see, shared marker, and sharing fixes | 17 | 559 | 89 |
| 2026-11-25 | `b79307b` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `f6abf0d` | 1.27.1: Add repayment on the Who owes me list opens the full Paid back sheet | 5 | 29 | 12 |
| 2026-11-25 | `d3da21c` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `0c4b7ef` | 1.27.0: shared accounts and family backup | 17 | 1136 | 63 |
| 2026-11-25 | `8c8b417` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `e8fcda9` | 1.26.1: How to use covers every part, with a part picker; tap the invite code to copy | 14 | 407 | 86 |
| 2026-11-25 | `58c8dcd` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `77832ed` | 1.26.0: family sharing, part 2: link phones | 11 | 717 | 17 |
| 2026-11-25 | `12d1e92` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `4640340` | Sync service groundwork: Cloudflare Worker, D1 schema, deploy workflow | 5 | 187 | 0 |
| 2026-11-25 | `edc0109` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `60efb4d` | 1.25.3: pop-ups always release page scrolling when they close | 3 | 26 | 4 |
| 2026-11-25 | `e5dabf6` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `8515819` | 1.25.2: change an account's currency, converting its amounts | 6 | 178 | 8 |
| 2026-11-25 | `b9f5b72` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `5a9d035` | 1.25.1: fill the calculator's Pot today from Investments & wealth | 4 | 48 | 3 |
| 2026-11-25 | `be5d894` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `efd3125` | 1.25.0: Investments & wealth: capital and value per investment account | 10 | 328 | 22 |
| 2026-11-25 | `bafd3df` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `a49945f` | 1.24.0: overall capital for all Bitcoin and all gold | 6 | 167 | 13 |
| 2026-11-25 | `335efea` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-25 | `7ed2e74` | 1.23.6: budget Record ticked handles moves into another currency (BTC) | 3 | 45 | 9 |
| 2026-11-24 | `b4168f9` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-24 | `93ca4fd` | 1.23.5: the first digit typed replaces an amount already there | 4 | 34 | 8 |
| 2026-11-18 | `c08aba0` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-18 | `6bfef8a` | 1.23.4: change the balance from the account's Edit page | 5 | 224 | 164 |
| 2026-11-16 | `b76c7ff` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-16 | `b8c4371` | 1.23.3: Travel split is now Trip split | 10 | 24 | 14 |
| 2026-11-16 | `6f2b34b` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-16 | `74a0b26` | 1.23.2: log each trip bill on its own day | 4 | 122 | 51 |
| 2026-11-16 | `5762478` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-16 | `155adff` | 1.23.1: name paybacks after the friend and the bill or trip | 6 | 58 | 5 |
| 2026-11-16 | `0bd40fe` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-16 | `71e6288` | 1.23.0: money back | 21 | 821 | 92 |
| 2026-11-15 | `4365c3c` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `531746a` | 1.22.2: mark bill splits and trips as settled and hide them | 5 | 61 | 7 |
| 2026-11-15 | `02323a1` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `4c3696f` | 1.22.1: plainer debt summaries | 4 | 14 | 4 |
| 2026-11-15 | `c3ca49f` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `bb57745` | 1.22.0: paybacks as income, and Who owes me summaries | 5 | 231 | 14 |
| 2026-11-15 | `5ea3b6f` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `a7eb9d4` | 1.21.3: Split this bill in detail on the trip's Edit bill screen | 3 | 56 | 32 |
| 2026-11-15 | `fe64dfd` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `d846791` | 1.21.2: bill split shows service charge and VAT apart | 4 | 26 | 7 |
| 2026-11-15 | `80b19a8` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `16effbf` | 1.21.1: data kept safe on iPhone; spreadsheet text stays text | 8 | 92 | 8 |
| 2026-11-15 | `997b71f` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `bd8dbe4` | 1.21.0: trip bills in detail, and more accurate cards (review fixes, second part) | 22 | 377 | 38 |
| 2026-11-15 | `7ef9a40` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `a7bfae5` | 1.20.0: safer numbers (review fixes, first part) | 20 | 702 | 93 |
| 2026-11-15 | `66a4e0c` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `be3d4be` | 1.19.1: a small release to try the update screens | 2 | 10 | 1 |
| 2026-11-15 | `2993df3` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `142ef57` | 1.19.0: What's new after an update, and the full update history | 8 | 523 | 7 |
| 2026-11-15 | `d60a8aa` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `68d0d0f` | 1.18.1: a clear update: download percentage, Updating screen, Updated note | 7 | 225 | 7 |
| 2026-11-15 | `3ded671` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `628a1a1` | 1.18.0: several currencies in cash and top-up cards, exchanges and move fees | 17 | 654 | 93 |
| 2026-11-15 | `d863793` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-15 | `c220b93` | 1.17.1: your own account groups | 12 | 182 | 24 |
| 2026-11-14 | `c3593a7` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-14 | `5bcdaa4` | 1.17.0: quarterly and yearly spending limits | 8 | 196 | 47 |
| 2026-11-13 | `5598238` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `6c40bb5` | 1.16.3: entry screen asks for account, note, date and repeat before the category | 2 | 16 | 17 |
| 2026-11-13 | `c3aabc4` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `b176135` | 1.16.2: record pay early any time | 2 | 23 | 19 |
| 2026-11-13 | `22a8daf` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `45bc81a` | 1.16.1: money paid into a card beyond what is owed is extra to spend | 6 | 48 | 9 |
| 2026-11-13 | `7113649` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `cdba897` | 1.16.0: card instalment plans and card debt | 13 | 275 | 19 |
| 2026-11-13 | `da78b38` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `7e29d38` | 1.15.2: card spending after the statement goes on the next statement | 5 | 67 | 15 |
| 2026-11-13 | `7d8796b` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `6411c4a` | 1.15.1: small bills can be set aside in the same month they are due | 6 | 45 | 20 |
| 2026-11-13 | `aace24f` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `fe0f851` | 1.15.0: card bills set aside in the paying bank; small bills set aside just before | 6 | 152 | 18 |
| 2026-11-13 | `b659293` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `45cadb7` | 1.14.4: Financial is the default theme | 4 | 4 | 4 |
| 2026-11-13 | `3a16703` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-13 | `5f9fd1c` | 1.14.3: chubby fairy for Fantasy, chubby tycoon trio for Financial | 6 | 303 | 8 |
| 2026-11-12 | `c27ea35` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `c4bb57e` | Install steps in the tour, pressed buttons that show, slimmer How to use | 9 | 301 | 20 |
| 2026-11-12 | `d730045` | Remove the old guide page brought back by the merge | 2 | 0 | 141 |
| 2026-11-12 | `02ad355` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `e4ab161` | "How to use" is now a tour that shows where to tap | 10 | 300 | 198 |
| 2026-11-12 | `a50f2ab` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `23db2ca` | Six themes for the app and the calculator, and a "How to use" guide | 25 | 1507 | 391 |
| 2026-11-12 | `3a9ba30` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `e159e00` | Built-in "Will my money be enough?" calculator (English only, offline) | 19 | 3797 | 15 |
| 2026-11-12 | `4f8df05` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `e80e1c8` | Yearly bills build up month by month, with a "Hold in full" switch | 8 | 89 | 7 |
| 2026-11-12 | `c423ae3` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `640c38e` | Payday: full salary in, deductions out, records itself on the day | 13 | 746 | 4 |
| 2026-11-12 | `5c78389` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `6a73073` | More: link to the "Will my money be enough?" retirement calculator | 4 | 17 | 4 |
| 2026-11-12 | `2f48966` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `23f9467` | Tidier Home: shorter scheduled rows, headings, coming-up in limits | 7 | 160 | 34 |
| 2026-11-12 | `8640303` | Remove leftover merge conflict markers | 2 | 0 | 9 |
| 2026-11-12 | `2abf0e0` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `8ea6c41` | Bills you can trust: overdue card line, odd-date and currency warnings | 7 | 140 | 5 |
| 2026-11-12 | `952a4db` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `056950f` | One true Free: bills, then splits, then targets, then Free | 15 | 274 | 49 |
| 2026-11-12 | `bc4befe` | Merge remote-tracking branch 'origin/main' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-12 | `5926279` | Home: show every scheduled payment; limits count what is still to come | 8 | 172 | 21 |
| 2026-11-10 | `f12bbd8` | Merge remote-tracking branch 'origin/claude/epic-meitner-aszo89' into claude/epic-meitner-aszo89 | 0 | 0 | 0 |
| 2026-11-10 | `fd6edae` | Accounts: show free money in red when it is below zero | 3 | 21 | 6 |
| 2026-11-10 | `a19f09e` | Saving targets: drops are permanent, with Put back for mistakes | 6 | 85 | 9 |
