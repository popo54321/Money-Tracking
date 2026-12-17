import { describe, expect, it } from 'vitest';
import { coOwnStatus, restOfParts, splitBetween } from './coown';
import type { Account, Tx } from './types';

const acc: Account = {
  id: 'f',
  profileId: 'p',
  name: 'Fund',
  type: 'investment',
  currency: 'THB',
  group: 'Investments',
  openingBalance: 16000,
  openingDate: '2026-01-01',
  includeInNetWorth: true,
  archived: false,
  order: 0,
  shared: { mine: true, ownerDevice: 'popo', ownerName: 'Popo', members: ['qiqi'] },
  coOwn: { editors: 'all', owners: { popo: 'Popo', qiqi: 'Qiqi' } },
};
let n = 0;
const t = (x: Partial<Tx>): Tx => ({
  id: String(++n),
  profileId: 'p',
  date: '2026-02-01',
  kind: 'transfer',
  accountId: 'bank',
  amount: 0,
  value: 0,
  valueCurrency: 'THB',
  createdAt: n,
  updatedAt: n,
  ...x,
});

describe('an investment owned together', () => {
  it('keeps each person’s capital and profit apart', () => {
    const txs = [
      t({ kind: 'adjust', accountId: 'f', amount: 500, date: '2026-02-01' }), // 16,000 → 16,500
      t({ toAccountId: 'f', amount: 1000000, toAmount: 1000000, date: '2026-03-01', remoteAuthor: { id: 'qiqi', name: 'Qiqi' } }),
      t({ kind: 'adjust', accountId: 'f', amount: 1016500 * 0.05, date: '2026-04-01' }), // market +5%
      t({ toAccountId: 'f', amount: 100000, toAmount: 100000, date: '2026-05-01' }), // Popo adds 100k
    ];
    const s = coOwnStatus(acc, txs, new Map(), 'popo');
    const popo = s.shares.find((x) => x.id === 'popo')!;
    const qiqi = s.shares.find((x) => x.id === 'qiqi')!;
    expect(qiqi.capital).toBeCloseTo(1000000);
    expect(qiqi.value).toBeCloseTo(1050000, 0);
    expect(qiqi.profit).toBeCloseTo(50000, 0);
    expect(popo.capital).toBeCloseTo(116000);
    expect(popo.value).toBeCloseTo(17325 + 100000, 0);
    expect(popo.profit).toBeCloseTo(1325, 0);
    expect(popo.value + qiqi.value).toBeCloseTo(s.value, 2);
  });
  it('taking money out sells only that person’s units', () => {
    const txs = [
      t({ toAccountId: 'f', amount: 16000, toAmount: 16000, remoteAuthor: { id: 'qiqi', name: 'Qiqi' } }),
      t({ kind: 'adjust', accountId: 'f', amount: 3200 }), // 32,000 → 35,200 (+10%)
      t({ accountId: 'f', toAccountId: 'bank', amount: 8800, toAmount: 8800, forWhom: 'qiqi' }), // half of Qiqi's
    ];
    const s = coOwnStatus(acc, txs, new Map(), 'popo');
    const popo = s.shares.find((x) => x.id === 'popo')!;
    const qiqi = s.shares.find((x) => x.id === 'qiqi')!;
    expect(popo.value).toBeCloseTo(17600);
    expect(qiqi.value).toBeCloseTo(8800);
    expect(qiqi.capital).toBeCloseTo(8000);
  });
});

describe('one move shared between people', () => {
  // real units: Popo 100, Qiqi 50, price 12 (account worth 1,800)
  const a: Account = {
    ...acc,
    openingBalance: 1800,
    coOwn: {
      editors: 'all',
      owners: { popo: 'Popo', qiqi: 'Qiqi' },
      start: {
        at: 5,
        parts: { popo: { capital: 1000, value: 1200, units: 100 }, qiqi: { capital: 600, value: 600, units: 50 } },
      },
    },
  };
  const get = (s: ReturnType<typeof coOwnStatus>, id: string) => s.shares.find((x) => x.id === id)!;
  it('buys each person’s units at the same price', () => {
    const txs = [
      t({
        toAccountId: 'f',
        amount: 600,
        toAmount: 600,
        forWhom: 'popo',
        forWhomParts: [
          { id: 'popo', amount: 360 },
          { id: 'qiqi', amount: 240 },
        ],
        createdAt: 11,
        updatedAt: 11,
      }),
    ];
    const s = coOwnStatus(a, txs, new Map(), 'popo');
    expect(get(s, 'popo').units).toBeCloseTo(130);
    expect(get(s, 'popo').capital).toBeCloseTo(1360);
    expect(get(s, 'qiqi').units).toBeCloseTo(70);
    expect(get(s, 'qiqi').capital).toBeCloseTo(840);
    expect(s.unitPrice).toBeCloseTo(12);
  });
  it('sells each person’s units, keeping their cost per unit', () => {
    const txs = [
      t({
        accountId: 'f',
        toAccountId: 'bank',
        amount: 840,
        toAmount: 840,
        forWhom: 'popo',
        forWhomParts: [
          { id: 'popo', amount: 600 },
          { id: 'qiqi', amount: 240 },
        ],
        createdAt: 11,
        updatedAt: 11,
      }),
    ];
    const s = coOwnStatus(a, txs, new Map(), 'popo');
    expect(get(s, 'popo').units).toBeCloseTo(50);
    expect(get(s, 'popo').capital).toBeCloseTo(500); // cost per unit stays 10
    expect(get(s, 'qiqi').units).toBeCloseTo(30);
    expect(get(s, 'qiqi').capital).toBeCloseTo(360); // cost per unit stays 12
    expect(s.value).toBeCloseTo(960);
  });
  it('never sells more units than a person holds', () => {
    const txs = [
      t({
        accountId: 'f',
        toAccountId: 'bank',
        amount: 1200,
        toAmount: 1200,
        forWhom: 'popo',
        forWhomParts: [
          { id: 'popo', amount: 0.01 },
          { id: 'qiqi', amount: 1199.99 },
        ],
        createdAt: 11,
        updatedAt: 11,
      }),
    ];
    const s = coOwnStatus(a, txs, new Map(), 'popo');
    expect(get(s, 'qiqi').units).toBe(0);
    expect(get(s, 'qiqi').capital).toBe(0);
  });
  it('with no split, all of it is the one person’s', () => {
    const txs = [t({ toAccountId: 'f', amount: 120, toAmount: 120, forWhom: 'qiqi', createdAt: 11, updatedAt: 11 })];
    const s = coOwnStatus(a, txs, new Map(), 'popo');
    expect(get(s, 'qiqi').units).toBeCloseTo(60);
    expect(get(s, 'popo').units).toBeCloseTo(100);
  });
});

describe('typing a shared move', () => {
  it('gives the one person not typed the rest', () => {
    expect(splitBetween(['popo', 'qiqi'], { popo: 600 }, 1000)).toEqual({ amounts: { popo: 600, qiqi: 400 }, left: 0 });
  });
  it('says what is not given yet, or too much', () => {
    expect(splitBetween(['a', 'b', 'c'], { a: 100 }, 1000).left).toBe(900);
    expect(splitBetween(['a', 'b'], { a: 1200 }, 1000)).toEqual({ amounts: { a: 1200, b: null }, left: -200 });
    expect(splitBetween(['a', 'b'], { a: 300, b: 300 }, 1000).left).toBe(400);
  });
});

describe('parts set for money already in it', () => {
  it('starts each person from their part, then carries on', () => {
    const a: Account = {
      ...acc,
      openingBalance: 1016000,
      coOwn: {
        editors: 'all',
        owners: { popo: 'Popo', qiqi: 'Qiqi' },
        start: { at: 5, parts: { popo: { capital: 16000, value: 16000 }, qiqi: { capital: 1000000, value: 1000000 } } },
      },
    };
    const txs = [
      t({ kind: 'adjust', accountId: 'f', amount: 50800, createdAt: 10, updatedAt: 10 }), // +5%
      t({ toAccountId: 'f', amount: 100000, toAmount: 100000, createdAt: 11, updatedAt: 11 }), // Popo adds 100k
    ];
    const s = coOwnStatus(a, txs, new Map(), 'popo');
    const popo = s.shares.find((x) => x.id === 'popo')!;
    const qiqi = s.shares.find((x) => x.id === 'qiqi')!;
    expect(qiqi.value).toBeCloseTo(1050000, 0);
    expect(qiqi.capital).toBeCloseTo(1000000);
    expect(popo.value).toBeCloseTo(116800, 0);
    expect(popo.profit).toBeCloseTo(800, 0);
  });
});

describe('parts set as units from a broker', () => {
  it('keeps real units; a top-up buys units at the day’s price', () => {
    // 100 units for Popo at cost 10, 50 for Qiqi at cost 12; account worth 1,800 → price 12
    const a: Account = {
      ...acc,
      openingBalance: 1800,
      coOwn: {
        editors: 'all',
        owners: { popo: 'Popo', qiqi: 'Qiqi' },
        start: {
          at: 5,
          parts: { popo: { capital: 1000, value: 1200, units: 100 }, qiqi: { capital: 600, value: 600, units: 50 } },
        },
      },
    };
    const txs = [t({ toAccountId: 'f', amount: 120, toAmount: 120, createdAt: 11, updatedAt: 11 })]; // Popo buys 10 more
    const s = coOwnStatus(a, txs, new Map(), 'popo');
    expect(s.realUnits).toBe(true);
    expect(s.unitPrice).toBeCloseTo(12);
    const popo = s.shares.find((x) => x.id === 'popo')!;
    const qiqi = s.shares.find((x) => x.id === 'qiqi')!;
    expect(popo.units).toBeCloseTo(110);
    expect(popo.capital).toBeCloseTo(1120);
    expect(qiqi.units).toBeCloseTo(50);
    expect(qiqi.value).toBeCloseTo(600);
  });
});

describe('the last person’s part in the parts sheet', () => {
  it('gets the units and paid that are left', () => {
    const rest = restOfParts([{ units: 2.5, paid: 240 }], { value: 1000, unitPrice: 100, paid: 900 });
    expect(rest).toEqual({ units: 7.5, paid: 660 });
  });
  it('never goes below zero, and needs a price', () => {
    expect(restOfParts([{ units: 20, paid: 5000 }], { value: 1000, unitPrice: 100, paid: 900 })).toEqual({ units: 0, paid: 0 });
    expect(restOfParts([{ units: 1, paid: 1 }], { value: 1000, unitPrice: 0, paid: 900 })).toBeNull();
  });
  it('keeps fractions of a unit', () => {
    expect(restOfParts([{ units: 0.12345678, paid: null }], { value: 100, unitPrice: 50, paid: 0 })?.units).toBe(1.87654322);
  });
});
