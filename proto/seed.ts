// Made-up money for the try-out: the tour's example person, plus three months of everyday entries, more accounts and
// a second person, so long lists and full months can be judged. "Someone new" starts with nothing.
import { demoData } from '../src/services/demo';
import { forgetHousehold } from '../src/services/household';
import { FAMILY_LINK } from './family';
import { mainDb as db, TABLES } from '../src/db/db';
import { createProfile, DEFAULT_SETTINGS, ensureSeeded } from '../src/db/seed';
import { addDays, todayISO } from '../src/domain/dates';
import type { Account, Category, Profile, Recurring, Tx } from '../src/domain/types';

export type Who = 'busy' | 'alone' | 'new';

export async function seed(who: Who): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABLES) await db.table(t).clear();
  });
  const settings = { ...DEFAULT_SETTINGS, theme: 'light' as const };
  await forgetHousehold();
  if (who === 'new') {
    await ensureSeeded();
    await db.kv.put({ key: 'settings', value: { ...settings, guideSeen: true } });
    return;
  }
  const d = await demoData();
  const P = (d.profiles![0] as Profile).id;
  (d.profiles![0] as Profile).name = 'Alex';
  const cats = d.categories as Category[];
  const cat = (n: string) => cats.find((c) => c.name === n)!;
  cat('Coffee').limit = 1500;
  cat('Transportation').limit = 3000;
  cat('Travel').limit = 40000;
  cat('Travel').limitPeriod = 'year';
  const today = todayISO();
  const now = Date.now();
  const accounts = d.accounts as Account[];
  // the tour's joint account is linked to a phone; here nothing is linked
  delete accounts.find((a) => a.id === 'd-joint')!.shared;
  const base = accounts[0];
  accounts.push(
    {
      ...base,
      id: 'd-master',
      name: 'Mastercard',
      type: 'credit',
      group: 'Credit',
      openingBalance: 0,
      creditLimit: 40000,
      statementDay: 5,
      dueDay: 25,
      payFromAccountId: 'd-bank',
      order: 7,
    },
    { ...base, id: 'd-rabbit', name: 'Rabbit card', type: 'cash', group: 'Cash', openingBalance: 2700, order: 8 },
    { ...base, id: 'd-emerg', name: 'Emergency fund', openingBalance: 90000, order: 9 },
  );
  for (const a of accounts) a.openingDate = addDays(today, -100);
  const bank = accounts[0];
  bank.openingBalance = 120000;
  accounts.find((a) => a.id === 'd-cash')!.openingBalance = 16000;
  // a small fixed pattern, so every visit shows the same numbers
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const kinds: [string, string[], number, number, string[]][] = [
    ['Lunch', ['Noodles', 'Rice and curry', 'Som tam', 'Sandwich'], 60, 160, ['d-cash', 'd-bank']],
    ['Coffee', ['Latte', 'Americano', 'Iced tea'], 55, 95, ['d-cash', 'd-card']],
    ['Dinner', ['Hot pot', 'Pizza', 'At the market', 'Ramen'], 120, 420, ['d-bank', 'd-card']],
    ['Groceries', ['Big C', 'Tops', 'Fresh market'], 250, 900, ['d-bank', 'd-card']],
    ['Transportation', ['BTS', 'Taxi', 'Grab'], 30, 180, ['d-rabbit', 'd-cash']],
    ['Household', ['Cleaning things', 'Light bulbs'], 90, 400, ['d-bank']],
    ['Movies', ['Cinema'], 220, 320, ['d-card']],
    ['Books', ['Bookshop'], 200, 500, ['d-card']],
  ];
  // the tour's own "Pay" goes: the pay below arrives once a month, and payday adds this month's by itself
  const txs = (d.txs = (d.txs as Tx[]).filter((t) => t.note !== 'Pay')) as Tx[];
  let n = 0;
  const add = (t: Partial<Tx> & Pick<Tx, 'kind' | 'accountId' | 'amount' | 'date'>) =>
    txs.push({
      id: `p-${++n}`,
      profileId: P,
      value: t.amount,
      valueCurrency: 'THB',
      createdAt: now - 9e6 + n,
      updatedAt: now - 9e6 + n,
      ...t,
    } as Tx);
  for (let ago = 92; ago >= 0; ago--) {
    const date = addDays(today, -ago);
    const many = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < many; i++) {
      const k = kinds[Math.floor(rnd() ** 1.5 * kinds.length)];
      add({
        kind: 'expense',
        date,
        categoryId: cat(k[0]).id,
        note: k[1][Math.floor(rnd() * k[1].length)],
        amount: Math.round((k[2] + rnd() * (k[3] - k[2])) / 5) * 5,
        accountId: k[4][Math.floor(rnd() * k[4].length)],
      });
    }
    if (date.endsWith('-25') && date.slice(0, 7) !== today.slice(0, 7))
      add({ kind: 'income', date, accountId: 'd-bank', amount: 45000, categoryId: cat('Salary').id, note: 'Pay' });
    if (date.endsWith('-01'))
      add({ kind: 'expense', date, accountId: 'd-bank', amount: 12000, categoryId: cat('Rent').id, note: 'Rent' });
    if (date.endsWith('-03'))
      add({
        kind: 'expense',
        date,
        accountId: 'd-bank',
        amount: 1180,
        categoryId: cat('Bills').id,
        note: 'Electricity and water',
      });
    if (date.endsWith('-08'))
      add({
        kind: 'transfer',
        date,
        accountId: 'd-bank',
        toAccountId: 'd-card',
        amount: 4200,
        toAmount: 4200,
        note: 'Visa card payment',
      });
    if (date.endsWith('-12'))
      add({
        kind: 'transfer',
        date,
        accountId: 'd-bank',
        toAccountId: 'd-cash',
        amount: 3000,
        toAmount: 3000,
        note: 'Cash machine',
      });
  }
  const rec = d.recurring as Recurring[];
  rec.push(
    { ...rec[0], id: 'd-phone', name: 'Phone', amount: 499, categoryId: cat('Phone').id, startDate: addDays(today, 2) },
    { ...rec[0], id: 'd-net', name: 'Home internet', amount: 690, categoryId: cat('Internet').id, startDate: addDays(today, 11) },
    { ...rec[0], id: 'd-gym', name: 'Gym', amount: 1200, categoryId: cat('Workout').id, startDate: addDays(today, 14) },
  );
  d.kv = [
    {
      key: 'settings',
      value: {
        ...settings,
        activeProfileId: P,
        guideSeen: true,
        lastBackupAt: now - 86400000 * 2,
        watchCurrencies: ['USD', 'JPY'],
      },
    },
    { key: 'migratedGoalRecords', value: true },
    { key: 'migratedCashGroup', value: true },
    { key: 'migratedWealthGroup', value: true },
  ];
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABLES) if (d[t]?.length) await db.table(t).bulkPut(d[t]!);
  });
  // Robin's phone is linked (proto/family.ts answers for the sharing service)
  if (who === 'busy') await db.kv.put({ key: 'syncLink', value: FAMILY_LINK });
  const sam = await createProfile('Sam');
  await db.kv.put({ key: 'protoOther', value: sam.id });
}
