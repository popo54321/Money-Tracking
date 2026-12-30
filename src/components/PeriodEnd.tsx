// Summary's Balances and Charts tabs: what every account held at the end of the period, and the months up to it.
import { useEffect, useState } from 'react';
import { fmtDate, type ISODate, type MonthKey } from '../domain/dates';
import { decimalsFor, fmtMoney, fmtNumber, roundTo } from '../domain/money';
import { orderGroups } from '../domain/groups';
import { accountGroupsOf } from '../domain/types';
import { buildBalances, buildTrend, type BalancesData, type MonthTrend } from '../services/periodEnd';
import { copyText } from '../services/platform';
import { useApp, useData } from '../state/app';
import { IncomeSpendingChart, NetWorthChart } from './Charts';
import { holdProps } from './hold';

function CopyRow({
  label,
  value,
  dp = 2,
  cls = '',
  onHold,
}: {
  label: string;
  value: number | null;
  dp?: number;
  cls?: string;
  /** press and hold to edit what this row is about */
  onHold?: () => void;
}) {
  const { toast } = useApp();
  const text = value === null ? '' : String(roundTo(value, dp));
  return (
    <button
      className={`copy-row ${cls}`}
      {...(onHold ? holdProps(onHold) : {})}
      onClick={async () => {
        if (value === null) return;
        const ok = await copyText(text);
        toast(ok ? `📋 Copied ${text}` : 'Could not copy');
      }}
    >
      <span className="grow">{label}</span>
      <span className="v">{value === null ? '—' : fmtNumber(value, dp)}</span>
      <span className="c">📋</span>
    </button>
  );
}

export function BalancesPane({ end }: { end: ISODate }) {
  const { currency, rates, profile, go } = useApp();
  const data = useData();
  const [d, setD] = useState<BalancesData | null>(null);
  useEffect(() => {
    let alive = true;
    const order = orderGroups(accountGroupsOf(profile, data.accounts), profile.accountGroupOrder);
    void buildBalances(end, data.accounts, data.txs, currency, rates, order).then((x) => alive && setD(x));
    return () => {
      alive = false;
    };
  }, [end, data, currency, rates, profile]);
  const dp = decimalsFor(currency);
  if (!d) return <div className="tiny muted">Loading…</div>;
  return (
    <>
      <div className="card">
        <h2>🏦 Balances</h2>
        <div className="tiny muted mb">
          Values in {currency} on {fmtDate(end)}, in your own order. Other currencies use the last rates saved by then. Tap a
          number to copy it; hold a row to edit it.
        </div>
        {d.groups.map((g) => (
          <div key={g.group}>
            <div className="cat-group-name">{g.group}</div>
            {g.rows.map((r) => (
              <CopyRow
                key={`${r.account.id}:${r.wallet ?? ''}`}
                label={
                  (r.wallet ?? r.account.currency) !== currency && r.balance !== null
                    ? `${r.account.name} (${fmtMoney(r.balance, r.wallet ?? r.account.currency)})`
                    : r.account.name
                }
                value={r.value}
                dp={dp}
                cls="sub"
                onHold={() => go({ name: 'accountEdit', id: r.account.id })}
              />
            ))}
            <CopyRow label={`Total ${g.group}`} value={g.total} dp={dp} cls="total" />
          </div>
        ))}
        <CopyRow label="Net worth" value={d.netWorth} dp={dp} cls="total" />
      </div>
      {(d.btc.perAccount.length > 0 || d.gold.perAccount.length > 0) && (
        <div className="card">
          <h2>🪙 Bitcoin and gold</h2>
          {d.btc.perAccount.map((b) => (
            <CopyRow key={b.name} label={b.name} value={b.amount} dp={8} cls="sub" />
          ))}
          <CopyRow label="Bitcoin amount" value={d.btc.amount} dp={8} cls="total" />
          <CopyRow
            label={`BTC price then (THB)${d.btc.priceDate ? ` · ${fmtDate(d.btc.priceDate, false)}` : ''}`}
            value={d.btc.price ?? null}
            dp={2}
          />
          <CopyRow label="BTC value (THB)" value={d.btc.value ?? null} dp={2} />
          {d.gold.perAccount.length > 0 && (
            <>
              <div className="cat-group-name">🥇 Gold (ทอง)</div>
              {d.gold.perAccount.map((b) => (
                <CopyRow key={b.name} label={`${b.name} (บาท)`} value={b.amount} dp={4} cls="sub" />
              ))}
              <CopyRow label="ทองบาทละ" value={d.gold.price ?? null} dp={2} />
              <CopyRow label="Gold value (THB)" value={d.gold.value ?? null} dp={2} />
            </>
          )}
        </div>
      )}
    </>
  );
}

export function ChartsPane({ month }: { month: MonthKey }) {
  const { currency, rates, today } = useApp();
  const data = useData();
  const [trend, setTrend] = useState<MonthTrend[] | null>(null);
  useEffect(() => {
    let alive = true;
    void buildTrend(month, 12, data.accounts, data.categories, data.txs, currency, rates, today).then(
      (x) => alive && setTrend(x),
    );
    return () => {
      alive = false;
    };
  }, [month, data, currency, rates, today]);
  return (
    <div className="card">
      {!trend ? (
        <div className="tiny muted">Loading…</div>
      ) : (
        <>
          <h2>Income and spending · last 6 months</h2>
          <IncomeSpendingChart key={`b${month}`} data={trend.slice(-6)} currency={currency} />
          <h2 className="mt">Net worth · last 12 months</h2>
          <NetWorthChart key={`l${month}`} data={trend.map((t) => ({ month: t.month, value: t.netWorth }))} currency={currency} />
          <div className="tiny muted mt">Tap a month to see its numbers.</div>
        </>
      )}
    </div>
  );
}
