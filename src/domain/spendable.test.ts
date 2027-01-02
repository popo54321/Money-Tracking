import { describe, expect, it } from 'vitest';
import { balancesByAccount, walletsByAccount } from './balances';
import type { Goal } from './goals';
import { reservedByAccount, upcomingItems } from './reserve';
import { accountClaims } from './splits';
import { spendable } from './spendable';
import type { Account, Recurring, Tx } from './types';

const rates = { perUsd: { USD: 1, THB: 33 } };
const today = '2026-11-11'; // 20 days left, today included
const acc = (x: Partial<Account> & Pick<Account, 'id'>): Account => ({
  profileId: 'p',
  name: x.id,
  type: 'bank',
  group: 'Bank',
  currency: 'THB',
  openingBalance: 0,
  openingDate: '2026-01-01',
  includeInNetWorth: true,
  archived: false,
  order: 0,
  ...x,
});
let n = 0;
const tx = (x: Partial<Tx> & Pick<Tx, 'accountId' | 'amount'>): Tx => ({
  id: String(n++),
  profileId: 'p',
  date: '2026-11-05',
  kind: 'expense',
  value: x.amount,
  valueCurrency: 'THB',
  createdAt: n,
  updatedAt: n,
  ...x,
});
const rec = (x: Partial<Recurring>): Recurring => ({
  id: 'r',
  profileId: 'p',
  name: 'Bill',
  kind: 'expense',
  amount: 1000,
  accountId: 'spend',
  freq: 'month',
  every: 1,
  startDate: '2026-10-20',
  lastPosted: '2026-10-20',
  autoPost: true,
  reserve: true,
  active: true,
  createdAt: 1,
  ...x,
});
/** the same steps as the app takes (state/app.tsx) */
function run(
  ids: string[],
  accounts: Account[],
  all: Tx[] = [],
  recurring: Recurring[] = [],
  goals: { goal: Goal; saved: number }[] = [],
) {
  const txs = all.filter((t) => t.date <= today);
  const balances = balancesByAccount(accounts, txs);
  const upcoming = upcomingItems(accounts, recurring, txs, today);
  const reserved = reservedByAccount(upcoming, accounts);
  const claims = new Map(
    accounts.map((a) => [a.id, accountClaims(a, balances.get(a.id) ?? 0, reserved.get(a.id) ?? 0, txs, goals)]),
  );
  const cardCovered = new Map<string, number>();
  for (const u of upcoming)
    if (u.source === 'card' && u.reserved && accounts.find((a) => a.id === u.reserveAccountId)?.currency === u.currency)
      cardCovered.set(u.refId, (cardCovered.get(u.refId) ?? 0) + u.amount);
  const input = {
    accounts,
    claims,
    wallets: walletsByAccount(accounts, txs),
    balances,
    cardCovered,
    upcoming,
    recurring,
    txs,
    scheduled: all.filter((t) => t.date > today),
  };
  return { s: spendable(ids, input, today, rates, 'THB'), claims };
}
const spend = acc({ id: 'spend', openingBalance: 20000 });
const card = acc({ id: 'card', type: 'credit', statementDay: 25, dueDay: 10, payFromAccountId: 'spend' });

describe('free to spend this month', () => {
  it('nothing ticked, or only accounts that no longer count: none', () => {
    expect(run([], [spend]).s).toBeNull();
    expect(run(['spend'], [{ ...spend, archived: true }]).s).toBeNull();
    expect(run(['card'], [spend, card]).s).toBeNull();
  });

  it('adds up the ticked accounts only, and shares it over the days left', () => {
    const { s } = run(
      ['spend', 'cash'],
      [spend, acc({ id: 'cash', type: 'cash', openingBalance: 2000 }), acc({ id: 'x', openingBalance: 9 })],
    );
    expect(s!.balance).toBe(22000);
    expect(s!.left).toBe(22000);
    expect(s!.daysLeft).toBe(20);
    expect(s!.perDay).toBe(1100);
  });

  it('takes off bills, card debt, splits and targets, and agrees with Free on the account page', () => {
    const a = { ...spend, splits: [{ id: 's', name: 'Car', base: 3000 }] };
    const goal = { id: 'g', accountId: 'spend', currency: 'THB', done: false, emoji: '', name: 'Trip' } as Goal;
    const { s, claims } = run(
      ['spend'],
      [a, card],
      [tx({ accountId: 'card', amount: 4000 })],
      [rec({})],
      [{ goal, saved: 2000 }],
    );
    expect(s).toMatchObject({ balance: 20000, bills: 1000, cards: 4000, splits: 3000, targets: 2000, planned: 0, left: 10000 });
    expect(s!.left).toBe(claims.get('spend')!.free);
    // bought on the card: spending of the account that pays it
    expect(s!.spent).toBe(4000);
  });

  it('card debt comes off even when the card has no statement day; a card nobody pays is named', () => {
    const debt = [tx({ accountId: 'card', amount: 4000 })];
    expect(run(['spend'], [spend, { ...card, statementDay: undefined }], debt).s!.cards).toBe(4000);
    const loose = run(['spend'], [spend, { ...card, payFromAccountId: undefined }], debt).s!;
    expect(loose.cards).toBe(0);
    expect(loose.unlinkedCards.map((c) => c.id)).toEqual(['card']);
    // paid from an account that isn't ticked: not this money
    const other = run(['spend'], [spend, acc({ id: 'x' }), { ...card, payFromAccountId: 'x' }], debt).s!;
    expect(other.left).toBe(20000);
    expect(other.unlinkedCards).toEqual([]);
  });

  it('takes off what is still to come this month, once', () => {
    // not set aside: due on 20 November
    expect(run(['spend'], [spend], [], [rec({ reserve: false })]).s).toMatchObject({ bills: 0, planned: 1000, left: 19000 });
    // weekly: the next one is set aside, the other two (20 and 27 November) are not
    const weekly = rec({ freq: 'week', amount: 100, startDate: '2026-11-06', lastPosted: '2026-11-06' });
    expect(run(['spend'], [spend], [], [weekly]).s).toMatchObject({ bills: 100, planned: 200, left: 19700 });
    // next month's bill, not set aside, is next month's
    expect(run(['spend'], [spend], [], [rec({ reserve: false, lastPosted: '2026-11-20' })]).s!.left).toBe(20000);
    // entries dated later this month, and not next month's
    const later = [
      tx({ accountId: 'spend', amount: 500, date: '2026-11-20' }),
      tx({ accountId: 'spend', amount: 700, date: '2026-12-02' }),
    ];
    expect(run(['spend'], [spend], later).s).toMatchObject({ planned: 500, left: 19500 });
  });

  it('a move between two ticked accounts takes nothing off', () => {
    const cash = acc({ id: 'cash', type: 'cash' });
    const move = rec({ kind: 'transfer', toAccountId: 'cash' });
    expect(run(['spend', 'cash'], [spend, cash], [], [move]).s!.left).toBe(20000);
    expect(run(['spend'], [spend, cash], [], [move]).s!.left).toBe(19000);
    const later = tx({ accountId: 'spend', toAccountId: 'cash', kind: 'transfer', amount: 800, date: '2026-11-20' });
    expect(run(['spend', 'cash'], [spend, cash], [later]).s!.left).toBe(20000);
    expect(run(['spend'], [spend, cash], [later]).s!.left).toBe(19200);
  });

  it('a payment to the card planned for later is not taken off on top of the debt', () => {
    const all = [
      tx({ accountId: 'card', amount: 4000 }),
      tx({ accountId: 'spend', toAccountId: 'card', kind: 'transfer', amount: 4000, date: '2026-11-20' }),
    ];
    expect(run(['spend'], [spend, card], all).s!.left).toBe(16000);
  });

  it('other currencies count at today’s rate; no rate is named, not guessed', () => {
    const usd = acc({ id: 'usd', currency: 'USD', openingBalance: 100 });
    const odd = acc({ id: 'odd', currency: 'XXX', openingBalance: 100 });
    const { s } = run(['spend', 'usd', 'odd'], [spend, usd, odd]);
    expect(s!.left).toBeCloseTo(23300, 6);
    expect(s!.missing).toEqual(['odd']);
  });

  it('more spoken for than is there: short, with nothing per day', () => {
    const { s } = run(['spend'], [acc({ id: 'spend', openingBalance: 500 })], [], [rec({})]);
    expect(s!.left).toBe(-500);
    expect(s!.perDay).toBeNull();
  });
});
