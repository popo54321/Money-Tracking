// The guided tour finds the same things to point at in both arrangements. Things on a closed tab have no size, as in
// a browser. The calculator's own steps are left out: it runs in a frame of its own that jsdom doesn't load.
import { appendFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { all, open, press, q, settle, sleep, tidy, type Look } from './harness';

Element.prototype.getBoundingClientRect = function (this: Element) {
  const seen = !this.closest('[hidden]');
  return { x: 20, y: 20, left: 20, top: 20, right: 60, bottom: 60, width: seen ? 40 : 0, height: seen ? 40 : 0 } as DOMRect;
};
const PARTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

async function steps(look: Look, part: number): Promise<string[]> {
  await open(look);
  await press(q('[data-tour="tab-more"]'));
  await press(q('[data-tour="tile-guide"]'));
  const b = all('.tour-pick-list .btn')[part];
  if (!b || /enough/i.test(b.textContent ?? '')) return [];
  const out = [tidy(b.textContent!)];
  await press(b);
  let last = '';
  for (let t = 0; t < 260; t++) {
    await sleep(40);
    const title = tidy(q('.tour .tour-title')?.textContent ?? '');
    if (!q('.tour')) break;
    if (title && title !== last && q('.tour-ring, .tour-bubble')) {
      out.push(title);
      last = title;
      await settle();
      await press(all('.tour button').find((x) => /^(Next|Done|Finish)/.test(tidy(x.textContent!))));
    }
  }
  return out;
}
for (const wide of [false, true])
  test.each(PARTS)(`tour part %i, ${wide ? 'computer' : 'phone'}`, { timeout: 60000 }, async (part) => {
    const a = await steps({ layout: 'old' }, part);
    const b = await steps({ layout: 'new', wide }, part);
    // the one step that only the tabs have, on a phone
    const tabs = b.filter((t) => t.includes('Tabs on long pages'));
    expect(tabs.length).toBe(b.some((t) => t.includes('Inside an account')) && !wide ? 1 : 0);
    expect(b.filter((t) => !tabs.includes(t))).toEqual(a);
    if (process.env.OUT) appendFileSync(process.env.OUT, `${wide ? 'computer' : 'phone'} ${part}: ${b.join(' → ')}\n`);
  });
