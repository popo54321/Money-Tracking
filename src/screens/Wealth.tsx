import { Panes } from '../components/Panes';
import { useState } from 'react';
import { AmountField, Field, Seg, Sheet, Topbar, Sparkle, SkinName } from '../components/ui';
import { diffDays, fmtAgo } from '../domain/dates';
import { accountValue } from '../domain/balances';
import { investmentStatus, isInvestmentAccount, type InvestmentStatus } from '../domain/investments';
import { BalanceSheet } from '../components/BalanceSheet';
import { coOwnStatus } from '../domain/coown';
import { PartsButton } from './AccountEdit';
import { canChangeAmounts, useMyPhone } from '../state/me';
import { BAHT_WEIGHT_GRAMS } from '../domain/fx';
import { fmtMoney, fmtNumber, UNIT_DECIMALS } from '../domain/money';
import type { Account } from '../domain/types';
import { holdingStatus, isBtcAccount, isGoldAccount, type HoldingStatus } from '../domain/wealth';
import { db } from '../db/db';
import { updateSettings } from '../db/repo';
import { refreshPrices } from '../services/prices';
import { useApp, useData } from '../state/app';
import { ProfileSwitch } from './Home';
import { holdProps } from '../components/hold';
import { UnitsCost, type Holding } from '../components/UnitsCost';

function CostSheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const { currency, toast } = useApp();
  const [v, setV] = useState<number | null>(account.costBasis ?? null);
  return (
    <Sheet open onClose={onClose} title={`What the starting amount cost`}>
      <div className="small muted mb">
        {account.name} started with {fmtMoney(account.openingBalance, account.currency)}. How much did you pay for it in total?
        (Your “Capital Assets Value”.) Later buys are added automatically from your Move entries.
      </div>
      <Field label={`Cost in ${currency}`}>
        <AmountField value={v} onChange={setV} currency={currency} />
      </Field>
      <button
        className="btn primary block"
        onClick={async () => {
          await db.accounts.update(account.id, { costBasis: v ?? undefined });
          toast('✨ Saved');
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

/** One capital for all wallets of a kind: what you paid in total for what you hold now. */
function CapitalSheet({ kind, status, onClose }: { kind: 'btc' | 'gold'; status: HoldingStatus; onClose: () => void }) {
  const { currency, toast, profile } = useApp();
  const mark = profile.wealthCapital?.[kind];
  const [v, setV] = useState<number | null>(status.cost > 0 ? Math.round(status.cost * 100) / 100 : null);
  const what = kind === 'btc' ? 'Bitcoin' : 'gold';
  const save = async (next: { amount: number; setAt: number } | undefined) => {
    await db.profiles.update(profile.id, { wealthCapital: { ...profile.wealthCapital, [kind]: next } });
    toast(next ? '✨ Capital saved' : 'Back to each account’s own cost');
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={`💰 Overall capital · ${what}`}>
      <div className="small muted mb">
        Everything you’ve paid for the {what} you hold now, across all {kind === 'btc' ? 'wallets' : 'accounts'}. From now on,
        money you move in (buying more) is added by itself, and selling takes off its share. Moving between your own{' '}
        {kind === 'btc' ? 'wallets' : 'accounts'} changes nothing.
      </div>
      <Field label={`Total paid in ${currency}`}>
        <AmountField value={v} onChange={setV} currency={currency} title="Overall capital" />
      </Field>
      <button
        className="btn primary block"
        disabled={v === null}
        onClick={() => v !== null && save({ amount: v, setAt: Date.now() })}
      >
        Save
      </button>
      {mark && (
        <button className="btn ghost block mt" onClick={() => save(undefined)}>
          Use each account’s own starting cost instead
        </button>
      )}
    </Sheet>
  );
}

/** An investment account's capital: what you've put in so far, in its own currency (and units, if it has them). */
function InvestCapitalSheet({ account, status, onClose }: { account: Account; status: InvestmentStatus; onClose: () => void }) {
  const { toast } = useApp();
  const mark = account.capital;
  // units are only known while nothing has changed the capital since they were typed
  const sameAsMark = !!mark && Math.abs(status.capital - mark.amount) < 0.005;
  const [h, setH] = useState<Holding>({
    units: sameAsMark && mark?.units ? mark.units : null,
    capital: Math.round(status.capital * 100) / 100,
  });
  return (
    <Sheet open onClose={onClose} title={`💰 Capital · ${account.name}`}>
      <div className="small muted mb">
        Everything you’ve put into {account.name} so far, not counting growth. Type the total, or add each buy with ＋ Add a buy
        and it’s added up for you. Money you move in from another account is already added by itself, so don’t add that again
        here.
      </div>
      <UnitsCost value={h} onChange={setH} currency={account.currency} unitsOptional />
      <button
        className="btn primary block mt"
        disabled={h.capital === null}
        onClick={async () => {
          await db.accounts.update(account.id, {
            capital: { amount: h.capital ?? 0, setAt: Date.now(), units: h.units && h.units > 0 ? h.units : undefined },
          });
          toast('✨ Capital saved');
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

/** Funds, stocks and other investment accounts: value against capital, each updated on its own. */
function InvestmentsCard({ rows }: { rows: { account: Account; status: InvestmentStatus }[] }) {
  const { currency, rates, today, go } = useApp();
  const me = useMyPhone();
  const data = useData();
  const [valueFor, setValueFor] = useState<Account | null>(null);
  const [capFor, setCapFor] = useState<{ account: Account; status: InvestmentStatus } | null>(null);
  const inBase = (a: Account, n: number) => accountValue(a, n, rates, currency);
  const value = rows.reduce((x, r) => x + (inBase(r.account, r.status.value) ?? 0), 0);
  const capital = rows.reduce((x, r) => x + (inBase(r.account, r.status.capital) ?? 0), 0);
  const profit = value - capital;
  return (
    <div className="card" data-tour="wealth-invest">
      <h2 style={{ margin: 0 }}>📈 Investments</h2>
      {rows.length === 0 ? (
        <div className="small muted mt">
          Accounts of type Investment show here (funds, stocks, provident fund). Others can join with “Show in Investments” in
          their Edit page.
        </div>
      ) : (
        <>
          <div className="stat-row mt" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="stat" style={{ background: 'var(--bg2)' }}>
              <div className="k">Worth now</div>
              <div className="v">{fmtMoney(value, currency, { compact: true })}</div>
            </div>
            <div className="stat" style={{ background: 'var(--bg2)' }}>
              <div className="k">Capital · profit</div>
              <div className="v">{fmtMoney(capital, currency, { compact: true })}</div>
              <div className={`small bold ${profit >= 0 ? 'pos' : 'neg'}`}>
                {capital > 0 ? `${fmtNumber((profit / capital) * 100, 2, 2)}%` : '—'}
              </div>
            </div>
          </div>
          {rows.map(({ account: a, status: st }) => {
            const stale = st.updated ? diffDays(st.updated, today) : null;
            return (
              <div key={a.id} className="item-line" style={{ alignItems: 'flex-start' }}>
                <button
                  className="grow"
                  style={{ border: 'none', background: 'none', textAlign: 'left', padding: 0, font: 'inherit', color: 'inherit' }}
                  onClick={() => go({ name: 'account', id: a.id })}
                >
                  <div className="bold small">{a.name}</div>
                  <div className="tiny muted">
                    put in {fmtMoney(st.capital, a.currency, { compact: true })} ·{' '}
                    <span className={st.profit >= 0 ? 'pos' : 'neg'}>
                      {fmtMoney(st.profit, a.currency, { compact: true, sign: true })}
                      {st.profitPct !== null ? ` (${fmtNumber(st.profitPct * 100, 2, 2)}%)` : ''}
                    </span>
                  </div>
                  <div className="tiny muted">
                    {stale === null ? 'value never updated' : stale === 0 ? 'updated today' : `updated ${stale} days ago`}
                    {st.takenOut > 0.005 ? ` · profit taken out ${fmtMoney(st.takenOut, a.currency, { compact: true })}` : ''}
                  </div>
                  {a.capital?.units && Math.abs(st.capital - a.capital.amount) < 0.005 && (
                    <div className="tiny muted">
                      {fmtNumber(a.capital.units, UNIT_DECIMALS, 0)} units · avg cost{' '}
                      {fmtMoney(st.capital / a.capital.units, a.currency)}
                    </div>
                  )}
                  {a.coOwn &&
                    (() => {
                      const co = coOwnStatus(a, data.txs, data.categoryById, me?.id ?? a.shared?.ownerDevice ?? '');
                      return co.shares.map((s) => (
                        <div key={s.id} className="tiny">
                          👤 {s.name}
                          {s.id === me?.id ? ' (me)' : ''}: {fmtMoney(s.value, a.currency, { compact: true })} ·{' '}
                          <span className={s.profit >= 0 ? 'pos' : 'neg'}>
                            {fmtMoney(s.profit, a.currency, { compact: true, sign: true })}
                            {s.profitPct !== null ? ` (${fmtNumber(s.profitPct * 100, 2, 2)}%)` : ''}
                          </span>
                          {co.realUnits && s.units > 0 && (
                            <span className="muted"> · {fmtNumber(s.units, UNIT_DECIMALS, 0)} units</span>
                          )}
                        </div>
                      ));
                    })()}
                </button>
                <div style={{ textAlign: 'right' }}>
                  <div className="small bold nowrap">{fmtMoney(st.value, a.currency, { compact: true })}</div>
                  <div style={{ marginTop: 4, display: 'flex', gap: 4, justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
                    {canChangeAmounts(a) && (
                      <button className="btn sm ghost" onClick={() => setValueFor(a)} aria-label={`Update value of ${a.name}`}>
                        📈 Value
                      </button>
                    )}
                    {/* shared with you: the phone that shares it sets what was put in */}
                    {a.coOwn && (!a.shared || a.shared.mine) && <PartsButton account={a} small />}
                    {(!a.shared || a.shared.mine) && !a.coOwn && (
                      <button
                        className="btn sm ghost"
                        onClick={() => setCapFor({ account: a, status: st })}
                        aria-label={`Capital of ${a.name}`}
                      >
                        💰
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          <div className="tiny muted mt">
            📈 Value: type what the app shows (market change, not income). Money moved in adds to capital; money moved out takes
            capital out in the same share as value. Dividends and interest count as profit.
          </div>
        </>
      )}
      {valueFor && <BalanceSheet account={valueFor} open onClose={() => setValueFor(null)} />}
      {capFor && <InvestCapitalSheet account={capFor.account} status={capFor.status} onClose={() => setCapFor(null)} />}
    </div>
  );
}

function HoldingCard({
  title,
  emoji,
  colour,
  status,
  unit,
  unitDp,
  priceLine,
  extra,
  onBuy,
  onCost,
  onCapital,
  overall,
}: {
  title: string;
  emoji: string;
  colour: string;
  status: HoldingStatus;
  unit: string;
  unitDp: number;
  priceLine: React.ReactNode;
  extra?: React.ReactNode;
  onBuy: () => void;
  onCost: (a: Account) => void;
  onCapital: () => void;
  /** an overall capital is set for all accounts of this kind */
  overall: boolean;
}) {
  const { currency, go } = useApp();
  const pl = status.profit;
  return (
    <div className="card" data-tour={title === 'Bitcoin' ? 'wealth-btc' : 'wealth-gold'}>
      <div className="between">
        <h2 style={{ margin: 0 }}>
          {emoji} {title}
        </h2>
        <span className={`pill ${colour}`}>{priceLine}</span>
      </div>
      <div className="stat-row mt" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="stat" style={{ background: 'var(--bg2)' }}>
          <div className="k">Holding</div>
          <div className="v">
            {fmtNumber(status.units, unitDp, Math.min(unitDp, 2))} {unit}
          </div>
        </div>
        <div className="stat" style={{ background: 'var(--bg2)' }}>
          <div className="k">Worth now</div>
          <div className="v">{fmtMoney(status.value, currency, { compact: true })}</div>
        </div>
        <button
          className="stat"
          style={{ background: 'var(--bg2)', border: 'none', textAlign: 'left', font: 'inherit', color: 'inherit' }}
          onClick={onCapital}
        >
          <div className="k">Paid (capital) ✏️</div>
          <div className="v">{status.cost > 0 ? fmtMoney(status.cost, currency, { compact: true }) : 'Tap to add'}</div>
        </button>
        <div className="stat" style={{ background: 'var(--bg2)' }}>
          <div className="k">Profit / loss</div>
          <div className={`v ${pl === null ? '' : pl >= 0 ? 'pos' : 'neg'}`}>
            {pl === null
              ? '—'
              : `${fmtMoney(pl, currency, { compact: true, sign: true })} (${fmtNumber((status.profitPct ?? 0) * 100, 2, 2)}%)`}
          </div>
        </div>
      </div>
      {status.avgCost !== null && (
        <div className="small muted mt">
          Average cost {fmtMoney(status.avgCost, currency, { dp: 0 })} per {unit === 'BTC' ? 'BTC' : 'baht-weight'}
        </div>
      )}
      {extra}
      {status.lines.length > 0 && (
        <div className="mt">
          {status.lines.map((l) => (
            <div key={l.account.id} className="item-line">
              <button
                className="grow"
                style={{ border: 'none', background: 'none', textAlign: 'left', padding: 0 }}
                onClick={() => go({ name: 'account', id: l.account.id })}
                {...holdProps(() => go({ name: 'accountEdit', id: l.account.id }))}
              >
                <div className="bold small">{l.account.name}</div>
                <div className="tiny muted">
                  {fmtNumber(l.units, unitDp, Math.min(unitDp, 2))} {unit} · paid{' '}
                  {l.cost > 0 ? fmtMoney(l.cost, currency, { compact: true }) : '—'}
                </div>
              </button>
              <span className="small bold nowrap">{fmtMoney(l.value, currency, { compact: true })}</span>
              {!overall && l.account.openingBalance !== 0 && (
                <button className="btn sm ghost" onClick={() => onCost(l.account)} aria-label="Set starting cost">
                  ✏️
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <button className={`btn ${colour} block mt`} onClick={onBuy}>
        ＋ Buy {title === 'Bitcoin' ? 'BTC' : 'gold'}
      </button>
    </div>
  );
}

export function Wealth() {
  const { rates, currency, prices, settings, go, toast } = useApp();
  const data = useData();
  const [busy, setBusy] = useState(false);
  const [costFor, setCostFor] = useState<Account | null>(null);
  const live = data.accounts.filter((a) => !a.archived);
  const btcAccounts = live.filter(isBtcAccount);
  const goldAccounts = live.filter(isGoldAccount);
  const { profile } = useApp();
  const [capitalFor, setCapitalFor] = useState<'btc' | 'gold' | null>(null);
  const btc = holdingStatus(btcAccounts, data.txs, rates, currency, profile.wealthCapital?.btc);
  const gold = holdingStatus(goldAccounts, data.txs, rates, currency, profile.wealthCapital?.gold);
  const invest = live
    .filter((a) => isInvestmentAccount(a) && !isBtcAccount(a) && !isGoldAccount(a))
    .map((a) => ({
      account: a,
      status: investmentStatus(a, data.txs, data.categoryById),
    }));
  const investValue = invest.reduce((x, r) => x + (accountValue(r.account, r.status.value, rates, currency) ?? 0), 0);
  const investCapital = invest.reduce((x, r) => x + (accountValue(r.account, r.status.capital, rates, currency) ?? 0), 0);
  const total = (btc.value ?? 0) + (gold.value ?? 0) + investValue;
  const totalPaid = btc.cost + gold.cost + investCapital;
  const totalProfit = (btc.profit ?? 0) + (gold.profit ?? 0) + (investValue - investCapital);
  const side = settings.goldPriceSide ?? 'buy';
  const btcPrice = rates.perUsd.BTC ? (rates.perUsd[currency] ?? 0) / rates.perUsd.BTC : null;
  const goldPrice = side === 'sell' ? prices.goldSellThb : prices.goldBuyThb;
  const bank = live.find((a) => a.type === 'bank' || a.type === 'cash');

  return (
    <>
      <Topbar title={<SkinName k="wealth" />} right={<ProfileSwitch />} />
      <div className="page">
        <div className="hero">
          <Sparkle k="wealth" />
          <div className="label">Investments, BTC and gold worth now</div>
          <div className="big">{fmtMoney(total, currency)}</div>
          <div className="small bold">
            {totalPaid > 0
              ? `put in ${fmtMoney(totalPaid, currency, { compact: true })} · profit ${fmtMoney(totalProfit, currency, { compact: true, sign: true })}`
              : btcAccounts.length + goldAccounts.length + invest.length === 0
                ? 'Add an Investment, Bitcoin or Gold account to see it here'
                : 'Tap “Paid (capital)” or 💰 to add what you put in, to see profit'}
          </div>
        </div>

        <Panes
          id="wealth"
          panes={[
            { id: 'invest', label: 'Investments', body: <InvestmentsCard rows={invest} /> },
            {
              id: 'btc',
              label: 'Bitcoin',
              col: 2,
              body: (
                <HoldingCard
                  title="Bitcoin"
                  emoji="🪙"
                  colour="butter"
                  status={btc}
                  unit="BTC"
                  unitDp={8}
                  priceLine={<>1 BTC = {fmtMoney(btcPrice, currency, { dp: 0 })}</>}
                  extra={
                    <div className="tiny muted">
                      {prices.btcFetchedAt
                        ? `${prices.btcSource}, ${fmtAgo(prices.btcFetchedAt)}`
                        : 'built-in price until first update'}
                    </div>
                  }
                  onBuy={() =>
                    btcAccounts[0]
                      ? go({
                          name: 'entry',
                          kind: 'transfer',
                          accountId: bank?.id,
                          toAccountId: btcAccounts[0].id,
                          note: 'Buy BTC',
                        })
                      : go({ name: 'accountEdit' })
                  }
                  onCost={setCostFor}
                  onCapital={() => setCapitalFor('btc')}
                  overall={!!profile.wealthCapital?.btc}
                />
              ),
            },
            {
              id: 'gold',
              label: 'Gold',
              body: (
                <HoldingCard
                  title="Gold"
                  emoji="🥇"
                  colour="peach"
                  status={gold}
                  unit="บาท"
                  unitDp={4}
                  priceLine={<>ทองบาทละ {fmtMoney(goldPrice ?? null, 'THB', { dp: 0 })}</>}
                  extra={
                    <>
                      <div className="small mt">
                        Gold bar 96.5%: shop buys {fmtMoney(prices.goldBuyThb ?? null, 'THB', { dp: 0 })} · sells{' '}
                        {fmtMoney(prices.goldSellThb ?? null, 'THB', { dp: 0 })} per baht
                        {gold.units ? ` · you hold ${fmtNumber(gold.units * BAHT_WEIGHT_GRAMS, 2)} g` : ''}
                      </div>
                      <div className="tiny muted">
                        {prices.goldFetchedAt
                          ? `${prices.goldSource}, ${fmtAgo(prices.goldFetchedAt)}`
                          : (prices.goldSource ?? 'built-in price')}
                        {prices.goldIsEstimate ? ' (estimate)' : ''}
                      </div>
                      <div className="mt">
                        <Seg
                          value={side}
                          onChange={(v) => updateSettings({ goldPriceSide: v })}
                          options={[
                            { v: 'buy', label: 'Value at shop’s buy price' },
                            { v: 'sell', label: 'at sell price' },
                          ]}
                        />
                      </div>
                    </>
                  }
                  onBuy={() =>
                    goldAccounts[0]
                      ? go({
                          name: 'entry',
                          kind: 'transfer',
                          accountId: bank?.id,
                          toAccountId: goldAccounts[0].id,
                          note: 'Buy gold',
                        })
                      : go({ name: 'accountEdit' })
                  }
                  onCost={setCostFor}
                  onCapital={() => setCapitalFor('gold')}
                  overall={!!profile.wealthCapital?.gold}
                />
              ),
            },
          ]}
        />
        <button
          className="btn sky block"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await refreshPrices(true);
            setBusy(false);
            toast(r.ok ? '🌈 Prices updated' : r.error === 'offline' ? '📴 Offline, using saved prices' : `😿 ${r.error}`);
          }}
        >
          ↻ Update BTC & gold prices
        </button>
        <div className="tiny muted center mt">
          Buy with “Move”: money out of your bank, BTC or baht-weight into the holding account. Costs are averaged, so selling
          part keeps your average cost.
        </div>
      </div>
      {costFor && <CostSheet account={costFor} onClose={() => setCostFor(null)} />}
      {capitalFor && (
        <CapitalSheet kind={capitalFor} status={capitalFor === 'btc' ? btc : gold} onClose={() => setCapitalFor(null)} />
      )}
    </>
  );
}
