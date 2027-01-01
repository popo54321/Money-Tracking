// Saving and scheduling entries against a real (in-memory) database.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  postDuePaydays,
  postDueRecurring,
  postOccurrence,
  recordOwed,
  recordPayday,
  saveNewEntry,
  setAccountBalance,
  type TxDraft,
} from './repo';
import { balanceOf } from '../domain/balances';
import type { Account } from '../domain/types';

const rates = { perUsd: { USD: 1, THB: 33.74 } };
const bank: Account = {
  id: 'bank',
  profileId: 'u1',
  name: 'Bank',
  type: 'bank',
  group: 'Bank',
  currency: 'THB',
  openingBalance: 1000,
  openingDate: '2026-11-01',
  includeInNetWorth: true,
  archived: false,
  order: 0,
};
const draft = (date: string): TxDraft => ({
  profileId: 'u1',
  date,
  kind: 'expense',
  accountId: 'bank',
  amount: 209,
  categoryId: 'subs',
  note: 'Spotify',
});
const monthly = { name: 'Spotify', freq: 'month' as const, every: 1, autoPost: true, reserve: true };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await db.accounts.put(bank);
});

describe('repeating entries that start in the future', () => {
  it('are only scheduled: nothing is recorded before the first day', async () => {
    const outcome = await saveNewEntry(draft('2026-11-20'), monthly, rates, 'THB', '2026-11-03');
    expect(outcome).toBe('scheduled');
    expect(await db.txs.count()).toBe(0);
    const [r] = await db.recurring.toArray();
    expect(r.startDate).toBe('2026-11-20');
    expect(r.lastPosted).toBeUndefined();
    // the app opening before the day records nothing
    expect(await postDueRecurring(rates, 'THB', '2026-11-19')).toBe(0);
    expect(await db.txs.count()).toBe(0);
  });

  it('are recorded automatically on the day, once', async () => {
    await saveNewEntry(draft('2026-11-20'), monthly, rates, 'THB', '2026-11-03');
    expect(await postDueRecurring(rates, 'THB', '2026-11-20')).toBe(1);
    expect(await postDueRecurring(rates, 'THB', '2026-11-20')).toBe(0);
    const txs = await db.txs.toArray();
    expect(txs.map((t) => t.date)).toEqual(['2026-11-20']);
  });

  it('starting today records the first one now and the next on its day', async () => {
    expect(await saveNewEntry(draft('2026-11-03'), monthly, rates, 'THB', '2026-11-03')).toBe('saved');
    expect(await db.txs.count()).toBe(1);
    expect((await db.recurring.toArray())[0].lastPosted).toBe('2026-11-03');
    expect(await postDueRecurring(rates, 'THB', '2026-12-02')).toBe(0);
    expect(await postDueRecurring(rates, 'THB', '2026-12-03')).toBe(1);
  });

  it('"Record now" on a future payment records it today and not again on the day', async () => {
    await saveNewEntry(draft('2026-11-20'), monthly, rates, 'THB', '2026-11-03');
    const [r] = await db.recurring.toArray();
    await postOccurrence(r, '2026-11-20', rates, 'THB', '2026-11-03');
    expect((await db.txs.toArray()).map((t) => t.date)).toEqual(['2026-11-03']);
    expect(await postDueRecurring(rates, 'THB', '2026-11-20')).toBe(0);
    expect(await db.txs.count()).toBe(1);
  });

  it('a plain entry is saved as it is', async () => {
    expect(await saveNewEntry(draft('2026-11-25'), null, rates, 'THB', '2026-11-03')).toBe('saved');
    expect(await db.txs.count()).toBe(1);
  });
});

describe('set new balance', () => {
  it('ignores entries dated after the chosen day', async () => {
    await saveNewEntry(draft('2026-11-25'), null, rates, 'THB', '2026-11-03');
    // the bank shows 1,100 today; the future 209 hasn't happened yet
    await setAccountBalance({
      account: bank,
      newBalance: 1100,
      mode: 'adjust',
      date: '2026-11-03',
      today: '2026-11-03',
      rates,
      defaultCurrency: 'THB',
    });
    const txs = await db.txs.toArray();
    expect(balanceOf(bank, txs, '2026-11-03')).toBe(1100);
  });
  // spent 500 on the 5th; on the 10th the bank shows 1,000 more than the app, because income on the 3rd was never logged
  const late = async (mode: 'log' | 'adjust', now: number, pocket?: string) => {
    const { saveTx } = await import('./repo');
    const account: Account = { ...bank, type: 'cash', wallets: ['JPY'] };
    await db.accounts.put(account);
    await saveTx({ ...draft('2026-11-05'), amount: 500, pocket }, rates, 'THB');
    await setAccountBalance({
      account,
      newBalance: now + 1000,
      mode,
      pocket,
      date: '2026-11-03',
      today: '2026-11-10',
      rates,
      defaultCurrency: 'THB',
    });
    const txs = await db.txs.toArray();
    const added = txs.find((t) => t.date === '2026-11-03')!;
    return { account, txs, added };
  };
  it('a difference logged on an earlier day still gives the total typed', async () => {
    const r = await late('log', bank.openingBalance - 500);
    expect([r.added.kind, r.added.amount]).toEqual(['income', 1000]);
    expect(balanceOf(r.account, r.txs, '2026-11-10')).toBe(bank.openingBalance + 500);
  });
  it('the same for an adjustment', async () => {
    const r = await late('adjust', bank.openingBalance - 500);
    expect([r.added.kind, r.added.amount]).toEqual(['adjust', 1000]);
    expect(balanceOf(r.account, r.txs, '2026-11-10')).toBe(bank.openingBalance + 500);
  });
  it('and for another currency in the account', async () => {
    const r = await late('log', -500, 'JPY');
    expect([r.added.kind, r.added.amount, r.added.pocket]).toEqual(['income', 1000, 'JPY']);
  });
});

describe('adding unpaid bill shares to Who owes me', () => {
  const item = (person: string, amount: number, key = `bill:1:${person}`) => ({
    person,
    direction: 'owedToMe' as const,
    amount,
    currency: 'THB',
    date: '2026-11-03',
    note: 'Dinner',
    key,
  });
  it('creates one record per friend and never doubles when added again', async () => {
    expect(await recordOwed('u1', [item('Ann', 300), item('Ben', 450)])).toBe(2);
    await recordOwed('u1', [item('Ann', 320), item('Ben', 450)]);
    const debts = await db.debts.toArray();
    expect(debts).toHaveLength(2);
    const ann = debts.find((d) => d.person === 'Ann')!;
    expect(ann.events).toHaveLength(1);
    expect(ann.events[0].amount).toBe(320);
  });
  it('adds a new bill to the same open record for that friend', async () => {
    await recordOwed('u1', [item('Ann', 300, 'bill:1:Ann')]);
    await recordOwed('u1', [item('ann', 200, 'bill:2:Ann')]);
    const debts = await db.debts.toArray();
    expect(debts).toHaveLength(1);
    expect(debts[0].events.map((e) => e.amount)).toEqual([300, 200]);
  });
});

describe('cash gets its own group', () => {
  it('moves cash out of Bank once, and leaves bank accounts alone', async () => {
    const { migrate } = await import('./seed');
    const base = {
      profileId: 'p',
      currency: 'THB',
      openingBalance: 0,
      openingDate: '2026-11-01',
      includeInNetWorth: true,
      archived: false,
      order: 0,
    };
    await db.kv.delete('migratedCashGroup');
    await db.accounts.bulkPut([
      { ...base, id: 'm1', name: 'Cash', type: 'bank', group: 'Bank' },
      { ...base, id: 'm2', name: 'Wallet', type: 'cash', group: 'Bank' },
      { ...base, id: 'm3', name: 'Kbank', type: 'bank', group: 'Bank' },
    ] as Account[]);
    await migrate();
    expect((await db.accounts.bulkGet(['m1', 'm2', 'm3'])).map((a) => a!.group)).toEqual(['Cash', 'Cash', 'Bank']);
    // a later move back to Bank by the user is kept
    await db.accounts.update('m2', { group: 'Bank' });
    await migrate();
    expect((await db.accounts.get('m2'))!.group).toBe('Bank');
  });
});

describe('undo after deleting', () => {
  it('puts back an account with all its entries and repeating entries exactly', async () => {
    const { recordChanges, deleteAccountCascade } = await import('./repo');
    const base = {
      profileId: 'p',
      currency: 'THB',
      openingBalance: 100,
      openingDate: '2026-11-01',
      includeInNetWorth: true,
      archived: false,
      order: 0,
    };
    await db.accounts.put({ ...base, id: 'u1', name: 'Undo me', type: 'bank', group: 'Bank' } as Account);
    await db.txs.bulkPut(
      [1, 2, 3].map((i) => ({
        id: `ut${i}`,
        profileId: 'p',
        date: '2026-11-02',
        kind: 'expense' as const,
        accountId: 'u1',
        amount: i,
        value: i,
        valueCurrency: 'THB',
        createdAt: i,
        updatedAt: i,
      })),
    );
    await db.recurring.put({
      id: 'ur',
      profileId: 'p',
      name: 'Gym',
      kind: 'expense',
      amount: 9,
      accountId: 'u1',
      freq: 'month',
      every: 1,
      startDate: '2026-11-01',
      autoPost: true,
      reserve: false,
      active: true,
      createdAt: 1,
    });
    const before = JSON.stringify([
      await db.accounts.get('u1'),
      await db.txs.where('accountId').equals('u1').sortBy('id'),
      await db.recurring.get('ur'),
    ]);
    const undo = await recordChanges(() => deleteAccountCascade('u1'));
    expect(await db.accounts.get('u1')).toBeUndefined();
    expect(await db.txs.where('accountId').equals('u1').count()).toBe(0);
    await undo();
    const after = JSON.stringify([
      await db.accounts.get('u1'),
      await db.txs.where('accountId').equals('u1').sortBy('id'),
      await db.recurring.get('ur'),
    ]);
    expect(after).toBe(before);
  });
  it('undoes changes too, and removes anything the action created', async () => {
    const { recordChanges } = await import('./repo');
    await db.debts.put({ id: 'ud', profileId: 'p', person: 'Ann' } as never);
    const undo = await recordChanges(async () => {
      await db.debts.update('ud', { person: 'Changed' });
      await db.debts.put({ id: 'ud2', profileId: 'p', person: 'New' } as never);
    });
    await undo();
    expect((await db.debts.get('ud'))?.person).toBe('Ann');
    expect(await db.debts.get('ud2')).toBeUndefined();
  });
});

describe('category groups', () => {
  it('rename keeps the place and the limit; delete moves categories or removes unused ones', async () => {
    const { renameCategoryGroup, deleteCategoryGroup } = await import('./repo');
    await db.profiles.put({ id: 'gp', name: 'G', order: 0, categoryGroupOrder: ['Fixed', 'Fun'], groupLimits: { Fun: 500 } });
    const c = (id: string, group: string, kind: 'income' | 'expense' = 'expense') =>
      ({ id, profileId: 'gp', kind, name: id, group, order: 0, archived: false }) as const;
    await db.categories.bulkPut([c('g1', 'Fun'), c('g2', 'Fun'), c('g3', 'Fixed'), c('g4', 'Side jobs', 'income')]);
    await db.txs.put({
      id: 'gt',
      profileId: 'gp',
      date: '2026-11-01',
      kind: 'expense',
      accountId: 'a',
      amount: 1,
      categoryId: 'g2',
      value: 1,
      valueCurrency: 'THB',
      createdAt: 1,
      updatedAt: 1,
    });
    await renameCategoryGroup('gp', 'expense', 'Fun', 'Hobbies');
    expect((await db.categories.bulkGet(['g1', 'g2'])).map((x) => x!.group)).toEqual(['Hobbies', 'Hobbies']);
    let p = await db.profiles.get('gp');
    expect(p!.categoryGroupOrder).toEqual(['Fixed', 'Hobbies']);
    expect(p!.groupLimits).toEqual({ Hobbies: 500 });
    // income groups work the same way
    await renameCategoryGroup('gp', 'income', 'Side jobs', 'Extra');
    expect((await db.categories.get('g4'))!.group).toBe('Extra');
    // delete without moving: unused category goes, used one is hidden
    await deleteCategoryGroup('gp', 'expense', 'Hobbies', null);
    expect(await db.categories.get('g1')).toBeUndefined();
    expect((await db.categories.get('g2'))!.archived).toBe(true);
    p = await db.profiles.get('gp');
    expect(p!.groupLimits).toEqual({});
    // delete with moving
    await deleteCategoryGroup('gp', 'expense', 'Fixed', 'Other');
    expect((await db.categories.get('g3'))!.group).toBe('Other');
  });
});

describe('payday', () => {
  const setup = async (payday: Partial<import('../domain/payday').Payday> = {}) => {
    await db.profiles.put({
      id: 'u1',
      name: 'Popo',
      order: 0,
      payday: {
        active: true,
        accountId: 'bank',
        incomeCategoryId: 'salary',
        gross: 60000,
        takeHome: 51920,
        deductCategoryId: 'tax',
        extras: [{ id: 'pf', name: 'Provident fund', amount: 1800, toAccountId: 'pvd' }],
        rule: 'day',
        day: 25,
        fromMonth: '2026-11',
        ...payday,
      },
    });
    await db.accounts.put({ ...bank, id: 'pvd', name: 'Provident fund', openingBalance: 0 });
  };
  it('records itself on the day: the account goes up by the take-home pay, never twice', async () => {
    await setup();
    expect(await postDuePaydays(rates, 'THB', '2026-11-24')).toBe(0);
    expect(await postDuePaydays(rates, 'THB', '2026-11-25')).toBe(1);
    expect(await postDuePaydays(rates, 'THB', '2026-11-25')).toBe(0);
    const txs = await db.txs.toArray();
    expect(balanceOf(bank, txs)).toBe(1000 + 51920);
    expect(balanceOf({ ...bank, id: 'pvd', openingBalance: 0 }, txs)).toBe(1800);
    expect(txs.every((t) => t.date === '2026-11-25')).toBe(true);
    expect((await db.profiles.get('u1'))?.payday?.paidMonth).toBe('2026-11');
  });
  it('"Payday\'s here" records it early, and that month does not record itself again', async () => {
    await setup();
    await recordPayday('u1', '2026-11', '2026-11-21', rates, 'THB', { gross: 62000, takeHome: 53500 });
    expect(await postDuePaydays(rates, 'THB', '2026-11-25')).toBe(0);
    const txs = await db.txs.toArray();
    expect(balanceOf(bank, txs)).toBe(1000 + 53500);
    expect(txs.every((t) => t.date === '2026-11-21')).toBe(true);
    // the next month records itself as usual
    expect(await postDuePaydays(rates, 'THB', '2026-12-25')).toBe(1);
  });
});

describe('instalment plans', () => {
  it('a 10-month plan records 10 payments, one a month, then stops', async () => {
    const buy = { ...draft('2026-11-13'), amount: 1000, note: 'Phone' };
    await saveNewEntry(buy, { ...monthly, name: 'Phone (instalments)', instalments: 10 }, rates, 'THB', '2026-11-13');
    const [r] = await db.recurring.toArray();
    expect([r.instalments, r.endDate]).toEqual([10, '2027-08-13']);
    // two years later, every payment has been recorded and no more
    await postDueRecurring(rates, 'THB', '2028-11-13');
    const paid = await db.txs.where('recurringId').equals(r.id).toArray();
    expect(paid.length).toBe(10);
    expect(paid.map((t) => t.date).sort()[9]).toBe('2027-08-13');
  });
});

describe('account groups', () => {
  it('renaming a group moves its accounts and keeps its place in the order', async () => {
    const { renameAccountGroup, saveAccountGroups } = await import('./repo');
    await db.profiles.put({ id: 'u1', name: 'U', order: 0, accountGroupOrder: ['Credit', 'Bank'] });
    await saveAccountGroups('u1', ['Bank', 'Credit', 'Bank', ' ']);
    expect((await db.profiles.get('u1'))!.accountGroups).toEqual(['Bank', 'Credit']);
    await renameAccountGroup('u1', 'Bank', 'Everyday', ['Bank', 'Credit']);
    const p = (await db.profiles.get('u1'))!;
    expect(p.accountGroups).toEqual(['Everyday', 'Credit']);
    expect(p.accountGroupOrder).toEqual(['Credit', 'Everyday']);
    expect((await db.accounts.get('bank'))!.group).toBe('Everyday');
  });
});

describe('wallets and move fees', () => {
  const cash: Account = { ...bank, id: 'cash', name: 'Cash', type: 'cash', wallets: ['JPY'], openingBalance: 0 };
  it('spending from a wallet is valued from its own currency', async () => {
    const { saveTx } = await import('./repo');
    await db.accounts.put(cash);
    const id = await saveTx(
      { ...draft('2026-11-10'), accountId: 'cash', amount: 1500, pocket: 'JPY' },
      { perUsd: { USD: 1, THB: 32, JPY: 160 } },
      'THB',
    );
    const t = (await db.txs.get(id))!;
    expect([t.pocket, t.value, t.valueCurrency]).toEqual(['JPY', 300, 'THB']);
    // the main currency is stored as no wallet
    const id2 = await saveTx({ ...draft('2026-11-10'), accountId: 'cash', amount: 10, pocket: 'THB' }, rates, 'THB');
    expect((await db.txs.get(id2))!.pocket).toBeUndefined();
  });
  it('setting a wallet’s amount records an adjustment in that wallet', async () => {
    await db.accounts.put(cash);
    await setAccountBalance({
      account: cash,
      pocket: 'JPY',
      newBalance: 5000,
      mode: 'opening',
      date: '2026-11-10',
      today: '2026-11-10',
      rates,
      defaultCurrency: 'THB',
    });
    const [t] = await db.txs.toArray();
    expect([t.kind, t.pocket, t.amount]).toEqual(['adjust', 'JPY', 5000]);
    expect((await db.accounts.get('cash'))!.openingBalance).toBe(0);
  });
  it('a move’s fee is its own spending entry, updated, and deleted with the move', async () => {
    const { saveMoveFee, saveTx, deleteTx } = await import('./repo');
    const moveId = await saveTx(
      {
        profileId: 'u1',
        date: '2026-11-10',
        kind: 'transfer',
        accountId: 'bank',
        toAccountId: 'bank',
        amount: 100,
        toAmount: 100,
      },
      rates,
      'THB',
    );
    const move = { id: moveId, profileId: 'u1', date: '2026-11-10', accountId: 'bank' };
    await saveMoveFee(move, 25, rates, 'THB');
    await saveMoveFee(move, 30, rates, 'THB');
    const fees = (await db.txs.toArray()).filter((t) => t.feeFor === moveId);
    expect(fees.map((t) => [t.kind, t.amount, t.categoryId])).toEqual([['expense', 30, 'movefee-u1']]);
    expect((await db.categories.get('movefee-u1'))!.system).toBe('moveFee');
    await deleteTx(moveId);
    expect(await db.txs.count()).toBe(0);
  });
});

describe('release 1.20 fixes', () => {
  const usd: Account = { ...bank, id: 'usd', name: 'Dollars', currency: 'USD', openingBalance: 0 };
  const r33 = { perUsd: { USD: 1, THB: 33 } };
  const r35 = { perUsd: { USD: 1, THB: 35 } };
  it('editing an entry keeps the value it had: same amount exactly, a new amount at the same rate', async () => {
    const { saveTx } = await import('./repo');
    await db.accounts.put(usd);
    const id = await saveTx({ ...draft('2026-11-03'), accountId: 'usd', amount: 100 }, r33, 'THB');
    expect((await db.txs.get(id))!.value).toBe(3300);
    // months later the rate is 35: editing only the note keeps 3,300
    await saveTx({ ...draft('2026-11-03'), id, accountId: 'usd', amount: 100, note: 'Dinner' }, r35, 'THB');
    expect((await db.txs.get(id))!.value).toBe(3300);
    // a new amount keeps the original rate of 33
    await saveTx({ ...draft('2026-11-03'), id, accountId: 'usd', amount: 120 }, r35, 'THB');
    expect((await db.txs.get(id))!.value).toBe(3960);
  });
  it('a new entry for an earlier day is valued at that day’s saved rate', async () => {
    const { saveTx } = await import('./repo');
    await db.accounts.put(usd);
    await db.prices.put({ date: '2026-01-10', perUsd: { USD: 1, THB: 31 } });
    const id = await saveTx({ ...draft('2026-01-12'), accountId: 'usd', amount: 10 }, r35, 'THB');
    expect((await db.txs.get(id))!.value).toBe(310);
  });
  it('payday moves into an account in another currency arrive converted', async () => {
    await db.accounts.put(usd);
    await db.profiles.put({
      id: 'u1',
      name: 'U',
      order: 0,
      payday: {
        active: true,
        accountId: 'bank',
        gross: 1000,
        takeHome: 670,
        extras: [{ id: 'pf', name: 'Fund', amount: 330, toAccountId: 'usd' }],
        rule: 'day',
        day: 25,
        fromMonth: '2026-11',
      },
    });
    await recordPayday('u1', '2026-11', '2026-11-25', r33, 'THB');
    const move = (await db.txs.toArray()).find((t) => t.kind === 'transfer')!;
    expect([move.amount, move.toAmount]).toEqual([330, 10]);
  });
  it('deleting an account deletes the fees of the moves that go with it', async () => {
    const { saveTx, saveMoveFee, deleteAccountCascade } = await import('./repo');
    await db.accounts.put(usd);
    const moveId = await saveTx(
      { profileId: 'u1', date: '2026-11-10', kind: 'transfer', accountId: 'bank', toAccountId: 'usd', amount: 330, toAmount: 10 },
      r33,
      'THB',
    );
    await saveMoveFee({ id: moveId, profileId: 'u1', date: '2026-11-10', accountId: 'bank' }, 25, r33, 'THB');
    await deleteAccountCascade('usd');
    expect(await db.txs.count()).toBe(0);
  });
  it('fees saved before go into the Move fee category', async () => {
    const { saveTx, moveFeesIntoTheirCategory } = await import('./repo');
    await saveTx({ ...draft('2026-11-10'), amount: 25, categoryId: 'old-fees', feeFor: 'm1' }, rates, 'THB');
    expect(await moveFeesIntoTheirCategory()).toBe(1);
    expect((await db.txs.toArray())[0].categoryId).toBe('movefee-u1');
    expect(await moveFeesIntoTheirCategory()).toBe(0);
  });
});

describe('release 1.21 fixes (storage)', () => {
  it('the last instalment records the rest of the price', async () => {
    const { postDueRecurring } = await import('./repo');
    const buy = { ...draft('2026-09-15'), amount: 3333.33, note: 'Phone' };
    await saveNewEntry(buy, { ...monthly, name: 'Phone', instalments: 3, instalmentTotal: 10000 }, rates, 'THB', '2026-09-15');
    await postDueRecurring(rates, 'THB', '2026-12-31');
    const paid = (await db.txs.toArray()).map((t) => t.amount).sort();
    expect(paid).toEqual([3333.33, 3333.33, 3333.34]);
  });
  it('payday categories count as in use; payday pauses and never records into a missing account', async () => {
    const { categoryInUse, pausePaydaysUsing } = await import('./repo');
    const payday = {
      active: true,
      accountId: 'gone',
      incomeCategoryId: 'salary',
      gross: 100,
      takeHome: 100,
      extras: [],
      rule: 'day' as const,
      day: 1,
      fromMonth: '2026-10',
    };
    await db.profiles.put({ id: 'u1', name: 'U', order: 0, payday });
    expect(await categoryInUse('salary')).toBe(true);
    expect(await postDuePaydays(rates, 'THB', '2026-11-15')).toBe(0);
    await db.profiles.put({ id: 'u1', name: 'U', order: 0, payday: { ...payday, accountId: 'bank' } });
    expect(await pausePaydaysUsing('bank')).toBe(1);
    expect((await db.profiles.get('u1'))!.payday!.active).toBe(false);
  });
});

describe('family link stays on this phone', () => {
  it('is left out of backups, and survives Restore and Erase', async () => {
    const { buildBackup, restoreBackup } = await import('../services/backup');
    const { wipeAll } = await import('./repo');
    const { db } = await import('./db');
    const link = { groupId: 'g', deviceId: 'd', token: 'd.secret', name: 'Po' };
    await db.kv.put({ key: 'syncLink', value: link });
    const b = await buildBackup();
    expect((b.data.kv as { key: string }[]).some((r) => r.key === 'syncLink')).toBe(false);
    // a backup carrying someone else's link must not replace this phone's
    b.data.kv = [...(b.data.kv as object[]), { key: 'syncLink', value: { ...link, deviceId: 'other' } }];
    if (!b.data.profiles?.length) b.data.profiles = [{ id: 'p', name: 'P', order: 0 }];
    await restoreBackup(b);
    expect((await db.kv.get('syncLink'))?.value).toEqual(link);
    await wipeAll();
    expect((await db.kv.get('syncLink'))?.value).toEqual(link);
  });
});

describe('repeating entries priced in another currency', () => {
  it('keep the USD price and convert each payment at that day’s rate', async () => {
    const usd = { ...draft('2026-11-20'), amount: 337.4, origAmount: 10, origCurrency: 'USD' };
    await saveNewEntry(usd, monthly, rates, 'THB', '2026-11-03');
    const [r] = await db.recurring.toArray();
    expect(r.origAmount).toBe(10);
    expect(r.origCurrency).toBe('USD');
    // the baht has weakened by the payment day
    const later = { perUsd: { USD: 1, THB: 35 } };
    expect(await postDueRecurring(later, 'THB', '2026-11-20')).toBe(1);
    const [t] = await db.txs.toArray();
    expect(t.amount).toBe(350);
    expect(t.origAmount).toBe(10);
    expect(t.origCurrency).toBe('USD');
    // what's set aside follows the latest price
    expect((await db.recurring.get(r.id))!.amount).toBe(350);
  });
});
