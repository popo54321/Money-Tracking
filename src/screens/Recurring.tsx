import { PaydayRow } from './Payday';
import { useState } from 'react';
import {
  AccountPickerButton,
  AmountField,
  CategoryGrid,
  CurrencySheet,
  Field,
  NumberInput,
  Seg,
  ToggleRow,
  Topbar,
  Sparkle,
} from '../components/ui';
import { fmtDate, relativeDays } from '../domain/dates';
import { decimalsFor, fmtMoney, roundTo } from '../domain/money';
import { convert } from '../domain/fx';
import {
  describeSchedule,
  dueToPost,
  monthlyEquivalent,
  nextUnposted,
  nextDateLooksOdd,
  monthsPerRepeat,
  aheadMonths,
  holdStart,
  MAX_AHEAD,
  instalmentEnd,
  instalmentProgress,
} from '../domain/recurring';
import type { Freq, Recurring } from '../domain/types';
import { db, uid } from '../db/db';
import { deleteRecurring, postOccurrence, saveRecurring, skipOccurrence } from '../db/repo';
import { useApp, useData } from '../state/app';
import { categoryEmoji } from '../ui/emoji';
import { holdProps } from '../components/hold';
import { QuickActions, type QuickAction } from '../components/QuickActions';

export function RecurringList() {
  const { confirm, currency, go, rates, toast, today, removeWithUndo } = useApp();
  const [quick, setQuick] = useState<Recurring | null>(null);
  const data = useData();
  const list = data.recurring.slice().sort((a, b) => {
    const na = nextUnposted(a, a.lastPosted) ?? '9999';
    const nb = nextUnposted(b, b.lastPosted) ?? '9999';
    return Number(b.active) - Number(a.active) || (na < nb ? -1 : na > nb ? 1 : 0);
  });
  const monthlyOut = data.recurring
    .filter((r) => r.active && r.kind === 'expense')
    .reduce(
      (s, r) => s + (data.accountById.get(r.accountId)?.currency === currency ? monthlyEquivalent(r.amount, r.freq, r.every) : 0),
      0,
    );
  const reservedTotal = [...data.reserved.entries()].reduce(
    (s, [id, v]) => s + (data.accountById.get(id)?.currency === currency ? v : 0),
    0,
  );

  return (
    <>
      <Topbar
        title="Repeating 🔁"
        right={
          <button className="icon-btn" aria-label="Add repeating entry" onClick={() => go({ name: 'recurringEdit' })}>
            ＋
          </button>
        }
      />
      <div className="page">
        <div className="hero">
          <Sparkle k="recurring" />
          <div className="label">Fixed spending, per month</div>
          <div className="big">{fmtMoney(monthlyOut, currency)}</div>
          <div className="small">🔒 {fmtMoney(reservedTotal, currency)} set aside for the next payments</div>
        </div>
        <PaydayRow />
        {list.length === 0 ? (
          <div className="card center">
            <div style={{ fontSize: 40 }}>🔁</div>
            <div className="bold">No repeating entries yet</div>
            <div className="small muted mb">Add salary, rent, Spotify, insurance… They record themselves on the day.</div>
            <button className="btn primary" onClick={() => go({ name: 'recurringEdit' })}>
              ＋ Add one
            </button>
          </div>
        ) : (
          <div className="list">
            {list.map((r) => {
              const next = nextUnposted(r, r.lastPosted);
              const acc = data.accountById.get(r.accountId);
              const cat = r.categoryId ? data.categoryById.get(r.categoryId) : undefined;
              const odd = r.active && nextDateLooksOdd(r, next, today);
              const up = data.upcoming.find((u) => u.key === `r:${r.id}`);
              const keepIn = up?.reserveAccountId ? data.accountById.get(up.reserveAccountId) : undefined;
              const notSetAside = r.active && !!keepIn && keepIn.currency !== up?.currency;
              return (
                <button
                  key={r.id}
                  className="row"
                  onClick={() => go({ name: 'recurringEdit', id: r.id })}
                  {...holdProps(() => setQuick(r))}
                  style={{ opacity: r.active ? 1 : 0.55 }}
                >
                  <div className={`bubble ${r.kind === 'income' ? 'mint' : r.kind === 'transfer' ? 'lav' : 'peach'}`}>
                    {r.kind === 'transfer' ? '🔄' : categoryEmoji(cat)}
                  </div>
                  <div className="main">
                    <div className="title">{r.name}</div>
                    <div className="sub">
                      {describeSchedule(r.freq, r.every)} · {acc?.name ?? '?'}
                      {!r.active
                        ? ' · paused'
                        : next
                          ? ` · next ${fmtDate(next, false)} (${relativeDays(today, next)})`
                          : ' · finished'}
                    </div>
                    {odd && (
                      <div className="tiny warn-ink">
                        ⚠️ Next payment is more than one repeat away. Check the start date or how often it repeats.
                      </div>
                    )}
                    {up?.buildUp && !notSetAside && (
                      <div className="tiny muted">
                        🔒 {fmtMoney(up.reserveAmount ?? 0, up.currency)} set aside so far ({up.buildUp.months} of {up.buildUp.of}{' '}
                        months)
                      </div>
                    )}
                    {!!r.instalments && <InstalmentLine r={r} cur={acc?.currency ?? currency} />}
                    {up?.holdFrom && <div className="tiny muted">🔒 Set aside in full from {fmtDate(up.holdFrom, false)}</div>}
                    {r.active && r.reserve && r.kind !== 'income' && acc?.type === 'credit' && !acc.payFromAccountId && (
                      <div className="tiny warn-ink">⚠️ Not set aside: this card has no paying account.</div>
                    )}
                    {notSetAside && (
                      <div className="tiny warn-ink">
                        ⚠️ Not set aside: {keepIn!.name} is in {keepIn!.currency}, this bill is in {up!.currency}.
                      </div>
                    )}
                  </div>
                  <div className="end">
                    <div className={`amt ${r.kind === 'income' ? 'pos' : ''}`}>
                      {r.origCurrency && r.origAmount
                        ? fmtMoney(r.origAmount, r.origCurrency)
                        : fmtMoney(r.amount, acc?.currency ?? currency)}
                    </div>
                    {r.origCurrency && r.origAmount && (
                      <div className="amt2">≈ {fmtMoney(r.amount, acc?.currency ?? currency, { compact: true })}</div>
                    )}
                    {r.freq !== 'month' && r.kind === 'expense' && (
                      <div className="amt2">
                        ≈ {fmtMoney(monthlyEquivalent(r.amount, r.freq, r.every), acc?.currency ?? currency, { compact: true })}
                        /month
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {quick && (
        <QuickActions
          title={quick.name}
          onClose={() => setQuick(null)}
          actions={(() => {
            const next = nextUnposted(quick, quick.lastPosted);
            const list: QuickAction[] = [];
            if (next && quick.active) {
              list.push({
                label: `✅ Record now (due ${fmtDate(next, false)})`,
                tone: 'mint',
                run: async () => {
                  await postOccurrence(quick, next, rates, currency);
                  toast(`✅ Recorded for ${fmtDate(next, false)}`);
                },
              });
              list.push({
                label: `⏭️ Skip ${fmtDate(next, false)}`,
                tone: 'butter',
                run: async () => {
                  await skipOccurrence(quick, next);
                  toast(`⏭️ Skipped ${fmtDate(next, false)}`);
                },
              });
            }
            list.push({
              label: quick.active ? '⏸️ Pause' : '▶️ Resume',
              tone: 'sky',
              run: async () => {
                const lastPosted = quick.active ? quick.lastPosted : await askMissed(quick, today, confirm);
                await saveRecurring({ ...quick, active: !quick.active, lastPosted });
                toast(quick.active ? '⏸️ Paused' : '▶️ Resumed');
              },
            });
            list.push({ label: '✏️ Edit', tone: 'plain', run: () => go({ name: 'recurringEdit', id: quick.id }) });
            list.push({
              label: '🗑️ Delete',
              tone: 'danger',
              run: async () => {
                const ok = await confirm({
                  title: `Delete “${quick.name}”?`,
                  message: 'Entries it already recorded stay.',
                  ok: 'Delete',
                  danger: true,
                });
                if (!ok) return;
                await removeWithUndo(() => deleteRecurring(quick.id, false));
              },
            });
            return list;
          })()}
        />
      )}
    </>
  );
}

export function RecurringEdit({ id }: { id?: string }) {
  const { profile, today, back, toast, confirm, rates, currency, removeWithUndo } = useApp();
  const data = useData();
  const existing = id ? data.recurring.find((r) => r.id === id) : undefined;
  const firstAccount =
    data.accounts.find((a) => !a.archived && (a.type === 'bank' || a.type === 'cash'))?.id ?? data.accounts[0]?.id ?? '';
  const [r, setR] = useState<Recurring>(
    () =>
      existing ?? {
        id: uid(),
        profileId: profile.id,
        name: '',
        kind: 'expense',
        amount: 0,
        accountId: firstAccount,
        freq: 'month',
        every: 1,
        startDate: today,
        autoPost: true,
        reserve: true,
        active: true,
        createdAt: Date.now(),
      },
  );
  const set = (p: Partial<Recurring>) => setR((x) => ({ ...x, ...p }));
  const acc = data.accountById.get(r.accountId);
  const next = nextUnposted(r, r.lastPosted);
  const [curOpen, setCurOpen] = useState(false);
  const accCur = acc?.currency ?? currency;
  // the price can be in another currency (a USD subscription on a THB card): converted on each payment day
  const priceCur = r.kind !== 'transfer' && r.origCurrency ? r.origCurrency : accCur;
  const foreign = priceCur !== accCur;
  const inAccount = (v: number | null | undefined, from: string) => {
    if (!v) return 0;
    const c = convert(v, from, accCur, rates);
    return c === null ? 0 : roundTo(c, decimalsFor(accCur));
  };
  const setPrice = (v: number | null) =>
    set(foreign ? { origAmount: v ?? undefined, amount: inAccount(v, priceCur) || r.amount } : { amount: v ?? 0 });

  const save = async () => {
    if (foreign ? !r.origAmount : !r.amount) return toast('Type an amount 🧮');
    if (foreign && !inAccount(r.origAmount, priceCur)) return toast(`No ${priceCur} rate yet: go online once to fetch rates`);
    if (!acc) return toast('Choose an account 👛');
    if (r.kind !== 'transfer' && !r.categoryId) return toast('Pick a category 🏷️');
    if (r.kind === 'transfer' && (!r.toAccountId || r.toAccountId === r.accountId)) return toast('Choose where the money goes');
    const cat = r.categoryId ? data.categoryById.get(r.categoryId) : undefined;
    const name = r.name.trim() || cat?.name || 'Repeating';
    const toAcc = r.toAccountId ? data.accountById.get(r.toAccountId) : undefined;
    // "Record now" / "Skip" may have moved lastPosted while this form was open
    const stored = existing ? await db.recurring.get(r.id) : undefined;
    let lastPosted = stored?.lastPosted ?? r.lastPosted;
    // switched back on after a pause: the dates missed meanwhile are recorded only if asked
    if (stored && !stored.active && r.active && r.autoPost) lastPosted = await askMissed({ ...r, lastPosted }, today, confirm);
    if (!existing && r.autoPost) {
      const past = dueToPost(r, undefined, today);
      if (past.length > 0) {
        const all = await confirm({
          title: `Record ${past.length} past ${past.length === 1 ? 'date' : 'dates'} too?`,
          message: `The first date is ${fmtDate(r.startDate)}. Choose “Only from now on” if those are already logged.`,
          ok: 'Record them',
          cancel: 'Only from now on',
        });
        if (!all) lastPosted = past[past.length - 1];
      }
    }
    await saveRecurring({
      ...r,
      ...(foreign
        ? { amount: inAccount(r.origAmount, priceCur), origCurrency: priceCur }
        : { origAmount: undefined, origCurrency: undefined }),
      lastPosted,
      name,
      toAmount:
        r.kind === 'transfer' ? (toAcc && toAcc.currency !== acc.currency ? (r.toAmount ?? r.amount) : r.amount) : undefined,
      reserve: r.kind === 'income' ? false : r.reserve,
    });
    toast(existing ? '✨ Saved' : '🔁 Repeating entry added');
    back();
  };

  return (
    <>
      <Topbar title={existing ? 'Edit repeating' : 'New repeating'} />
      <div className="page">
        <Seg
          value={r.kind}
          onChange={(k) => set({ kind: k, categoryId: undefined })}
          options={[
            { v: 'expense', label: '💸 Bill', cls: 'expense' },
            { v: 'income', label: '💰 Income', cls: 'income' },
            { v: 'transfer', label: '🔄 Move', cls: 'transfer' },
          ]}
        />
        <div className="spacer" />
        <Field label="Name">
          <input value={r.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Spotify, Rent, Salary" />
        </Field>
        <Field label="Amount">
          <AmountField value={(foreign ? r.origAmount : r.amount) || null} onChange={setPrice} currency={priceCur} />
        </Field>
        {r.kind !== 'transfer' && (
          <div className="between small mb" style={{ marginTop: -6 }}>
            <span className="muted">
              {foreign
                ? `≈ ${fmtMoney(inAccount(r.origAmount, priceCur), accCur)} today · each payment uses that day’s rate`
                : 'Charged in another currency?'}
            </span>
            <button className="btn sm ghost" onClick={() => setCurOpen(true)}>
              💱 {priceCur}
            </button>
          </div>
        )}
        <CurrencySheet
          open={curOpen}
          onClose={() => setCurOpen(false)}
          value={priceCur}
          onPick={(c) => {
            const price = foreign ? r.origAmount : r.amount;
            if (c === accCur)
              set({ origCurrency: undefined, origAmount: undefined, amount: inAccount(price, priceCur) || r.amount });
            else
              set({
                origCurrency: c,
                origAmount: price || undefined,
                amount: price ? inAccount(price, c) || r.amount : r.amount,
              });
            setCurOpen(false);
          }}
        />
        <Field label={r.kind === 'income' ? 'Into account' : r.kind === 'transfer' ? 'From' : 'Paid from'}>
          <AccountPickerButton accounts={data.accounts} value={r.accountId} onChange={(v) => set({ accountId: v })} />
        </Field>
        {r.kind === 'transfer' && (
          <Field label="To">
            <AccountPickerButton
              accounts={data.accounts}
              value={r.toAccountId}
              onChange={(v) => set({ toAccountId: v })}
              exclude={r.accountId}
            />
          </Field>
        )}
        {r.kind === 'transfer' && r.toAccountId && data.accountById.get(r.toAccountId)?.currency !== acc?.currency && (
          <Field label={`Arrives as (${data.accountById.get(r.toAccountId)?.currency})`}>
            <AmountField
              value={r.toAmount ?? null}
              onChange={(v) => set({ toAmount: v })}
              currency={data.accountById.get(r.toAccountId)?.currency ?? ''}
            />
          </Field>
        )}
        {r.kind !== 'transfer' && (
          <>
            <div className="section-title">🏷️ Category</div>
            <CategoryGrid
              categories={data.categories}
              kind={r.kind}
              value={r.categoryId}
              onPick={(v) => set({ categoryId: v })}
            />
            <div className="spacer" />
          </>
        )}
        <div className="grid2">
          <Field label="Every">
            <NumberInput value={r.every} onChange={(v) => set({ every: Math.max(1, Math.round(v) || 1) })} />
          </Field>
          <Field label="Unit">
            <select value={r.freq} onChange={(e) => set({ freq: e.target.value as Freq })}>
              <option value="day">day(s)</option>
              <option value="week">week(s)</option>
              <option value="month">month(s)</option>
              <option value="year">year(s)</option>
            </select>
          </Field>
        </div>
        <div className="grid2">
          <Field label="First date">
            <input
              type="date"
              value={r.startDate}
              onChange={(e) => {
                const startDate = e.target.value || r.startDate;
                set({ startDate, endDate: r.instalments ? instalmentEnd(startDate, r.instalments) : r.endDate });
              }}
            />
          </Field>
          {r.instalments ? (
            <Field label="Number of payments" hint={`Paid off ${fmtDate(instalmentEnd(r.startDate, r.instalments))}`}>
              <NumberInput
                value={r.instalments}
                onChange={(v) => {
                  const n = Math.min(120, Math.max(1, Math.round(v) || 1));
                  set({ instalments: n, endDate: instalmentEnd(r.startDate, n) });
                }}
              />
            </Field>
          ) : (
            <Field label="End date (optional)">
              <input type="date" value={r.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value || undefined })} />
            </Field>
          )}
        </div>
        <div className="small muted mb">
          {describeSchedule(r.freq, r.every)}
          {next ? ` · next ${fmtDate(next)}` : ' · no more dates'}
          {r.kind === 'expense' && r.amount
            ? ` · ≈ ${fmtMoney(monthlyEquivalent(r.amount, r.freq, r.every), acc?.currency ?? currency)} a month`
            : ''}
        </div>
        {nextDateLooksOdd(r, next, today) && (
          <div className="tiny warn-ink mb">
            ⚠️ The next payment is more than one repeat away. Is the year of the first date right, and how often it repeats?
          </div>
        )}
        <Field label="Note">
          <input value={r.note ?? ''} onChange={(e) => set({ note: e.target.value || undefined })} placeholder="Optional" />
        </Field>
        <ToggleRow
          title="Record automatically on the day"
          desc="Otherwise it just reminds you"
          on={r.autoPost}
          onChange={(v) => set({ autoPost: v })}
        />
        {r.kind !== 'income' && (
          <ToggleRow
            title="🔒 Set the next payment aside"
            desc="Sets the next payment aside in the paying account"
            on={r.reserve}
            onChange={(v) => set({ reserve: v })}
          />
        )}
        {r.kind !== 'income' && r.reserve && acc?.type === 'credit' && !acc.payFromAccountId && (
          <div className="tiny warn-ink mb">
            ⚠️ Nothing is set aside: this card has no paying account. Money for card bills is kept in the bank account that pays
            the card, not on the card, so it never uses up the card’s limit. Choose one in the card’s settings.
          </div>
        )}
        {r.kind !== 'income' && r.reserve && monthsPerRepeat(r) > 0 && (
          <HowToSetAside r={r} set={set} next={next} cur={acc?.currency ?? currency} />
        )}
        {existing && <ToggleRow title="Active" on={r.active} onChange={(v) => set({ active: v })} />}

        <div className="save-bar">
          <button className="btn primary block" onClick={save}>
            {existing ? 'Save' : 'Add repeating entry'}
          </button>
        </div>

        {existing && next && (
          <div className="btn-row mt">
            <button
              className="btn mint"
              onClick={async () => {
                await postOccurrence(existing, next, rates, currency);
                toast(`✅ Recorded for ${fmtDate(next, false)}`);
              }}
            >
              ✅ Record now (due {fmtDate(next, false)})
            </button>
            <button
              className="btn butter"
              onClick={async () => {
                await skipOccurrence(existing, next);
                toast(`⏭️ Skipped ${fmtDate(next, false)}`);
              }}
            >
              ⏭️ Skip it
            </button>
          </div>
        )}
        {existing && (
          <button
            className="btn danger block mt"
            onClick={async () => {
              const ok = await confirm({
                title: `Delete “${existing.name}”?`,
                message: 'Entries it already recorded stay. Only future ones stop.',
                ok: 'Delete',
                danger: true,
              });
              if (!ok) return;
              await removeWithUndo(() => deleteRecurring(existing.id, false));
              back();
            }}
          >
            Delete repeating entry
          </button>
        )}
      </div>
    </>
  );
}

/** For bills that come round less often than monthly: build up, hold in full, or (small bills) only shortly before. */
function HowToSetAside({
  r,
  set,
  next,
  cur,
}: {
  r: Recurring;
  set: (p: Partial<Recurring>) => void;
  next: string | null | undefined;
  cur: string;
}) {
  const of = monthsPerRepeat(r);
  const ahead = aheadMonths(r);
  const way = ahead !== null ? 'ahead' : r.holdInFull ? 'full' : 'build';
  // the month it is due, or 1 to 3 months before (never as long as the time between payments)
  const choices = Array.from({ length: Math.min(MAX_AHEAD, of - 1) + 1 }, (_, i) => i);
  const start =
    ahead === null
      ? ''
      : next
        ? fmtDate(holdStart(next, ahead))
        : ahead === 0
          ? 'the month it is due'
          : `${ahead} ${ahead === 1 ? 'month' : 'months'} before`;
  const hint =
    way === 'build'
      ? `${fmtMoney(r.amount / of, cur)} more each month, all of it one month before it is due.`
      : way === 'full'
        ? 'The whole amount is set aside all the time.'
        : `For small amounts: nothing until ${start}${ahead === 0 && next ? ' (the month it is due)' : ''}, then all ${fmtMoney(r.amount, cur)} until it is paid.`;
  return (
    <Field label="How to set it aside" hint={hint}>
      <Seg
        value={way}
        options={[
          { v: 'build', label: 'Build up' },
          { v: 'full', label: 'All now' },
          { v: 'ahead', label: 'Just before' },
        ]}
        onChange={(v) =>
          set({ holdInFull: v === 'full' ? true : undefined, aheadMonths: v === 'ahead' ? ahead || 1 : undefined })
        }
      />
      {way === 'ahead' && (
        <div className="mt">
          <Seg
            value={String(ahead ?? 1)}
            options={choices.map((n) => ({
              v: String(n),
              label: n === 0 ? 'Same month' : n === 1 ? '1 month before' : `${n} months before`,
            }))}
            onChange={(v) => set({ aheadMonths: Number(v) })}
          />
        </div>
      )}
    </Field>
  );
}

/** An instalment plan's progress: payments made so far, of how many, and what is left to pay. */
export function InstalmentLine({ r, cur }: { r: Recurring; cur: string }) {
  const { made, n, left } = instalmentProgress(r);
  return (
    <div className="tiny muted">
      💳 Payment {made} of {n}
      {left > 0.005
        ? ` · ${fmtMoney(left, cur)} left · paid off ${fmtDate(instalmentEnd(r.startDate, n), false)}`
        : ' · paid off ✅'}
    </div>
  );
}

/**
 * A paused repeating entry switched back on: ask whether to record the dates missed while it was paused.
 * Returns the last-recorded date to keep (the last missed date when only from now on).
 */
async function askMissed(
  r: Recurring,
  today: string,
  confirm: (o: { title: string; message?: string; ok?: string; cancel?: string }) => Promise<boolean>,
): Promise<string | undefined> {
  const missed = r.autoPost ? dueToPost(r, r.lastPosted, today) : [];
  if (!missed.length) return r.lastPosted;
  const all = await confirm({
    title: `Record the ${missed.length} missed ${missed.length === 1 ? 'date' : 'dates'}?`,
    message: `${r.name} was paused on ${missed.map((d) => fmtDate(d, false)).join(', ')}. Choose “Only from now on” if those didn’t happen or are logged already.`,
    ok: 'Record them',
    cancel: 'Only from now on',
  });
  return all ? r.lastPosted : missed[missed.length - 1];
}
