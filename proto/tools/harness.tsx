// Runs the real app without a browser (jsdom), on made-up money, in either arrangement. Used by the checks beside it.
import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';

// a fixed day, so two versions show the same dates and sums
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T10:00:00+07:00') });
const w = window as unknown as Record<string, unknown>;
window.scrollTo = () => undefined;
Element.prototype.scrollIntoView = () => undefined;
w.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
w.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
globalThis.fetch = (() => Promise.reject(new Error('offline'))) as typeof fetch;

export const errors: string[] = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
process.on('unhandledRejection', (e) => errors.push(String(e)));
const quiet = console.error;
console.error = (...a: unknown[]) => {
  const t = a.map(String).join(' ');
  if (/not wrapped in act|not configured to support act|Not implemented/.test(t)) return;
  errors.push(t.slice(0, 300));
  void quiet;
};

export type Look = { layout: 'old' | 'new'; wide?: boolean; soft?: boolean; who?: 'busy' | 'new' };
let root: Root | null = null;
let lastPage = '';

export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
let changed = 0;
new MutationObserver(() => (changed = performance.now())).observe(document, {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
});
/** How long the page has to stay as it is to count as finished (raised when a check is tried again). */
export const pace = { still: 35 };
/** Wait until the page stops changing. */
export async function settle(still = pace.still, max = 3000): Promise<void> {
  const start = performance.now();
  changed = start;
  while (performance.now() - start < max) {
    await sleep(5);
    if (performance.now() - changed >= still && !document.body.textContent!.includes('Loading…')) return;
  }
}

export async function open(look: Look): Promise<void> {
  const { seed } = await import('../seed');
  const { setLayout, setNarrowOnly } = await import('../../src/ui/layout');
  const { updateSettings } = await import('../../src/db/repo');
  const App = (await import('../../src/App')).default;
  root?.unmount();
  root = null;
  // these pages save a moment after a change: let that finish, so nothing of it lands in the fresh data
  await sleep(['bill', 'trip', 'debt', 'bills', 'trips', 'debts'].includes(lastPage) ? 380 : 20);
  document.body.innerHTML = '<div id="root"></div>';
  localStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: look.wide ? 1360 : 393, configurable: true });
  setLayout('old');
  setNarrowOnly(false);
  setLayout(look.layout);
  window.dispatchEvent(new Event('resize'));
  await seed(look.who ?? 'busy');
  if (look.soft) await updateSettings({ softLook: true });
  root = createRoot(document.getElementById('root')!);
  root.render(<App />);
  await settle(pace.still * 2);
  // repeating entries that fell due (December's pay) record themselves just after the app opens
  for (let i = 0; i < 60 && /Payday 25 Dec/.test(document.body.textContent!); i++) await sleep(25);
  await settle();
}

export const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
export const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
export const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
export const label = (e: HTMLElement) =>
  tidy(
    e.getAttribute('aria-label') || e.textContent || (e as HTMLInputElement).placeholder || (e as HTMLInputElement).type || '',
  );

export async function press(e: HTMLElement | null | undefined, what = ''): Promise<void> {
  if (!e) throw new Error(`nothing to press: ${what}`);
  e.click();
  await settle();
}
const byText = (sel: string, re: RegExp) => all(sel).find((e) => re.test(tidy(e.textContent ?? '')));
const tab = (n: string) => press(q(`[data-tour="tab-${n}"]`), `tab ${n}`);
const tile = async (n: string) => {
  await tab('more');
  await press(q(`[data-tour="tile-${n}"]`), `tile ${n}`);
};
const row = (re: RegExp) => press(byText('.app .row', re), String(re));
const TILES = 'recurring bills trips debts budget goals wealth monthClose convert entries categories settings'.split(' ');

/** Every page: how a person gets there. `busy` pages need the made-up entries. */
export const PAGES: Record<string, { go: () => Promise<void>; busy?: boolean }> = {
  home: { go: async () => undefined },
  accounts: { go: () => tab('accounts') },
  summary: { go: () => tab('summary') },
  more: { go: () => tab('more') },
  ...Object.fromEntries(TILES.map((k) => [k, { go: () => tile(k) }])),
  entrySpend: { go: () => press(q('[data-tour="add"]')) },
  entryIncome: { go: () => press(byText('[data-tour="quick"] button', /Income/)) },
  entryMove: { go: () => press(byText('[data-tour="quick"] button', /Move/)) },
  accountNew: { go: async () => (await tab('accounts'), press(q('[data-tour="add-account"]'))) },
  retire: { go: async () => (await tab('more'), press(q('[data-tour="retire"]'))) },
  changelog: { go: async () => (await tile('settings'), press(byText('.app button', /Update history/))) },
  family: { go: async () => (await tile('settings'), press(byText('.app button', /Open Family/))) },
  account: { busy: true, go: async () => (await tab('accounts'), row(/Kbank/)) },
  card: { busy: true, go: async () => (await tab('accounts'), row(/Visa card/)) },
  fund: { busy: true, go: async () => (await tab('accounts'), row(/S&P/)) },
  accountEdit: {
    busy: true,
    go: async () => (await tab('accounts'), await row(/Kbank/), press(q('[aria-label="Edit account"]'))),
  },
  cardEdit: {
    busy: true,
    go: async () => (await tab('accounts'), await row(/Visa card/), press(q('[aria-label="Edit account"]'))),
  },
  fundEdit: { busy: true, go: async () => (await tab('accounts'), await row(/S&P/), press(q('[aria-label="Edit account"]'))) },
  bill: { busy: true, go: async () => (await tile('bills'), press(q('.app .list .row'))) },
  trip: { busy: true, go: async () => (await tile('trips'), press(q('.app .list .row'))) },
  debt: { busy: true, go: async () => (await tile('debts'), press(q('.app .list .row'))) },
  recurringEdit: { busy: true, go: async () => (await tile('recurring'), row(/Rent/)) },
  payday: { busy: true, go: async () => (await tile('recurring'), row(/Payday/)) },
  entryEdit: { busy: true, go: async () => (await tile('entries'), press(q('.app .list button.row:not(.ghost)'))) },
};
export async function visit(page: string, look: Look): Promise<void> {
  await open(look);
  lastPage = page;
  await PAGES[page].go();
  await settle();
}

/** Press everything that only reveals more of what is already there (short lists, folded groups). */
export async function unfold(): Promise<void> {
  for (let i = 0; i < 80; i++) {
    const more = q('.show-more') ?? all('.fold-head[aria-expanded="false"]')[0] ?? byText('.app button', /^Show( \d+)? more$/);
    if (!more) return;
    await press(more);
  }
}
export const CONTROLS =
  '#root button, #root input, #root select, #root textarea, #root a, body > .backdrop button, body > .backdrop input';
export function controls(): string[] {
  return all(CONTROLS).map((e) => `${e.tagName.toLowerCase()}: ${label(e)}`);
}
/** Headings that only folded a part, and the old "Show more": tabs and shorter lists do their job in the new one. */
export const REPLACED = /^(button: )?(▾|▾ 🎯 Limits|▾ 📅 Scheduled|▾ 📈 Charts|🎯 Limits|📅 Scheduled|📈 Charts|Show more)$/;
/** What `before` has and `after` lacks, counting repeats. */
export function missing(before: string[], after: string[]): string[] {
  const n = new Map<string, number>();
  for (const x of after) n.set(x, (n.get(x) ?? 0) + 1);
  return before.filter((x) => {
    const c = n.get(x) ?? 0;
    n.set(x, c - 1);
    return c <= 0 && !REPLACED.test(x);
  });
}
/** Every piece of text, one line for each element that holds words of its own. */
export function lines(): string[] {
  const out: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement;
    if (!p || seen.has(p) || !tidy(n.textContent ?? '')) continue;
    if (/^(SCRIPT|STYLE)$/.test(p.tagName)) continue;
    seen.add(p);
    out.push(
      tidy(
        [...p.childNodes]
          .filter((c) => c.nodeType === 3)
          .map((c) => c.textContent)
          .join(' '),
      ),
    );
  }
  return out;
}
/** The page as a file a picture can be made from: what was typed is written into the boxes. */
export function html(): string {
  all('input, textarea, select').forEach((e) => {
    const i = e as HTMLInputElement;
    if (e.tagName === 'TEXTAREA') e.textContent = i.value;
    else if (i.type === 'checkbox') i.toggleAttribute('checked', i.checked);
    else i.setAttribute('value', i.value);
  });
  const r = document.documentElement;
  return `<html class="${r.className}" data-skin="${r.dataset.skin ?? ''}" data-theme="${r.dataset.theme ?? ''}"><body>${document.body.innerHTML}</body></html>`;
}
