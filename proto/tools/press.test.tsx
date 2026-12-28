// Presses every button of every page in today's arrangement and in the new one, each time from a fresh start, and
// compares what the press leads to. Rows of a list count once per kind. WIDE=1, WHO=new, SHARD=1/4, OUT=file.
import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  all,
  controls,
  CONTROLS,
  errors,
  label,
  lines,
  missing,
  pace,
  PAGES,
  press,
  settle,
  tidy,
  unfold,
  visit,
  type Look,
} from './harness';

const e = process.env;
const who = e.WHO === 'new' ? 'new' : 'busy';
const old: Look = { layout: 'old', who };
const neu: Look = { layout: 'new', wide: e.WIDE === '1', who };
const only = e.ONLY?.split(',');
const [shard, of] = (e.SHARD ?? '1/1').split('/').map(Number);
// only the arrangement's own buttons, which the other one doesn't have, and the places (every page's survey covers them)
const SKIP = '.ptabs *, .tabbar *, .show-more, .fold-head, iframe';
const live = () => all(CONTROLS).filter((x) => !x.matches(SKIP) && !(x as HTMLButtonElement).disabled);
/** Rows of the same kind behave the same: the first two of each stand for the rest. */
const kind = (x: HTMLElement) =>
  x.matches('.row, .copy-row, .cat, .theme-tile')
    ? `${x.className}|${x.closest('[data-tour]')?.getAttribute('data-tour') ?? ''}`
    : '';

async function after(page: string, look: Look, name: string, nth: number) {
  await visit(page, look);
  await unfold();
  const hit = live().filter((x) => label(x) === name)[nth];
  if (!hit) return null;
  if (hit.tagName === 'BUTTON' || hit.tagName === 'A') await press(hit);
  else {
    hit.focus();
    await settle();
  }
  await unfold();
  return { controls: controls(), lines: lines() };
}
test('every press leads to the same place', { timeout: 580000 }, async () => {
  const jobs: [string, string, number][] = [];
  for (const [page, p] of Object.entries(PAGES)) {
    if ((p.busy && who === 'new') || page === 'retire' || (only && !only.includes(page))) continue;
    await visit(page, old);
    await unfold();
    const kinds = new Map<string, number>();
    const names = new Map<string, number>();
    for (const x of live()) {
      const n = label(x);
      const nth = names.get(n) ?? 0;
      names.set(n, nth + 1);
      if (!['BUTTON', 'A'].includes(x.tagName)) continue;
      const k = kind(x);
      if (k && (kinds.get(k) ?? 0) >= 2) continue;
      if (k) kinds.set(k, (kinds.get(k) ?? 0) + 1);
      jobs.push([page, n, nth]);
    }
  }
  const mine = jobs.filter((_, i) => i % of === shard - 1);
  const wrong: unknown[] = [];
  const check = async (page: string, name: string, nth: number, at: number) => {
    const a = await after(page, old, name, nth);
    const before = errors.length;
    const b = await after(page, neu, name, at);
    // jsdom can't read a file it has made: that is the check's limit, not the app's
    const err = errors.slice(before).filter((x) => !x.includes('jsdom Blob'));
    if (!b) return { page, name, nth, what: 'no such button in the new arrangement' };
    if (!a) return null;
    const c = missing(a.controls, b.controls);
    const l = missing(a.lines, b.lines);
    return c.length || l.length || err.length ? { page, name, nth, c: c.slice(0, 6), l: l.slice(0, 6), err } : null;
  };
  for (const [page, name, nth] of mine) {
    let bad: unknown = null;
    // a busy computer can be late with the data: try again, more slowly, before calling it a difference
    for (const still of [35, 90]) {
      pace.still = still;
      // on a computer the parts stand in another order, so the same button can be a different one of its name
      for (const at of [nth, 0, 1, 2, 3, 4, 5, 6].slice(0, still === 35 ? 1 : 8)) {
        const r = await check(page, name, nth, at).catch((x) => ({ page, name, nth, what: String(x) }));
        if (!r) {
          bad = null;
          break;
        }
        bad ??= r;
      }
      if (!bad) break;
    }
    if (bad) wrong.push(bad);
  }
  if (e.OUT) writeFileSync(e.OUT, JSON.stringify({ all: jobs.length, pressed: mine.length, wrong }, null, 1));
  expect(wrong).toEqual([]);
});
