// The released app itself (src/main.tsx): it starts in tabs, keeps them on a phone turned on its side, and the
// Softer look switch works, is remembered, and is greyed for the other themes.
import { expect, test } from 'vitest';
import { all, errors, q, press, settle, sleep, tidy } from './harness';

const root = document.documentElement;
const size = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
  Object.defineProperty(window, 'screen', { value: { width: w, height: h }, configurable: true });
  window.dispatchEvent(new Event('resize'));
};
const soft = () => q('[role="switch"][aria-label*="Softer look"]') as HTMLButtonElement;

test('the released app', { timeout: 30000 }, async () => {
  document.body.innerHTML = '<div id="root"></div>';
  size(393, 851);
  await import('../../src/main');
  await sleep(300);
  await settle(80);
  expect(root.className).toBe('nl');
  expect(q('.pbar')).toBeNull();
  size(851, 393);
  expect(root.classList.contains('wide')).toBe(false);
  size(932, 430);
  expect(root.classList.contains('wide')).toBe(false);
  size(1366, 768);
  expect(root.classList.contains('wide')).toBe(true);
  size(393, 851);
  expect(root.classList.contains('wide')).toBe(false);

  const { mainDb } = await import('../../src/db/db');
  const { updateSettings } = await import('../../src/db/repo');
  const saved = async () => (await mainDb.kv.get('settings'))!.value as { softLook?: boolean; skin?: string };
  const tour = await import('../../src/components/Tour');
  tour.endTour();
  await sleep(200);
  await settle(80);
  await press(q('[data-tour="tab-more"]'));
  await press(q('[data-tour="tile-settings"]'));
  await press(all('.ptabs button').find((b) => tidy(b.textContent!) === 'Look'));
  expect(soft().getAttribute('aria-checked')).toBe('false');
  await press(soft());
  await sleep(100);
  expect(root.classList.contains('soft')).toBe(true);
  expect((await saved()).softLook).toBe(true);
  await press(all('.theme-tile').find((b) => /Space/.test(b.textContent!)));
  await sleep(100);
  expect((await saved()).skin).toBe('space');
  expect(soft().disabled).toBe(true);
  await updateSettings({ skin: 'financial' });
  await sleep(100);
  await press(soft());
  await sleep(100);
  expect(root.classList.contains('soft')).toBe(false);
  expect((await saved()).softLook).toBe(false);
  expect(errors).toEqual([]);
});
