import { describe, expect, it } from 'vitest';
import { buildHousehold, closestRates, guessType, mergeChoices, peopleOf, type HousePerson } from './household';
import type { Category, Tx } from './types';

const cat = (id: string, name: string, group = 'Daily', kind: Category['kind'] = 'expense'): Category => ({
  id,
  profileId: 'p',
  kind,
  name,
  group,
  order: 0,
  archived: false,
});
let n = 0;
const tx = (categoryId: string | undefined, value: number, x: Partial<Tx> = {}): Tx => ({
  id: `t${++n}`,
  profileId: 'p',
  date: '2026-11-10',
  kind: 'expense',
  accountId: 'a',
  amount: value,
  categoryId,
  value,
  valueCurrency: 'THB',
  createdAt: n,
  updatedAt: n,
  ...x,
});
const person = (key: string, name: string, categories: Category[], txs: Tx[]): HousePerson => ({
  key,
  name,
  mine: key === 'a',
  categories,
  txs,
});
const flat = () => ({ perUsd: { USD: 1, THB: 40, EUR: 1 } });
const run = (people: HousePerson[], choices = {}, rates = flat) =>
  buildHousehold(people, choices, '2026-11-01', '2026-11-30', 'THB', rates);

describe('guessing what a category is', () => {
  const g = (name: string, group = '', people: string[] = []) => guessType({ name, group }, people);
  it('puts differently named categories in the same type', () => {
    for (const x of ['Foods', 'Homemade food', 'Eating out', 'Groceries', 'Bubble tea', 'อาหารเช้า', '奶茶'])
      expect(g(x)).toBe('food');
    expect(g('Transportation')).toBe('transport');
    expect(g('Travel')).toBe('travel');
    expect(g('Health & Body Care')).toBe('health');
    expect(g('Shopee VIP')).toBe('subs');
    expect(g('YouTube Premium')).toBe('subs');
    expect(g('One-off Tax')).toBe('tax');
    expect(g('Health insurance')).toBe('tax');
    expect(g('Large Purchase 1')).toBe('shopping');
  });
  it('matches whole words only, and says so when it does not know', () => {
    expect(g('Team outing')).toBeNull();
    expect(g('Scarves')).toBeNull();
    expect(g('Stuff')).toBeNull();
  });
  it('falls back on the group’s name', () => expect(g('Weekly', 'Food&drinks')).toBe('food'));
  it('a category named after someone in the household is a gift', () => {
    expect(g('Robin', 'Daily', ['Alex', 'Robin'])).toBe('gifts');
    expect(g('Robin')).toBeNull();
  });
});

describe('adding up a household', () => {
  it('adds different categories and currencies into shared types', () => {
    const h = run([
      person(
        'a',
        'Alex',
        [cat('f', 'Foods'), cat('s', 'Salary', 'Income', 'income')],
        [tx('f', 100), tx('s', 1000, { kind: 'income' })],
      ),
      person('b', 'Robin', [cat('h', 'Homemade food'), cat('x', 'Stuff')], [tx('h', 5, { valueCurrency: 'EUR' }), tx('x', 50)]),
    ]);
    const food = h.types.find((t) => t.type === 'food')!;
    expect(food.total).toBe(300);
    expect(food.byPerson).toEqual({ a: 100, b: 200 });
    // unknown names still count, under Other
    expect(h.types.find((t) => t.type === 'other')!.cats[0].sorted).toBe(false);
    expect([h.income, h.spending, h.left]).toEqual([1000, 350, 650]);
    expect(h.people.map((p) => p.spending)).toEqual([100, 250]);
    expect(h.types.reduce((s, t) => s + t.total, 0)).toBe(h.spending);
  });
  it('counts an entry on a shared account once, for whoever wrote it', () => {
    const f = [cat('f', 'Foods')];
    const mine = tx('f', 100);
    const copy = { ...mine, remoteAuthor: { id: 'a', name: 'Alex' } };
    expect(run([person('a', 'Alex', f, [mine]), person('b', 'Robin', f, [copy, tx('f', 7)])]).spending).toBe(107);
    // the same person's data on two phones doesn't count twice either
    expect(run([person('a', 'Alex', f, [mine]), person('b', 'Alex', f, [mine])]).spending).toBe(100);
  });
  it('leaves money between them out of the totals', () => {
    const people = [
      person('a', 'Alex', [cat('send', 'Sent home')], [tx('send', 500)]),
      person(
        'b',
        'Robin',
        [cat('got', 'From Alex', 'Income', 'income'), cat('f', 'Foods')],
        [tx('got', 500, { kind: 'income' }), tx('f', 80)],
      ),
    ];
    const h = run(people, { send: { t: 'between', at: 1 }, got: { t: 'between', at: 1 } });
    expect([h.income, h.spending]).toEqual([0, 80]);
    expect([h.between.income, h.between.spending]).toEqual([500, 500]);
  });
  it('ignores moves, takes money back off, and keeps uncategorised entries', () => {
    const h = run([
      person(
        'a',
        'Alex',
        [cat('f', 'Foods')],
        [tx('f', 100), tx('f', -30), tx(undefined, 5), tx('gone', 5), tx(undefined, 900, { kind: 'transfer' })],
      ),
    ]);
    expect(h.spending).toBe(80);
    expect(h.types.find((t) => t.type === 'other')!.total).toBe(10);
  });
  it('says how many entries have no rate', () => {
    const h = run([person('a', 'Alex', [cat('f', 'Foods')], [tx('f', 100, { valueCurrency: 'XXX' })])]);
    expect([h.spending, h.unconverted]).toEqual([0, 1]);
  });
});

it('uses the rates saved closest to the day, so old months stay put', () => {
  const on = closestRates(
    [
      { date: '2026-11-20', perUsd: { THB: 30 } },
      { date: '2026-11-01', perUsd: { THB: 40 } },
    ],
    { perUsd: { USD: 1, THB: 99 } },
  );
  expect(on('2026-10-05').perUsd.THB).toBe(40);
  expect(on('2026-11-03').perUsd.THB).toBe(40);
  expect(on('2026-12-30').perUsd.THB).toBe(30);
  expect(closestRates([], { perUsd: { THB: 99 } })('2026-11-03').perUsd.THB).toBe(99);
});

it('the newest choice wins, whoever made it', () => {
  const m = mergeChoices([
    { x: { t: 'food', at: 1 }, y: { t: 'fun', at: 9 } },
    { x: { t: 'home', at: 2 }, y: { t: 'tax', at: 3 } },
    undefined,
  ]);
  expect([m.x.t, m.y.t]).toEqual(['home', 'fun']);
});

it('a phone’s users: those with entries, and a plain “User 1” goes by the phone’s name', () => {
  const phone = {
    deviceId: 'd',
    name: 'Robin’s phone',
    profiles: [
      { id: 'p', name: 'User 1', order: 0 },
      { id: 'q', name: 'Unused', order: 1 },
    ],
    categories: [],
    txs: [tx(undefined, 5)],
  };
  expect(peopleOf(phone, false).map((p) => p.name)).toEqual(['Robin’s phone']);
  expect(peopleOf({ ...phone, txs: [] }, true).map((p) => p.name)).toEqual(['User 1']);
});
