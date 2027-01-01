import { useEffect, useMemo, useState } from 'react';
import {
  AccountPickerButton,
  AmountField,
  CategoryGrid,
  CurrencySheet,
  Field,
  Keypad,
  NoteInput,
  NumberInput,
  Seg,
  ToggleRow,
  Topbar,
  fmtExpr,
  REPLACE_HINT,
  useCalc,
} from '../components/ui';
import { unitValue } from '../domain/balances';
import { convert } from '../domain/fx';
import { decimalsFor, fmtMoney, roundTo } from '../domain/money';
import { describeSchedule, instalmentAmount, instalmentEnd } from '../domain/recurring';
import { fmtDate } from '../domain/dates';
import { splitView } from '../domain/splits';
import { splitBetween } from '../domain/coown';
import { accountCurrencies, WALLET_TYPES, type Account, type Freq, type TxKind } from '../domain/types';
import { db, uid } from '../db/db';
import { deleteTx, saveMoveFee, saveNewEntry, saveTx, setAccountBalance } from '../db/repo';
import { useApp, useData, type Route } from '../state/app';
import { canChangeAmounts, useMyPhone } from '../state/me';
import { MoneyBackForm, MoneyBackList } from '../components/MoneyBack';
import { askDeleteBacks } from '../components/TxRow';
import { moneyBackOn } from '../domain/balances';
import { NewBox } from '../components/Panes';
import { useLayoutState } from '../ui/layout';

type EntryRoute = Extract<Route, { name: 'entry' }>;

function lastAccountKey(profileId: string, kind: string) {
  return `mt:last:${profileId}:${kind}`;
}
function readLast(profileId: string, kind: string): string | undefined {
  try {
    return localStorage.getItem(lastAccountKey(profileId, kind)) ?? undefined;
  } catch {
    return undefined;
  }
}
function writeLast(profileId: string, kind: string, id: string) {
  try {
    localStorage.setItem(lastAccountKey(profileId, kind), id);
  } catch {
    // fine
  }
}

export function Entry({ route }: { route: EntryRoute }) {
  const { profile, rates, currency, today, back, replace, toast, confirm, removeWithUndo } = useApp();
  const { layout, wide } = useLayoutState();
  const inNew = layout === 'new';
  const data = useData();
  const existing = route.id ? data.allTxs.find((t) => t.id === route.id) : undefined;
  // (an account owned together whose amounts only its owner changes can't be picked on the other phones)
  const usable = data.accounts.filter(
    (a) => (!a.archived && canChangeAmounts(a)) || a.id === existing?.accountId || a.id === existing?.toAccountId,
  );
  const myPhone = useMyPhone();

  const initialKind: Exclude<TxKind, 'adjust'> =
    existing && existing.kind !== 'adjust' ? existing.kind : ((route.kind as Exclude<TxKind, 'adjust'>) ?? 'expense');
  const [kind, setKind] = useState<Exclude<TxKind, 'adjust'> | 'adjust'>(existing?.kind ?? initialKind);

  const defaultAccount = (k: string) => {
    const last = readLast(profile.id, k);
    if (last && usable.some((a) => a.id === last)) return last;
    return (usable.find((a) => a.type === 'cash' || a.type === 'bank') ?? usable[0])?.id;
  };

  const [accountId, setAccountId] = useState<string | undefined>(
    existing?.accountId ?? route.accountId ?? defaultAccount(initialKind),
  );
  const [toAccountId, setToAccountId] = useState<string | undefined>(existing?.toAccountId ?? route.toAccountId);
  const acc = accountId ? data.accountById.get(accountId) : undefined;
  const toAcc = toAccountId ? data.accountById.get(toAccountId) : undefined;
  /** the account owned together that this entry puts money into or takes out of */
  const coAcc = [acc, toAcc].find((x) => x?.coOwn) as Account | undefined;

  const startAmount = existing ? (existing.origAmount ?? Math.abs(existing.amount)) : route.amount;
  const calc = useCalc(startAmount ? String(roundTo(startAmount, 8)) : '');
  const [typedCurrency, setTypedCurrency] = useState<string>(
    existing?.origCurrency ?? existing?.pocket ?? route.currency ?? acc?.currency ?? currency,
  );
  const [chargedOverride, setChargedOverride] = useState<number | null>(existing?.origCurrency ? existing.amount : null);
  const [toAmountOverride, setToAmountOverride] = useState<number | null>(existing?.toAmount ?? route.toAmount ?? null);
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.categoryId ?? route.categoryId);
  const [date, setDate] = useState(existing?.date ?? today);
  const [note, setNote] = useState(existing?.note ?? route.note ?? '');
  const [showPad, setShowPad] = useState(!existing);
  // spending or moving from an account with splits: how much comes out of each split (the rest from What's left)
  const [fromSplits, setFromSplits] = useState<Record<string, number>>(() =>
    Object.fromEntries((existing?.fromSplits ?? []).map((f) => [f.splitId, f.amount])),
  );
  const [curOpen, setCurOpen] = useState(false);
  // an account owned together: whose money this is, and (optionally) what it was worth just before
  // one move can be shared between several people, each with their amount (the last person not typed gets the rest)
  const [picked, setPicked] = useState<string[] | null>(
    existing?.forWhomParts?.length ? existing.forWhomParts.map((p) => p.id) : existing?.forWhom ? [existing.forWhom] : null,
  );
  const [partTyped, setPartTyped] = useState<Record<string, number | null>>(() =>
    Object.fromEntries((existing?.forWhomParts ?? []).slice(0, -1).map((p) => [p.id, p.amount])),
  );
  const [worthBefore, setWorthBefore] = useState<number | null>(null);
  const [coUnits, setCoUnits] = useState<number | null>(existing?.coUnits ?? null);

  const [repeat, setRepeat] = useState(false);
  const [freq, setFreq] = useState<Freq>('month');
  const [every, setEvery] = useState(1);
  const [autoPost, setAutoPost] = useState(true);
  const [reserve, setReserve] = useState(true);
  // spending on a credit card can be split into monthly instalments
  const [instal, setInstal] = useState(!!route.instalments);
  const [months, setMonths] = useState(10);

  const amount = calc.value;
  // cash and top-up cards can hold several currencies: the typed currency's wallet is used (never converted)
  const holds = (a: Account | undefined, c: string) => !!a && accountCurrencies(a).includes(c);
  const walletAccount = !!acc && WALLET_TYPES.has(acc.type);
  const accCur = walletAccount && holds(acc, typedCurrency) ? typedCurrency : (acc?.currency ?? currency);
  const pocket = acc && accCur !== acc.currency ? accCur : undefined;
  /** cash and top-up cards that don't hold the typed currency can't be picked */
  // (an entry being edited keeps its own account: older entries were converted before wallets existed)
  const lacks = (a: Account) =>
    existing && a.id === existing.accountId
      ? undefined
      : WALLET_TYPES.has(a.type) && !holds(a, typedCurrency)
        ? `No ${typedCurrency} in it`
        : undefined;
  const foreign = !!acc && acc.type !== 'units' && typedCurrency !== accCur;
  const autoCharged = foreign && amount !== null ? convert(amount, typedCurrency, accCur, rates) : null;
  const charged = foreign ? (chargedOverride ?? autoCharged) : amount;

  // a move into a cash or top-up card goes into one of its currencies (another account's, or this account's own)
  const toHeld = toAcc ? accountCurrencies(toAcc) : [];
  const [toWallet, setToWallet] = useState<string | undefined>(existing?.toPocket ?? route.toWallet);
  const toCur =
    toAcc && toWallet && toHeld.includes(toWallet)
      ? toWallet
      : toAcc && toAcc.id === acc?.id
        ? (toHeld.find((c) => c !== accCur) ?? toAcc.currency)
        : toAcc && WALLET_TYPES.has(toAcc.type) && toHeld.includes(typedCurrency)
          ? typedCurrency
          : (toAcc?.currency ?? currency);
  const toPocket = toAcc && toCur !== toAcc.currency ? toCur : undefined;
  const sameAccount = kind === 'transfer' && !!acc && toAcc?.id === acc.id;
  const transferCross = kind === 'transfer' && !!toAcc && !!acc && toCur !== accCur;
  const autoTo = useMemo(() => {
    if (!transferCross || charged === null || !acc || !toAcc) return null;
    const v1 = pocket ? convert(1, pocket, 'USD', rates) : unitValue(acc, rates, 'USD');
    const v2 = toPocket ? convert(1, toPocket, 'USD', rates) : unitValue(toAcc, rates, 'USD');
    if (v1 === null || v2 === null || v2 === 0) return null;
    return roundTo((charged * v1) / v2, decimalsFor(toCur));
  }, [transferCross, charged, acc, toAcc, rates, pocket, toPocket, toCur]);
  // a move can carry a fee (spending from the same account and currency)
  const existingFee = existing ? data.allTxs.find((t) => t.feeFor === existing.id) : undefined;
  // money back on this spending (friends paying their share, refunds)
  const backs = existing && existing.kind === 'expense' && existing.amount > 0 ? (data.moneyBack.get(existing.id) ?? []) : [];
  const backTotal = existing && backs.length ? moneyBackOn(existing, backs, (id) => data.accountById.get(id)?.currency) : 0;
  const [fee, setFee] = useState<number | null>(existingFee?.amount ?? null);
  // the account picked (often the last one used) doesn't hold the currency typed: pick again
  useEffect(() => {
    if (acc && lacks(acc)) {
      setAccountId(undefined);
      toast(`${acc.name} has no ${typedCurrency}. Pick another account.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedCurrency, accountId]);
  const toAmount = transferCross ? (toAmountOverride ?? autoTo) : charged;
  const takeSplits = (kind === 'expense' || kind === 'transfer') && !!acc?.splits?.length;
  const splitRows = takeSplits
    ? splitView(
        acc!,
        data.balances.get(acc!.id) ?? 0,
        data.txs.filter((t) => t.id !== existing?.id),
        [],
      )
    : null;
  const canInstal = !existing && kind === 'expense' && acc?.type === 'credit';
  const instalOn = canInstal && instal;
  const takenFromSplits = takeSplits ? Object.values(fromSplits).reduce((x, v) => x + (v || 0), 0) : 0;
  const fromLeft = (charged ?? 0) - takenFromSplits;
  // owned together: whose money this is, and how much of it each person's when it is shared between them
  const ownerIds = Object.keys(coAcc?.coOwn?.owners ?? {});
  const rank = (id: string) => (ownerIds.includes(id) ? ownerIds.indexOf(id) : ownerIds.length);
  const who = [...(picked ?? (myPhone?.id ? [myPhone.id] : []))].sort((x, y) => rank(x) - rank(y));
  const coMoves = !!coAcc && (kind === 'transfer' || kind === 'income');
  const coTotal =
    coAcc && kind === 'transfer' && coAcc.id === toAcc?.id && coAcc.id !== acc?.id ? (toAmount ?? 0) : (charged ?? 0);
  const coSplit = coMoves && who.length > 1 ? splitBetween(who, partTyped, coTotal) : null;
  // with a broker's units, a move can carry the exact units it bought or sold (still in the broker's order history),
  // so nobody has to know what the account was worth at that moment. Moves from before the parts were set don't count.
  const coStart = coAcc?.coOwn?.start;
  const hasUnits =
    coMoves &&
    Object.values(coStart?.parts ?? {}).some((p) => (p.units ?? 0) > 0) &&
    !(existing && existing.createdAt <= coStart!.at);
  const coSells = kind === 'transfer' && coAcc?.id === acc?.id;
  const toggleWho = (id: string) => {
    if (!who.includes(id)) setPicked([...who, id]);
    else if (who.length > 1) setPicked(who.filter((x) => x !== id));
  };

  const switchKind = (k: Exclude<TxKind, 'adjust'>) => {
    setKind(k);
    setCategoryId(undefined);
    if (!existing && !route.accountId) {
      const d = defaultAccount(k);
      if (d) {
        setAccountId(d);
        setTypedCurrency(data.accountById.get(d)?.currency ?? currency);
      }
    }
  };

  const pickAccount = (id: string) => {
    setAccountId(id);
    const a = data.accountById.get(id);
    // a cash or top-up card holding the typed currency keeps it; other accounts switch to their own currency
    if (a && a.type !== 'units' && !(WALLET_TYPES.has(a.type) && holds(a, typedCurrency))) setTypedCurrency(a.currency);
    setChargedOverride(null);
    setToAmountOverride(null);
  };

  const save = async () => {
    if (amount === null || amount === 0) {
      toast('Type an amount first 🧮');
      setShowPad(true);
      return;
    }
    if (!acc) {
      toast('Choose an account 👛');
      return;
    }
    if (kind === 'transfer') {
      if (!toAcc) return toast('Choose where the money goes 👛');
      if (toAcc.id === acc.id && toCur === accCur) return toast('Pick two different accounts, or two different currencies');
      if (fee !== null && fee < 0) return toast('A fee can’t be below 0');
      if (toAmount === null) return toast('Type how much arrives');
    } else if ((kind === 'income' || kind === 'expense') && !categoryId) {
      toast('Pick a category 🏷️');
      return;
    }
    if (charged === null) {
      toast(`No exchange rate for ${typedCurrency}. Type the amount charged.`);
      return;
    }
    if (takeSplits && fromLeft < -0.005) return toast('The splits add up to more than the amount');
    if (coSplit) {
      if (coSplit.left < -0.005) return toast('The people’s amounts add up to more than the amount');
      if (coSplit.left > 0.005) return toast(`Say whose the other ${fmtMoney(coSplit.left, coAcc!.currency)} is 👥`);
    }
    if (backTotal > 0.005 && kind === 'expense' && charged !== null && charged + 0.005 < backTotal) {
      const ok = await confirm({
        title: 'Less than what came back?',
        message: `${fmtMoney(backTotal, accCur)} already came back for this spending, more than ${fmtMoney(charged, accCur)}. Save anyway?`,
        ok: 'Save',
      });
      if (!ok) return;
    }
    if (instalOn && months < 2) return toast('Instalments need at least 2 months');
    const plan = instalOn ? Math.round(months) : 0;
    const draft = {
      // a new move gets its id now, so its fee can point to it
      id: existing?.id ?? (kind === 'transfer' && !repeat ? uid() : undefined),
      profileId: profile.id,
      date,
      kind,
      accountId: acc.id,
      amount:
        kind === 'adjust'
          ? existing && existing.amount < 0
            ? -Math.abs(amount)
            : amount
          : plan
            ? instalmentAmount(charged, plan)
            : charged,
      toAccountId: kind === 'transfer' ? toAcc?.id : undefined,
      toAmount: kind === 'transfer' ? (toAmount ?? charged) : undefined,
      pocket,
      toPocket: kind === 'transfer' ? toPocket : undefined,
      categoryId,
      note,
      forWhom: coAcc ? who[0] : undefined,
      forWhomParts: coSplit ? who.map((id) => ({ id, amount: coSplit.amounts[id] ?? 0 })) : undefined,
      coUnits: coMoves ? (coUnits ?? undefined) : undefined,
      origAmount: foreign ? amount : undefined,
      origCurrency: foreign ? typedCurrency : undefined,
      fromSplits:
        takeSplits && !plan
          ? Object.entries(fromSplits)
              .filter(([, v]) => v > 0)
              .map(([splitId, v]) => ({ splitId, amount: v }))
          : undefined,
    };
    const repeatOpts = plan
      ? {
          name: `${note.trim() || data.categoryById.get(categoryId ?? '')?.name || 'Purchase'} (instalments)`,
          freq: 'month' as Freq,
          every: 1,
          autoPost: true,
          reserve: true,
          instalments: plan,
          instalmentTotal: charged,
        }
      : repeat && !existing && kind !== 'adjust'
        ? {
            name:
              note.trim() ||
              data.categoryById.get(categoryId ?? '')?.name ||
              (kind === 'transfer' ? `${acc.name} → ${toAcc?.name}` : 'Repeating'),
            freq,
            every,
            autoPost,
            reserve,
          }
        : null;
    // owned together: the value just before money moves sets the price each person's money buys or sells at
    if (coAcc && worthBefore !== null && !existing && !hasUnits) {
      const now = data.balances.get(coAcc.id) ?? 0;
      if (Math.abs(worthBefore - now) > 0.005)
        await setAccountBalance({
          account: coAcc,
          newBalance: worthBefore,
          mode: 'adjust',
          date,
          today,
          rates,
          defaultCurrency: currency,
        });
    }
    const outcome = existing
      ? (await saveTx(draft, rates, currency), 'saved')
      : await saveNewEntry(draft, repeatOpts, rates, currency, today);
    if (kind !== 'adjust') writeLast(profile.id, kind, acc.id);
    // the move's fee: spending from the same account and currency, in the hidden Move fee category
    if (kind === 'transfer' && draft.id && ((fee ?? 0) > 0 || existingFee)) {
      await saveMoveFee(
        { id: draft.id, profileId: profile.id, date, accountId: acc.id, pocket, note: note.trim() || undefined },
        fee ?? 0,
        rates,
        currency,
      );
    }
    // a move changed into spending or income has no fee any more
    if (kind !== 'transfer' && existingFee) {
      await deleteTx(existingFee.id);
      toast('Its move fee was removed');
    }
    if (plan) {
      toast(
        `💳 ${plan} monthly payments of ${fmtMoney(draft.amount, acc.currency)}, paid off ${fmtDate(instalmentEnd(date, plan))}`,
      );
      back();
      return;
    }
    if (outcome === 'scheduled') {
      toast(`📅 Scheduled for ${fmtDate(date)}. It's recorded on the day.`);
      back();
      return;
    }
    toast(existing ? '✨ Saved' : kind === 'income' ? '💰 Income saved' : kind === 'transfer' ? '🔄 Move saved' : '🌸 Saved');
    back();
  };

  const remove = async () => {
    if (!existing) return;
    const ok = await confirm({ title: 'Delete this entry?', ok: 'Delete', danger: true });
    if (!ok) return;
    const alsoBacks =
      backs.length > 0 && (await askDeleteBacks(confirm, backTotal, existing.pocket ?? acc?.currency ?? currency));
    await removeWithUndo(async () => {
      await deleteTx(existing.id);
      if (alsoBacks) for (const b of backs) await deleteTx(b.id);
      if (existing.recurringId) {
        // keep the repeating entry from re-creating this occurrence
        const r = await db.recurring.get(existing.recurringId);
        if (r && (!r.lastPosted || r.lastPosted < existing.date)) await db.recurring.update(r.id, { lastPosted: existing.date });
      }
    });
    back();
  };

  const kindCls = kind === 'income' ? 'income' : kind === 'transfer' || kind === 'adjust' ? 'transfer' : '';
  const shownValue =
    amount === null ? (calc.expr ? fmtExpr(calc.expr) : fmtMoney(0, typedCurrency)) : fmtMoney(amount, typedCurrency);

  // written on another phone in the family: shown, never changed here
  if (existing?.remoteAuthor) {
    const cur = existing.pocket ?? acc?.currency ?? currency;
    const names = (id?: string) => (id ? (data.accountById.get(id)?.name ?? existing.remoteNames?.[id] ?? '?') : '');
    return (
      <>
        <Topbar title="Shared entry" />
        <div className="page">
          <div className="banner sky">
            <span>👤</span>
            <span className="grow small">
              Added by <b>{existing.remoteAuthor.name}</b>. Only they can change or delete it. It counts in the shared account’s
              balance, not in your own income and spending.
            </span>
          </div>
          <div className="card">
            <div className="big">
              {fmtMoney(existing.kind === 'income' ? existing.amount : -existing.amount, cur, { sign: true })}
            </div>
            <div className="small mt">
              {existing.kind === 'transfer'
                ? `${names(existing.accountId)} → ${names(existing.toAccountId)}`
                : `${data.categoryById.get(existing.categoryId ?? '')?.name ?? existing.categoryName ?? (existing.kind === 'income' ? 'Income' : 'Spending')} · ${names(existing.accountId)}`}
            </div>
            <div className="small muted">
              {fmtDate(existing.date)}
              {existing.note ? ` · ${existing.note}` : ''}
            </div>
          </div>
        </div>
      </>
    );
  }

  // money back has its own small page: amount, account, date and note (its category follows its spending)
  if (existing && existing.kind === 'expense' && existing.amount < 0) {
    const spending = existing.refundOf ? data.allTxs.find((t) => t.id === existing.refundOf) : undefined;
    return (
      <>
        <Topbar title="💸 Money back" />
        <div className="page">
          <MoneyBackForm spending={spending} existing={existing} onDone={back} />
          {spending && (
            <button className="btn block mt" onClick={() => replace({ name: 'entry', id: spending.id })}>
              🧾 Open the spending
            </button>
          )}
        </div>
      </>
    );
  }

  // a move's fee is made by its move: it can only be changed or removed there
  if (existing?.feeFor) {
    const move = data.allTxs.find((t) => t.id === existing.feeFor);
    return (
      <>
        <Topbar title="🏦 Move fee" />
        <div className="page">
          <div className="card">
            <div className="big">{fmtMoney(existing.amount, existing.pocket ?? acc?.currency ?? currency)}</div>
            <div className="small muted mt">
              {acc?.name} · {fmtDate(existing.date)}
            </div>
            <p className="small">
              This is the fee of a move. It is changed or removed from the move: open it and change the Fee, or set it to 0.
            </p>
          </div>
          {move && (
            <button className="btn primary block" onClick={() => replace({ name: 'entry', id: move.id })}>
              🔄 Open the move
            </button>
          )}
        </div>
      </>
    );
  }

  const accountField = (
    <Field label={kind === 'transfer' ? 'From' : kind === 'income' ? 'Into account' : 'Paid with'}>
      <AccountPickerButton
        accounts={usable}
        value={accountId}
        onChange={(id) => {
          setFromSplits({});
          pickAccount(id);
        }}
        off={lacks}
      />
    </Field>
  );
  const toField = (
    <Field label="To">
      <AccountPickerButton
        accounts={usable}
        value={toAccountId}
        onChange={(id) => {
          setToAccountId(id);
          setToWallet(undefined);
          setToAmountOverride(null);
        }}
        // an account holding several currencies can exchange between them
        exclude={acc && accountCurrencies(acc).length > 1 ? undefined : accountId}
      />
    </Field>
  );
  const feeField = (
    <Field label={`Fee (${accCur})`} hint="Charged on top, from the same account. Leave at 0 for none.">
      <AmountField value={fee} onChange={setFee} currency={accCur} placeholder="0" title="Fee" />
    </Field>
  );
  const dateField = (
    <Field label="Date">
      <input type="date" value={date} onChange={(e) => setDate(e.target.value || today)} />
    </Field>
  );
  const pickCategory = (id: string) => {
    setCategoryId(id);
    setShowPad(false);
  };

  const categoryBlock = (kind === 'expense' || kind === 'income') && (
    <>
      <div className="section-title">🏷️ Category</div>
      <CategoryGrid categories={data.categories} kind={kind} value={categoryId} onPick={pickCategory} />
    </>
  );

  return (
    <>
      <Topbar
        title={existing ? 'Edit entry' : 'New entry'}
        right={
          existing && (
            <button className="icon-btn" aria-label="Delete entry" onClick={remove}>
              🗑️
            </button>
          )
        }
      />
      <div className="page">
        <NewBox className="entry-cols">
          <NewBox className="entry-a">
            {kind === 'adjust' ? (
              <div className="banner">
                <span>🪄</span>
                <span className="grow">Balance adjustment (not counted as income or spending)</span>
              </div>
            ) : (
              <Seg
                value={kind}
                onChange={switchKind}
                options={[
                  { v: 'expense', label: '💸 Spend', cls: 'expense' },
                  { v: 'income', label: '💰 Income', cls: 'income' },
                  { v: 'transfer', label: '🔄 Move', cls: 'transfer' },
                ]}
              />
            )}

            <div className={`amount-display ${kindCls}`} onClick={() => setShowPad(true)} role="button" tabIndex={0}>
              {acc && acc.type !== 'units' && kind !== 'adjust' && (
                <button
                  className="curbtn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurOpen(true);
                  }}
                >
                  {typedCurrency} ▾
                </button>
              )}
              <div className="expr">{calc.showResult ? fmtExpr(calc.expr) : calc.fresh && showPad ? REPLACE_HINT : ' '}</div>
              <div className="val">{shownValue}</div>
            </div>
            {showPad && (
              <Keypad
                okLabel={calc.showResult ? '=' : '✓'}
                onKey={(k) => {
                  if (k === '=' && !calc.showResult) setShowPad(false);
                  else calc.press(k);
                }}
              />
            )}

            {inNew && !wide && categoryBlock}

            {foreign && (
              <Field
                label={`Charged to ${acc?.name} (${accCur})`}
                hint={
                  autoCharged === null
                    ? 'No rate saved for this currency. Type the amount charged.'
                    : 'Worked out with the latest rate. Tap to type the real amount from your bank.'
                }
              >
                <AmountField value={charged} onChange={setChargedOverride} currency={accCur} />
              </Field>
            )}

            {inNew ? (
              kind === 'transfer' ? (
                <div className="entry-pair">
                  {accountField}
                  {toField}
                </div>
              ) : (
                <div className="entry-pair">
                  {accountField}
                  {dateField}
                </div>
              )
            ) : (
              accountField
            )}
            {takeSplits && splitRows && (
              <div className="card flat">
                <div className="bold small">🧩 Take from</div>
                <div className="tiny muted mb">
                  Put an amount on the splits this comes out of. The rest comes from {splitRows.leftName}.
                </div>
                {splitRows.rows
                  .filter((r) => r.split)
                  .map((r) => (
                    <div key={r.key} className="take-row">
                      <span className="grow small">
                        <b>{r.name}</b>
                        <span className="muted"> · {fmtMoney(r.amount, accCur, { compact: true })}</span>
                      </span>
                      <div style={{ width: 120, flex: 'none' }}>
                        <AmountField
                          compact
                          value={fromSplits[r.split!.id] || null}
                          onChange={(v) => setFromSplits({ ...fromSplits, [r.split!.id]: v ?? 0 })}
                          currency={accCur}
                          placeholder="0"
                          title={`From ${r.name}`}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn sm ghost"
                        title="Take the rest from this split"
                        onClick={() =>
                          setFromSplits({ ...fromSplits, [r.split!.id]: Math.max(0, (fromSplits[r.split!.id] || 0) + fromLeft) })
                        }
                      >
                        rest
                      </button>
                    </div>
                  ))}
                <div className="take-row">
                  <span className="grow small">
                    <b>{splitRows.leftName}</b>
                  </span>
                  <b className={fromLeft < -0.005 ? 'neg' : ''}>
                    {fromLeft < -0.005 ? `${fmtMoney(-fromLeft, accCur)} too much` : fmtMoney(fromLeft, accCur)}
                  </b>
                </div>
              </div>
            )}
            {!inNew && kind === 'transfer' && toField}
            {kind === 'transfer' && toAcc && toHeld.length > 1 && (
              <Field label={sameAccount ? 'Exchange into' : 'Into which currency'}>
                <div className="chips">
                  {toHeld
                    .filter((c) => !sameAccount || c !== accCur)
                    .map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`chip ${toCur === c ? 'on' : ''}`}
                        onClick={() => {
                          setToWallet(c);
                          setToAmountOverride(null);
                        }}
                      >
                        {c}
                      </button>
                    ))}
                </div>
              </Field>
            )}
            {transferCross && toAcc && (
              <Field
                label={`Arrives as (${toCur})`}
                hint={
                  toCur === 'BTC'
                    ? 'Type the exact BTC you received.'
                    : 'Type the exact amount you got, so the real exchange rate is kept.'
                }
              >
                <AmountField value={toAmount} onChange={setToAmountOverride} currency={toCur} />
              </Field>
            )}
            {kind === 'transfer' &&
              (inNew ? (
                <div className="entry-pair">
                  {feeField}
                  {dateField}
                </div>
              ) : (
                feeField
              ))}

            {coAcc?.coOwn && (
              <div className="card flat">
                <div className="bold small">👥 {coAcc.name} is owned together</div>
                <Field
                  label="Whose money is this?"
                  hint={coMoves ? 'Pick more than one person to share it, with how much is each person’s.' : undefined}
                >
                  <div className="chips">
                    {Object.entries(coAcc.coOwn.owners).map(([id, name]) => (
                      <button
                        key={id}
                        type="button"
                        className={`chip ${who.includes(id) ? 'on' : ''}`}
                        onClick={() => (coMoves ? toggleWho(id) : setPicked([id]))}
                      >
                        {name}
                        {id === myPhone?.id ? ' (me)' : ''}
                      </button>
                    ))}
                  </div>
                </Field>
                {coSplit &&
                  who.map((id) => {
                    const name = coAcc.coOwn!.owners[id] ?? 'Someone';
                    const typed = partTyped[id] !== null && partTyped[id] !== undefined;
                    return (
                      <Field
                        key={id}
                        label={`${name}’s part`}
                        hint={typed ? undefined : coSplit.left === 0 ? 'The rest' : undefined}
                      >
                        <AmountField
                          value={coSplit.amounts[id]}
                          onChange={(v) => setPartTyped({ ...partTyped, [id]: v })}
                          currency={coAcc.currency}
                          title={`${name}’s part`}
                        />
                      </Field>
                    );
                  })}
                {coSplit && coSplit.left > 0.005 && (
                  <div className="tiny muted">
                    Not given to anyone yet: {fmtMoney(coSplit.left, coAcc.currency)}. Type each person until one is left, and
                    they get the rest.
                  </div>
                )}
                {coSplit && coSplit.left < -0.005 && (
                  <div className="tiny neg">{fmtMoney(-coSplit.left, coAcc.currency)} more than the amount</div>
                )}
                {hasUnits && (
                  <Field
                    label={coSells ? 'Units sold (optional)' : 'Units bought (optional)'}
                    hint={
                      coUnits && coTotal > 0
                        ? `${fmtMoney(coTotal / coUnits, coAcc.currency)} per unit. Check it’s close to the price on the order.`
                        : 'Copy it from this order in your broker’s app. Not to hand? Leave it empty: it’s estimated, and “Match broker” (💰 on the Investments page) corrects it later.'
                    }
                  >
                    <NumberInput value={coUnits} onChange={(x) => setCoUnits(x > 0 ? x : null)} placeholder="e.g. 1.2345678" />
                  </Field>
                )}
                {!existing && !hasUnits && (
                  <Field
                    label="Worth just before (optional)"
                    hint={`So each person’s part is fair: type what ${coAcc.name} was worth right before this, if it moved since its last update (now ${fmtMoney(data.balances.get(coAcc.id) ?? 0, coAcc.currency)}).`}
                  >
                    <AmountField
                      value={worthBefore ?? data.balances.get(coAcc.id) ?? 0}
                      onChange={setWorthBefore}
                      currency={coAcc.currency}
                    />
                  </Field>
                )}
              </div>
            )}

            <Field label="Note">
              <NoteInput value={note} onChange={setNote} placeholder="e.g. Coffee, car park" />
            </Field>
            {!inNew && dateField}

            {existing && kind === 'expense' && existing.kind === 'expense' && existing.amount > 0 && !existing.feeFor && (
              <MoneyBackList spending={existing} />
            )}

            {canInstal && (
              <div className="card flat">
                <ToggleRow
                  title="💳 Pay in instalments"
                  desc="The amount above is the full price, paid monthly until it is paid off"
                  on={instal}
                  onChange={setInstal}
                />
                {instal && (
                  <>
                    <Field label="Number of months">
                      <NumberInput value={months} onChange={(v) => setMonths(Math.min(120, Math.max(0, Math.round(v) || 0)))} />
                    </Field>
                    <div className="small muted">
                      {months >= 2 && charged
                        ? `${fmtMoney(instalmentAmount(charged, months), acc!.currency)} a month for ${months} months, from ${fmtDate(date)} until ${fmtDate(instalmentEnd(date, months))}. Each payment is recorded on the card by itself.`
                        : 'At least 2 months.'}
                    </div>
                  </>
                )}
              </div>
            )}

            {!existing && kind !== 'adjust' && !instalOn && (
              <div className="card flat">
                <ToggleRow title="🔁 Repeat this" desc="For salary, bills and subscriptions" on={repeat} onChange={setRepeat} />
                {repeat && (
                  <>
                    <div className="grid2">
                      <Field label="Every">
                        <NumberInput value={every} onChange={(v) => setEvery(Math.max(1, Math.round(v) || 1))} />
                      </Field>
                      <Field label="Unit">
                        <select value={freq} onChange={(e) => setFreq(e.target.value as Freq)}>
                          <option value="day">day(s)</option>
                          <option value="week">week(s)</option>
                          <option value="month">month(s)</option>
                          <option value="year">year(s)</option>
                        </select>
                      </Field>
                    </div>
                    <div className="small muted">
                      {describeSchedule(freq, every)}, starting {date}. This entry is the first one.
                    </div>
                    <ToggleRow title="Record automatically on the day" on={autoPost} onChange={setAutoPost} />
                    {kind !== 'income' && (
                      <ToggleRow
                        title="🔒 Keep the next payment ready"
                        desc="Sets the next payment aside in the paying account"
                        on={reserve}
                        onChange={setReserve}
                      />
                    )}
                  </>
                )}
              </div>
            )}
          </NewBox>
          <NewBox className="entry-b">{!(inNew && !wide) && categoryBlock}</NewBox>
        </NewBox>
        <div className="save-bar">
          <button className="btn primary block" onClick={save}>
            {existing ? 'Save changes' : 'Save'}
          </button>
        </div>
      </div>
      <CurrencySheet
        open={curOpen}
        onClose={() => setCurOpen(false)}
        value={typedCurrency}
        onPick={(c) => {
          setTypedCurrency(c);
          setChargedOverride(null);
        }}
      />
    </>
  );
}
