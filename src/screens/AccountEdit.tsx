import { useEffect, useState } from 'react';
import {
  AccountPickerButton,
  AmountField,
  CurrencySheet,
  Field,
  NumberInput,
  Seg,
  Sheet,
  ToggleRow,
  Topbar,
} from '../components/ui';
import { deleteEffects, isLiquid, walletsByAccount } from '../domain/balances';
import { accountGroupsOf, ACCOUNT_TYPES, WALLET_TYPES, type Account, type AccountType } from '../domain/types';
import { fmtMoney, fmtNumber, UNIT_DECIMALS } from '../domain/money';
import { convert } from '../domain/fx';
import { db, uid } from '../db/db';
import {
  accountTxCount,
  changeAccountCurrency,
  deleteAccountCascade,
  pausePaydaysUsing,
  renameAccountGroup,
  saveAccount,
  saveAccountGroups,
  setAccountBalance,
} from '../db/repo';
import { useApp, useData } from '../state/app';
import { accountEmoji } from '../ui/emoji';
import { BalanceSheet } from '../components/BalanceSheet';
import { isInvestmentAccount } from '../domain/investments';
import { canChangeAmounts } from '../state/me';
import { coOwnStatus, matchParts, restOfParts, type CoOwnStatus } from '../domain/coown';
import { UnitsCost } from '../components/UnitsCost';
import { getLink, loadFamily, shareAccount, type Family } from '../services/sync';

export function AccountEdit({ id }: { id?: string }) {
  const { profile, back, replace, toast, confirm, today, tab, removeWithUndo, rates, currency } = useApp();
  const data = useData();
  const existing = id ? data.accountById.get(id) : undefined;
  const [a, setA] = useState<Account>(
    () =>
      existing ?? {
        id: uid(),
        profileId: profile.id,
        name: '',
        type: 'bank',
        // Bank if that group is still there, else the first of the user's groups
        group: accountGroupsOf(profile, data.accounts).includes('Bank')
          ? 'Bank'
          : (accountGroupsOf(profile, data.accounts)[0] ?? 'Bank'),
        currency: 'THB',
        openingBalance: 0,
        openingDate: today,
        includeInNetWorth: true,
        archived: false,
        order: data.accounts.length,
      },
  );
  const [curOpen, setCurOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  // a new total typed for a saved account: the balance sheet asks what the difference was
  const [newTotal, setNewTotal] = useState<{ value: number; wallet: string } | null>(null);
  const [convertOpen, setConvertOpen] = useState(false);
  const canWallets = WALLET_TYPES.has(a.type);
  const heldIn = (c: string) => data.wallets.get(a.id)?.get(c) ?? 0;
  /** Remove a currency: straight away when empty; with money in it, ask twice (buttons swap sides). */
  const removeWallet = async (c: string) => {
    const bal = heldIn(c);
    if (Math.abs(bal) > 1e-9) {
      const first = await confirm({
        title: `Remove ${c}?`,
        message: `${fmtMoney(bal, c)} is still in it. Removing it records that money as gone from ${a.name || 'this account'}.`,
        ok: 'Remove',
        danger: true,
      });
      if (!first) return;
      const sure = await confirm({
        title: 'Are you really sure?',
        message: `${fmtMoney(bal, c)} will no longer count anywhere.`,
        ok: `Yes, remove ${c}`,
        cancel: 'Keep it',
        danger: true,
        swap: true,
      });
      if (!sure) return;
    }
    set({ wallets: (a.wallets ?? []).filter((x) => x !== c) });
  };
  const set = (patch: Partial<Account>) => setA((x) => ({ ...x, ...patch }));
  const isCard = a.type === 'credit';
  const hasEntries = !!existing && data.allTxs.some((t) => t.accountId === a.id || t.toAccountId === a.id);

  const [groupsOpen, setGroupsOpen] = useState(false);
  const groups = accountGroupsOf(profile, [...data.accounts.filter((x) => x.id !== a.id), a]);
  const pickType = async (t: AccountType) => {
    // leaving cash / top-up: other currencies that still hold money would be lost, so ask twice
    if (canWallets && !WALLET_TYPES.has(t)) {
      const held = (a.wallets ?? []).filter((c) => Math.abs(heldIn(c)) > 1e-9);
      if (held.length) {
        const list = held.map((c) => fmtMoney(heldIn(c), c)).join(', ');
        const first = await confirm({
          title: `Change ${a.name || 'this account'} to ${ACCOUNT_TYPES.find((x) => x.type === t)!.label}?`,
          message: `Only cash and top-up cards hold other currencies. ${list} would be recorded as gone.`,
          ok: 'Change it',
          danger: true,
        });
        if (!first) return;
        const sure = await confirm({
          title: 'Are you really sure?',
          message: `${list} will no longer count anywhere.`,
          ok: 'Yes, change it',
          cancel: 'Keep it',
          danger: true,
          swap: true,
        });
        if (!sure) return;
      }
    }
    const def = ACCOUNT_TYPES.find((x) => x.type === t)!;
    // the type's usual group, if this user has it; otherwise keep the group chosen
    const patch: Partial<Account> = { type: t, group: groups.includes(def.defaultGroup) ? def.defaultGroup : a.group };
    if (t === 'crypto') patch.currency = 'BTC';
    else if (t === 'units') {
      patch.currency = a.currency === 'BTC' || a.currency.length === 3 ? 'baht-weight' : a.currency;
      patch.unitPriceCurrency = a.unitPriceCurrency ?? 'THB';
      patch.unitPriceSource = a.unitPriceSource ?? 'live-gold';
    } else if (a.currency === 'BTC' || a.currency.length !== 3) patch.currency = 'THB';
    set(patch);
  };

  const save = async () => {
    if (!a.name.trim()) {
      toast('Give it a name 🌼');
      return;
    }
    // a statement day without a due day: nothing could be set aside for the card
    if (a.type === 'credit' && a.statementDay && !a.dueDay) {
      toast('Add the payment due day too');
      return;
    }
    if (a.type === 'units' && !a.currency.trim()) {
      toast('Give the unit a name, e.g. baht-weight');
      return;
    }
    // keep any order change made with the ▲▼ buttons while this form was open
    const stored = existing ? await db.accounts.get(a.id) : undefined;
    // a removed currency that still held money: record it going to 0, so the history explains it
    if (stored) {
      const txs = [
        ...(await db.txs.where('accountId').equals(a.id).toArray()),
        ...(await db.txs.where('toAccountId').equals(a.id).toArray()),
      ];
      const held = walletsByAccount([stored], txs).get(a.id);
      const kept = WALLET_TYPES.has(a.type) ? (a.wallets ?? []) : [];
      for (const [c, bal] of held ?? [])
        if (!kept.includes(c) && Math.abs(bal) > 1e-9)
          await setAccountBalance({
            account: stored,
            pocket: c,
            newBalance: 0,
            mode: 'adjust',
            date: today,
            today,
            note: `${c} removed`,
            rates,
            defaultCurrency: currency,
          });
    }
    await saveAccount({
      ...a,
      name: a.name.trim(),
      order: stored?.order ?? a.order,
      // set elsewhere while this form may be open, so never put back by it: the balance (Balance now saves
      // straight away), splits, what was put in (Investments), and who it is shared with
      ...(stored
        ? {
            openingBalance: stored.openingBalance,
            openingDate: stored.openingDate,
            splits: stored.splits,
            capital: stored.capital,
            costBasis: stored.costBasis,
            unitPrice: a.unitPrice !== existing?.unitPrice ? a.unitPrice : stored.unitPrice,
          }
        : {}),
      shared: stored?.shared,
      // owned together is set (and saved) in the sharing card, not by this form
      coOwn: stored?.coOwn,
      wallets: WALLET_TYPES.has(a.type) && a.wallets?.length ? a.wallets.filter((c) => c !== a.currency) : undefined,
    });
    toast(existing ? '✨ Saved' : '🎉 Account added');
    if (existing) back();
    else replace({ name: 'account', id: a.id });
  };

  const [delOpen, setDelOpen] = useState(false);
  const remove = async () => {
    if (!existing) return;
    // moves with other accounts: deleting them would change those accounts, so offer to keep them
    if (deleteEffects(existing.id, data.allTxs).length) return setDelOpen(true);
    const n = await accountTxCount(existing.id);
    const ok = await confirm({
      title: `Delete ${existing.name}?`,
      message: n
        ? `This also deletes its ${n} ${n === 1 ? 'entry' : 'entries'} and any repeating entries that use it. Archive it instead to keep history.`
        : 'It has no entries.',
      ok: 'Delete',
      danger: true,
    });
    if (!ok) return;
    await removeWithUndo(async () => {
      await deleteAccountCascade(existing.id);
      if (await pausePaydaysUsing(existing.id)) toast('💰 Payday paused: choose another account in Payday');
    });
    tab('accounts');
  };

  const others = data.accounts.filter((x) => x.id !== a.id && x.type !== 'credit');

  // shared with this phone by another: only its owner changes it; entries (and the balance) can be added here
  if (existing?.shared && !existing.shared.mine) {
    const now = data.balances.get(existing.id) ?? 0;
    const shown = existing.type === 'credit' ? -now : now;
    return (
      <>
        <Topbar title="Shared account" />
        <div className="page">
          <div className="banner sky">
            <span>👨‍👩‍👧</span>
            <span className="grow small">
              <b>{existing.name}</b> is shared with you by {existing.shared.ownerName}. Only they can change the account itself.{' '}
              {canChangeAmounts(existing)
                ? 'You can add entries, and set its balance (that adds an entry).'
                : 'You can see everything; only they change its amounts.'}
            </span>
          </div>
          {canChangeAmounts(existing) ? (
            <Field label={existing.type === 'credit' ? 'Amount owed now' : `Balance now (${existing.currency})`}>
              <AmountField
                value={shown}
                onChange={(v) => {
                  if (Math.abs(v - shown) > 1e-9) setNewTotal({ value: v, wallet: existing.currency });
                }}
                currency={existing.currency}
                title="New total balance"
                allowNegative={existing.type !== 'credit'}
              />
            </Field>
          ) : (
            <div className="small muted">
              Only {existing.shared.ownerName} changes the amounts on this account; you can see everything.
            </div>
          )}
        </div>
        {newTotal && <BalanceSheet account={existing} open start={newTotal} onClose={() => setNewTotal(null)} />}
      </>
    );
  }

  return (
    <>
      <Topbar title={existing ? 'Edit account' : 'New account'} />
      <div className="page">
        <Field label="Name">
          <input
            value={a.name}
            placeholder="e.g. Kbank savings"
            onChange={(e) => set({ name: e.target.value })}
            autoFocus={!existing}
          />
        </Field>

        {existing && (
          <div className="card flat">
            {[existing.currency, ...(existing.wallets ?? [])].map((c) => {
              const main = c === existing.currency;
              const cardOwed = main && existing.type === 'credit';
              const now = main ? (data.balances.get(existing.id) ?? 0) : heldIn(c);
              const shown = cardOwed ? -now : now;
              return (
                <Field
                  key={c}
                  label={cardOwed ? 'Amount owed now' : main ? `Balance now (${c})` : `Balance in ${c}`}
                  hint={
                    main
                      ? 'Change it to match your bank or app. You then choose if the difference is just a correction, or income or spending. Saved straight away.'
                      : undefined
                  }
                >
                  <AmountField
                    value={shown}
                    onChange={(v) => {
                      if (Math.abs(v - shown) > 1e-9) setNewTotal({ value: v, wallet: c });
                    }}
                    currency={c}
                    title={cardOwed ? 'Amount owed now' : 'New total balance'}
                    allowNegative={!cardOwed}
                  />
                </Field>
              );
            })}
          </div>
        )}

        {existing && <ShareCard account={existing} />}

        <Field label="Type">
          <div className="chips">
            {ACCOUNT_TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                className={`chip ${a.type === t.type ? 'on' : ''}`}
                onClick={() => pickType(t.type)}
                disabled={hasEntries && (t.type === 'crypto') !== (a.type === 'crypto')}
              >
                {accountEmoji(t.type)} {t.label}
              </button>
            ))}
          </div>
        </Field>

        {a.type === 'units' ? (
          <div className="grid2">
            <Field label="Unit name">
              <input value={a.currency} onChange={(e) => set({ currency: e.target.value })} placeholder="baht-weight" />
            </Field>
            <Field label="Price currency">
              <button type="button" className="amount-field" onClick={() => setCurOpen(true)}>
                {a.unitPriceCurrency || 'THB'} <span className="cur">▾</span>
              </button>
            </Field>
          </div>
        ) : a.type !== 'crypto' ? (
          <Field
            label="Currency"
            hint={
              hasEntries
                ? 'It has entries: changing it converts every amount in this account at the rate you confirm.'
                : undefined
            }
          >
            <button
              type="button"
              className="amount-field"
              onClick={() => (hasEntries && existing ? setConvertOpen(true) : setCurOpen(true))}
            >
              {a.currency} <span className="cur">▾</span>
            </button>
          </Field>
        ) : (
          <div className="banner sky">
            <span>🪙</span>
            <span className="grow">Amounts are in BTC. The value uses the live BTC price.</span>
          </div>
        )}

        {canWallets && (
          <Field
            label="Other currencies held"
            hint="For travel money: each currency keeps its own balance. Bills, splits and targets stay in the main one."
          >
            <div className="chips">
              {(a.wallets ?? []).map((c) => (
                <button key={c} type="button" className="chip on" onClick={() => removeWallet(c)} aria-label={`Remove ${c}`}>
                  {c}
                  {existing && Math.abs(heldIn(c)) > 1e-9 ? ` · ${fmtMoney(heldIn(c), c, { compact: true })}` : ''} ✕
                </button>
              ))}
              <button type="button" className="chip" onClick={() => setWalletOpen(true)}>
                ＋ Add currency
              </button>
            </div>
          </Field>
        )}

        {!['investment', 'crypto', 'units', 'credit', 'cash', 'topup'].includes(a.type) && (
          <ToggleRow
            title="📈 Show in Investments"
            desc="List it on the Investments page with what you put in and its profit (e.g. a unit-linked insurance)"
            on={!!a.showInInvestments}
            onChange={(v) => set({ showInInvestments: v || undefined })}
          />
        )}

        {a.type === 'units' && (
          <ToggleRow
            title="🥇 Thai gold, live price (ทองบาทละ)"
            desc="Valued at today’s 96.5% gold bar price per baht-weight"
            on={a.unitPriceSource === 'live-gold'}
            onChange={(v) =>
              set({
                unitPriceSource: v ? 'live-gold' : 'manual',
                ...(v ? { currency: 'baht-weight', unitPriceCurrency: 'THB' } : {}),
              })
            }
          />
        )}
        {a.type === 'units' && a.unitPriceSource !== 'live-gold' && (
          <Field label={`Price of 1 ${a.currency || 'unit'}`} hint="Update it whenever you like from the account page.">
            <AmountField
              value={a.unitPrice ?? null}
              onChange={(v) => set({ unitPrice: v, unitPriceUpdatedAt: Date.now() })}
              currency={a.unitPriceCurrency || 'THB'}
            />
          </Field>
        )}

        {!existing && (
          <Field
            label={isCard ? 'Amount owed now' : `Balance now (${a.currency})`}
            hint="You can change it any time from ✏️ Edit on the account."
          >
            <AmountField
              value={isCard ? -a.openingBalance : a.openingBalance}
              onChange={(v) => set({ openingBalance: isCard ? -v : v })}
              currency={a.currency}
              allowNegative={!isCard}
            />
          </Field>
        )}

        {isCard && (
          <div className="card flat">
            <h2>💳 Card details</h2>
            <Field label="Credit limit">
              <AmountField
                value={a.creditLimit ?? null}
                onChange={(v) => set({ creditLimit: v || undefined })}
                currency={a.currency}
              />
            </Field>
            <div className="grid2">
              <Field label="Statement day" hint="Day of month the bill is made">
                <NumberInput
                  value={a.statementDay ?? null}
                  onChange={(v) => set({ statementDay: v ? Math.min(31, Math.max(1, Math.round(v))) : undefined })}
                  placeholder="e.g. 25"
                />
              </Field>
              <Field label="Payment due day" hint="Day of month to pay by">
                <NumberInput
                  value={a.dueDay ?? null}
                  onChange={(v) => set({ dueDay: v ? Math.min(31, Math.max(1, Math.round(v))) : undefined })}
                  placeholder="e.g. 10"
                />
              </Field>
            </div>
            <Field label="Usually paid from" hint="This account sets aside what the card owes until it’s paid.">
              <AccountPickerButton
                accounts={others}
                value={a.payFromAccountId}
                onChange={(v) => set({ payFromAccountId: v })}
                placeholder="Choose account"
              />
            </Field>
          </div>
        )}

        <div className="card flat">
          <h2>Extra details</h2>
          <Field label="Group" hint="Accounts are listed under their group. Add your own or tidy the list.">
            <div className="chips">
              {groups.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`chip lav ${a.group === g ? 'on' : ''}`}
                  onClick={() => set({ group: g })}
                >
                  {g}
                </button>
              ))}
              <button type="button" className="chip" onClick={() => setGroupsOpen(true)}>
                ✏️ Edit groups
              </button>
            </div>
          </Field>
          {groupsOpen && (
            <GroupsSheet
              groups={groups}
              selected={a.group}
              onClose={() => setGroupsOpen(false)}
              onPick={(g) => set({ group: g })}
            />
          )}

          <Field label="Note">
            <input value={a.note ?? ''} onChange={(e) => set({ note: e.target.value || undefined })} placeholder="Optional" />
          </Field>
          <ToggleRow title="Count in net worth" on={a.includeInNetWorth} onChange={(v) => set({ includeInNetWorth: v })} />
          <ToggleRow
            title="💧 Liquid money"
            desc="Can be spent now. Counts in the liquid total next to net worth."
            on={isLiquid(a)}
            onChange={(v) => set({ liquid: v })}
          />
          {existing && (
            <ToggleRow
              title="Archived"
              desc="Hidden from lists, history kept"
              on={a.archived}
              onChange={(v) => set({ archived: v })}
            />
          )}
        </div>

        <div className="save-bar">
          <button className="btn primary block" onClick={save}>
            {existing ? 'Save' : 'Add account'}
          </button>
        </div>
        {existing && (
          <button className="btn danger block mt" onClick={remove}>
            Delete account
          </button>
        )}
        {existing && delOpen && (
          <DeleteSheet account={existing} onClose={() => setDelOpen(false)} onDone={() => tab('accounts')} />
        )}
        {existing && (
          <div className="tiny muted center mt">
            Added {a.openingDate}. Order in lists: <OrderButtons id={a.id} />
          </div>
        )}
      </div>
      <CurrencySheet
        open={curOpen}
        onClose={() => setCurOpen(false)}
        value={a.type === 'units' ? a.unitPriceCurrency : a.currency}
        onPick={(c) => (a.type === 'units' ? set({ unitPriceCurrency: c }) : set({ currency: c }))}
      />
      <CurrencySheet
        open={walletOpen}
        onClose={() => setWalletOpen(false)}
        value={undefined}
        onPick={(c) => {
          if (c === a.currency || (a.wallets ?? []).includes(c)) return toast(`${c} is already held`);
          set({ wallets: [...(a.wallets ?? []), c] });
        }}
      />
      {existing && convertOpen && <ConvertCurrencySheet account={existing} onClose={() => setConvertOpen(false)} />}
      {existing && newTotal && <BalanceSheet account={existing} open start={newTotal} onClose={() => setNewTotal(null)} />}
    </>
  );
}

/**
 * Change the currency of an account that has entries: type what it is worth in the new currency (filled in at
 * today's rate) and every amount in the account is converted at that rate.
 */
function ConvertCurrencySheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const { rates, toast, confirm, back } = useApp();
  const data = useData();
  const [to, setTo] = useState<string | null>(null);
  const [pick, setPick] = useState(true);
  const bal = data.balances.get(account.id) ?? 0;
  const live = to ? convert(1, account.currency, to, rates) : null;
  const [worth, setWorth] = useState<number | null>(null);
  const rate = to ? (bal !== 0 && worth !== null ? worth / bal : live) : null;
  // closed the currency list without picking one: nothing to do
  useEffect(() => {
    if (!pick && !to) onClose();
  }, [pick, to, onClose]);
  const go = async () => {
    if (!to || !rate || !(rate > 0)) return toast('Type what it is worth in the new currency');
    const ok = await confirm({
      title: `Change ${account.name} to ${to}?`,
      message: `Every amount in it is converted at 1 ${account.currency} = ${fmtNumber(rate, 6, 2)} ${to}. Other accounts and past totals stay the same. A safety copy is kept (Settings → Undo).`,
      ok: 'Convert',
    });
    if (!ok) return;
    try {
      await changeAccountCurrency(account.id, to, rate);
    } catch (e) {
      return toast(e instanceof Error ? e.message : String(e));
    }
    toast(`✨ ${account.name} is now in ${to}`);
    onClose();
    back();
  };
  return (
    <>
      <Sheet open={!pick && !!to} onClose={onClose} title={`🔁 Change currency · ${account.name}`}>
        {to && (
          <>
            <div className="card flat small">
              Now: <b>{fmtMoney(bal, account.currency)}</b> in {account.currency}
            </div>
            <Field
              label={`What it is worth in ${to}`}
              hint={
                live
                  ? `Filled in at today’s rate (1 ${account.currency} = ${fmtNumber(live, 6, 2)} ${to}). Type what your app shows to use its rate.`
                  : 'No rate saved for this currency: type what your app shows.'
              }
            >
              <AmountField value={worth} onChange={setWorth} currency={to} title={`Worth in ${to}`} />
            </Field>
            <button className="btn primary block" onClick={go}>
              Convert to {to}
            </button>
            <button className="btn ghost block mt" onClick={() => setPick(true)}>
              Pick another currency
            </button>
          </>
        )}
      </Sheet>
      <CurrencySheet
        open={pick}
        onClose={() => setPick(false)}
        value={to ?? account.currency}
        onPick={(c) => {
          if (c === account.currency) return onClose();
          setTo(c);
          const r = convert(1, account.currency, c, rates);
          setWorth(r ? Math.round(bal * r * 100) / 100 : null);
          setPick(false);
        }}
      />
    </>
  );
}

/** Family sharing: choose which phones in the family see this account (and add entries to it). */
function ShareCard({ account }: { account: Account }) {
  const { toast } = useApp();
  const [fam, setFam] = useState<Family | null | undefined>(undefined);
  const [pick, setPick] = useState<string[]>(account.shared?.members ?? []);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void getLink().then(async (l) => {
      if (!l?.token) return alive && setFam(null);
      try {
        const f = await loadFamily();
        if (alive) setFam(f);
      } catch {
        if (alive) setFam(null);
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!fam) return null;
  const others = fam.devices.filter((d) => !d.me);
  if (!others.length) return null;
  const now = account.shared?.members ?? [];
  const changed = pick.length !== now.length || pick.some((x) => !now.includes(x));
  const save = async (members: string[]) => {
    setBusy(true);
    try {
      await shareAccount(account, members);
      toast(
        members.length ? `👨‍👩‍👧 Shared with ${members.length} ${members.length === 1 ? 'phone' : 'phones'}` : 'No longer shared',
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card flat">
      <div className="bold small">👨‍👩‍👧 Share with family</div>
      <div className="tiny muted mb">
        The phones you tick see this account and all its entries, and can add their own. Each person can only change their own
        entries. It counts in full in everyone’s net worth.
      </div>
      {others.map((d) => (
        <ToggleRow
          key={d.id}
          title={d.name}
          on={pick.includes(d.id)}
          onChange={(v) => setPick(v ? [...pick, d.id] : pick.filter((x) => x !== d.id))}
        />
      ))}
      {changed && (
        <button className="btn primary block mt" disabled={busy} onClick={() => save(pick)}>
          {pick.length ? (now.length ? 'Save sharing' : 'Share it') : 'Stop sharing'}
        </button>
      )}
      {account.shared?.mine && now.length > 0 && !changed && isInvestmentAccount(account) && (
        <div className="mt">
          <ToggleRow
            title="👥 Owned together"
            desc="An account in more than one name: each person’s money buys their own part, so each keeps their own capital and profit. Everyone sees the total and each part."
            on={!!account.coOwn}
            onChange={async (v) => {
              const me = fam.devices.find((d) => d.me);
              const owners: Record<string, string> = {};
              if (me) owners[me.id] = me.name;
              for (const d of fam.devices) if (now.includes(d.id)) owners[d.id] = d.name;
              await db.accounts.update(account.id, {
                coOwn: v ? { editors: account.coOwn?.editors ?? 'all', owners } : undefined,
              });
              toast(v ? '👥 Owned together: each part is tracked' : 'Back to one owner');
            }}
          />
          {account.coOwn && (
            <Field label="Who can change amounts" hint="Money in and out, and its value. Everyone can always see it.">
              <Seg
                value={account.coOwn.editors}
                onChange={(v) => void db.accounts.update(account.id, { coOwn: { ...account.coOwn!, editors: v } })}
                options={[
                  { v: 'all', label: 'Everyone' },
                  { v: 'owner', label: 'Only me' },
                ]}
              />
            </Field>
          )}
          {account.coOwn && <PartsButton account={account} />}
        </div>
      )}
    </div>
  );
}

/**
 * Each person's part of the money already in an owned-together account. The usual way is what a broker's app shows:
 * how many units each person holds and their average cost per unit. Their part of today's value is their share of all
 * units; their capital is units × cost. Or type the amounts straight in.
 */
export function PartsButton({
  account,
  small,
}: {
  account: Account;
  /** just a 💰 button, for the Investments list */ small?: boolean;
}) {
  const { toast, today, rates, currency } = useApp();
  const data = useData();
  const [open, setOpen] = useState(false);
  type Row = { units: number | null; paid: number | null; capital: number | null; value: number | null };
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [mode, setMode] = useState<'match' | 'units' | 'amounts'>('units');
  // the whole account as the broker's app shows it, and who gets the difference (null: everyone, by part;
  // MOVED: whoever moved money since the last match without typing units, by how much they moved)
  const [broker, setBroker] = useState<{ value: number | null; units: number | null; paid: number | null }>({
    value: null,
    units: null,
    paid: null,
  });
  const [whose, setWhose] = useState<string | null>(null);
  // today's price per unit and all that went in, so the last person's part can be worked out from what's left
  const [priceNow, setPriceNow] = useState<number | null>(null);
  const [allPaid, setAllPaid] = useState(0);
  const [typedBy, setTypedBy] = useState<string[]>([]);
  const cur = account.currency;
  const bal = data.balances.get(account.id) ?? 0;
  const owners = Object.entries(account.coOwn?.owners ?? {});
  const st = coOwnStatus(account, data.txs, data.categoryById, account.shared?.ownerDevice ?? '');
  const start = () => {
    const saved = account.coOwn?.start?.parts ?? {};
    const r: Record<string, Row> = {};
    let anyUnits = false;
    for (const [id] of owners) {
      const p = saved[id];
      const s = st.shares.find((x) => x.id === id);
      if (p?.units) anyUnits = true;
      // today's units and average cost (top-ups since the parts were set included)
      const u = st.realUnits && s ? s.units : undefined;
      r[id] = {
        units: u !== undefined ? Math.round(u * 10 ** UNIT_DECIMALS) / 10 ** UNIT_DECIMALS : null,
        // what they put in is known even before their units are typed, so the cost per unit fills in as soon as they are
        paid: s ? Math.round(s.capital * 100) / 100 : null,
        capital: s ? Math.round(s.capital * 100) / 100 : 0,
        value: s ? Math.round(s.value * 100) / 100 : 0,
      };
    }
    // from the Investments list, with the parts already set, it's most often to match the broker's app
    setMode(small && account.coOwn?.start ? 'match' : anyUnits || !account.coOwn?.start ? 'units' : 'amounts');
    const paidNow = st.shares.reduce((x, s) => x + s.capital, 0);
    const unitsNow = st.shares.reduce((x, s) => x + s.units, 0);
    setBroker({
      value: Math.round(bal * 100) / 100,
      units: st.realUnits ? Math.round(unitsNow * 10 ** UNIT_DECIMALS) / 10 ** UNIT_DECIMALS : null,
      paid: Math.round(paidNow * 100) / 100,
    });
    setWhose(Object.keys(st.guessed).length ? MOVED : null);
    setPriceNow(st.realUnits && st.unitPrice > 0 ? st.unitPrice : null);
    setAllPaid(st.shares.reduce((x, s) => x + s.capital, 0));
    setTypedBy([]);
    setRows(r);
    setOpen(true);
  };
  /** with one person left untouched, they get the units and paid that are left */
  const fillRest = (all: Record<string, Row>, typed: string[], price: number | null) => {
    const left = owners.map(([o]) => o).filter((o) => !typed.includes(o));
    if (left.length !== 1 || !price) return all;
    const rest = restOfParts(
      owners.filter(([o]) => o !== left[0]).map(([o]) => all[o] ?? { units: null, paid: null }),
      { value: bal, unitPrice: price, paid: allPaid },
    );
    return rest ? { ...all, [left[0]]: { ...all[left[0]], ...rest } } : all;
  };
  const changeHolding = (id: string, h: { units: number | null; capital: number | null }) => {
    const typed = typedBy.includes(id) ? typedBy : [...typedBy, id];
    setTypedBy(typed);
    setRows((all) => fillRest({ ...all, [id]: { ...all[id], units: h.units, paid: h.capital } }, typed, priceNow));
  };
  const changePrice = (p: number) => {
    setPriceNow(p);
    setRows((all) => fillRest(all, typedBy, p));
  };
  const set = (id: string, k: keyof Row, v: number | null) => setRows({ ...rows, [id]: { ...rows[id], [k]: v } });
  const allUnits = Object.values(rows).reduce((x, r) => x + Math.max(0, r.units ?? 0), 0);
  const price = allUnits > 0 ? bal / allUnits : 0;
  const totalAmounts = Object.values(rows).reduce((x, r) => x + (r.value ?? 0), 0);
  const matched =
    broker.value !== null && broker.value > 0 && broker.paid !== null
      ? matchParts(st, { value: broker.value, units: broker.units, paid: broker.paid }, whose === MOVED ? st.guessed : whose)
      : null;
  const saveMatch = async () => {
    if (!matched || broker.value === null) return;
    if (Math.abs(broker.value - bal) >= 0.005)
      await setAccountBalance({
        account,
        newBalance: broker.value,
        mode: 'adjust',
        date: today,
        today,
        note: 'Matched to the broker’s app',
        rates,
        defaultCurrency: currency,
      });
    // set after the change in value, so the parts cover it
    await db.accounts.update(account.id, { coOwn: { ...account.coOwn!, start: { at: Date.now(), parts: matched } } });
    toast('🎯 Matched to your broker’s app');
    setOpen(false);
  };
  const save = async () => {
    if (mode === 'match') return saveMatch();
    const out: Record<string, { capital: number; value: number; units?: number }> = {};
    if (mode === 'units') {
      if (allUnits <= 0) return toast('Type how many units each person has 🧮');
      for (const [id, r] of Object.entries(rows)) {
        const u = Math.max(0, r.units ?? 0);
        out[id] = { capital: Math.max(0, r.paid ?? 0), value: u * price, units: u };
      }
    } else {
      if (totalAmounts <= 0) return toast('Type what each part is worth 🧮');
      for (const [id, r] of Object.entries(rows)) out[id] = { capital: r.capital ?? 0, value: r.value ?? 0 };
    }
    await db.accounts.update(account.id, { coOwn: { ...account.coOwn!, start: { at: Date.now(), parts: out } } });
    toast('👥 Parts saved');
    setOpen(false);
  };
  return (
    <>
      {small ? (
        <button className="btn sm ghost" onClick={start} aria-label={`Each person’s part of ${account.name}`}>
          💰
        </button>
      ) : (
        <>
          <button className="btn block mt" onClick={start}>
            ✏️ Set starting parts (one-off)
          </button>
          <div className="tiny muted mt">
            Only for money that was in the account before it was owned together. After that, log money in and out as moves and
            pick whose money it is: each person’s part updates by itself.
          </div>
        </>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="👥 Each person’s part">
        <div className="tiny muted mb">
          {mode === 'match'
            ? 'For when your broker’s app shows a different profit or loss. Copy its totals for the whole account, and each person’s part is corrected to add up to them.'
            : 'Only needed once, for money that was in the account before it was owned together. After that, log money in and out as moves and pick whose money it is: each person’s part updates by itself.'}
        </div>
        <div className="small mb">
          In the account now: <b>{fmtMoney(bal, cur)}</b>
        </div>
        <Seg
          value={mode}
          onChange={setMode}
          options={[
            { v: 'match', label: 'Match broker' },
            { v: 'units', label: 'Units & cost' },
            { v: 'amounts', label: 'Amounts' },
          ]}
        />
        {mode === 'units' && (
          <Field
            label="Price per unit now"
            hint={
              priceNow
                ? `${fmtNumber(bal / priceNow, UNIT_DECIMALS, 0)} units in all. Type everyone’s units but one, and the last person gets what’s left, with the rest of what was paid.`
                : 'From your broker’s app. With it, the last person’s units and cost are worked out from what’s left.'
            }
          >
            <AmountField value={priceNow} onChange={changePrice} currency={cur} />
          </Field>
        )}
        {mode === 'units' && priceNow && owners.length - typedBy.length > 1 && bal / priceNow - allUnits > 1e-8 && (
          <div className="tiny muted">
            Not given to anyone yet: {fmtNumber(bal / priceNow - allUnits, UNIT_DECIMALS, 0)} units. Type each person until one is
            left, and they get the rest.
          </div>
        )}
        {mode === 'match' && (
          <MatchBroker
            status={st}
            broker={broker}
            onChange={setBroker}
            whose={whose}
            onWhose={setWhose}
            matched={matched}
            currency={cur}
          />
        )}
        {mode !== 'match' && (
          <div className="tiny muted mb mt">
            {mode === 'units'
              ? 'Copy from your broker’s app: how many units (shares) each person holds, and their average cost per unit.'
              : 'No units? Type what each person put in, and what their part is worth now.'}
          </div>
        )}
        {mode !== 'match' &&
          owners.map(([id, name]) => {
            const r = rows[id] ?? { units: null, paid: null, capital: null, value: null };
            const u = Math.max(0, r.units ?? 0);
            const capital = Math.max(0, r.paid ?? 0);
            const worth = u * price;
            return (
              <div key={id} className="card flat">
                <b className="small">{name}</b>
                {mode === 'units' &&
                  priceNow &&
                  typedBy.length > 0 &&
                  owners.length - typedBy.length === 1 &&
                  !typedBy.includes(id) && <div className="tiny muted">Worked out from what’s left. Type here to change it.</div>}
                {mode === 'units' ? (
                  <>
                    {u <= 0 && (r.capital || r.value) ? (
                      <div className="tiny muted">
                        Now: put in {fmtMoney(r.capital ?? 0, cur)} · worth {fmtMoney(r.value ?? 0, cur)}. Type the units from
                        your broker’s app.
                      </div>
                    ) : null}
                    <UnitsCost
                      value={{ units: r.units, capital: r.paid }}
                      onChange={(h) => changeHolding(id, h)}
                      currency={cur}
                      name={name}
                      buys={false}
                    />
                    {u > 0 && (
                      <div className="small">
                        <div className="between">
                          <span className="muted">Worth now ({fmtNumber((u / allUnits) * 100, 1, 1)}%)</span>
                          <b>{fmtMoney(worth, cur)}</b>
                        </div>
                        {capital > 0 && (
                          <div className="between">
                            <span className="muted">Profit</span>
                            <b className={worth - capital >= 0 ? 'pos' : 'neg'}>
                              {fmtMoney(worth - capital, cur, { sign: true })} (
                              {fmtNumber(((worth - capital) / capital) * 100, 2, 2)}%)
                            </b>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <Field label="Put in">
                      <AmountField
                        value={r.capital}
                        onChange={(v) => set(id, 'capital', v)}
                        currency={cur}
                        title={`${name} put in`}
                      />
                    </Field>
                    <Field label="Worth now">
                      <AmountField
                        value={r.value}
                        onChange={(v) => set(id, 'value', v)}
                        currency={cur}
                        title={`${name}’s part now`}
                      />
                    </Field>
                  </>
                )}
              </div>
            );
          })}
        {mode === 'match' ? null : mode === 'units' ? (
          allUnits > 0 && (
            <div className="tiny muted mt">
              {fmtNumber(allUnits, UNIT_DECIMALS, 0)} units in all · price now {fmtMoney(price, cur)} per unit (the balance ÷ all
              units). If your broker shows a different price, update the account’s value first.
            </div>
          )
        ) : (
          <>
            <div className="between small mt">
              <span>Parts add up to</span>
              <b className={Math.abs(totalAmounts - bal) > 0.5 ? 'neg' : ''}>{fmtMoney(totalAmounts, cur)}</b>
            </div>
            {Math.abs(totalAmounts - bal) > 0.5 && totalAmounts > 0 && (
              <div className="tiny muted">
                Not the same as the balance: each part is scaled so they add up to {fmtMoney(bal, cur)}.
              </div>
            )}
          </>
        )}
        <button className="btn primary block mt" onClick={save} disabled={mode === 'match' && !matched}>
          Save parts
        </button>
      </Sheet>
    </>
  );
}

function OrderButtons({ id }: { id: string }) {
  const data = useData();
  const move = async (dir: -1 | 1) => {
    const list = data.accounts.slice();
    const i = list.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await db.transaction('rw', db.accounts, async () => {
      for (let k = 0; k < list.length; k++) await db.accounts.update(list[k].id, { order: k });
    });
  };
  return (
    <>
      <button className="btn sm ghost" onClick={() => move(-1)}>
        ▲ up
      </button>
      <button className="btn sm ghost" style={{ marginLeft: 10 }} onClick={() => move(1)}>
        ▼ down
      </button>
    </>
  );
}

/** Add, rename and remove account groups. Removing one with accounts in it asks where those accounts go. */
function GroupsSheet({
  groups,
  selected,
  onClose,
  onPick,
}: {
  groups: string[];
  selected: string;
  onClose: () => void;
  onPick: (g: string) => void;
}) {
  const { profile, toast } = useApp();
  const data = useData();
  const [list, setList] = useState(groups);
  const [names, setNames] = useState<Record<string, string>>({});
  const [added, setAdded] = useState('');
  // only accounts in use count: archived and removed ones don't stop a group being deleted
  const inUse = (g: string) => data.accounts.filter((x) => x.group === g && !x.archived && !x.removed).length;
  const save = async (next: string[]) => {
    setList(next);
    await saveAccountGroups(profile.id, next);
  };
  // a group with accounts in it: which group they move to before it goes
  const [moving, setMoving] = useState<string | null>(null);
  const remove = async (g: string, to?: string) => {
    const next = list.filter((x) => x !== g);
    const target = to ?? next[0];
    await save(next);
    // its accounts (and archived or removed ones, so the old group doesn't come back) move to the chosen group
    const left = data.accounts.filter((x) => x.group === g).map((x) => x.id);
    if (left.length && target) await db.accounts.where('id').anyOf(left).modify({ group: target });
    if (selected === g && target) onPick(target);
    setMoving(null);
    toast(`🗑️ ${g} deleted${to && left.length ? `, its accounts are now in ${to}` : ''}`);
  };
  return (
    <Sheet open onClose={onClose} title="✏️ Account groups">
      <div className="list mb">
        {list.map((g) => {
          const real = inUse(g);
          const n = real + (g === selected && real === 0 ? 1 : 0);
          const typed = names[g] ?? g;
          return (
            <div key={g} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input
                className="grow"
                value={typed}
                onChange={(e) => setNames({ ...names, [g]: e.target.value })}
                onBlur={async () => {
                  const to = typed.trim();
                  if (!to || to === g) return setNames({ ...names, [g]: g });
                  if (list.includes(to)) {
                    toast('That group already exists');
                    return setNames({ ...names, [g]: g });
                  }
                  await renameAccountGroup(profile.id, g, to, list);
                  setList(list.map((x) => (x === g ? to : x)));
                  if (selected === g) onPick(to);
                  setNames({});
                }}
                aria-label={`Rename ${g}`}
              />
              {n > 0 && (
                <span className="tiny muted" style={{ whiteSpace: 'nowrap' }}>
                  {real === 0 ? 'this account' : `${n} ${n === 1 ? 'account' : 'accounts'}`}
                </span>
              )}
              {list.length > 1 && (
                <button
                  className="btn sm ghost"
                  aria-label={`Remove ${g}`}
                  onClick={() => (n > 0 ? setMoving(moving === g ? null : g) : void remove(g))}
                >
                  🗑️
                </button>
              )}
              {moving === g && (
                <div style={{ flexBasis: '100%' }}>
                  <div className="tiny muted mb">
                    Move {real === 0 ? 'this account' : `its ${n} ${n === 1 ? 'account' : 'accounts'}`} to:
                  </div>
                  <div className="chips">
                    {list
                      .filter((x) => x !== g)
                      .map((x) => (
                        <button key={x} type="button" className="chip" onClick={() => void remove(g, x)}>
                          {x}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="hstack">
        <input className="grow" value={added} onChange={(e) => setAdded(e.target.value)} placeholder="New group, e.g. Savings" />
        <button
          className="btn primary"
          onClick={async () => {
            const g = added.trim();
            if (!g) return;
            if (list.includes(g)) return toast('That group already exists');
            await save([...list, g]);
            onPick(g);
            setAdded('');
          }}
        >
          ＋ Add
        </button>
      </div>
      <div className="tiny muted mt">
        Rename a group by typing over it. 🗑️ deletes one; if it has accounts, you choose where they go.
      </div>
    </Sheet>
  );
}

/**
 * Deleting an account that has moves with other accounts: remove it but keep those moves (other balances stay),
 * or delete it with its moves (saying exactly what changes, and asking twice).
 */
function DeleteSheet({ account, onClose, onDone }: { account: Account; onClose: () => void; onDone: () => void }) {
  const { confirm, removeWithUndo } = useApp();
  const data = useData();
  const effects = deleteEffects(account.id, data.allTxs);
  const lines = effects.map((e) => {
    const other = data.accountById.get(e.accountId);
    const cur = e.currency ?? other?.currency ?? '';
    return `${other?.name ?? '?'} ${e.change > 0 ? 'goes up' : 'goes down'} by ${fmtMoney(Math.abs(e.change), cur)}`;
  });
  const keepOthers = async () => {
    await removeWithUndo(async () => {
      await db.accounts.update(account.id, { archived: true, removed: true });
      // nothing repeats into an account that is gone
      await db.recurring
        .filter((r) => r.active && (r.accountId === account.id || r.toAccountId === account.id))
        .modify({ active: false });
      await pausePaydaysUsing(account.id);
    }, `🗑️ ${account.name} removed`);
    onClose();
    onDone();
  };
  const deleteAll = async () => {
    const first = await confirm({
      title: `Delete ${account.name} and all its moves?`,
      message: `${lines.join('. ')}.`,
      ok: 'Delete',
      danger: true,
    });
    if (!first) return;
    const sure = await confirm({
      title: 'Are you really sure?',
      message: 'Those balances change for good.',
      ok: 'Yes, delete',
      cancel: 'Keep it',
      danger: true,
      swap: true,
    });
    if (!sure) return;
    await removeWithUndo(async () => {
      await deleteAccountCascade(account.id);
      await pausePaydaysUsing(account.id);
    }, `🗑️ ${account.name} deleted`);
    onClose();
    onDone();
  };
  return (
    <Sheet open onClose={onClose} title={`Delete ${account.name}?`}>
      <div className="small mb">
        It has moves with other accounts. Deleting those moves would change them: {lines.join('; ')}.
      </div>
      <button className="btn primary block" onClick={keepOthers}>
        Remove it, keep other accounts as they are
      </button>
      <div className="tiny muted mt mb">
        Gone from every list and from net worth. Its moves stay, so other balances don’t change.
      </div>
      <button className="btn danger block" onClick={deleteAll}>
        Delete it and all its moves
      </button>
    </Sheet>
  );
}

/** The difference goes to whoever moved money since the last match. */
const MOVED = '*moved';

/** The broker's totals for the whole account, who gets the difference, and what each person's part becomes. */
function MatchBroker({
  status,
  broker,
  onChange,
  whose,
  onWhose,
  matched,
  currency,
}: {
  status: CoOwnStatus;
  broker: { value: number | null; units: number | null; paid: number | null };
  onChange: (b: { value: number | null; units: number | null; paid: number | null }) => void;
  whose: string | null;
  onWhose: (id: string | null) => void;
  matched: ReturnType<typeof matchParts>;
  currency: string;
}) {
  const value = broker.value ?? 0;
  const paid = broker.paid ?? 0;
  const profit = value - paid;
  const typedAll = value > 0 && broker.paid !== null && (broker.units !== null || !status.realUnits);
  return (
    <div className="mt">
      <Field label="Worth now (whole account)">
        <AmountField
          value={broker.value}
          onChange={(x) => onChange({ ...broker, value: x })}
          currency={currency}
          title="Worth now"
        />
      </Field>
      <Field label={status.realUnits ? 'Units (shares) in all' : 'Units (shares) in all, if it has them'}>
        <NumberInput
          value={broker.units}
          onChange={(x) => onChange({ ...broker, units: x > 0 ? x : null })}
          placeholder="e.g. 12.5"
        />
      </Field>
      <Field label="Total cost" hint="What your broker’s app says was paid for everything held now.">
        <AmountField
          value={broker.paid}
          onChange={(x) => onChange({ ...broker, paid: x })}
          currency={currency}
          title="Total cost"
        />
      </Field>
      <Field
        label="Who gets the difference?"
        hint={
          whose === MOVED
            ? `Money moved since the last match, with no units typed: ${status.shares
                .filter((s) => status.guessed[s.id])
                .map((s) => `${s.name} ${fmtMoney(status.guessed[s.id], currency)}`)
                .join(', ')}. The difference is shared by those amounts.`
            : 'If it comes from one person’s buy, pick that person.'
        }
      >
        <div className="chips">
          {Object.keys(status.guessed).length > 0 && (
            <button type="button" className={`chip ${whose === MOVED ? 'on' : ''}`} onClick={() => onWhose(MOVED)}>
              Whoever moved money
            </button>
          )}
          <button type="button" className={`chip ${whose === null ? 'on' : ''}`} onClick={() => onWhose(null)}>
            Everyone, by their part
          </button>
          {status.shares.map((s) => (
            <button key={s.id} type="button" className={`chip ${whose === s.id ? 'on' : ''}`} onClick={() => onWhose(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
      </Field>
      {matched ? (
        <div className="card flat small" data-testid="match-result">
          <div className="between">
            <b>Profit or loss</b>
            <b className={profit >= 0 ? 'pos' : 'neg'}>
              {fmtMoney(profit, currency, { sign: true })}
              {paid > 0 ? ` (${fmtNumber((profit / paid) * 100, 2, 2)}%)` : ''}
            </b>
          </div>
          {broker.units !== null && broker.units > 0 && (
            <div className="tiny muted">
              Price {fmtMoney(value / broker.units, currency)} · cost {fmtMoney(paid / broker.units, currency)} per unit. Compare
              them with your broker’s app.
            </div>
          )}
          {status.shares.map((s) => {
            const p = matched[s.id];
            return (
              <div key={s.id} className="mt">
                <b>{s.name}</b>
                <div className="tiny muted">
                  put in {fmtMoney(s.capital, currency)} → {fmtMoney(p.capital, currency)}
                </div>
                {p.units !== undefined && (
                  <div className="tiny muted">
                    units {status.realUnits ? `${fmtNumber(s.units, UNIT_DECIMALS, 0)} → ` : ''}
                    {fmtNumber(p.units, UNIT_DECIMALS, 0)}
                  </div>
                )}
                <div className="tiny muted">
                  worth {fmtMoney(s.value, currency)} → {fmtMoney(p.value, currency)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="tiny neg">
          {!typedAll
            ? 'Type what your broker’s app shows in every box.'
            : status.shares.every((s) => s.part <= 0)
              ? 'Nobody has a part yet. Set them under “Units & cost” first.'
              : 'That would leave someone with less than nothing. Check the numbers, or pick someone else for the difference.'}
        </div>
      )}
    </div>
  );
}
