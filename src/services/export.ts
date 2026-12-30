// Spreadsheet export: every entry as CSV (Settings).
import { decimalsFor, roundTo } from '../domain/money';
import type { Account, Category, Profile, Tx } from '../domain/types';
import { shareFile } from './platform';

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // text starting with = + - @ would be read by Excel as a formula: an apostrophe in front keeps it as text
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function entriesCsv(txs: Tx[], accounts: Account[], categories: Category[], profiles: Profile[]): string {
  const acc = new Map(accounts.map((a) => [a.id, a]));
  const cat = new Map(categories.map((c) => [c.id, c]));
  const prof = new Map(profiles.map((p) => [p.id, p.name]));
  const header = [
    'Date',
    'Profile',
    'Type',
    'Account',
    'Amount',
    'Currency',
    'To account',
    'Amount received',
    'To currency',
    'Category',
    'Group',
    'Value',
    'Value currency',
    'Note',
    'Typed amount',
    'Typed currency',
    'Repeating',
  ];
  const rows = [...txs]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt))
    .map((t) => {
      const a = acc.get(t.accountId);
      const to = t.toAccountId ? acc.get(t.toAccountId) : undefined;
      const c = t.categoryId ? cat.get(t.categoryId) : undefined;
      const kind =
        t.kind === 'expense' && t.amount < 0
          ? 'Money back'
          : { income: 'Income', expense: 'Expense', transfer: 'Transfer', adjust: 'Balance adjustment' }[t.kind];
      return [
        t.date,
        prof.get(t.profileId) ?? t.profileId,
        kind,
        a?.name ?? '?',
        t.amount,
        t.pocket ?? a?.currency ?? '',
        to?.name ?? '',
        t.kind === 'transfer' ? (t.toAmount ?? t.amount) : '',
        to ? (t.toPocket ?? to.currency) : '',
        c?.name ?? '',
        c?.group ?? '',
        roundTo(t.value, decimalsFor(t.valueCurrency)),
        t.valueCurrency,
        t.note ?? '',
        t.origAmount ?? '',
        t.origCurrency ?? '',
        t.recurringId ? 'yes' : '',
      ];
    });
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export async function shareEntriesCsv(name: string, csv: string): Promise<void> {
  await shareFile(name, csv, 'text/csv');
}
