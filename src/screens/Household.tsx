// Household money: the whole family's income and spending together, by person, by type and over time.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Seg, Sheet, Sparkle, ToggleRow, Topbar } from '../components/ui';
import { Panes } from '../components/Panes';
import { Donut } from '../components/Donut';
import { StackedMonths } from '../components/Charts';
import { db, mainDb } from '../db/db';
import { DEFAULT_SETTINGS } from '../db/seed';
import { addMonthKey, fmtAgo, fmtDate, fmtMonth, monthEnd, monthKey, monthStart, yearEnd, yearStart } from '../domain/dates';
import { fmtMoney } from '../domain/money';
import {
  buildHousehold,
  closestRates,
  HOUSE_TYPES,
  mergeChoices,
  peopleOf,
  typeOf,
  type HouseCat,
  type HouseChoice,
  type HouseChoices,
  type HousePerson,
  type HouseType,
} from '../domain/household';
import { demoHousehold, isDemo } from '../services/demo';
import { houseDb, myChoices, refreshHousehold, setChoice, type HousePhone, type MissingPhone } from '../services/household';
import { useApp } from '../state/app';
import type { Category, Settings } from '../domain/types';
import { categoryEmoji } from '../ui/emoji';

const LABEL = new Map(HOUSE_TYPES.map((t) => [t.id as string, t.label as string]));
const typeMark = (id: HouseType) => {
  const t = HOUSE_TYPES.find((x) => x.id === id)!;
  return categoryEmoji({ name: t.label, group: '', emoji: t.emoji });
};
const typeColour = (id: HouseType) => `var(--h${HOUSE_TYPES.findIndex((t) => t.id === id) + 1})`;
/** eight colours, then greys; a person keeps theirs whatever the month */
const personColour = (i: number) => `var(--h${Math.min(i, 10) + 1})`;

const WHY: Record<MissingPhone['why'], string> = {
  hidden: 'the family’s owner hasn’t let this phone see it',
  nothing: 'it hasn’t sent its numbers yet; open the app there',
  newer: 'it has a newer version of the app; update this phone',
  failed: 'its numbers couldn’t be fetched',
};

/** Everyone whose money this phone can see. */
function useHousehold() {
  const demo = isDemo();
  const own = useLiveQuery(async () => {
    // always this phone's own money, even while looking at somebody else's; the tour has its example
    const from = demo ? db : mainDb;
    const settings = { ...DEFAULT_SETTINGS, ...((await from.kv.get('settings'))?.value as Partial<Settings> | undefined) };
    return {
      currency: settings.defaultCurrency,
      profiles: await from.profiles.toArray(),
      categories: await from.categories.toArray(),
      txs: await from.txs.filter((t) => t.kind === 'income' || t.kind === 'expense').toArray(),
      prices: (await from.prices.toArray()).map((p) => ({ date: p.date, perUsd: p.perUsd })),
      choices: demo ? {} : await myChoices(),
      linked: demo || !!((await mainDb.kv.get('syncLink'))?.value as { token?: string } | undefined)?.token,
    };
  }, [demo]);
  const saved = useLiveQuery(
    async () => ({
      phones: demo ? [demoHousehold()] : await houseDb.phones.toArray(),
      missing: demo ? [] : (((await houseDb.meta.get('missing'))?.value as MissingPhone[] | undefined) ?? []),
      me: (await houseDb.meta.get('me'))?.value as { id: string; joinedAt: number } | undefined,
    }),
    [demo],
  );
  return useMemo(() => {
    if (!own || !saved) return null;
    const mine: HousePhone = {
      deviceId: demo ? 'demo' : (saved.me?.id ?? 'me'),
      name: 'This phone',
      joinedAt: saved.me?.joinedAt ?? 0,
      updatedAt: 0,
      ...own,
    };
    // in the order the phones joined, so both phones show the same people in the same colours
    const phones = [mine, ...saved.phones].sort((a, b) => a.joinedAt - b.joinedAt || (a.deviceId < b.deviceId ? -1 : 1));
    const people = phones.flatMap((p) => {
      const list = peopleOf(p, p === mine);
      return p === mine ? list.map((x) => ({ ...x, updatedAt: undefined })) : list;
    });
    const twice = (n: string) => people.filter((p) => p.name === n).length > 1;
    const named = people.map((p) => {
      const phone = phones.find((x) => p.key.startsWith(`${x.deviceId}:`))!;
      return twice(p.name) ? { ...p, name: `${p.name} (${phone.name})` } : p;
    });
    return {
      everyone: named,
      choices: mergeChoices(phones.map((p) => p.choices)),
      missing: saved.missing,
      linked: own.linked,
      currency: own.currency,
      prices: own.prices,
      demo,
    };
  }, [own, saved, demo]);
}

type Open =
  | { what: 'type'; type: HouseType }
  | { what: 'person'; key: string }
  | { what: 'between' }
  | { what: 'sort' }
  | { what: 'people' };

export function Household() {
  const { today, rates, go, toast } = useApp();
  const h = useHousehold();
  const [mode, setMode] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(monthKey(today));
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [open, setOpen] = useState<Open | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'offline'>('idle');
  const [tried, setTried] = useState(false);
  const close = useCallback(() => setOpen(null), []);
  const refresh = useCallback(async () => {
    if (isDemo()) return setTried(true);
    setState('busy');
    try {
      await refreshHousehold();
      setState('idle');
    } catch {
      setState('offline');
    }
    setTried(true);
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const calc = useMemo(() => {
    if (!h) return null;
    const out = new Set(h.everyone.filter((p) => h.choices[`person:${p.key}`]?.t === 'out').map((p) => p.key));
    const people = h.everyone.filter((p) => !out.has(p.key));
    const colour = new Map(h.everyone.map((p, i) => [p.key, personColour(i)]));
    const ratesOn = closestRates(h.prices, rates);
    // entries dated later than today haven't happened yet
    const build = (from: string, to: string) =>
      buildHousehold(people, h.choices, from, to > today ? today : to, h.currency, ratesOn);
    return { out, people, colour, build };
  }, [h, rates, today]);
  const now = useMemo(
    () =>
      calc && (mode === 'month' ? calc.build(monthStart(month), monthEnd(month)) : calc.build(yearStart(year), yearEnd(year))),
    [calc, mode, month, year],
  );
  const before = useMemo(
    () =>
      calc &&
      (mode === 'month'
        ? calc.build(monthStart(addMonthKey(month, -1)), monthEnd(addMonthKey(month, -1)))
        : calc.build(yearStart(year - 1), yearEnd(year - 1))),
    [calc, mode, month, year],
  );
  const months = useMemo(() => {
    if (!calc) return [];
    const last = mode === 'month' ? month : `${year}-12`;
    const n = mode === 'month' ? 6 : 12;
    return Array.from({ length: n }, (_, i) => addMonthKey(last, i - n + 1)).map((m) => {
      const x = calc.build(monthStart(m), monthEnd(m));
      return { month: m, parts: x.people.map((p) => ({ id: p.key, value: p.spending })), income: x.income };
    });
  }, [calc, mode, month, year]);

  if (!h || !calc || !now || !before)
    return (
      <>
        <Topbar title="Household money" />
        <div className="empty">Loading…</div>
      </>
    );

  const { people, colour } = calc;
  // small places: no decimals on big amounts, so they aren't cut off
  const money = (v: number, compact = false) =>
    fmtMoney(compact && Math.abs(v) >= 100000 ? Math.round(v) : v, h.currency, compact ? { compact: true } : undefined);
  const nameOf = (key: string) => h.everyone.find((p) => p.key === key)?.name ?? '?';
  const label = mode === 'month' ? fmtMonth(month) : String(year);
  const prevLabel = mode === 'month' ? fmtMonth(addMonthKey(month, -1)) : String(year - 1);
  const step = (n: number) => (mode === 'month' ? setMonth(addMonthKey(month, n)) : setYear(year + n));
  const pct = (v: number) => (now.spending > 0 && v > 0 ? `${Math.max(1, Math.round((v / now.spending) * 100))}%` : '0%');
  const choose = async (id: string, t: HouseChoice | 'out') => {
    if (h.demo) return toast('👀 This is example money: nothing is changed.');
    await setChoice(id, t);
    toast('✅ Saved for everyone');
  };
  const used = h.everyone.map((p) => ({
    p,
    cats: p.categories.filter((c) => p.txs.some((t) => t.categoryId === c.id)),
  }));
  const names = people.map((p) => p.name);
  const unsorted = used
    .filter(({ p }) => people.includes(p))
    .reduce((n, { cats }) => n + cats.filter((c) => !typeOf(c, h.choices, names).sorted).length, 0);
  const diff = now.spending - before.spending;
  const byAmount = now.types.slice().sort((a, b) => b.total - a.total);
  const maxType = Math.max(1, ...byAmount.map((t) => t.total));
  const alone = people.length < 2;

  const typeRow = (id: HouseType, total: number, sub: string, max: number, onClick: () => void) => (
    <button key={id} className="row" onClick={onClick} style={{ alignItems: 'flex-start' }}>
      <div className="bubble lav">{typeMark(id)}</div>
      <div className="main">
        <div className="between">
          <span className="title">{LABEL.get(id)}</span>
          <span className="amt">{money(total)}</span>
        </div>
        <div className="sub">{sub}</div>
        <div className="bar">
          <div style={{ width: `${Math.max(0, total / max) * 100}%`, background: typeColour(id) }} />
        </div>
      </div>
    </button>
  );
  const splitText = (byPerson: Record<string, number>) =>
    people
      .filter((p) => byPerson[p.key])
      .map((p) => `${p.name} ${money(byPerson[p.key], true)}`)
      .join(' · ');

  const nothing = now.types.length === 0;
  const personSheet = open?.what === 'person' ? now.people.find((p) => p.key === open.key) : undefined;
  const typeSheet = open?.what === 'type' ? now.types.find((t) => t.type === open.type) : undefined;
  const catBlock = (c: HouseCat, i: number) => (
    <CatBlock
      key={`${c.person}:${c.category?.id ?? c.kind}:${i}`}
      c={c}
      person={nameOf(c.person)}
      money={money}
      onChoose={(t) => c.category && void choose(c.category.id, t)}
    />
  );

  return (
    <>
      <Topbar title="Household money" />
      <div className="page house">
        <Seg
          value={mode}
          onChange={setMode}
          options={[
            { v: 'month', label: 'Month' },
            { v: 'year', label: 'Year' },
          ]}
        />
        <div className="between mt mb">
          <button className="icon-btn" aria-label="Previous" onClick={() => step(-1)}>
            ‹
          </button>
          <div className="bold" style={{ fontSize: 18 }}>
            {label}
          </div>
          <button className="icon-btn" aria-label="Next" onClick={() => step(1)}>
            ›
          </button>
        </div>

        <div className="hero">
          <Sparkle k="summary" />
          <div className="label">Left over, {alone ? 'just you' : 'together'}</div>
          <div className="big">{money(now.left)}</div>
          <div className="stat-row">
            <div className="stat">
              <div className="k">Income</div>
              <div className="v pos">{money(now.income, true)}</div>
            </div>
            <div className="stat">
              <div className="k">Spending</div>
              <div className="v neg">{money(now.spending, true)}</div>
            </div>
            <div className="stat">
              <div className="k">Kept</div>
              <div className="v">{now.kept === null ? '—' : `${Math.round(now.kept * 100)}%`}</div>
            </div>
          </div>
        </div>
        {before.spending > 0 && Math.abs(diff) >= 0.005 && (
          <div className="tiny muted center">
            Spending{' '}
            <span className={`delta ${diff < 0 ? 'good' : 'bad'}`}>
              {diff > 0 ? '▲' : '▼'} {money(Math.abs(diff), true)}
            </span>{' '}
            compared with all of {prevLabel}
          </div>
        )}
        {h.linked && (
          <div className="house-fresh tiny muted">
            <span>
              {state === 'offline' ? 'Offline, showing the last copy. ' : ''}
              {people
                .filter((p) => !p.mine)
                .map((p) => `${p.name}: ${state === 'busy' && !tried ? 'checking…' : p.updatedAt ? fmtAgo(p.updatedAt) : ''}`)
                .join(' · ')}
            </span>
            <button className="btn sm ghost" disabled={state === 'busy'} onClick={() => void refresh()}>
              {state === 'busy' ? 'Checking…' : '↻ Refresh'}
            </button>
          </div>
        )}
        {!h.linked && alone && (
          <div className="banner sky">
            <span>👨‍👩‍👧</span>
            <span className="grow">Only your money so far. Link the other phones to add up the whole household.</span>
            <button className="btn sm" onClick={() => go({ name: 'family' })}>
              Link phones
            </button>
          </div>
        )}
        {h.linked && alone && tried && h.missing.length === 0 && calc.out.size === 0 && (
          <div className="banner sky">
            <span>👨‍👩‍👧</span>
            <span className="grow">
              {state === 'offline' ? 'Go online once to fetch the other phones’ money.' : 'No other phone in the family yet.'}
            </span>
            <button className="btn sm" onClick={() => go({ name: 'family' })}>
              Family sharing
            </button>
          </div>
        )}
        {h.missing.map((m) => (
          <div key={m.id} className="banner">
            <span>⚠️</span>
            <span className="grow">
              {m.why === 'newer' && h.everyone.some((p) => p.key.startsWith(`${m.id}:`))
                ? `${m.name} is shown from an older copy: ${WHY[m.why]}.`
                : `${m.name} isn’t in these totals: ${WHY[m.why]}.`}
            </span>
          </div>
        ))}
        {now.unconverted > 0 && (
          <div className="banner">
            <span>⚠️</span>
            <span className="grow">{now.unconverted} entries have no exchange rate and are not included.</span>
          </div>
        )}
        {unsorted > 0 && (
          <button className="banner house-unsorted" onClick={() => setOpen({ what: 'sort' })}>
            <span>🗂️</span>
            <span className="grow">
              {unsorted === 1
                ? '1 category isn’t sorted yet, so it counts'
                : `${unsorted} categories aren’t sorted yet, so they count`}{' '}
              under Other.
            </span>
            <b>Sort ›</b>
          </button>
        )}

        <Panes
          id="household"
          order={['who', 'what', 'time']}
          panes={[
            {
              id: 'who',
              label: 'Who',
              col: 2,
              body: (
                <>
                  {nothing && <div className="card small muted center">No spending in this period.</div>}
                  <Donut
                    title="Spending"
                    fmt={(v) => money(v, true)}
                    slices={now.people.map((p) => ({
                      id: p.key,
                      label: nameOf(p.key),
                      value: p.spending,
                      colour: colour.get(p.key)!,
                      mark: nameOf(p.key).slice(0, 1).toUpperCase(),
                    }))}
                  />
                  <div className="list">
                    {now.people.map((p) => (
                      <button key={p.key} className="row" onClick={() => setOpen({ what: 'person', key: p.key })}>
                        <i className="swatch" style={{ background: colour.get(p.key) }} />
                        <div className="main">
                          <div className="between">
                            <span className="title">{nameOf(p.key)}</span>
                            <span className="amt">{money(p.spending)}</span>
                          </div>
                          <div className="sub">
                            {pct(p.spending)} of spending · income {money(p.income, true)} · left over {money(p.left, true)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                  {(h.everyone.length > 2 || calc.out.size > 0) && (
                    <button className="btn ghost block mt" onClick={() => setOpen({ what: 'people' })}>
                      👥 Who counts
                    </button>
                  )}
                </>
              ),
            },
            {
              id: 'what',
              label: 'What',
              body: (
                <>
                  {nothing && <div className="card small muted center">No spending in this period.</div>}
                  <Donut
                    title="Spending"
                    fmt={(v) => money(v, true)}
                    slices={now.types.map((t) => ({
                      id: t.type,
                      label: LABEL.get(t.type)!,
                      value: t.total,
                      colour: typeColour(t.type),
                      mark: typeMark(t.type),
                    }))}
                  />
                  <div className="list">
                    {byAmount.map((t) =>
                      typeRow(t.type, t.total, `${pct(t.total)} · ${splitText(t.byPerson)}`, maxType, () =>
                        setOpen({ what: 'type', type: t.type }),
                      ),
                    )}
                    {now.between.cats.length > 0 && (
                      <button className="row" onClick={() => setOpen({ what: 'between' })}>
                        <div className="bubble">↔️</div>
                        <div className="main">
                          <div className="title">Between us</div>
                          <div className="sub">
                            Not in the totals: {money(now.between.spending, true)} sent, {money(now.between.income, true)}{' '}
                            received
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                  <button className="btn ghost block mt" onClick={() => setOpen({ what: 'sort' })}>
                    🗂️ Sort categories
                  </button>
                </>
              ),
            },
            {
              id: 'time',
              label: 'Over time',
              col: 2,
              body: (
                <div className="card">
                  <h2>Spending · {mode === 'month' ? 'last 6 months' : year}</h2>
                  <StackedMonths
                    key={`${mode}${month}${year}`}
                    data={months}
                    start={mode === 'year' && String(year) === today.slice(0, 4) ? monthKey(today) : undefined}
                    people={people.map((p) => ({ id: p.key, name: p.name, colour: colour.get(p.key)! }))}
                    fmt={(v) => money(v, true)}
                  />
                  <div className="tiny muted mt">Tap a month to see its numbers.</div>
                </div>
              ),
            },
          ]}
        />
      </div>

      <Sheet open={open?.what === 'type'} onClose={close} title={open?.what === 'type' ? LABEL.get(open.type) : ''}>
        {typeSheet ? (
          <>
            <div className="small muted mb">
              {label} · {money(typeSheet.total)} · {splitText(typeSheet.byPerson)}
            </div>
            <div className="list">{typeSheet.cats.map(catBlock)}</div>
          </>
        ) : (
          <div className="small muted">Nothing here any more.</div>
        )}
      </Sheet>
      <Sheet open={open?.what === 'between'} onClose={close} title="Between us">
        <div className="small muted mb">
          Money that moves inside the household, such as sending each other money. It is left out of the totals, so the household
          doesn’t look richer than it is.
        </div>
        <div className="list">{now.between.cats.map(catBlock)}</div>
      </Sheet>
      <Sheet open={open?.what === 'person'} onClose={close} title={open?.what === 'person' ? nameOf(open.key) : ''}>
        {personSheet && (
          <>
            <div className="cat-group-name">Income · {money(personSheet.income)}</div>
            {personSheet.incomeCats.length ? (
              <div className="list">{personSheet.incomeCats.map(catBlock)}</div>
            ) : (
              <div className="small muted">None in {label}.</div>
            )}
            <div className="cat-group-name">Spending · {money(personSheet.spending)}</div>
            {byAmount
              .filter((t) => t.cats.some((c) => c.person === personSheet.key))
              .map((t) => (
                <div key={t.type} className="mb">
                  <div className="between small bold house-sub">
                    <span>
                      <i className="swatch" style={{ background: typeColour(t.type) }} /> {LABEL.get(t.type)}
                    </span>
                    <span>{money(t.byPerson[personSheet.key])}</span>
                  </div>
                  <div className="list">{t.cats.filter((c) => c.person === personSheet.key).map(catBlock)}</div>
                </div>
              ))}
          </>
        )}
      </Sheet>
      <Sheet open={open?.what === 'people'} onClose={close} title="👥 Who counts">
        <div className="small muted mb">Turn off anyone who isn’t part of the household’s money. It changes on every phone.</div>
        {h.everyone.map((p) => (
          <ToggleRow
            key={p.key}
            title={p.name}
            on={!calc.out.has(p.key)}
            onChange={(on) => void choose(`person:${p.key}`, on ? 'in' : 'out')}
          />
        ))}
      </Sheet>
      <Sheet open={open?.what === 'sort'} onClose={close} title="🗂️ Sort categories">
        <div className="small muted mb">
          What each category counts as here. Your own categories and Summary stay as they are, and a change shows on every phone.
          Pick “Between us” for money you send each other.
        </div>
        <SortList used={used.filter(({ p }) => people.includes(p))} choices={h.choices} names={names} onChoose={choose} />
      </Sheet>
    </>
  );
}

function TypeSelect({
  kind,
  value,
  label,
  onChange,
}: {
  kind: 'income' | 'expense';
  value: HouseChoice;
  label: string;
  onChange: (t: HouseChoice) => void;
}) {
  return (
    <select className="house-select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as HouseChoice)}>
      {kind === 'income' ? (
        <option value="in">Income</option>
      ) : (
        HOUSE_TYPES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))
      )}
      <option value="between">Between us</option>
    </select>
  );
}

/** One person's category in a list: tap it for its entries and to change what it counts as. */
function CatBlock({
  c,
  person,
  money,
  onChoose,
}: {
  c: HouseCat;
  person: string;
  money: (v: number, compact?: boolean) => string;
  onChoose: (t: HouseChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(20);
  return (
    <div className="house-cat">
      <button className="row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <div className="bubble lav">{categoryEmoji(c.category)}</div>
        <div className="main">
          <div className="between">
            <span className="title">{c.name}</span>
            <span className={`amt ${c.kind === 'income' ? 'pos' : ''}`}>{money(c.total)}</span>
          </div>
          <div className="sub">
            {person} · {c.entries.length} {c.entries.length === 1 ? 'entry' : 'entries'}
            {c.sorted ? '' : ' · not sorted yet'} {open ? '▾' : '▸'}
          </div>
        </div>
      </button>
      {open && (
        <div className="house-entries">
          {c.category && (
            <label className="between small">
              <span>Counts as</span>
              <TypeSelect kind={c.kind} value={c.type} label={`${c.name} counts as`} onChange={onChoose} />
            </label>
          )}
          {c.entries.slice(0, limit).map(({ tx, value }) => (
            <div key={tx.id} className="between small">
              <span>
                {tx.note || c.name}
                <span className="muted tiny"> · {fmtDate(tx.date, false)}</span>
              </span>
              <span className="bold">{money(value)}</span>
            </div>
          ))}
          {c.entries.length > limit && (
            <button className="btn sm ghost block" onClick={() => setLimit(limit + 50)}>
              Show older entries
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SortList({
  used,
  choices,
  names,
  onChoose,
}: {
  used: { p: HousePerson; cats: HousePerson['categories'] }[];
  choices: HouseChoices;
  names: string[];
  onChoose: (id: string, t: HouseChoice) => Promise<void> | void;
}) {
  // the order stays put while sorting, so a row doesn't jump away from the finger
  const [first] = useState(
    () => new Set(used.flatMap(({ cats }) => cats.filter((c) => !typeOf(c, choices, names).sorted).map((c) => c.id))),
  );
  const row = (c: Category, who?: string) => {
    const t = typeOf(c, choices, names);
    return (
      <label key={c.id} className="row house-sort">
        <div className="main">
          <div className="title">{c.name}</div>
          {who && <div className="sub">{who}</div>}
        </div>
        <TypeSelect kind={c.kind} value={t.type} label={`${c.name} counts as`} onChange={(v) => void onChoose(c.id, v)} />
      </label>
    );
  };
  const waiting = used.flatMap(({ p, cats }) => cats.filter((c) => first.has(c.id)).map((c) => ({ c, p })));
  return (
    <>
      {waiting.length > 0 && (
        <>
          <div className="cat-group-name">Not sorted yet</div>
          <div className="list">{waiting.map(({ c, p }) => row(c, p.name))}</div>
        </>
      )}
      {used.map(({ p, cats }) => {
        const list = cats
          .filter((c) => !first.has(c.id))
          .sort((a, b) => Number(a.kind === 'income') - Number(b.kind === 'income') || a.order - b.order);
        return (
          <div key={p.key}>
            <div className="cat-group-name">{p.name}</div>
            <div className="list">
              {list.map((c) => row(c))}
              {!cats.length && <div className="row small muted">No entries yet.</div>}
            </div>
          </div>
        );
      })}
    </>
  );
}
