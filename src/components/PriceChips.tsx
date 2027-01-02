// The price strip on the Investments page, and which currencies are on it.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import { updateSettings } from '../db/repo';
import { fmtAgo, fmtDate } from '../domain/dates';
import { rateBetween } from '../domain/fx';
import { moveItem } from '../domain/groups';
import { fmtMoney } from '../domain/money';
import { refreshPrices } from '../services/prices';
import { useApp } from '../state/app';
import { holdProps } from './hold';
import { QuickActions } from './QuickActions';
import { CurrencySheet } from './ui';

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

/** Live prices: BTC, gold and the currencies you watch, each with its change since the last day, and Update. */
export function PriceChips() {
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
