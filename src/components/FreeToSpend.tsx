// "Free to spend" at the top of Limits: the accounts ticked as spending money, what is truly free in them this
// month and about how much a day. Tap it to change the accounts and to see how the figure is worked out.
import { useCallback, useState } from 'react';
import { updateSpendAccounts } from '../db/repo';
import { fmtMoney } from '../domain/money';
import { accountFree, canBeSpendAccount, spendable, type Spendable } from '../domain/spendable';
import { useApp, useData } from '../state/app';
import { accountEmoji } from '../ui/emoji';
import { ProgressBar, Sheet, ToggleRow } from './ui';

function useSpendable(): Spendable | null {
  const { profile, today, rates, currency } = useApp();
  const data = useData();
  return spendable(profile.spendAccounts, data, today, rates, currency);
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function FreeToSpend() {
  const { currency } = useApp();
  const data = useData();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const s = useSpendable();
  if (!data.accounts.some(canBeSpendAccount)) return null;
  const whole = s ? s.spent + s.planned + Math.max(0, s.left) : 0;
  return (
    <>
      <div className="list mb" data-tour="free-to-spend">
        <button className="row" style={{ alignItems: 'flex-start' }} onClick={() => setOpen(true)}>
          <div className="bubble mint">👛</div>
          {!s ? (
            <div className="main">
              <div className="title">Free to spend</div>
              <div className="sub">
                Tick the accounts you spend from, and see what is truly free in them this month and how much a day.
              </div>
            </div>
          ) : (
            <div className="main">
              <div className="between">
                <span className="title">Free to spend</span>
                <span className={`amt ${s.left < 0 ? 'neg' : ''}`}>
                  {s.left < 0 ? `${fmtMoney(-s.left, currency)} short` : `${fmtMoney(s.left, currency)} left`}
                </span>
              </div>
              <div className="bold">
                {s.perDay === null
                  ? 'Nothing free for the rest of this month'
                  : `About ${fmtMoney(s.perDay, currency, { dp: 0 })} a day for ${days(s.daysLeft)}`}
              </div>
              <div className="sub">
                {s.accounts.map((a) => a.name).join(' + ')} · {fmtMoney(s.spent, currency)} spent this month
                {s.planned > 0.005 && ` · ${fmtMoney(s.planned, currency)} coming up`}
              </div>
              <ProgressBar
                value={whole > 0 ? s.spent / whole : 0}
                planned={whole > 0 ? s.planned / whole : 0}
                colour={s.left < 0 ? 'over' : 'mint'}
              />
            </div>
          )}
          <span aria-hidden>›</span>
        </button>
      </div>
      <FreeToSpendSheet open={open} onClose={close} s={s} />
    </>
  );
}

function FreeToSpendSheet({ open, onClose, s }: { open: boolean; onClose: () => void; s: Spendable | null }) {
  const { profile, rates, currency } = useApp();
  const data = useData();
  const list = data.accounts.filter(canBeSpendAccount);
  const ticked = list.filter((a) => profile.spendAccounts?.includes(a.id)).map((a) => a.id);
  const off = s
    ? [
        { k: '🔒 Bills set aside', v: s.bills },
        { k: '💳 Owed on cards', v: s.cards },
        { k: '🧩 Splits', v: s.splits },
        { k: '🎯 Saving targets', v: s.targets },
        { k: '📅 Still to come this month', v: s.planned },
      ].filter((r) => Math.abs(r.v) > 0.005)
    : [];
  return (
    <Sheet open={open} onClose={onClose} title="👛 Free to spend">
      <div className="small muted mb">Tick every account you spend from. They are added up together.</div>
      {list.map((a) => {
        const free = accountFree(a, data.claims.get(a.id), data.wallets.get(a.id), rates, currency);
        return (
          <ToggleRow
            key={a.id}
            title={`${accountEmoji(a.type)} ${a.name}`}
            desc={free === null ? 'No price yet, so it can’t be counted' : `${fmtMoney(free, currency)} free`}
            on={ticked.includes(a.id)}
            onChange={(on) => void updateSpendAccounts(profile.id, on ? [...ticked, a.id] : ticked.filter((x) => x !== a.id))}
          />
        );
      })}
      {s && (
        <div className="card flat mt">
          <table className="t">
            <tbody>
              <tr>
                <td>In these accounts</td>
                <td>{fmtMoney(s.balance, currency)}</td>
              </tr>
              {off.map((r) => (
                <tr key={r.k}>
                  <td>{r.k}</td>
                  <td>−{fmtMoney(r.v, currency)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>{s.left < 0 ? 'Short' : 'Free to spend'}</td>
                <td className={s.left < 0 ? 'neg' : 'pos'}>{fmtMoney(Math.abs(s.left), currency)}</td>
              </tr>
              {s.perDay !== null && (
                <tr>
                  <td>A day, for {days(s.daysLeft)}</td>
                  <td>{fmtMoney(s.perDay, currency)}</td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="tiny muted mt">Money that hasn’t arrived yet, such as your next pay, isn’t counted until it does.</div>
          {s.missing.length > 0 && <div className="tiny mt">Not counted (no price): {s.missing.join(', ')}</div>}
          {s.unlinkedCards.length > 0 && (
            <div className="tiny mt">
              Not taken off: what you owe on {s.unlinkedCards.map((c) => c.name).join(', ')}. Choose the account that pays it in
              the card’s ✏️ Edit.
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
