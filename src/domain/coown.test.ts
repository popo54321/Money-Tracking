import { describe, expect, it } from 'vitest';
import { coOwnStatus, matchParts, restOfParts, splitBetween } from './coown';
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
  it('uses the units typed from the broker, even when the last worth is out of date', () => {
    const buy = t({
      toAccountId: 'f',
      amount: 600,
      toAmount: 600,
      forWhom: 'popo',
      forWhomParts: [
        { id: 'popo', amount: 150 },
        { id: 'qiqi', amount: 450 },
      ],
      coUnits: 40, // bought at 15; the app still thinks 12
      createdAt: 11,
      updatedAt: 11,
    });
    const s = coOwnStatus(a, [buy], new Map(), 'popo');
    expect(get(s, 'popo').units).toBeCloseTo(110);
    expect(get(s, 'qiqi').units).toBeCloseTo(80);
    expect(get(s, 'qiqi').capital).toBeCloseTo(1050);
    expect(s.value).toBeCloseTo(2400);
    const sell = t({
      accountId: 'f',
      toAccountId: 'bank',
      amount: 300,
      toAmount: 300,
      forWhom: 'qiqi',
      coUnits: 20,
      createdAt: 12,
    });
    const after = coOwnStatus(a, [buy, sell], new Map(), 'popo');
    expect(get(after, 'qiqi').units).toBeCloseTo(60);
    expect(get(after, 'qiqi').capital).toBeCloseTo(787.5); // a quarter of the units, a quarter of the cost
  });
  it('is right 5 days after a buy logged without updating the value first', () => {
    // the app thinks 12 a unit; the order really bought at 12.5, and 5 days later the price is 13
    const buy = t({ toAccountId: 'f', amount: 500, toAmount: 500, forWhom: 'qiqi', date: '2026-03-01', createdAt: 11 });
    const later = t({ kind: 'adjust', accountId: 'f', amount: 190 * 13 - 2300, date: '2026-03-06', createdAt: 12 });
    const typed = coOwnStatus(a, [{ ...buy, coUnits: 40 }, later], new Map(), 'popo');
    expect(get(typed, 'popo').units).toBeCloseTo(100);
    expect(get(typed, 'qiqi').units).toBeCloseTo(90);
    expect(typed.unitPrice).toBeCloseTo(13);
    expect(get(typed, 'popo').value).toBeCloseTo(1300);
    expect(get(typed, 'qiqi').profit).toBeCloseTo(90 * 13 - 1100);
    // without the units only the split between people is off: the whole account's profit is the same
    const empty = coOwnStatus(a, [buy, later], new Map(), 'popo');
    expect(get(empty, 'qiqi').units).not.toBeCloseTo(90);
    const profit = (s: typeof typed) => s.shares.reduce((x, y) => x + y.profit, 0);
    expect(profit(empty)).toBeCloseTo(profit(typed));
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

describe('matching the broker’s app', () => {
  // Popo 10 units, Qiqi 90, price 12, paid 1,000 in all
  const a: Account = {
    ...acc,
    openingBalance: 1200,
    coOwn: {
      editors: 'all',
      owners: { popo: 'Popo', qiqi: 'Qiqi' },
      start: { at: 5, parts: { popo: { capital: 100, value: 120, units: 10 }, qiqi: { capital: 900, value: 1080, units: 90 } } },
    },
  };
  const now = coOwnStatus(a, [], new Map(), 'popo');
  const after = (parts: ReturnType<typeof matchParts>, value: number, txs: Tx[] = []) =>
    coOwnStatus(
      { ...a, openingBalance: value, coOwn: { ...a.coOwn!, start: { at: 20000, parts: parts! } } },
      txs,
      new Map(),
      'popo',
    );
  const sum = (s: ReturnType<typeof coOwnStatus>, k: 'units' | 'capital' | 'value' | 'profit') =>
    s.shares.reduce((x, y) => x + y[k], 0);

  it('gives the broker’s totals, the difference shared by part', () => {
    const s = after(matchParts(now, { value: 1150, units: 102, paid: 1010 }, null), 1150);
    expect(sum(s, 'units')).toBeCloseTo(102, 8);
    expect(sum(s, 'capital')).toBeCloseTo(1010, 8);
    expect(sum(s, 'profit')).toBeCloseTo(140, 8);
    expect(s.unitPrice).toBeCloseTo(1150 / 102, 8);
    expect(s.shares.find((x) => x.id === 'popo')!.units).toBeCloseTo(10.2, 8);
  });
  it('gives all of the difference to one person, leaving the others alone', () => {
    const s = after(matchParts(now, { value: 1200, units: 99.5, paid: 1003 }, 'qiqi'), 1200);
    const popo = s.shares.find((x) => x.id === 'popo')!;
    const qiqi = s.shares.find((x) => x.id === 'qiqi')!;
    expect([popo.units, popo.capital]).toEqual([10, 100]);
    expect(qiqi.units).toBeCloseTo(89.5, 8);
    expect(qiqi.capital).toBeCloseTo(903, 8);
  });
  it('carries on from there with later moves', () => {
    const later = t({ toAccountId: 'f', amount: 120, toAmount: 120, createdAt: 20001 });
    const s = after(matchParts(now, { value: 1200, units: 100, paid: 1001 }, null), 1200, [later]);
    expect(sum(s, 'units')).toBeCloseTo(110, 8);
    expect(sum(s, 'capital')).toBeCloseTo(1121, 8);
  });
  it('says no when a person would go below zero, or the units are missing', () => {
    expect(matchParts(now, { value: 1200, units: 80, paid: 1000 }, 'popo')).toBeNull();
    expect(matchParts(now, { value: 1200, units: 100, paid: 850 }, 'popo')).toBeNull();
    expect(matchParts(now, { value: 1200, units: null, paid: 1000 }, null)).toBeNull();
    expect(matchParts(now, { value: 1200, units: 0, paid: 1000 }, null)).toBeNull();
  });
  it('works without units, and when units are typed for the first time', () => {
    const plain = { realUnits: false, shares: now.shares.map((s) => ({ ...s, units: s.units * 12 })) };
    const noUnits = matchParts(plain, { value: 1200, units: null, paid: 1100 }, 'popo')!;
    expect(noUnits.popo).toEqual({ capital: 200, value: 120 });
    const first = matchParts(plain, { value: 1200, units: 50, paid: 1000 }, 'popo')!;
    expect(first.popo.units).toBeCloseTo(5, 8);
    expect(first.qiqi.units).toBeCloseTo(45, 8);
  });
  it('corrects buys logged without units, from the final worth and units only', () => {
    // both really bought at 12.5 while the app thought 12: Popo 250 (20 units), Qiqi 750 (60); now 13 a unit
    const buys = [
      t({ toAccountId: 'f', amount: 250, toAmount: 250, forWhom: 'popo', createdAt: 11 }),
      t({ toAccountId: 'f', amount: 750, toAmount: 750, forWhom: 'qiqi', createdAt: 12 }),
    ];
    const guess = coOwnStatus(a, buys, new Map(), 'popo');
    expect(guess.guessed).toEqual({ popo: 250, qiqi: 750 });
    const s = after(matchParts(guess, { value: 180 * 13, units: 180, paid: 2000 }, guess.guessed), 180 * 13);
    const get = (id: string) => s.shares.find((x) => x.id === id)!;
    expect(get('popo').units).toBeCloseTo(30, 8);
    expect(get('qiqi').units).toBeCloseTo(150, 8);
    expect([get('popo').capital, get('qiqi').capital]).toEqual([350, 1650]);
    expect(s.guessed).toEqual({});
  });
  it('leaves people who moved nothing, or typed their units, alone', () => {
    const buys = [
      t({ toAccountId: 'f', amount: 125, toAmount: 125, forWhom: 'popo', coUnits: 10, createdAt: 11 }),
      t({ toAccountId: 'f', amount: 750, toAmount: 750, forWhom: 'qiqi', createdAt: 12 }),
    ];
    const guess = coOwnStatus(a, buys, new Map(), 'popo');
    const parts = matchParts(guess, { value: 2210, units: 170, paid: 1875 }, guess.guessed)!;
    expect(parts.popo.units).toBeCloseTo(20, 8);
    expect(parts.qiqi.units).toBeCloseTo(150, 8);
  });
});
