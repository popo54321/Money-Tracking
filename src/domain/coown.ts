// An investment owned together: the account is split into units, like shares in a fund. Money put in buys units at
// that moment's price (what the account is worth ÷ all units), money taken out sells them, and market changes,
// dividends and fees change the price for everyone. So each person keeps their own capital and profit, even with
// the money in one account.
import { txDelta } from './balances';
import { isReturnIncome } from './investments';
import type { Account, Category, Tx } from './types';

export interface CoOwnerShare {
  id: string;
  name: string;
  units: number;
  /** what they put in (less the share of it taken out) */
  capital: number;
  value: number;
  profit: number;
  profitPct: number | null;
  /** part of the whole account (0–1) */
  part: number;
}

export interface CoOwnStatus {
  value: number;
  unitPrice: number;
  /** units are real ones from a broker's app (worth showing), not just the app's own way of sharing */
  realUnits: boolean;
  /** money each person moved in or out since the parts were set, with no units typed (so their units are a guess) */
  guessed: Record<string, number>;
  shares: CoOwnerShare[];
}

/**
 * `me`: this phone's id (its own entries have no author on them). The money already in the account when it was
 * shared belongs to the phone that shares it.
 */
export function coOwnStatus(account: Account, txs: Tx[], categories: Map<string, Category>, me: string): CoOwnStatus {
  const owner = account.shared?.ownerDevice ?? me;
  const names = { ...(account.coOwn?.owners ?? {}) };
  if (!names[owner]) names[owner] = account.shared?.ownerName ?? 'Owner';
  const units = new Map<string, number>();
  const capital = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  let value = account.openingBalance;
  const start = account.coOwn?.start;
  if (!start && value > 0) {
    units.set(owner, value);
    capital.set(owner, account.capital?.amount ?? account.costBasis ?? value);
  }
  const totalUnits = () => [...units.values()].reduce((x, u) => x + u, 0);
  const price = () => {
    const u = totalUnits();
    return u > 1e-9 && value > 0 ? value / u : 1;
  };
  const mine = txs
    .filter((t) => t.accountId === account.id || t.toAccountId === account.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
  if (start) {
    // the parts as they were set: everything before then only built up the value, which is shared out by them
    for (const t of mine) if (t.createdAt <= start.at) value += txDelta(t, account.id);
    // real units from a broker's app are kept as they are (so later top-ups buy real units at the day's price);
    // otherwise the account's value is shared out by what each part was worth
    const real = Object.values(start.parts).some((p) => (p.units ?? 0) > 0);
    const typed = Object.values(start.parts).reduce((x, p) => x + Math.max(0, p.value), 0);
    for (const [id, p] of Object.entries(start.parts)) {
      units.set(id, real ? Math.max(0, p.units ?? 0) : typed > 0 ? (Math.max(0, p.value) / typed) * Math.max(0, value) : 0);
      capital.set(id, Math.max(0, p.capital));
    }
  }
  const realUnits = Object.values(start?.parts ?? {}).some((x) => (x.units ?? 0) > 0);
  const guessed: Record<string, number> = {};
  for (const t of mine) {
    if (start && t.createdAt <= start.at) continue;
    const d = txDelta(t, account.id);
    if (d === 0) continue;
    const who = t.forWhom ?? t.remoteAuthor?.id ?? me;
    if (!names[who]) names[who] = t.remoteAuthor?.name ?? (who === me ? 'You' : 'Someone');
    const between = t.kind === 'transfer' && t.accountId === t.toAccountId;
    const putIn =
      (t.kind === 'transfer' && !between && d > 0) ||
      (t.kind === 'income' && d > 0 && !isReturnIncome(categories.get(t.categoryId ?? '')));
    const takeOut = t.kind === 'transfer' && !between && d < 0;
    if (putIn || takeOut) {
      // every person's portion buys or sells at the same price: the broker's own when its units were typed
      const p = realUnits && t.coUnits && t.coUnits > 0 ? Math.abs(d) / t.coUnits : price();
      for (const [id, amt] of portions(t, who, Math.abs(d))) {
        if (!names[id]) names[id] = 'Someone';
        if (!t.coUnits) guessed[id] = (guessed[id] ?? 0) + amt;
        if (putIn) {
          add(units, id, amt / p);
          add(capital, id, amt);
        } else {
          // sells the person's own units; their capital goes down by the same share
          const have = units.get(id) ?? 0;
          const sell = Math.min(have, amt / p);
          const frac = have > 0 ? sell / have : 0;
          units.set(id, have - sell);
          capital.set(id, (capital.get(id) ?? 0) * (1 - frac));
        }
      }
    }
    // market changes, dividends, interest and fees move the price for everyone
    value += d;
  }
  const p = price();
  const total = totalUnits();
  const ids = [...new Set([owner, ...Object.keys(account.coOwn?.owners ?? {}), ...units.keys()])];
  const shares = ids.map((id) => {
    const u = units.get(id) ?? 0;
    const c = capital.get(id) ?? 0;
    const v = u * p;
    return {
      id,
      name: names[id] ?? 'Someone',
      units: u,
      capital: c,
      value: v,
      profit: v - c,
      profitPct: c > 0 ? (v - c) / c : null,
      part: total > 1e-9 ? u / total : 0,
    };
  });
  return { value, unitPrice: p, realUnits, guessed, shares };
}

/** How much of a move is each person's: its split between people (scaled to what moved), or all of it `who`'s. */
export function portions(t: Tx, who: string, total: number): [string, number][] {
  const parts = (t.forWhomParts ?? []).filter((x) => x.amount > 0);
  const sum = parts.reduce((x, y) => x + y.amount, 0);
  if (!parts.length || sum <= 0) return [[who, total]];
  return parts.map((x) => [x.id, (total * x.amount) / sum]);
}

/**
 * A move shared between people, as typed: everyone's amount but one is typed, and the one left gets the rest.
 * `left`: what is not given to anyone yet (with two or more not typed), or below 0 when the typed amounts are too much.
 */
export function splitBetween(
  who: string[],
  typed: Record<string, number | null | undefined>,
  total: number,
): { amounts: Record<string, number | null>; left: number } {
  const amounts: Record<string, number | null> = {};
  let sum = 0;
  for (const id of who) {
    const v = typed[id];
    amounts[id] = v === null || v === undefined ? null : v;
    sum += Math.max(0, v ?? 0);
  }
  const open = who.filter((id) => amounts[id] === null);
  const rest = Math.round((total - sum) * 1e8) / 1e8;
  if (open.length === 1 && rest >= 0) {
    amounts[open[0]] = rest;
    return { amounts, left: 0 };
  }
  return { amounts, left: rest };
}

/**
 * In the "each person's part" sheet: once every owner but one has their units and cost typed, the last one holds
 * whatever is left of the account at today's price per unit, and paid whatever is left of what went in.
 */
export function restOfParts(
  typed: { units: number | null; paid: number | null }[],
  account: { value: number; unitPrice: number; paid: number },
): { units: number; paid: number } | null {
  if (!(account.unitPrice > 0)) return null;
  const units = typed.reduce((x, t) => x + Math.max(0, t.units ?? 0), 0);
  const paid = typed.reduce((x, t) => x + Math.max(0, t.paid ?? 0), 0);
  const left = Math.max(0, account.value / account.unitPrice - units);
  return {
    units: Math.round(left * 1e8) / 1e8,
    paid: Math.round(Math.max(0, account.paid - paid) * 100) / 100,
  };
}

/**
 * Make the whole account match the broker's app: its total units and total paid are typed, and the difference is
 * given to one person (`whose`), shared by the money each person moved (amounts by person), or shared by everyone in
 * the parts they already have (null). Units null: an account
 * without units, so only what was paid changes. Returns null when it can't be done: nobody has a part yet, or a
 * person would end up below zero.
 */
export function matchParts(
  status: Pick<CoOwnStatus, 'realUnits' | 'shares'>,
  typed: { value: number; units: number | null; paid: number },
  whose: string | Record<string, number> | null,
): Record<string, { capital: number; value: number; units?: number }> | null {
  const { shares, realUnits } = status;
  if (!(shares.reduce((x, s) => x + s.part, 0) > 0) || typed.paid < 0) return null;
  if (typed.units === null ? realUnits : typed.units <= 0) return null;
  const spread = (now: number[], total: number) => {
    const sum = now.reduce((x, n) => x + n, 0);
    if (whose !== null && typeof whose === 'object') {
      const moved = shares.reduce((x, s) => x + (whose[s.id] ?? 0), 0);
      if (moved > 0) return shares.map((s, i) => now[i] + ((total - sum) * (whose[s.id] ?? 0)) / moved);
    } else if (whose !== null) return shares.map((s, i) => (s.id === whose ? now[i] + total - sum : now[i]));
    return shares.map((s, i) => (sum > 0 ? (now[i] / sum) * total : s.part * total));
  };
  const capital = spread(
    shares.map((s) => s.capital),
    typed.paid,
  );
  // units typed for the first time are shared out by part: until then the app's own units mean nothing to a broker
  const units =
    typed.units === null
      ? null
      : spread(
          shares.map((s) => (realUnits ? s.units : s.part * typed.units!)),
          typed.units,
        );
  if ([...capital, ...(units ?? [])].some((n) => n < -1e-6)) return null;
  return Object.fromEntries(
    shares.map((s, i) => {
      const u = units ? Math.max(0, units[i]) : undefined;
      return [
        s.id,
        {
          capital: Math.max(0, capital[i]),
          value: typed.value * (u !== undefined ? u / typed.units! : s.part),
          ...(u !== undefined ? { units: u } : {}),
        },
      ];
    }),
  );
}
