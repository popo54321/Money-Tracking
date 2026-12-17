// Units and cost, the way a broker's app shows them: how many units you hold and what you paid in total (so the
// average cost per unit). Buys can be added one by one, e.g. a limit order filled in three parts, instead of adding
// them up by hand.
import { useState } from 'react';
import { fmtMoney, fmtNumber, UNIT_DECIMALS } from '../domain/money';
import { AmountField, Field, NumberInput } from './ui';

export interface Holding {
  units: number | null;
  /** what was paid in total */
  capital: number | null;
}

type Key = 'units' | 'price' | 'spent';

/** One buy: type any two of units, price per unit and amount spent, and the third is worked out. */
function BuyForm({ currency, onAdd }: { currency: string; onAdd: (units: number, spent: number) => void }) {
  const [v, setV] = useState<Record<Key, number | null>>({ units: null, price: null, spent: null });
  const [last, setLast] = useState<Key[]>([]);
  const set = (k: Key, x: number | null) => {
    const order = [k, ...last.filter((y) => y !== k)].slice(0, 2);
    const next = { ...v, [k]: x };
    const missing = (['units', 'price', 'spent'] as Key[]).find((y) => !order.includes(y));
    if (order.length === 2 && missing) {
      const u = next.units ?? 0;
      const p = next.price ?? 0;
      const s = next.spent ?? 0;
      next[missing] =
        missing === 'spent'
          ? Math.round(u * p * 100) / 100
          : missing === 'units'
            ? p > 0
              ? Math.round((s / p) * 10 ** UNIT_DECIMALS) / 10 ** UNIT_DECIMALS
              : null
            : u > 0
              ? Math.round((s / u) * 10000) / 10000
              : null;
    }
    setLast(order);
    setV(next);
  };
  const ok = (v.units ?? 0) > 0 && (v.spent ?? 0) > 0;
  return (
    <div className="card flat" data-testid="buy-form">
      <div className="tiny muted mb">Type any two: the third is worked out.</div>
      <Field label="Units bought">
        <NumberInput value={v.units} onChange={(x) => set('units', x)} placeholder="e.g. 3.5" />
      </Field>
      <Field label="Price per unit">
        <AmountField value={v.price} onChange={(x) => set('price', x)} currency={currency} title="Price per unit" />
      </Field>
      <Field label="Spent">
        <AmountField value={v.spent} onChange={(x) => set('spent', x)} currency={currency} title="Spent" />
      </Field>
      <button
        className="btn mint block"
        disabled={!ok}
        onClick={() => {
          onAdd(v.units ?? 0, v.spent ?? 0);
          setV({ units: null, price: null, spent: null });
          setLast([]);
        }}
      >
        Add this buy
      </button>
    </div>
  );
}

/**
 * Units held and average cost per unit, both editable, with "＋ Add a buy" to add buys on top. `unitsOptional`: the
 * total paid matters most (a plain investment account), units are extra.
 */
export function UnitsCost({
  value,
  onChange,
  currency,
  name,
  unitsOptional = false,
  buys: canBuy = true,
}: {
  value: Holding;
  onChange: (h: Holding) => void;
  currency: string;
  name?: string;
  unitsOptional?: boolean;
  /** offer "＋ Add a buy" (not where buys are logged as moves instead) */
  buys?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [buys, setBuys] = useState<{ units: number; spent: number }[]>([]);
  const units = value.units ?? 0;
  const capital = value.capital ?? 0;
  const avg = units > 0 ? capital / units : null;
  const add = (u: number, s: number) => {
    setBuys([...buys, { units: u, spent: s }]);
    onChange({ units: units + u, capital: capital + s });
    setAdding(false);
  };
  const undo = (i: number) => {
    const b = buys[i];
    setBuys(buys.filter((_, j) => j !== i));
    onChange({ units: Math.max(0, units - b.units), capital: Math.max(0, capital - b.spent) });
  };
  const paidField = (
    <Field label={unitsOptional ? 'Put in (total)' : 'Paid in total'}>
      <AmountField
        value={value.capital}
        onChange={(x) => onChange({ ...value, capital: x })}
        currency={currency}
        title={name ? `${name}: paid in total` : 'Paid in total'}
      />
    </Field>
  );
  return (
    <>
      {unitsOptional && paidField}
      <Field label={unitsOptional ? 'Units held (if it has units)' : 'Units held'}>
        <NumberInput value={value.units} onChange={(x) => onChange({ ...value, units: x })} placeholder="e.g. 12.5" />
      </Field>
      {!unitsOptional && (
        <Field label="Average cost per unit">
          <AmountField
            value={avg === null ? null : Math.round(avg * 10000) / 10000}
            onChange={(x) => onChange({ ...value, capital: x === null ? null : units * x })}
            currency={currency}
            title={name ? `${name}: cost per unit` : 'Cost per unit'}
          />
        </Field>
      )}
      {!unitsOptional && units > 0 && (
        <div className="between small">
          <span className="muted">Paid in total</span>
          <b>{fmtMoney(capital, currency)}</b>
        </div>
      )}
      {unitsOptional && avg !== null && (
        <div className="between small">
          <span className="muted">Average cost per unit</span>
          <b>{fmtMoney(avg, currency)}</b>
        </div>
      )}
      {buys.map((b, i) => (
        <div key={i} className="between small">
          <span className="pos">
            ＋ {fmtNumber(b.units, UNIT_DECIMALS, 0)} units at {fmtMoney(b.spent / b.units, currency)}
          </span>
          <span>
            <b>{fmtMoney(b.spent, currency)}</b>{' '}
            <button className="btn sm ghost" aria-label="Remove this buy" onClick={() => undo(i)}>
              ✕
            </button>
          </span>
        </div>
      ))}
      {!canBuy ? null : adding ? (
        <BuyForm currency={currency} onAdd={add} />
      ) : (
        <button className="btn sm ghost mt" onClick={() => setAdding(true)}>
          ＋ Add a buy
        </button>
      )}
    </>
  );
}
