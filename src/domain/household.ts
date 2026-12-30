// Household money: everyone's income and spending added up, whatever each person calls their categories.
// Each spending category is put in one of a few shared types. The app guesses from its name; a choice made by hand
// wins, and the newest choice wins when two people made one.
import type { ISODate } from './dates';
import { rateBetween, type RateTable } from './fx';
import type { Category, Profile, Tx } from './types';

export const HOUSE_TYPES = [
  { id: 'food', label: 'Food & drink', emoji: '🍜' },
  { id: 'home', label: 'Home', emoji: '🏡' },
  { id: 'transport', label: 'Transport', emoji: '🚇' },
  { id: 'travel', label: 'Travel', emoji: '✈️' },
  { id: 'health', label: 'Health & sport', emoji: '🏋️' },
  { id: 'fun', label: 'Fun', emoji: '🎮' },
  { id: 'shopping', label: 'Shopping', emoji: '🛍️' },
  { id: 'subs', label: 'Subscriptions', emoji: '🔔' },
  { id: 'tax', label: 'Tax & fees', emoji: '🧾' },
  { id: 'gifts', label: 'Family & gifts', emoji: '🎁' },
  { id: 'other', label: 'Other', emoji: '📦' },
] as const;

export type HouseType = (typeof HOUSE_TYPES)[number]['id'];
/** `between`: money moving inside the household, left out of the totals. `in`: income that counts. */
export type HouseChoice = HouseType | 'between' | 'in';

/** Choices made by hand, by category id (and `person:<key>` for who counts), with when they were made. */
export type HouseChoices = Record<string, { t: HouseChoice | 'out'; at: number }>;

/** Words that place a category. The first type with a match wins, so the narrow ones come first. */
const WORDS: [HouseType, string[]][] = [
  [
    'tax',
    [
      'tax',
      'taxes',
      'fee',
      'fees',
      'insurance',
      'social security',
      'fine',
      'fines',
      'bank charge',
      'ภาษี',
      'ประกัน',
      '税',
      '保险',
    ],
  ],
  [
    'subs',
    [
      ...['subscription', 'subscriptions', 'spotify', 'youtube', 'netflix', 'gemini', 'claude', 'chatgpt', 'discord', 'icloud'],
      ...['vip', 'adobe', 'disney', 'premium', 'membership', 'app', 'apps', 'software', 'hbo', 'patreon', '会员', '订阅'],
    ],
  ],
  [
    'gifts',
    [
      'gift',
      'gifts',
      'family',
      'parents',
      'mum',
      'mom',
      'dad',
      'treating people',
      'donation',
      'donations',
      'charity',
      'kids',
      'children',
      'baby',
      'ของขวัญ',
      'ครอบครัว',
      '礼物',
      '家人',
    ],
  ],
  [
    'travel',
    [
      'travel',
      'trip',
      'trips',
      'holiday',
      'holidays',
      'vacation',
      'hotel',
      'hotels',
      'flight',
      'flights',
      'เที่ยว',
      '旅行',
      '旅游',
    ],
  ],
  [
    'transport',
    [
      ...[
        'transport',
        'transportation',
        'metro',
        'bus',
        'train',
        'trains',
        'tram',
        'taxi',
        'grab',
        'uber',
        'fuel',
        'petrol',
        'gas station',
      ],
      ...['parking', 'car', 'bike', 'bts', 'mrt', 'commute', 'commuting', 'toll', 'tolls', 'เดินทาง', 'รถ', '交通'],
    ],
  ],
  [
    'food',
    [
      ...[
        'food',
        'foods',
        'drink',
        'drinks',
        'grocery',
        'groceries',
        'breakfast',
        'lunch',
        'dinner',
        'snack',
        'snacks',
        'coffee',
        'tea',
      ],
      ...[
        'bubble tea',
        'eating',
        'eating out',
        'restaurant',
        'restaurants',
        'delivery',
        'meal',
        'meals',
        'supermarket',
        'cafe',
        'dessert',
      ],
      ...['อาหาร', 'กาแฟ', 'กิน', '吃', '餐', '饮', '食', '外卖', '奶茶'],
    ],
  ],
  [
    'health',
    [
      ...[
        'health',
        'body care',
        'skincare',
        'medicine',
        'medical',
        'doctor',
        'dentist',
        'hospital',
        'pharmacy',
        'workout',
        'gym',
        'sport',
      ],
      ...['sports', 'fitness', 'yoga', 'massage', 'haircut', 'hair', 'สุขภาพ', 'ยา', '健康', '医', '药', '健身'],
    ],
  ],
  [
    'fun',
    [
      ...[
        'game',
        'games',
        'movie',
        'movies',
        'cinema',
        'book',
        'books',
        'socialise',
        'socialize',
        'social',
        'fun',
        'hobby',
        'hobbies',
      ],
      ...[
        'entertainment',
        'concert',
        'concerts',
        'party',
        'parties',
        'music',
        'friends',
        'going out',
        'หนัง',
        'เกม',
        '娱乐',
        '游戏',
        '电影',
      ],
    ],
  ],
  [
    'home',
    [
      ...[
        'household',
        'home',
        'house',
        'rent',
        'flat',
        'apartment',
        'mortgage',
        'bill',
        'bills',
        'electricity',
        'water',
        'internet',
        'wifi',
      ],
      ...[
        'phone',
        'phones',
        'utility',
        'utilities',
        'furniture',
        'cleaning',
        'laundry',
        'pet',
        'pets',
        'บ้าน',
        'ค่าเช่า',
        '房',
        '水电',
        '家用',
      ],
    ],
  ],
  [
    'shopping',
    [
      ...[
        'shopping',
        'clothes',
        'clothing',
        'shoes',
        'luxury',
        'large purchase',
        'purchase',
        'purchases',
        'electronics',
        'gadget',
      ],
      ...[
        'gadgets',
        'cosmetics',
        'makeup',
        'beauty',
        'jewellery',
        'shopee',
        'lazada',
        'amazon',
        'taobao',
        'เสื้อผ้า',
        'ช้อป',
        '购物',
        '衣',
      ],
    ],
  ],
];

const clean = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()} `;

function fromWords(name: string): HouseType | null {
  const n = clean(name);
  for (const [type, words] of WORDS)
    // Latin words must stand alone ("tea" isn't in "team"); Thai and Chinese have no spaces between words
    if (words.some((w) => (/^[a-z ]+$/.test(w) ? n.includes(` ${w} `) : n.includes(w)))) return type;
  return null;
}

/** The type a spending category most likely belongs to, or null when its name says nothing. */
export function guessType(c: Pick<Category, 'name' | 'group' | 'system'>, people: string[] = []): HouseType | null {
  if (c.system === 'moveFee') return 'tax';
  // a category named after someone in the household is money spent on them
  if (people.some((p) => p.trim() && clean(p) === clean(c.name))) return 'gifts';
  return fromWords(c.name) ?? fromWords(c.group);
}

/** One set of choices out of everybody's: the newest one for each category. */
export function mergeChoices(all: (HouseChoices | undefined)[]): HouseChoices {
  const out: HouseChoices = {};
  for (const m of all) for (const [k, v] of Object.entries(m ?? {})) if (!out[k] || v.at > out[k].at) out[k] = v;
  return out;
}

export interface HousePerson {
  /** phone id : user id */
  key: string;
  name: string;
  /** this phone's own */
  mine: boolean;
  /** when their numbers were last sent (this phone: always now) */
  updatedAt?: number;
  categories: Category[];
  txs: Tx[];
}

/** A phone's users as people of the household. A user who never wrote anything is left out. */
export function peopleOf(
  phone: { deviceId: string; name: string; updatedAt?: number; profiles: Profile[]; categories: Category[]; txs: Tx[] },
  mine: boolean,
): HousePerson[] {
  const users = phone.profiles.slice().sort((a, b) => a.order - b.order);
  const withMoney = users.filter((p) => phone.txs.some((t) => t.profileId === p.id && !t.remoteAuthor));
  const shown = withMoney.length ? withMoney : users.slice(0, 1);
  return shown.map((p) => ({
    key: `${phone.deviceId}:${p.id}`,
    // "User 1" says nothing on somebody else's phone: use what the phone is called
    name: /^User \d+$/.test(p.name) && !mine ? phone.name : p.name,
    mine,
    updatedAt: phone.updatedAt,
    categories: phone.categories.filter((c) => c.profileId === p.id),
    txs: phone.txs.filter((t) => t.profileId === p.id),
  }));
}

export interface HouseCat {
  person: string;
  category: Category | null;
  name: string;
  kind: 'income' | 'expense';
  total: number;
  type: HouseChoice;
  /** false: neither a word in its name nor a person has placed it */
  sorted: boolean;
  entries: { tx: Tx; value: number }[];
}

export interface HouseTypeLine {
  type: HouseType;
  total: number;
  byPerson: Record<string, number>;
  cats: HouseCat[];
}

export interface Household {
  income: number;
  spending: number;
  left: number;
  /** part of the income that was kept, or null without income */
  kept: number | null;
  people: { key: string; income: number; spending: number; left: number; incomeCats: HouseCat[] }[];
  /** in the fixed order of HOUSE_TYPES, only those with entries */
  types: HouseTypeLine[];
  /** money inside the household, left out of everything above */
  between: { income: number; spending: number; cats: HouseCat[] };
  /** entries in a currency without a rate */
  unconverted: number;
}

/** What each category counts as. */
export function typeOf(c: Category, choices: HouseChoices, people: string[]): { type: HouseChoice; sorted: boolean } {
  const chosen = choices[c.id]?.t;
  if (c.kind === 'income') return { type: chosen === 'between' ? 'between' : 'in', sorted: true };
  if (chosen === 'between' || HOUSE_TYPES.some((t) => t.id === chosen)) return { type: chosen as HouseChoice, sorted: true };
  const g = guessType(c, people);
  return { type: g ?? 'other', sorted: g !== null };
}

export function buildHousehold(
  people: HousePerson[],
  choices: HouseChoices,
  from: ISODate,
  to: ISODate,
  target: string,
  ratesOn: (date: ISODate) => RateTable,
): Household {
  const names = people.map((p) => p.name);
  const seen = new Set<string>();
  let unconverted = 0;
  const cats: HouseCat[] = [];
  for (const p of people) {
    const byId = new Map(p.categories.map((c) => [c.id, c]));
    const mine = new Map<string, HouseCat>();
    for (const t of p.txs) {
      if (t.date < from || t.date > to || (t.kind !== 'income' && t.kind !== 'expense')) continue;
      // on a shared account everyone has a copy: it counts once, for whoever wrote it
      if (t.remoteAuthor || seen.has(t.id)) continue;
      seen.add(t.id);
      const r = rateBetween(t.valueCurrency, target, ratesOn(t.date));
      if (r === null) {
        unconverted++;
        continue;
      }
      const c = (t.categoryId && byId.get(t.categoryId)) || null;
      const id = c?.id ?? `none:${t.kind}`;
      let line = mine.get(id);
      if (!line) {
        const s = c ? typeOf(c, choices, names) : { type: (t.kind === 'income' ? 'in' : 'other') as HouseChoice, sorted: true };
        line = { person: p.key, category: c, name: c?.name ?? 'Uncategorised', kind: t.kind, total: 0, entries: [], ...s };
        mine.set(id, line);
      }
      const value = t.value * r;
      line.total += value;
      line.entries.push({ tx: t, value });
    }
    cats.push(...mine.values());
  }
  for (const c of cats)
    c.entries.sort((a, b) => (a.tx.date < b.tx.date ? 1 : a.tx.date > b.tx.date ? -1 : b.tx.createdAt - a.tx.createdAt));
  cats.sort((a, b) => b.total - a.total);
  const total = (l: HouseCat[]) => l.reduce((s, c) => s + c.total, 0);
  const counted = cats.filter((c) => c.type !== 'between');
  const left = cats.filter((c) => c.type === 'between');
  const inc = counted.filter((c) => c.kind === 'income');
  const out = counted.filter((c) => c.kind === 'expense');
  const income = total(inc);
  const spending = total(out);
  return {
    income,
    spending,
    left: income - spending,
    kept: income > 0 ? (income - spending) / income : null,
    people: people.map((p) => {
      const incomeCats = inc.filter((c) => c.person === p.key);
      const i = total(incomeCats);
      const s = total(out.filter((c) => c.person === p.key));
      return { key: p.key, income: i, spending: s, left: i - s, incomeCats };
    }),
    types: HOUSE_TYPES.map((t) => {
      const list = out.filter((c) => c.type === t.id);
      const byPerson: Record<string, number> = {};
      for (const c of list) byPerson[c.person] = (byPerson[c.person] ?? 0) + c.total;
      return { type: t.id, total: total(list), byPerson, cats: list };
    }).filter((t) => t.cats.length > 0),
    between: {
      income: total(left.filter((c) => c.kind === 'income')),
      spending: total(left.filter((c) => c.kind === 'expense')),
      cats: left,
    },
    unconverted,
  };
}

/** The rates saved closest to a day (before or after it); `current` when none were ever saved. */
export function closestRates(saved: { date: ISODate; perUsd: Record<string, number> }[], current: RateTable) {
  const list = saved.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const day = (d: ISODate) => Date.parse(`${d}T00:00:00Z`);
  const memo = new Map<ISODate, RateTable>();
  return (date: ISODate): RateTable => {
    const had = memo.get(date);
    if (had) return had;
    let best: { perUsd: Record<string, number> } | null = null;
    let gap = Infinity;
    for (const s of list) {
      const g = Math.abs(day(s.date) - day(date));
      if (g > gap) break;
      gap = g;
      best = s;
    }
    const table = best ? { perUsd: { ...best.perUsd, USD: 1 } } : current;
    memo.set(date, table);
    return table;
  };
}
