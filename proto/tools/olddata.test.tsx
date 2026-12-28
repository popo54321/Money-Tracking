// Money already on a phone, and backup files from earlier versions, open the same in this version.
// 1. In a copy of the released version: STEP=make FILE=/tmp/a.json writes its backup file of the made-up money.
// 2. In both copies: STEP=open FILE=/tmp/a.json OUT=/tmp/x.json reads that file, starts the app the way a phone does,
//    opens every main page, and writes down everything stored afterwards. The two OUT files should be the same.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRoot } from 'react-dom/client';
import { expect, test } from 'vitest';
import { all, errors, press, q, settle, sleep, tidy } from './harness';

const { STEP, FILE, OUT, LOOK, SOFT } = process.env;
type Rows = Record<string, unknown[]>;

test.runIf(STEP === 'make')('write a backup file', async () => {
  const { seed } = await import('../seed');
  const { buildBackup } = await import('../../src/services/backup');
  await seed('busy');
  writeFileSync(FILE!, JSON.stringify(await buildBackup()));
});

test.runIf(STEP === 'open')('open it', { timeout: 100000 }, async () => {
  const { mainDb, TABLES } = await import('../../src/db/db');
  const { ensureSeeded, migrate } = await import('../../src/db/seed');
  const { parseBackup, restoreBackup, buildBackup } = await import('../../src/services/backup');
  const { setLayout } = await import('../../src/ui/layout');
  const App = (await import('../../src/App')).default;
  const dump = async () => {
    const out: Rows = {};
    for (const t of TABLES) out[t] = await mainDb.table(t).toArray();
    return out;
  };
  await ensureSeeded();
  await restoreBackup(parseBackup(readFileSync(FILE!, 'utf8')));
  const restored = await dump();
  await migrate();
  const { updateSettings } = await import('../../src/db/repo');
  await updateSettings({ guideSeen: true });
  if (SOFT === '1') await updateSettings({ softLook: true } as object);
  setLayout(LOOK === 'new' ? 'new' : 'old');
  document.body.innerHTML = '<div id="root"></div>';
  createRoot(document.getElementById('root')!).render(<App />);
  await settle(80);
  // repeating entries that fell due record themselves just after the app opens
  await sleep(700);
  const heads: Record<string, string> = {};
  const note = (k: string) => (heads[k] = tidy(q('.hero')?.textContent ?? q('.topbar h1')?.textContent ?? ''));
  note('home');
  for (const t of ['accounts', 'summary', 'more']) {
    await press(q(`[data-tour="tab-${t}"]`));
    note(t);
  }
  for (const k of 'recurring bills trips debts budget goals wealth monthClose convert entries categories settings'.split(' ')) {
    await press(q('[data-tour="tab-more"]'));
    await press(q(`[data-tour="tile-${k}"]`));
    note(k);
  }
  await press(q('[data-tour="tab-accounts"]'));
  const names = all('.app .list button.row').map((e) => tidy(e.textContent!));
  for (let i = 0; i < names.length; i++) {
    await press(q('[data-tour="tab-accounts"]'));
    await press(all('.app .list button.row')[i]);
    note(`account ${i}`);
  }
  await sleep(500);
  const again = await buildBackup();
  writeFileSync(OUT!, JSON.stringify({ restored, after: await dump(), heads, names, backup: again.data }));
  expect(errors).toEqual([]);
  const file = JSON.parse(readFileSync(FILE!, 'utf8')).data as Rows;
  for (const t of TABLES)
    if (t !== 'kv')
      expect(new Set(restored[t].map((r) => JSON.stringify(r)))).toEqual(new Set((file[t] ?? []).map((r) => JSON.stringify(r))));
});
