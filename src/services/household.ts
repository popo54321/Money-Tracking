// Household money: keeps the last copy of the other phones' income and spending on this phone, so the page also works
// offline. It comes from the same family backups as Family view, and follows the same "Who can see" setting. The copy
// has a database of its own: it is never in this phone's backups, and goes when this phone leaves the family.
import Dexie, { type Table } from 'dexie';
import { mainDb } from '../db/db';
import type { Category, Profile, Tx } from '../domain/types';
import type { HouseChoice, HouseChoices } from '../domain/household';

export interface HousePhone {
  deviceId: string;
  name: string;
  joinedAt: number;
  /** when that phone last sent its data */
  updatedAt: number;
  profiles: Profile[];
  categories: Category[];
  /** its own income and spending only */
  txs: Tx[];
  choices: HouseChoices;
}

/** A phone in the family whose money isn't in the household's numbers, and why. */
export interface MissingPhone {
  id: string;
  name: string;
  why: 'hidden' | 'nothing' | 'newer' | 'failed';
}

class HouseDB extends Dexie {
  phones!: Table<HousePhone, string>;
  meta!: Table<{ key: string; value: unknown }, string>;
  constructor() {
    super('money-tracking-household');
    this.version(1).stores({ phones: 'deviceId', meta: 'key' });
  }
}
export const houseDb = new HouseDB();

const CHOICES = 'householdTypes';

export async function myChoices(): Promise<HouseChoices> {
  return ((await mainDb.kv.get(CHOICES))?.value as HouseChoices | undefined) ?? {};
}

/** Remember what a category counts as. It goes out with this phone's family backup, so the others follow. */
export async function setChoice(id: string, t: HouseChoice | 'out'): Promise<void> {
  await mainDb.transaction('rw', mainDb.kv, async () => {
    await mainDb.kv.put({ key: CHOICES, value: { ...(await myChoices()), [id]: { t, at: Date.now() } } });
  });
  const { backupSoon } = await import('./sync');
  backupSoon();
}

export async function forgetHousehold(): Promise<void> {
  await houseDb.transaction('rw', houseDb.phones, houseDb.meta, async () => {
    await houseDb.phones.clear();
    await houseDb.meta.clear();
  });
}

let asking: Promise<void> | null = null;
/** Fetch what is newer on the family's other phones. Throws when the service can't be reached. */
export function refreshHousehold(): Promise<void> {
  asking ??= refresh().finally(() => {
    asking = null;
  });
  return asking;
}

async function refresh(): Promise<void> {
  const { getLink, loadFamily, fetchPhone } = await import('./sync');
  if (!(await getLink())?.token) return forgetHousehold();
  const fam = await loadFamily();
  const others = fam.devices.filter((d) => !d.me);
  const missing: MissingPhone[] = [];
  const have = new Map((await houseDb.phones.toArray()).map((p) => [p.deviceId, p]));
  // left the family, or may no longer be seen: its copy goes from this phone too
  const gone = [...have.keys()].filter((id) => !others.some((d) => d.id === id && d.canView));
  await houseDb.phones.bulkDelete(gone);
  await houseDb.meta.put({ key: 'me', value: { id: fam.deviceId, joinedAt: fam.devices.find((d) => d.me)?.joinedAt ?? 0 } });
  for (const d of others) {
    if (!d.canView) {
      missing.push({ id: d.id, name: d.name, why: 'hidden' });
      continue;
    }
    if (!d.backupAt) {
      missing.push({ id: d.id, name: d.name, why: 'nothing' });
      continue;
    }
    const old = have.get(d.id);
    if (old && old.updatedAt >= d.backupAt) {
      if (old.name !== d.name) await houseDb.phones.update(d.id, { name: d.name });
      continue;
    }
    try {
      const b = await fetchPhone(d.id);
      const rows = <T>(k: 'profiles' | 'categories' | 'txs' | 'kv') => (b.data[k] ?? []) as T[];
      await houseDb.phones.put({
        deviceId: d.id,
        name: d.name,
        joinedAt: d.joinedAt,
        updatedAt: b.updatedAt,
        profiles: rows<Profile>('profiles'),
        categories: rows<Category>('categories'),
        txs: rows<Tx>('txs').filter((t) => (t.kind === 'income' || t.kind === 'expense') && !t.remoteAuthor),
        choices: (rows<{ key: string; value: HouseChoices }>('kv').find((x) => x.key === CHOICES)?.value ?? {}) as HouseChoices,
      });
    } catch (e) {
      // the last copy, if there is one, stays in use
      const newer = e instanceof Error && /newer/.test(e.message);
      if (!old || newer) missing.push({ id: d.id, name: d.name, why: newer ? 'newer' : 'failed' });
    }
  }
  await houseDb.meta.put({ key: 'missing', value: missing });
}
