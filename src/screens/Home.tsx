import { closeView, currentView, isViewing } from '../db/db';
import { getLink, loadFamily, viewPhone, type FamilyDevice } from '../services/sync';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Mascot } from '../ui/Mascot';
import { holdProps } from '../components/hold';
import { CurrencySheet, ProgressBar, Sheet, Topbar, Sparkle, useFold } from '../components/ui';
import { limitLines, periodRange, plannedSpending, PERIOD_WORD, type LimitLine } from '../domain/limits';
import type { LimitPeriod } from '../domain/types';
import { categoryEmoji, groupColour, groupEmoji } from '../ui/emoji';
import { FreeToSpend } from '../components/FreeToSpend';
import { QuickActions } from '../components/QuickActions';
import { moveItem } from '../domain/groups';
import { saveTx, updateSettings } from '../db/repo';
import { PaydayCard } from './Payday';
import { startTour } from '../components/Tour';
import { ScheduledList, TxGroups } from '../components/TxRow';
import { freeLiquid, netWorth } from '../domain/balances';
import { addMonthKey, diffDays, fmtAgo, fmtDate, fmtMonth, monthEnd, monthKey, monthName, monthStart } from '../domain/dates';
import { fmtMoney } from '../domain/money';
import { rateBetween } from '../domain/fx';
import { summarise } from '../domain/summary';
import { db } from '../db/db';
import { refreshPrices } from '../services/prices';
import { applyWebUpdate, installApk, latestRelease, onWebUpdateReady } from '../services/updater';
import { onNativeUpdateState, tryApplyNative, type NativeUpdateState } from '../services/autoUpdate';
import { useDataKept } from '../services/storage';
import { isNative } from '../services/platform';
import { useApp, useData } from '../state/app';
import { NewBox, openPane, Panes } from '../components/Panes';
import { useLayoutState } from '../ui/layout';

/** Family view: the phones in the family whose money this phone may see (asked once every few minutes). */
let familyCache: { at: number; token: string; phones: FamilyDevice[] } | null = null;
let familyAsking: Promise<FamilyDevice[]> | null = null;
async function familyPhones(): Promise<FamilyDevice[]> {
  const link = await getLink();
  if (!link?.token) {
    familyCache = null;
    return [];
  }
  // a different link (joined, left, put back): ask again
  if (familyCache && familyCache.token === link.token && Date.now() - familyCache.at < 3 * 60000) return familyCache.phones;
  familyAsking ??= loadFamily()
    .then((f) => {
      const phones = f.devices.filter((d) => !d.me && d.canView);
      familyCache = { at: Date.now(), token: link.token, phones };
      return phones;
    })
    .catch(() => familyCache?.phones ?? [])
    .finally(() => {
      familyAsking = null;
    });
  return familyAsking;
}
function useFamilyPhones(): FamilyDevice[] {
  const [phones, setPhones] = useState<FamilyDevice[]>(familyCache?.phones ?? []);
  useEffect(() => {
    let alive = true;
    void familyPhones().then((p) => alive && setPhones(p));
    return () => {
      alive = false;
    };
  }, []);
  return phones;
}

export function ProfileSwitch() {
  const { profiles, profile, setProfile, stackDepth, go, toast } = useApp();
  const [open, setOpen] = useState(false);
  const family = useFamilyPhones();
  const viewing = currentView();
  const compact = stackDepth > 1;
  if (profiles.length < 2 && !family.length && !viewing) return null;
  const familyRows = (
    <>
      {viewing && (
        <button
          className="row"
          onClick={() => {
            closeView();
            setOpen(false);
          }}
        >
          <div className="bubble mint">🏠</div>
          <div className="main">
            <div className="title">Back to my money</div>
          </div>
        </button>
      )}
      {family.length > 0 && <div className="cat-group-name">👀 Family (read-only)</div>}
      {family.map((d) => (
        <button
          key={d.id}
          className="row"
          onClick={async () => {
            setOpen(false);
            try {
              await viewPhone(d.id);
            } catch (e) {
              toast(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          <div className="bubble sky">{d.owner ? '👑' : '📱'}</div>
          <div className="main">
            <div className="title">{d.name}</div>
            <div className="sub">See their money, read-only</div>
          </div>
          {viewing?.deviceId === d.id && <div className="end bold">✓</div>}
        </button>
      ))}
    </>
  );
  if (profiles.length > 2 || compact || family.length || viewing) {
    return (
      <>
        <div className="profile-switch">
          <button className="on" onClick={() => setOpen(true)} aria-label={`User: ${profile.name}. Change user`}>
            {viewing ? '👀' : (profile.emoji ?? '🙂')}
            {compact ? '' : ` ${viewing ? viewing.name : profile.name}`} ▾
          </button>
        </div>
        <Sheet open={open} onClose={() => setOpen(false)} title="✨ Whose money?">
          <div className="list">
            {profiles.map((p) => (
              <button
                key={p.id}
                className="row"
                onClick={() => {
                  setProfile(p.id);
                  setOpen(false);
                }}
                {...holdProps(() => {
                  setOpen(false);
                  go({ name: 'settings' });
                })}
              >
                <div className="bubble lav">{p.emoji ?? '🙂'}</div>
                <div className="main">
                  <div className="title">{p.name}</div>
                </div>
                {p.id === profile.id && !viewing && <div className="end bold">✓</div>}
              </button>
            ))}
            {familyRows}
          </div>
        </Sheet>
      </>
    );
  }
  return (
    <div className="profile-switch" role="tablist" aria-label="Whose money">
      {profiles.map((p) => (
        <button
          key={p.id}
          className={p.id === profile.id ? 'on' : ''}
          onClick={() => setProfile(p.id)}
          {...holdProps(() => go({ name: 'settings' }))}
          role="tab"
          aria-selected={p.id === profile.id}
          aria-label={p.name}
          title={p.name}
        >
          {p.emoji ?? '🙂'}
          {compact ? '' : ` ${p.name}`}
        </button>
      ))}
    </div>
  );
}

/** Currencies on the price strip besides BTC and gold (which are always there). */
export function watchedCurrencies(watch: string[] | undefined, main: string): string[] {
  return (watch ?? ['USD']).filter((c, i, a) => c !== main && a.indexOf(c) === i);
}

function Change({ now, before }: { now: number | null; before: number | null }) {
  if (now === null || before === null || before === 0) return null;
  const pct = ((now - before) / before) * 100;
  if (Math.abs(pct) < 0.005) return null;
  return (
    <span className={pct > 0 ? 'up' : 'down'}>
      {' '}
      {pct > 0 ? '▲' : '▼'}
      {Math.abs(pct).toFixed(pct > -1 && pct < 1 ? 2 : 1)}%
    </span>
  );
}

function PriceChips() {
  const { prices, currency, toast, settings, today } = useApp();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [quick, setQuick] = useState<string | null>(null);
  // the last saved prices from before today, for the ▲ ▼ change
  const prev = useLiveQuery(() => db.prices.where('date').below(today).last(), [today]);
  const now = { perUsd: prices.perUsd };
  const was = prev ? { perUsd: prev.perUsd } : null;
  const btcIn = (usd: number | undefined, rates: { perUsd: Record<string, number> } | null) =>
    usd && rates ? (rateBetween('USD', currency, rates) ?? 0) * usd : null;
  const btc =
    prices.btcPrice && prices.btcPriceCurrency
      ? (rateBetween(prices.btcPriceCurrency, currency, now) ?? 0) * prices.btcPrice
      : null;
  const watch = watchedCurrencies(settings.watchCurrencies, currency);
  const setWatch = (list: string[]) => updateSettings({ watchCurrencies: list });
  const updated = prices.btcFetchedAt ?? prices.ratesFetchedAt;
  return (
    <div className="card prices-card">
      <div className="chips">
        <span className="pill butter">
          BTC {fmtMoney(btc, currency, { dp: 0 })}
          <Change now={btc} before={btcIn(prev?.btcUsd, was)} />
        </span>
        {prices.goldBuyThb && (
          <span className="pill peach">
            ทอง {fmtMoney(prices.goldBuyThb, 'THB', { dp: 0 })}
            <Change now={prices.goldBuyThb} before={prev?.goldThb ?? null} />
          </span>
        )}
        {watch.map((c) => {
          const v = rateBetween(c, currency, now);
          return (
            <button key={c} className="pill sky" {...holdProps(() => setQuick(c))} onClick={() => setQuick(c)}>
              1 {c} = {fmtMoney(v, currency, { dp: v !== null && v < 1 ? 4 : 2 })}
              <Change now={v} before={was ? rateBetween(c, currency, was) : null} />
            </button>
          );
        })}
        <button className="pill add" aria-label="Watch another currency" onClick={() => setAdding(true)}>
          ＋
        </button>
      </div>
      <div className="between mt">
        <span className="tiny muted">
          {updated ? `Prices updated ${fmtAgo(updated)}` : 'Built-in prices until the first update'}
          {prev ? ` · ▲▼ since ${fmtDate(prev.date, false)}` : ''}
        </span>
        <button
          className="btn sm ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await refreshPrices(true);
            setBusy(false);
            toast(r.ok ? '✅ Prices updated' : r.error === 'offline' ? '📴 Offline, using saved prices' : `⚠️ ${r.error}`);
          }}
        >
          {busy ? '…' : '↻ Update'}
        </button>
      </div>
      <CurrencySheet
        open={adding}
        onClose={() => setAdding(false)}
        onPick={(c) => {
          if (c === currency) return toast(`${c} is your main currency`);
          setWatch([...watch.filter((x) => x !== c), c]);
          toast(`👀 Watching ${c}`);
        }}
      />
      {quick && (
        <QuickActions
          title={`1 ${quick} = ${fmtMoney(rateBetween(quick, currency, now), currency, { dp: 4 })}`}
          onClose={() => setQuick(null)}
          actions={[
            { label: `🗑️ Stop watching ${quick}`, tone: 'danger', run: () => setWatch(watch.filter((x) => x !== quick)) },
            {
              label: '⬅️ Move left',
              tone: 'plain',
              run: () => setWatch(moveItem(watch, quick, -1)),
            },
          ]}
        />
      )}
    </div>
  );
}

/** "💧 Liquid ฿… · Free ฿…": liquid money, and the part of it nothing is set aside for (bills, splits, targets). */
export function LiquidLine({ liquid }: { liquid: number }) {
  const { rates, currency } = useApp();
  const data = useData();
  const free = freeLiquid(
    data.accounts,
    data.balances,
    new Map([...data.claims].map(([id, c]) => [id, c.free])),
    data.cardCovered,
    rates,
    currency,
    data.wallets,
  );
  return (
    <div className="small bold mt">
      💧 Liquid {fmtMoney(liquid, currency)} · Free <span className={free < 0 ? 'neg' : ''}>{fmtMoney(free, currency)}</span>
    </div>
  );
}

const PERIOD_LABEL: Record<LimitPeriod, (today: string) => string> = {
  month: () => 'this month',
  quarter: (today) => {
    const r = periodRange('quarter', today);
    return `this quarter (${monthName(Number(r.from.slice(5, 7)))}–${monthName(Number(r.to.slice(5, 7)))})`;
  },
  year: (today) => `this year (${today.slice(0, 4)})`,
};

/** The limits you have set, monthly, quarterly and yearly: what is left and the pace. */
function useLimitLines(): LimitLine[] {
  const { currency, rates, today, profile } = useApp();
  const data = useData();
  const groupPeriods = profile.groupLimitPeriods ?? {};
  const used = new Set<LimitPeriod>([
    ...data.categories.filter((c) => c.kind === 'expense' && c.limit).map((c) => c.limitPeriod ?? 'month'),
    ...Object.keys(profile.groupLimits ?? {}).map((g) => groupPeriods[g] ?? 'month'),
  ]);
  return (['month', 'quarter', 'year'] as LimitPeriod[])
    .filter((p) => used.has(p))
    .flatMap((p) => {
      const r = periodRange(p, today);
      const s = summarise(data.txs, data.categories, r.from, r.to, currency, rates);
      const planned = plannedSpending(data.recurring, data.scheduled, data.accounts, r.from, r.to, currency, rates);
      return limitLines(s, data.categories, profile.groupLimits, today, r.to, planned, p, groupPeriods);
    });
}

/** None set = nothing shown. */
function LimitsCard({ lines }: { lines: LimitLine[] }) {
  const { currency, today, go } = useApp();
  const [unfolded, toggle] = useFold('home.limits', true);
  // a tab of its own in the new arrangement: no second heading, nothing to fold
  const isNew = useLayoutState().layout === 'new';
  const open = isNew || unfolded;
  if (lines.length === 0)
    return isNew ? (
      <div className="card center">
        <div className="bold">No limits yet</div>
        <div className="small muted mb">Set how much a category may use each month, and see here what is left.</div>
        <button className="btn mint" onClick={() => go({ name: 'categories' })}>
          🎯 Choose a category
        </button>
      </div>
    ) : null;
  const over = lines.filter((l) => l.level === 'over').length;
  return (
    <>
      {!isNew && (
        <div className="section-title">
          <button className="fold-head" aria-expanded={open} onClick={toggle}>
            <span className="fold-arrow">{open ? '▾' : '▸'}</span> 🎯 Limits
          </button>
        </div>
      )}
      {!open ? (
        <button className="card fold-line" onClick={toggle}>
          {lines.length} {lines.length === 1 ? 'limit' : 'limits'}
          {over ? ` · ${over} over` : ' · all within'}
        </button>
      ) : (
        <div className="list" data-tour="limits">
          {lines.map((l) => (
            <button
              key={l.key}
              className="row"
              style={{ alignItems: 'flex-start' }}
              onClick={() =>
                l.category
                  ? go({ name: 'txList', categoryId: l.category.id, from: l.from, to: l.to, title: l.name })
                  : go({ name: 'summary' })
              }
            >
              <div className={`bubble ${groupColour(l.group ?? '')}`}>
                {l.category ? categoryEmoji(l.category) : groupEmoji(l.name)}
              </div>
              <div className="main">
                <div className="between">
                  <span className="title">{l.name}</span>
                  <span className={`amt ${l.level === 'over' ? 'neg' : ''}`}>
                    {l.left >= 0 ? `${fmtMoney(l.left, currency)} left` : `${fmtMoney(-l.left, currency)} over`}
                  </span>
                </div>
                <div className="sub">
                  {fmtMoney(l.spent, currency)} of {fmtMoney(l.limitNow, currency)} {PERIOD_LABEL[l.period](today)}
                  {l.back > 0.005 && ` · ${fmtMoney(l.back, currency)} came back`}
                  {l.raised > 0.005 &&
                    ` · limit raised from ${fmtMoney(l.limit, currency)} for this ${PERIOD_WORD[l.period]} only`}
                  {l.planned > 0 && ` · ${fmtMoney(l.planned, currency)} coming up`}
                  {l.period === 'month' || l.monthsLeft === 1
                    ? l.perDay !== null &&
                      ` · about ${fmtMoney(l.perDay, currency, { dp: 0 })} a day for ${l.daysLeft} ${l.daysLeft === 1 ? 'day' : 'days'}`
                    : l.perMonth !== null &&
                      ` · about ${fmtMoney(l.perMonth, currency, { dp: 0 })} a month for ${l.monthsLeft} months`}
                </div>
                <ProgressBar
                  value={l.limitNow > 0 ? l.spent / l.limitNow : 0}
                  planned={l.limitNow > 0 ? l.planned / l.limitNow : 0}
                  colour={l.level === 'ok' ? 'mint' : l.level}
                />
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Every entry of one month, newest day first, with ‹ › to look at other months. */
function MonthEntries() {
  const { today, currency, rates, go, skin } = useApp();
  const data = useData();
  const [month, setMonth] = useState(monthKey(today));
  const from = monthStart(month);
  const to = monthEnd(month);
  const list = data.txs.filter((t) => t.date >= from && t.date <= to);
  const sum = summarise(list, data.categories, from, to, currency, rates);
  const isNow = month === monthKey(today);
  return (
    <>
      <div className="section-title month-nav">
        <button className="btn sm ghost" aria-label="Previous month" onClick={() => setMonth(addMonthKey(month, -1))}>
          ‹
        </button>
        <span className="grow center">🧾 {fmtMonth(month)}</span>
        <button className="btn sm ghost" aria-label="Next month" disabled={isNow} onClick={() => setMonth(addMonthKey(month, 1))}>
          ›
        </button>
        <button className="btn sm ghost" onClick={() => go({ name: 'txList', title: 'All entries' })}>
          All ›
        </button>
      </div>
      {list.length > 0 && (
        <div className="small muted mb month-totals">
          In <b className="pos">{fmtMoney(sum.income.total, currency)}</b> · Out{' '}
          <b className="neg">{fmtMoney(sum.expense.total, currency)}</b> · {list.length} {list.length === 1 ? 'entry' : 'entries'}
        </div>
      )}
      {data.txs.length === 0 ? (
        <div className="card center">
          {skin.mascot ? (
            <Mascot kind={skin.mascot} pose="happy" size={72} />
          ) : (
            skin.empty && <div style={{ fontSize: 40 }}>{skin.empty}</div>
          )}
          <div className="bold">No entries yet</div>
          <div className="small muted mb">Tap + to log your first spending.</div>
        </div>
      ) : list.length === 0 ? (
        <div className="card center small muted">No entries in {fmtMonth(month)}.</div>
      ) : (
        <TxGroups key={month} txs={list} startDays={3} />
      )}
    </>
  );
}

/** The tour starts by itself at most once per app start (closing it must not bring it straight back). */
let guideAutoShown = false;

export function Home() {
  const { profile, currency, rates, go, today, settings, skin } = useApp();
  const data = useData();
  const needsSetup = useLiveQuery(() => db.kv.get('needsSetup'), []);
  const [webUpdate, setWebUpdate] = useState(false);
  const [nativeUpdate, setNativeUpdate] = useState<NativeUpdateState>('none');
  useEffect(() => onWebUpdateReady(() => setWebUpdate(true)), []);
  // someone new (nothing set up yet) sees the guide once; it can be reopened from More
  // (not while looking at someone else's money)
  const isNew = !settings.guideSeen && data.accounts.length === 0 && !isViewing();
  useEffect(() => {
    if (isNew && !guideAutoShown) {
      guideAutoShown = true;
      startTour();
    }
  }, [isNew]);
  useEffect(() => onNativeUpdateState(setNativeUpdate), []);

  const isNewLayout = useLayoutState().layout === 'new';
  const limits = useLimitLines();
  const over = limits.filter((l) => l.level === 'over').length;
  // what is due in the next 7 days
  const soon =
    data.upcoming.filter((u) => u.daysAway <= 6).length + data.scheduled.filter((t) => diffDays(today, t.date) <= 6).length;
  const nw = netWorth(data.accounts, data.balances, rates, currency, data.wallets, data.instalmentsLeft);
  const m = monthKey(today);
  const sum = summarise(data.txs, data.categories, monthStart(m), monthEnd(m), currency, rates);
  const setupDue = (needsSetup?.value as Record<string, boolean> | undefined)?.[profile.id];
  const dataKept = useDataKept();
  const backupDays = settings.lastBackupAt ? (Date.now() - settings.lastBackupAt) / 86400000 : Infinity;
  // a browser that may clear the data reminds more often
  const showBackup = data.txs.length >= 5 && backupDays > (isNative() ? 14 : dataKept ? 7 : 3);

  return (
    <>
      <Topbar
        title={`${skin.greeting} ${profile.name} ${skin.plain ? '' : (profile.emoji ?? '')}`}
        right={<ProfileSwitch />}
        noBack
      />
      <div className="page">
        <HomeBanner
          webUpdate={webUpdate}
          nativeUpdate={nativeUpdate}
          noAccounts={data.accounts.length === 0}
          setupDue={!!setupDue}
          backupDays={showBackup ? backupDays : null}
        />
        <OverdueCards />

        <NewBox className="home-top">
          <div className="hero" data-tour="hero">
            <Sparkle k="home" />
            <div className="label">Net worth</div>
            <div className="big">{fmtMoney(nw.total, currency)}</div>
            <LiquidLine liquid={nw.liquid} />
            <div className="stat-row">
              <div className="stat">
                <div className="k">Income</div>
                <div className="v pos">{fmtMoney(sum.income.total, currency, { compact: true })}</div>
              </div>
              <div className="stat">
                <div className="k">Spent</div>
                <div className="v neg">{fmtMoney(sum.expense.total, currency, { compact: true })}</div>
              </div>
              <div className="stat">
                <div className="k">Left over so far</div>
                <div className="v">{fmtMoney(sum.surplus, currency, { compact: true })}</div>
              </div>
            </div>
            {nw.missing.length > 0 && <div className="tiny mt">Not counted (no price): {nw.missing.join(', ')}</div>}
          </div>

          <div className="quick-actions" data-tour="quick">
            <button className="btn pink" onClick={() => go({ name: 'entry', kind: 'expense' })}>
              − Spend
            </button>
            <button className="btn mint" onClick={() => go({ name: 'entry', kind: 'income' })}>
              + Income
            </button>
            <button className="btn" onClick={() => go({ name: 'entry', kind: 'transfer' })}>
              ⇄ Move
            </button>
          </div>
        </NewBox>
        <Panes
          id="home"
          order={['entries', 'limits', 'coming', 'prices']}
          panes={[
            { id: 'payday', label: 'Payday', col: 2, body: isNewLayout ? null : <PaydayCard /> },
            {
              id: 'limits',
              label: 'Limits',
              badge: over ? `${over} over` : null,
              warn: true,
              col: 2,
              body: (
                <>
                  <FreeToSpend />
                  <LimitsCard lines={limits} />
                </>
              ),
            },
            {
              id: 'coming',
              label: 'Coming up',
              badge: soon || null,
              col: 2,
              body: (
                <>
                  {isNewLayout && <PaydayCard />}
                  <ScheduledList foldKey="home.scheduled" />
                </>
              ),
            },
            { id: 'prices', label: 'Prices', col: 2, body: <PriceChips /> },
            { id: 'entries', label: 'Entries', body: <MonthEntries /> },
          ]}
        />
      </div>
    </>
  );
}

/** Card statements past their due date: Pay opens the payment; Already paid records it in one tap (with Undo). */
function OverdueCards() {
  const { go, rates, currency, removeWithUndo, profile } = useApp();
  const data = useData();
  const overdue = data.upcoming.filter((u) => u.source === 'card' && u.overdue);
  if (overdue.length === 0) return null;
  return (
    <>
      {overdue.map((u) => {
        const card = data.accountById.get(u.refId);
        const from = card?.payFromAccountId ? data.accountById.get(card.payFromAccountId) : undefined;
        const pay = () =>
          go({
            name: 'entry',
            kind: 'transfer',
            accountId: card?.payFromAccountId,
            toAccountId: u.refId,
            amount: u.amount,
            note: `${card?.name ?? 'Card'} payment`,
          });
        // one tap only when the paying account is known and in the same currency; otherwise open the payment
        const quick = !!from && from.currency === u.currency;
        return (
          <div key={u.key} className="banner pink overdue">
            <span>💳</span>
            <span className="grow">
              {card?.name}: {fmtMoney(u.amount, u.currency)} was due {fmtDate(u.date, false)}
            </span>
            <span className="overdue-actions">
              <button className="btn sm" onClick={pay}>
                Pay
              </button>
              <button
                className="btn sm ghost"
                onClick={() =>
                  quick
                    ? void removeWithUndo(
                        () =>
                          saveTx(
                            {
                              profileId: profile.id,
                              date: u.date,
                              kind: 'transfer',
                              accountId: from!.id,
                              toAccountId: u.refId,
                              amount: u.amount,
                              toAmount: u.amount,
                              note: `${card?.name ?? 'Card'} payment`,
                            },
                            rates,
                            currency,
                          ).then(() => undefined),
                        `✅ Recorded: paid from ${from!.name} on ${fmtDate(u.date, false)}`,
                      )
                    : pay()
                }
              >
                Already paid
              </button>
            </span>
          </div>
        );
      })}
    </>
  );
}

/** Only the most important notice is shown, so the top of Home stays calm. */
function HomeBanner({
  webUpdate,
  nativeUpdate,
  noAccounts,
  setupDue,
  backupDays,
}: {
  webUpdate: boolean;
  nativeUpdate: NativeUpdateState;
  noAccounts: boolean;
  setupDue: boolean;
  backupDays: number | null;
}) {
  const { go, settings, toast } = useApp();
  let b: { cls: string; icon: string; text: string; onClick: () => void } | null = null;
  // Updates normally switch in by themselves; these show only if that had to wait.
  if (webUpdate) b = { cls: 'mint', icon: '🎉', text: 'A new version is ready. Tap to update now.', onClick: applyWebUpdate };
  else if (nativeUpdate === 'ready')
    b = { cls: 'mint', icon: '🎉', text: 'A new version is downloaded. Tap to switch now.', onClick: () => tryApplyNative(true) };
  else if (nativeUpdate === 'needsApk')
    b = {
      cls: 'mint',
      icon: '📲',
      text: 'A new Android app version is out. Tap to install it (your data stays).',
      onClick: async () => {
        toast('⬇️ Downloading…');
        try {
          await installApk(await latestRelease(settings.githubRepo), (s) => s && toast(s));
        } catch (e) {
          toast(`😿 ${(e as Error).message}`);
        }
      },
    };
  else if (noAccounts)
    b = {
      cls: 'pink',
      icon: '👛',
      text: 'Start by adding your first account, card or cash',
      onClick: () => go({ name: 'accountEdit' }),
    };
  else if (setupDue)
    b = { cls: 'pink', icon: '🌱', text: 'Set your starting balances so totals are right', onClick: () => go({ name: 'setup' }) };
  else if (backupDays !== null)
    b = {
      cls: '',
      icon: '💾',
      text: `${Number.isFinite(backupDays) ? `Last backup ${Math.floor(backupDays)} days ago.` : 'No backup yet.'} Save one to Drive or Files.`,
      onClick: () => {
        openPane('settings', 'data');
        go({ name: 'settings' });
      },
    };
  if (!b) return null;
  return (
    <button className={`banner ${b.cls}`} style={{ width: '100%', border: 'none', textAlign: 'left' }} onClick={b.onClick}>
      <span>{b.icon}</span>
      <span className="grow">{b.text}</span>
      <span>›</span>
    </button>
  );
}
