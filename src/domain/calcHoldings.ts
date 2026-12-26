// What "Will my money be enough?" can take from the app: each investment on its own, with what it's worth now and
// what usually goes in each month. Bitcoin and gold are one line each, however many wallets they're in.
import { accountValue, txDelta } from './balances';
import { coOwnStatus, portions } from './coown';
import { addMonthKey, monthKey, type ISODate } from './dates';
import type { RateTable } from './fx';
import { investmentStatus, isInvestmentAccount, isReturnIncome } from './investments';
import { txValue } from './summary';
import type { Account, Category, Tx } from './types';
import { holdingStatus, isBtcAccount, isGoldAccount } from './wealth';

export interface CalcHolding {
  id: string;
  name: string;
  /** worth now, in the main currency (everyone's parts added up when it's owned together) */
  value: number;
  /** what goes in during a usual month, in the main currency */
  monthly: number;
  /** this person's own part, when it's owned together: the calculator asks which of the two to count */
  mine?: { value: number; monthly: number };
  /** what it is, when that's certain */
  kind?: 'btc' | 'gold';
  /** whose it is, when another phone shares it and it isn't owned together */
  by?: string;
}

/** The middle one of the last 3 full months, so one large top-up or one missed month doesn't count as usual. */
export function usualMonth(moves: { date: ISODate; amount: number }[], today: ISODate): number {
  const months = [1, 2, 3].map((n) => addMonthKey(monthKey(today), -n));
  const sums = months.map((k) => moves.filter((m) => monthKey(m.date) === k).reduce((x, m) => x + m.amount, 0));
  return sums.sort((a, b) => a - b)[1];
}

export function calcHoldings(
  accounts: Account[],
  txs: Tx[],
  categories: Map<string, Category>,
  rates: RateTable,
  currency: string,
  me: string | null,
  today: ISODate,
): CalcHolding[] {
  const live = accounts.filter((a) => !a.archived && !a.removed);
  /** money put in from outside these accounts (not a move between them, a dividend or a market change) */
  const putIn = (t: Tx, ids: Set<string>) =>
    (t.kind === 'transfer' && !!t.toAccountId && ids.has(t.toAccountId) && !ids.has(t.accountId)) ||
    (t.kind === 'income' && ids.has(t.accountId) && !isReturnIncome(categories.get(t.categoryId ?? '')));

  const out: CalcHolding[] = live
    .filter((a) => isInvestmentAccount(a) && !isBtcAccount(a) && !isGoldAccount(a))
    .map((a) => {
      const main = (n: number) => accountValue(a, n, rates, currency) ?? 0;
      const moves = txs.filter((t) => putIn(t, new Set([a.id])));
      const usual = (part: (t: Tx) => number) =>
        usualMonth(
          moves.map((t) => ({ date: t.date, amount: main(part(t)) })),
          today,
        );
      let mine: CalcHolding['mine'];
      if (a.coOwn) {
        const id = me ?? a.shared?.ownerDevice ?? '';
        const share = coOwnStatus(a, txs, categories, id).shares.find((s) => s.id === id);
        const myPart = (t: Tx) =>
          portions(t, t.forWhom ?? t.remoteAuthor?.id ?? id, txDelta(t, a.id))
            .filter(([who]) => who === id)
            .reduce((x, [, n]) => x + n, 0);
        if (share && share.value > 0) mine = { value: main(share.value), monthly: usual(myPart) };
      }
      return {
        id: a.id,
        name: a.name,
        value: main(investmentStatus(a, txs, categories).value),
        monthly: usual((t) => txDelta(t, a.id)),
        ...(mine ? { mine } : {}),
        ...(a.shared && !a.shared.mine && !a.coOwn ? { by: a.shared.ownerName } : {}),
      };
    });

  for (const [kind, name, is] of [
    ['btc', 'Bitcoin', isBtcAccount],
    ['gold', 'Gold', isGoldAccount],
  ] as const) {
    const held = live.filter(is);
    const ids = new Set(held.map((a) => a.id));
    const moves = txs.filter((t) => putIn(t, ids)).map((t) => ({ date: t.date, amount: txValue(t, currency, rates) ?? 0 }));
    out.push({
      id: kind,
      name,
      kind,
      value: holdingStatus(held, txs, rates, currency).value ?? 0,
      monthly: usualMonth(moves, today),
    });
  }
  return out.filter((h) => h.value > 0);
}
