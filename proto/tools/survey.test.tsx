// Writes every page's controls, text and markup to OUT/<name>.json. LOOK: old|new, WIDE=1, WHO=busy|new, SKIN.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { controls, errors, html, lines, PAGES, unfold, visit, type Look } from './harness';

const e = process.env;
const look: Look = {
  layout: e.LOOK === 'new' ? 'new' : 'old',
  wide: e.WIDE === '1',
  soft: e.SOFT === '1',
  who: e.WHO === 'new' ? 'new' : 'busy',
};
const only = e.ONLY?.split(',');
const out = e.OUT!;
test('survey', { timeout: 280000 }, async () => {
  mkdirSync(out.replace(/[^/]*$/, ''), { recursive: true });
  const res: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(PAGES)) {
    if (only && !only.includes(k)) continue;
    if (p.busy && look.who === 'new') continue;
    const before = errors.length;
    try {
      await visit(k, look);
      const first = html();
      await unfold();
      res[k] = { html: first, controls: controls(), lines: lines(), errors: errors.slice(before) };
    } catch (err) {
      res[k] = { failed: String(err), errors: errors.slice(before) };
    }
  }
  writeFileSync(out, JSON.stringify(res));
  expect(Object.entries(res).filter(([, v]) => (v as { failed?: string }).failed)).toEqual([]);
});
