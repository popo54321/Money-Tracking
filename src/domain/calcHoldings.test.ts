import { describe, expect, it } from 'vitest';
import { calcHoldings, usualMonth } from './calcHoldings';
import type { RateTable } from './fx';
import type { Account, Category, Tx } from './types';

const acc = (x: Partial<Account> & Pick<Account, 'id' | 'name'>): Account => ({
  profileId: 'p',
  type: 'investment',
  currency: 'THB',
  group: 'Investments',
  openingBalance: 0,
  openingDate: '2026-01-01',
  includeInNetWorth: true,
  archived: false,
  order: 0,
  ...x,
});
let n = 0;
const move = (x: Partial<Tx>): Tx => ({
  id: String(++n),
  profileId: 'p',
  date: '2026-05-10',
  kind: 'transfer',
  accountId: 'bank',
  amount: 0,
  value: x.amount ?? 0,
  valueCurrency: 'THB',
  createdAt: n,
  updatedAt: n,
  ...x,
});
const rates = { perUsd: { USD: 1, THB: 30, BTC: 0.00001 } } as unknown as RateTable;
const cats = new Map<string, Category>([['div', { id: 'div', name: 'Dividend' } as Category]]);
const run = (accounts: Account[], txs: Tx[], me: string | null = null) =>
  calcHoldings(accounts, txs, cats, rates, 'THB', me, '2026-06-20');

describe('investments for the calculator', () => {
  it('uses the middle one of the last 3 full months', () => {
    const m = (date: string, amount: number) => ({ date, amount });
    expect(
      usualMonth([m('2026-03-01', 500), m('2026-04-01', 500), m('2026-05-31', 90000), m('2026-06-02', 7)], '2026-06-20'),
    ).toBe(500);
    expect(usualMonth([m('2026-04-01', 400), m('2026-05-01', 400)], '2026-06-20')).toBe(400);
    expect(usualMonth([m('2026-05-01', 90000)], '2026-06-20')).toBe(0);
  });

  it('keeps every investment apart, in the main currency, without dividends', () => {
    const r = run(
      [
        acc({ id: 'a', name: 'S&P 500 fund', openingBalance: 1000 }),
        acc({ id: 'b', name: 'US broker', currency: 'USD', openingBalance: 100 }),
        acc({ id: 'old', name: 'Old', openingBalance: 5, archived: true }),
        acc({ id: 'bank', name: 'Bank', type: 'bank', openingBalance: 9999 }),
      ],
      [
        move({ toAccountId: 'a', amount: 200, date: '2026-04-05' }),
        move({ toAccountId: 'a', amount: 200, date: '2026-05-05' }),
        move({ kind: 'income', accountId: 'a', categoryId: 'div', amount: 50, date: '2026-05-06' }),
      ],
    );
    expect(r.map((h) => [h.id, h.value, h.monthly])).toEqual([
      ['a', 1450, 200],
      ['b', 3000, 0],
    ]);
  });

  it('counts all Bitcoin wallets as one, and not a move between them', () => {
    const w = { type: 'crypto', currency: 'BTC' } as const;
    const r = run(
      [acc({ id: 'x', name: 'Exchange', ...w }), acc({ id: 'c', name: 'Cold', openingBalance: 0.1, ...w })],
      [
        move({ toAccountId: 'x', amount: 3000, toAmount: 0.001, date: '2026-04-05' }),
        move({ toAccountId: 'x', amount: 3000, toAmount: 0.001, date: '2026-05-05' }),
        move({ accountId: 'x', toAccountId: 'c', amount: 0.002, toAmount: 0.002, value: 6000, date: '2026-05-06' }),
      ],
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'btc', kind: 'btc', monthly: 3000 });
    expect(r[0].value).toBeCloseTo(0.102 * 3000000, 0);
  });

  it('gives the whole of one owned together and my part of it, and says whose a shared one is', () => {
    const shared = { mine: true, ownerDevice: 'me', ownerName: 'Me', members: ['other'] };
    const co = acc({ id: 'co', name: 'Fund', shared, coOwn: { editors: 'all', owners: { me: 'Me', other: 'Other' } } });
    const theirs = acc({
      id: 't',
      name: 'Theirs',
      openingBalance: 70,
      shared: { mine: false, ownerDevice: 'other', ownerName: 'Other', members: ['me'] },
    });
    const both = (date: string) =>
      move({
        toAccountId: 'co',
        amount: 1000,
        date,
        forWhomParts: [
          { id: 'me', amount: 400 },
          { id: 'other', amount: 600 },
        ],
      });
    const r = run([co, theirs], [both('2026-04-05'), both('2026-05-05')], 'me');
    expect(r[0].value).toBeCloseTo(2000, 6);
    expect(r[0].monthly).toBeCloseTo(1000, 6);
    expect(r[0].mine?.value).toBeCloseTo(800, 6);
    expect(r[0].mine?.monthly).toBeCloseTo(400, 6);
    expect(r[1].mine).toBeUndefined();
    expect(r[1]).toMatchObject({ value: 70, by: 'Other' });
  });

  it('gives the full balance in the main currency when the parts were typed in and one is tiny', () => {
    const usd = acc({
      id: 'usd',
      name: 'US fund',
      currency: 'USD',
      openingBalance: 1000,
      shared: { mine: true, ownerDevice: 'me', ownerName: 'Me', members: ['other'] },
      coOwn: {
        editors: 'owner',
        owners: { me: 'Me', other: 'Other' },
        start: { at: 5, parts: { me: { capital: 9, value: 10, units: 1 }, other: { capital: 900, value: 990, units: 99 } } },
      },
    });
    const later = move({ kind: 'adjust', accountId: 'usd', amount: 100, createdAt: 9, date: '2026-06-01' });
    const [h] = run([usd], [later], 'me');
    expect(h.value).toBeCloseTo(33000, 6);
    expect(h.mine?.value).toBeCloseTo(330, 6);
  });
});
