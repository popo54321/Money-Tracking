import { useEffect, useState } from 'react';
import { Topbar, useFold } from '../components/ui';
import { addMonthKey, fmtDate, fmtMonth, monthEnd, monthKey, monthStart } from '../domain/dates';
import { decimalsFor, fmtMoney, fmtNumber, roundTo } from '../domain/money';
import { buildMonthClose, buildTrend, type MonthCloseData, type MonthTrend } from '../services/monthClose';
import { IncomeSpendingChart, NetWorthChart } from '../components/Charts';
import { entriesCsv, shareEntriesCsv, shareMonthXlsx } from '../services/export';
import { copyText } from '../services/platform';
import { useApp, useData } from '../state/app';
import { Panes, type Pane } from '../components/Panes';
import { useLayoutState } from '../ui/layout';
import { categoryEmoji, groupEmoji } from '../ui/emoji';
import { holdProps } from '../components/hold';
import { CategoryEditor } from '../components/CategoryEditor';
import { accountGroupsOf, type Category } from '../domain/types';
import { orderGroups } from '../domain/groups';

/** 0.234 → "23%", tiny but not zero → "<1%". */
function pct(x: number): string {
  if (x > 0 && x < 0.005) return '<1%';
  return `${Math.round(x * 100)}%`;
}

function CopyRow({
  label,
  value,
  dp = 2,
  cls = '',
  emoji,
  onHold,
  share,
  shareOf,
  tone = 'out',
}: {
  label: string;
  value: number | null;
  dp?: number;
  cls?: string;
  emoji?: string;
  /** press and hold to edit what this row is about */
  onHold?: () => void;
  /** share of the total (0–1), shown as a % and a thin bar; the copied value stays the number */
  share?: number | null;
  /** words after the %: "of income", "of spending" */
  shareOf?: string;
  /** colour of the bar: income or spending */
  tone?: 'in' | 'out';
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
      {emoji && <span>{emoji}</span>}
      <span className="grow">
        {label}
        {share !== undefined && share !== null && (
          <span className={`share-bar ${tone}`}>
            <i style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
          </span>
        )}
      </span>
      {share !== undefined && share !== null && (
        <span className="pct">
          {pct(share)}
          {shareOf ? ` ${shareOf}` : ''}
        </span>
      )}
      <span className="v">{value === null ? '—' : fmtNumber(value, dp)}</span>
      <span className="c">📋</span>
    </button>
  );
}

export function MonthClose() {
  const { currency, rates, today, profile, profiles, toast, go } = useApp();
  const data = useData();
  // the current month with its numbers so far; it becomes the full month once the month ends
  const [month, setMonth] = useState(() => monthKey(today));
  const [trend, setTrend] = useState<MonthTrend[] | null>(null);
  const [chartsOpen, toggleCharts] = useFold('monthclose.charts', true);
  const [d, setD] = useState<MonthCloseData | null>(null);
  const [editing, setEditing] = useState<Category | null>(null);
  useEffect(() => {
    let alive = true;
    const order = orderGroups(accountGroupsOf(profile, data.accounts), profile.accountGroupOrder);
    buildMonthClose(month, data.accounts, data.categories, data.txs, currency, rates, order).then((x) => alive && setD(x));
    return () => {
      alive = false;
    };
  }, [month, data, currency, rates, profile]);
  const isNew = useLayoutState().layout === 'new';
  const chartsShown = chartsOpen || isNew;
  useEffect(() => {
    if (!chartsShown) return;
    let alive = true;
    buildTrend(month, 12, data.accounts, data.categories, data.txs, currency, rates, today).then((x) => alive && setTrend(x));
    return () => {
      alive = false;
    };
  }, [chartsShown, month, data, currency, rates, today]);
  const isNow = month === monthKey(today);

  const monthTxs = data.txs.filter((t) => t.date >= monthStart(month) && t.date <= monthEnd(month));
  const dp = decimalsFor(currency);
  const inTotal = d?.summary.income.total ?? 0;
  const outTotal = d?.summary.expense.total ?? 0;

  const charts = (
    <>
      {!isNew && (
        <div className="section-title">
          <button className="fold-head" aria-expanded={chartsOpen} onClick={toggleCharts}>
            <span className="fold-arrow">{chartsOpen ? '▾' : '▸'}</span> 📈 Charts
          </button>
        </div>
      )}
      {chartsShown && (
        <div className="card">
          {!trend ? (
            <div className="tiny muted">Loading…</div>
          ) : (
            <>
              <h2>Income and spending · last 6 months</h2>
              <IncomeSpendingChart key={`b${month}`} data={trend.slice(-6)} currency={currency} />
              <h2 className="mt">Net worth · last 12 months</h2>
              <NetWorthChart
                key={`l${month}`}
                data={trend.map((t) => ({ month: t.month, value: t.netWorth }))}
                currency={currency}
              />
              <div className="tiny muted mt">Tap a month to see its numbers.</div>
            </>
          )}
        </div>
      )}
    </>
  );
  return (
    <>
      <Topbar title="Month close 📋" />
      <div className="page">
        <div className="between mb">
          <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonthKey(month, -1))}>
            ‹
          </button>
          <div className="center">
            <div className="bold" style={{ fontSize: 18 }}>
              {fmtMonth(month)}
            </div>
            {isNow && (
              <div className="tiny muted">
                so far · {fmtDate(monthStart(month), false)} – {fmtDate(today, false)}
              </div>
            )}
          </div>
          <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonthKey(month, 1))}>
            ›
          </button>
        </div>
        {!isNew && charts}

        <div className="banner sky">
          <span>💡</span>
          <span className="grow">
            In the order of your categories and accounts. Tap a number to copy it, then paste it into your spreadsheet. Hold a row
            to edit it.
          </span>
        </div>

        {!d ? (
          <div className="empty">Loading…</div>
        ) : (
          <>
            <Panes
              id="monthClose"
              order={['in', 'out', 'balances', 'charts']}
              panes={[
                {
                  id: 'in',
                  label: 'Income',
                  col: 2,
                  body: (
                    <>
                      {' '}
                      <div className="card">
                        <h2>💰 Income</h2>
                        {d.summary.income.cats.map((c) => (
                          <CopyRow
                            key={c.category?.id ?? 'x'}
                            emoji={categoryEmoji(c.category)}
                            label={c.name}
                            value={c.total}
                            dp={dp}
                            onHold={c.category ? () => setEditing(c.category) : undefined}
                            share={inTotal > 0 && c.total ? c.total / inTotal : null}
                            tone="in"
                          />
                        ))}
                        <CopyRow label="Total Income" value={d.summary.income.total} dp={dp} cls="total" />
                      </div>
                    </>
                  ),
                },
                {
                  id: 'out',
                  label: 'Spending',
                  body: (
                    <>
                      {' '}
                      <div className="card">
                        <h2>💸 Spending</h2>
                        {d.summary.expense.groups.map((g) => (
                          <div key={g.group}>
                            <div className="cat-group-name between">
                              <span>
                                {groupEmoji(g.group)} {g.group}
                              </span>
                              {outTotal > 0 && g.total > 0 && <span>{pct(g.total / outTotal)} of spending</span>}
                            </div>
                            {g.cats.map((c) => (
                              <CopyRow
                                key={c.category?.id ?? 'x'}
                                emoji={categoryEmoji(c.category)}
                                label={c.name}
                                value={c.total}
                                dp={dp}
                                cls="sub"
                                onHold={c.category ? () => setEditing(c.category) : undefined}
                                share={outTotal > 0 && c.total ? c.total / outTotal : null}
                              />
                            ))}
                            <CopyRow label={`Total ${g.group}`} value={g.total} dp={dp} cls="total" />
                          </div>
                        ))}
                        <CopyRow
                          label="Total Expenses"
                          value={d.summary.expense.total}
                          dp={dp}
                          cls="total"
                          share={inTotal > 0 ? outTotal / inTotal : null}
                          shareOf="of income"
                        />
                        <CopyRow
                          label="Left over (Surplus)"
                          value={d.summary.surplus}
                          dp={dp}
                          cls="total"
                          share={inTotal > 0 && d.summary.surplus > 0 ? d.summary.surplus / inTotal : null}
                          shareOf="kept"
                          tone="in"
                        />
                        <div className="tiny muted mt">
                          % next to each category is its share of all spending (or of all income above). Tap a row to copy just
                          the number.
                        </div>
                      </div>
                    </>
                  ),
                },
                {
                  id: 'balances',
                  label: 'Balances',
                  col: 2,
                  body: (
                    <>
                      {' '}
                      <div className="card">
                        <h2>🏦 Month-end balances</h2>
                        <div className="tiny muted mb">
                          Values in {currency} on {fmtDate(monthEnd(month))}. Other currencies use the rates saved closest to that
                          date.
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
                          <h2>🪙 Wealth preserve (BTC Growth sheet)</h2>
                          {d.btc.perAccount.map((b) => (
                            <CopyRow key={b.name} label={b.name} value={b.amount} dp={8} cls="sub" />
                          ))}
                          <CopyRow label="Bitcoin amount" value={d.btc.amount} dp={8} cls="total" />
                          <CopyRow
                            label={`BTC price at month end (THB)${d.btc.priceDate ? ` · ${fmtDate(d.btc.priceDate, false)}` : ''}`}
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
                              <CopyRow label="ทองบาทละ at month end" value={d.gold.price ?? null} dp={2} />
                              <CopyRow label="Gold value (THB)" value={d.gold.value ?? null} dp={2} />
                            </>
                          )}
                        </div>
                      )}
                    </>
                  ),
                },
                ...(isNew ? [{ id: 'charts', label: 'Charts', col: 2, body: charts } satisfies Pane] : []),
              ]}
            />
            <div className="btn-row">
              <button
                className="btn mint"
                onClick={async () => {
                  try {
                    await shareMonthXlsx(d, profile.name, monthTxs, data.accounts, data.categories);
                  } catch (e) {
                    toast(`😿 ${(e as Error).message}`);
                  }
                }}
              >
                📗 Excel file
              </button>
              <button
                className="btn sky"
                onClick={async () => {
                  const csv = entriesCsv(monthTxs, data.accounts, data.categories, profiles);
                  await shareEntriesCsv(`${profile.name}-${month}-entries.csv`, csv);
                }}
              >
                📄 CSV
              </button>
            </div>
            <div className="tiny muted center mt">{monthTxs.length} entries this month · all stored on this phone</div>
          </>
        )}
      </div>
      {editing && <CategoryEditor category={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
