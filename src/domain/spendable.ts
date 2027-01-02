// Free to spend this month: the accounts ticked as spending money, added up, minus everything in them that is
// already spoken for (bills and card debt set aside, splits, saving targets, and what is still to come this month).
import { accountValue, isLiquid, walletsValue } from './balances';
import { addDays, diffDays, monthEnd, monthKey, monthStart, type ISODate } from './dates';
import { convert, type RateTable } from './fx';
import { occurrencesBetween } from './recurring';
import type { UpcomingItem } from './reserve';
import type { AccountClaims } from './splits';
import { txValue } from './summary';
import type { Account, Recurring, Tx } from './types';

/** Accounts that can be ticked: money that can be spent now. Cards can't (what is owed on them comes off instead). */
export function canBeSpendAccount(a: Account): boolean {
  return !a.archived && !a.removed && a.type !== 'credit' && isLiquid(a);
}

/** What one account has free, its other currencies included, in `target` (null without a price). */
export function accountFree(
  a: Account,
  claims: AccountClaims | undefined,
  wallets: Map<string, number> | undefined,
  rates: RateTable,
  target: string,
): number | null {
  const main = accountValue(a, claims?.free ?? 0, rates, target);
  const extra = walletsValue(wallets, rates, target);
  return main === null || extra === null ? null : main + extra;
}

export interface Spendable {
  /** the ticked accounts that still count */
  accounts: Account[];
  /** what they hold together */
  balance: number;
  /** set aside in them for repeating bills */
  bills: number;
  /** owed on the cards they pay */
  cards: number;
  splits: number;
  targets: number;
  /** still to come this month and not set aside: repeating payments and entries dated later this month */
  planned: number;
  /** balance minus all of the above (negative = short) */
  left: number;
  /** spent from them, and on the cards they pay, this month */
  spent: number;
  /** days left in the month, today included */
  daysLeft: number;
  /** what is left ÷ days left (none when nothing is left) */
  perDay: number | null;
  /** ticked accounts with no price, so not counted */
  missing: string[];
  /** cards with money owed that no account pays: nothing is taken off for them */
  unlinkedCards: Account[];
}

export interface SpendableInput {
  accounts: Account[];
  claims: Map<string, AccountClaims>;
  wallets: Map<string, Map<string, number>>;
  balances: Map<string, number>;
  cardCovered: Map<string, number>;
  upcoming: UpcomingItem[];
  recurring: Recurring[];
  txs: Tx[];
  scheduled: Tx[];
}

/** None when no ticked account is left to count. */
export function spendable(
  ids: string[] | undefined,
  d: SpendableInput,
  today: ISODate,
  rates: RateTable,
  target: string,
): Spendable | null {
  const ticked = d.accounts.filter((a) => ids?.includes(a.id) && canBeSpendAccount(a));
  if (!ticked.length) return null;
  const missing = ticked.filter((a) => accountFree(a, d.claims.get(a.id), d.wallets.get(a.id), rates, target) === null);
  const accounts = ticked.filter((a) => !missing.includes(a));
  const inSet = new Set(accounts.map((a) => a.id));
  const byId = new Map(d.accounts.map((a) => [a.id, a]));
  const recById = new Map(d.recurring.map((r) => [r.id, r]));
  const from = monthStart(monthKey(today));
  const end = monthEnd(monthKey(today));
  const daysLeft = Math.max(1, diffDays(today, end) + 1);
  const value = (n: number, currency: string) => convert(n, currency, target, rates) ?? 0;
  /** the account the money really leaves: a card's spending is paid from its paying account */
  const payer = (id: string) => {
    const a = byId.get(id);
    return a?.type === 'credit' ? a.payFromAccountId : id;
  };
  const fromSet = (id: string) => inSet.has(payer(id) ?? '');
  // moved between two ticked accounts it is still there to spend; paid to a card it is taken off as card debt
  const staysOrCard = (to?: string) => !!to && (inSet.has(to) || byId.get(to)?.type === 'credit');

  let balance = 0;
  let splits = 0;
  let targets = 0;
  for (const a of accounts) {
    const c = d.claims.get(a.id);
    balance += (accountValue(a, c?.balance ?? 0, rates, target) ?? 0) + (walletsValue(d.wallets.get(a.id), rates, target) ?? 0);
    splits += value(c?.splits ?? 0, a.currency);
    targets += value(c?.targets ?? 0, a.currency);
  }

  // set aside, as on the account pages (see reservedByAccount)
  let bills = 0;
  let cards = 0;
  const held = new Map<string, number>();
  for (const u of d.upcoming) {
    if (!u.reserved || !u.reserveAccountId || !inSet.has(u.reserveAccountId)) continue;
    if (byId.get(u.reserveAccountId)?.currency !== u.currency) continue;
    const v = value(u.reserveAmount ?? u.amount, u.currency);
    if (u.source === 'card') cards += v;
    else if (!inSet.has(recById.get(u.refId)?.toAccountId ?? '')) {
      bills += v;
      held.set(u.refId, v);
    }
  }
  // card debt nothing is set aside for yet (no statement day, or a card in another currency) is owed all the same
  const unlinkedCards: Account[] = [];
  for (const c of d.accounts) {
    if (c.type !== 'credit' || c.archived || c.removed) continue;
    const open = -(d.balances.get(c.id) ?? 0) - (d.cardCovered.get(c.id) ?? 0);
    if (open <= 0.005) continue;
    if (!c.payFromAccountId || !byId.has(c.payFromAccountId)) unlinkedCards.push(c);
    else if (inSet.has(c.payFromAccountId)) cards += value(open, c.currency);
  }

  // still to come by the end of the month, less what is already set aside for it
  let planned = 0;
  for (const r of d.recurring) {
    if (!r.active || r.kind === 'income' || !fromSet(r.accountId)) continue;
    if (r.kind === 'transfer' && staysOrCard(r.toAccountId)) continue;
    const start = r.lastPosted ? addDays(r.lastPosted, 1) : r.startDate;
    if (start > end) continue;
    const due = occurrencesBetween(r, start, end).length * value(r.amount, byId.get(r.accountId)!.currency);
    planned += Math.max(0, due - (held.get(r.id) ?? 0));
  }
  for (const t of d.scheduled) {
    if (t.date > end || t.amount <= 0 || !fromSet(t.accountId)) continue;
    if (t.kind === 'expense' || (t.kind === 'transfer' && !staysOrCard(t.toAccountId))) planned += txValue(t, target, rates) ?? 0;
  }

  let spent = 0;
  for (const t of d.txs)
    if (t.kind === 'expense' && t.date >= from && t.date <= end && fromSet(t.accountId)) spent += txValue(t, target, rates) ?? 0;

  const left = balance - bills - cards - splits - targets - planned;
  return {
    accounts,
    balance,
    bills,
    cards,
    splits,
    targets,
    planned,
    left,
    spent: Math.max(0, spent),
    daysLeft,
    perDay: left > 0 ? left / daysLeft : null,
    missing: missing.map((a) => a.name),
    unlinkedCards,
  };
}
