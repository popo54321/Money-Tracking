import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mainDb } from '../db/db';
import { buildBackup } from './backup';
import { houseDb, refreshHousehold, setChoice, myChoices } from './household';
import { leaveFamily, packBackup } from './sync';

let device: Record<string, unknown>;
let views = 0;
let online = true;
const spend = { id: 't1', profileId: 'r', kind: 'expense', date: '2026-11-01', value: 5, valueCurrency: 'EUR' };

beforeEach(async () => {
  views = 0;
  online = true;
  device = { id: 'robin', name: 'Robin’s phone', joinedAt: 2, me: false, canView: true, backupAt: 100 };
  await mainDb.kv.put({ key: 'syncLink', value: { groupId: 'g', deviceId: 'me', token: 'x', name: 'Me' } });
  vi.stubGlobal('fetch', async (url: string) => {
    if (!online) throw new Error('offline');
    const ok = (x: object) => new Response(JSON.stringify({ ok: true, ...x }));
    if (url.includes('/view/')) {
      views++;
      const b = await buildBackup(mainDb);
      b.data = {
        profiles: [{ id: 'r', name: 'Robin', order: 0 }],
        categories: [],
        txs: [spend, { ...spend, id: 't2', kind: 'transfer' }, { ...spend, id: 't3', remoteAuthor: { id: 'me', name: 'Me' } }],
        kv: [{ key: 'householdTypes', value: { c: { t: 'food', at: 1 } } }],
      };
      return ok({ name: 'Robin’s phone', updatedAt: device.backupAt, parts: await packBackup(JSON.stringify(b)) });
    }
    return ok({ groupId: 'g', deviceId: 'me', isOwner: false, max: 10, devices: [{ id: 'me', me: true, joinedAt: 1 }, device] });
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await houseDb.phones.clear();
  await houseDb.meta.clear();
  await mainDb.kv.clear();
});

it('keeps only the other phone’s own income and spending, and downloads it again only when it is newer', async () => {
  await refreshHousehold();
  await refreshHousehold();
  const p = (await houseDb.phones.get('robin'))!;
  expect(p.txs.map((t) => t.id)).toEqual(['t1']);
  expect(p.choices.c.t).toBe('food');
  expect(views).toBe(1);
  device.backupAt = 200;
  await refreshHousehold();
  expect(views).toBe(2);
});

it('offline, the last copy stays', async () => {
  await refreshHousehold();
  online = false;
  await expect(refreshHousehold()).rejects.toThrow();
  expect(await houseDb.phones.count()).toBe(1);
});

it('a phone that may no longer be seen is removed, and named as missing', async () => {
  await refreshHousehold();
  device.canView = false;
  await refreshHousehold();
  expect(await houseDb.phones.count()).toBe(0);
  expect((await houseDb.meta.get('missing'))!.value).toMatchObject([{ id: 'robin', why: 'hidden' }]);
});

it('leaving the family removes the copy, and it is never in a backup', async () => {
  await refreshHousehold();
  expect(JSON.stringify(await buildBackup(mainDb))).not.toContain('Robin');
  await leaveFamily(false);
  expect(await houseDb.phones.count()).toBe(0);
});

it('a choice made here goes into this phone’s backup, so the others follow', async () => {
  await setChoice('c', 'fun');
  await setChoice('d', 'between');
  expect((await myChoices()).c.t).toBe('fun');
  const kv = (await buildBackup(mainDb)).data.kv as { key: string; value: Record<string, { t: string }> }[];
  expect(kv.find((x) => x.key === 'householdTypes')!.value.d.t).toBe('between');
});
