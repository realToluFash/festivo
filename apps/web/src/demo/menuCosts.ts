import { type Variant, EVENT_CURRENCY, VW } from './dishVariants.ts';
import {
  type Lang,
  type Price,
  minorDigits,
  priceExample,
  readPrice,
  typedPrice,
} from './menuLibrary.ts';
import { type EvCourse, type EvDish } from './menuCourses.ts';
import { MENU_EVENT } from './menuServed.ts';
import type { DemoLink } from './settings.ts';

/** sc-164045's Costs page (board MenuCosts, page e32): every dish and variant on the menu with its Cost, saved together. */
export const CSW = {
  title: 'Costs',
  priceTheMenu: 'Price the menu',
  backToMenu: 'Back to the menu',
  menu: 'Menu',
  eventLine: (event: string, day: string, code: string) => `${event} · ${day} · costs in ${code}`,
  lock: 'Only people who can see budgets see costs. Guests never do.',
  notPriced: (unpriced: number, all: number) => `${unpriced} of ${all} not priced yet`,
  allPriced: 'Everything on the menu is priced.',
  showUnpriced: 'Show unpriced only',
  costPerCover: 'Cost per cover',
  cost: 'Cost',
  noCostYet: 'No cost yet',
  childrenOnly: VW.childrenOnly,
  saveCosts: 'Save costs',
  saving: 'Saving…',
  empty: 'No dishes on this menu yet.',
  loading: 'Loading the menu…',
  cannotReach: 'Cannot reach Soirely',
  cannotReachBody: 'Check your connection. Nothing you saved is lost.',
  tryAgain: 'Try again',
  saved: (n: number) => (n === 1 ? 'Saved 1 cost.' : `Saved ${n} costs.`),
  noChange: 'No costs changed.',
  needNumber: (n: number) =>
    n === 1 ? 'Nothing saved. 1 cost needs a number.' : `Nothing saved. ${n} costs need a number.`,
  kept: 'Nothing saved. What you typed is still here.',
  offline: 'Nothing was saved. Check your connection, then press Save costs again.',
  wrong: (example: string) => `Enter the cost as a number, like ${example}.`,
  notSaved: 'This cost was not saved. Check it and save again.',
  currencyNow: (code: string) =>
    `This event’s currency is now ${code}. Check the costs and save again.`,
  removedOne: (name: string) =>
    `${name} was taken off the menu meanwhile, with the cost you typed for it.`,
  removedMany: (n: number) =>
    `${n} costs you typed were for dishes or variants taken off the menu meanwhile.`,
  changedShape: (dish: string) =>
    `${dish} changed on the menu meanwhile, so the cost you typed for it was not kept.`,
  leaveTitle: 'Leave without saving?',
  leaveBody: 'Your changes to these costs will be lost.',
  keepEditing: 'Keep editing',
  leave: 'Leave without saving',
};

/** The client holds the API's cap (sc-100's `Money::MOST_WHOLE_DIGITS`): more digits before the point than this are refused before sending. */
export const MOST_WHOLE_DIGITS = 15;

export interface CostRow {
  key: string;
  dishId: string;
  dish: string;
  variant: string | null;
  children: boolean;
  saved: Price | null;
}

export interface CostCourse {
  id: string;
  name: string;
  rows: readonly CostRow[];
}

const rowKey = (dishId: string, variantId: string | null): string =>
  variantId == null ? dishId : `${dishId}/${variantId}`;

export function costCourses(courses: readonly EvCourse[]): CostCourse[] {
  return courses
    .filter((course) => course.dishes.length > 0)
    .map((course) => ({ id: course.id, name: course.name, rows: course.dishes.flatMap(rowsOf) }));
}

function rowsOf(dish: EvDish): CostRow[] {
  const variants = dish.variants ?? [];
  if (variants.length === 0)
    return [
      {
        key: rowKey(dish.id, null),
        dishId: dish.id,
        dish: dish.name,
        variant: null,
        children: false,
        saved: dish.cost ?? null,
      },
    ];

  return variants.map((one: Variant) => ({
    key: rowKey(dish.id, one.id),
    dishId: dish.id,
    dish: dish.name,
    variant: one.name,
    children: one.for === 'children',
    saved: one.price,
  }));
}

/** The saved Costs written back onto the menu, by the same row keys `rowsOf` gives. */
export function withSavedCosts(
  courses: readonly EvCourse[],
  costs: Readonly<Record<string, CostRow['saved']>>,
): EvCourse[] {
  return courses.map((course) => ({
    ...course,
    dishes: course.dishes.map((dish) => {
      const variants = dish.variants ?? [];
      if (variants.length === 0) {
        const key = rowKey(dish.id, null);

        return key in costs ? { ...dish, cost: costs[key] ?? null } : dish;
      }

      return {
        ...dish,
        variants: variants.map((one) => {
          const key = rowKey(dish.id, one.id);

          return key in costs ? { ...one, price: costs[key] ?? null } : one;
        }),
      };
    }),
  }));
}

export const allRows = (courses: readonly CostCourse[]): CostRow[] =>
  courses.flatMap((one) => one.rows);

export const fieldId = (key: string): string => `mcost-${key.replace('/', '-')}`;

export const nameOf = (row: CostRow): string =>
  row.variant == null ? row.dish : `${row.dish}, ${row.variant}`;

export const savedText = (row: CostRow, lang: Lang): string =>
  row.saved == null ? '' : typedPrice(row.saved, lang);

export function countLine(rows: readonly CostRow[]): string {
  const unpriced = rows.filter((one) => one.saved == null).length;

  return unpriced === 0 ? CSW.allPriced : CSW.notPriced(unpriced, rows.length);
}

/** What a member typed, by row key; a row not here shows what is saved, so another member's Cost fills it. */
export type Typed = Readonly<Record<string, string>>;

export function changedKeys(rows: readonly CostRow[], typed: Typed, lang: Lang): string[] {
  return rows
    .filter((row) => row.key in typed && (typed[row.key] ?? '').trim() !== savedText(row, lang))
    .map((row) => row.key);
}

export function readCost(typed: string, lang: Lang, currency: string): Price | null | 'wrong' {
  const read = readPrice(typed, lang, currency);
  if ('wrong' in read) return read.wrong === 'blank' ? null : 'wrong';
  const whole = Math.floor(read.minor / 10 ** minorDigits(currency));
  if (String(whole).length > MOST_WHOLE_DIGITS) return 'wrong';

  return { minor: read.minor, currency };
}

export type Answer =
  | { kind: 'ok' }
  | { kind: 'offline' }
  | { kind: 'currency'; code: string }
  | { kind: 'refuse'; rows: Readonly<Record<string, 'number' | 'other'>> };

export type Outcome =
  | { kind: 'none'; status: string }
  | {
      kind: 'refused';
      status: string;
      errors: Record<string, string>;
      focus: string | null;
      /** False when nothing reached the API: the client refused it, or there is no connection. */
      sent: boolean;
      /** The request never got an answer: its line stays beside a removal that arrives meanwhile. */
      lost?: true;
    }
  | { kind: 'currency'; status: string; code: string; focus: string | null }
  | { kind: 'saved'; status: string; costs: Record<string, Price | null> };

export function saveCosts(
  rows: readonly CostRow[],
  typed: Typed,
  { lang, currency, answer }: { lang: Lang; currency: string; answer: Answer },
): Outcome {
  const changed = changedKeys(rows, typed, lang);
  if (changed.length === 0) return { kind: 'none', status: CSW.noChange };
  const wrong = CSW.wrong(priceExample(lang, currency));
  const read = new Map(changed.map((key) => [key, readCost(typed[key] ?? '', lang, currency)]));
  const refused = changed.filter((key) => read.get(key) === 'wrong');
  if (refused.length > 0)
    return {
      kind: 'refused',
      status: CSW.needNumber(refused.length),
      errors: Object.fromEntries(refused.map((key) => [key, wrong])),
      focus: refused[0] ?? null,
      sent: false,
    };
  if (answer.kind === 'offline')
    return {
      kind: 'refused',
      status: CSW.offline,
      errors: {},
      focus: null,
      sent: false,
      lost: true,
    };
  if (answer.kind === 'currency')
    return { kind: 'currency', status: CSW.kept, code: answer.code, focus: changed[0] ?? null };
  if (answer.kind === 'refuse') {
    const by = changed.filter((key) => key in answer.rows);
    if (by.length > 0)
      return {
        kind: 'refused',
        status: CSW.kept,
        errors: Object.fromEntries(
          by.map((key) => [key, answer.rows[key] === 'number' ? wrong : CSW.notSaved]),
        ),
        focus: by[0] ?? null,
        sent: true,
      };
  }

  return {
    kind: 'saved',
    status: CSW.saved(changed.length),
    costs: Object.fromEntries(
      changed.map((key) => {
        const cost = read.get(key);

        return [key, cost === 'wrong' || cost == null ? null : cost];
      }),
    ),
  };
}

export const showsRow = (row: CostRow, unpricedOnly: boolean, errors: Typed): boolean =>
  !unpricedOnly || row.saved == null || row.key in errors;

export interface Arrived {
  typed: Typed;
  status: string | null;
}

/** The menu changed elsewhere: typed values for rows that left are dropped and named; untouched rows change with nothing said. */
export function afterChange(
  before: readonly CostRow[],
  after: readonly CostRow[],
  typed: Typed,
  lang: Lang,
): Arrived {
  const staying = new Set(after.map((one) => one.key));
  const changed = new Set(changedKeys(before, typed, lang));
  const left = before.filter((one) => !staying.has(one.key) && changed.has(one.key));
  const keep = Object.fromEntries(Object.entries(typed).filter(([key]) => staying.has(key)));
  if (left.length === 0) return { typed: keep, status: null };
  const shapeOf = (rows: readonly CostRow[], dishId: string) =>
    rows.find((one) => one.dishId === dishId)?.variant != null;
  const reshaped = left.filter(
    (one) =>
      after.some((row) => row.dishId === one.dishId) &&
      shapeOf(before, one.dishId) !== shapeOf(after, one.dishId),
  );
  const removed = left.filter((one) => !reshaped.includes(one));
  const lines = [
    ...[...new Set(reshaped.map((one) => one.dish))].map(CSW.changedShape),
    ...(removed.length === 1 && removed[0] != null
      ? [CSW.removedOne(nameOf(removed[0]))]
      : removed.length > 1
        ? [CSW.removedMany(removed.length)]
        : []),
  ];

  return { typed: keep, status: lines.join(' ') };
}

const eur = (minor: number): Price => ({ minor, currency: EVENT_CURRENCY });

function dish(id: string, name: string, cost: Price | null, more: Partial<EvDish> = {}): EvDish {
  return {
    id,
    name,
    desc: '',
    contains: 'none',
    diets: [],
    libraryId: `d-${id}`,
    pickers: [],
    cost,
    ...more,
  };
}

function variant(id: string, name: string, price: Price | null, children = false): Variant {
  return {
    id,
    name,
    for: children ? 'children' : 'everyone',
    contains: 'none',
    diets: [],
    price,
    pickers: [],
  };
}

const JOLLOF_ID = 'c-jollof';

export function costSample(): EvCourse[] {
  const course = (id: string, name: string, dishes: EvDish[]): EvCourse => ({
    id,
    name,
    servedAt: null,
    answer: 'choose',
    skip: false,
    dishes,
  });

  return [
    course('k1', 'Starter', [
      dish('c-pepper', 'Catfish pepper soup', eur(950)),
      dish('c-suya', 'Beef suya skewers', eur(1400)),
      dish('c-moimoi', 'Moi moi', eur(600)),
    ]),
    course('k2', 'Main', [
      dish(JOLLOF_ID, 'Jollof rice', null, {
        variants: [
          variant('v-chicken', 'Chicken', eur(1850)),
          variant('v-kids', 'Children’s portion', eur(900), true),
          variant('v-plain', 'Children’s plain', eur(750), true),
          variant('v-fish', 'Fish', eur(1900)),
          variant('v-beef', 'Beef', eur(2000)),
          variant('v-veg', 'Vegetable', null),
        ],
      }),
      dish('c-coconut', 'Coconut rice', null, {
        variants: [variant('v-fish2', 'Fish', eur(1700)), variant('v-chicken2', 'Chicken', null)],
      }),
      dish('c-wrap', 'Suya wrap', eur(1600)),
    ]),
    course('k3', 'Dessert', [
      dish('c-chinchin', 'Chin chin', null),
      dish('c-zobo', 'Zobo sorbet', eur(550)),
      dish('c-puff', 'Puff-puff', eur(400)),
    ]),
    course('k4', 'Late-night bites', [
      dish('c-chops', 'Small chops platter', eur(1200), { libraryId: null }),
      dish('c-asun', 'Asun', eur(800)),
      dish('c-plantain', 'Plantain chips', eur(300)),
      dish('c-pie', 'Meat pie', eur(350)),
    ]),
    course('k5', 'Drinks', []),
  ];
}

const priced = (courses: EvCourse[]): EvCourse[] =>
  courses.map((one) => ({
    ...one,
    dishes: one.dishes.map((d) => ({
      ...d,
      cost: d.variants == null ? (d.cost ?? eur(450)) : null,
      ...(d.variants == null
        ? {}
        : { variants: d.variants.map((v) => ({ ...v, price: v.price ?? eur(1750) })) }),
    })),
  }));

const without = (courses: EvCourse[], dishId: string, variantIds?: readonly string[]) =>
  courses.map((one) => ({
    ...one,
    dishes: one.dishes.flatMap((d) => {
      if (d.id !== dishId) return [d];
      if (variantIds == null) return [];

      return [{ ...d, variants: (d.variants ?? []).filter((v) => !variantIds.includes(v.id)) }];
    }),
  }));

const withCost = (courses: EvCourse[], dishId: string, variantId: string, price: Price) =>
  courses.map((one) => ({
    ...one,
    dishes: one.dishes.map((d) =>
      d.id !== dishId
        ? d
        : {
            ...d,
            variants: (d.variants ?? []).map((v) => (v.id === variantId ? { ...v, price } : v)),
          },
    ),
  }));

const folded = (courses: EvCourse[]) =>
  courses.map((one) => ({
    ...one,
    dishes: one.dishes.map((d) => {
      if (d.id !== 'c-coconut') return d;
      const plain: EvDish = { ...d, cost: eur(1700) };
      delete plain.variants;

      return plain;
    }),
  }));

export interface LiveStep {
  after: number;
  change: (courses: EvCourse[]) => EvCourse[];
}

export interface CostsStart {
  name: string;
  note: string;
  courses: EvCourse[];
  system: 'none' | 'loading' | 'offline' | 'cannotReach' | 'noAccess';
  typed: Typed;
  unpricedOnly: boolean;
  pressed: boolean;
  /** How the API answers the first Save costs; every one after it saves. */
  answer: Answer;
  live: readonly LiveStep[];
  leaving: boolean;
}

function start(over: Partial<CostsStart> & { name: string; note: string }): CostsStart {
  return {
    courses: costSample(),
    system: 'none',
    typed: {},
    unpricedOnly: false,
    pressed: false,
    answer: { kind: 'ok' },
    live: [],
    leaving: false,
    ...over,
  };
}

const QUOTE: Typed = {
  'c-pepper': '10.00',
  [`${JOLLOF_ID}/v-fish`]: '21.00',
  'c-chinchin': '4.50',
};

const STATES = {
  costs: () =>
    start({
      name: 'Costs, three of nineteen not priced',
      note: 'Every dish and variant in menu order with its Cost; Jollof rice is one row per variant, two of them Children only. Drinks has no dishes, so it is not listed. Tab runs field to field; Save costs sends only what changed.',
    }),
  costsOnlyUnpriced: () =>
    start({
      name: 'Show unpriced only',
      note: 'Only the three unpriced rows. Type a cost in one and it stays until Save costs; after the save it leaves.',
      unpricedOnly: true,
    }),
  costsAllPriced: () =>
    start({
      name: 'Everything priced',
      note: 'The count says Everything on the menu is priced.',
      courses: priced(costSample()),
    }),
  costsOnlyNone: () =>
    start({
      name: 'Show unpriced only, nothing unpriced',
      note: 'The list says Everything on the menu is priced.',
      courses: priced(costSample()),
      unpricedOnly: true,
    }),
  costsNoChange: () =>
    start({
      name: 'Save costs with nothing changed',
      note: 'Nothing is sent; the status line says No costs changed.',
      pressed: true,
    }),
  costsInvalid: () =>
    start({
      name: 'Two costs are not numbers',
      note: 'Refused before sending: each field says so, focus on the first in list order, and nothing is saved. Fix one and its line clears.',
      typed: { ...QUOTE, 'c-moimoi': '6 euros', [`${JOLLOF_ID}/v-veg`]: '17.505' },
      pressed: true,
    }),
  costsRefused: () =>
    start({
      name: 'The API refuses one cost',
      note: 'All or none: nothing is saved, every field keeps what was typed, focus on the refused field. Press Save costs again and it saves.',
      typed: QUOTE,
      pressed: true,
      answer: { kind: 'refuse', rows: { 'c-chinchin': 'other' } },
    }),
  costsRefusedLast: () =>
    start({
      name: 'The API refuses the last cost',
      note: 'Meat pie, the last row, is refused: nothing is saved, focus on Meat pie, and its field and the whole refusal sit above Save costs, at 320 px too (1280 × 800 at 400%).',
      typed: { ...QUOTE, 'c-pie': '4.00' },
      pressed: true,
      answer: { kind: 'refuse', rows: { 'c-pie': 'other' } },
    }),
  costsSaved: () =>
    start({
      name: 'Costs saved',
      note: 'Three changed fields saved together. The count follows: Chin chin is priced now.',
      typed: QUOTE,
      pressed: true,
    }),
  costsCurrency: () =>
    start({
      name: 'The event’s currency changed meanwhile (422)',
      note: 'Nothing saved; each prefix shows GBP, the numbers stay, focus on the first changed field. Save costs again saves them in GBP.',
      typed: QUOTE,
      pressed: true,
      answer: { kind: 'currency', code: 'GBP' },
    }),
  costsLive: () =>
    start({
      name: 'Other members change the menu meanwhile',
      note: 'Typed: Catfish pepper soup, Jollof rice · Fish and Chin chin, plus Coconut rice · Chicken and Jollof rice · Beef. At 2 s Vegetable gets a cost from someone else (nothing said). At 4 s Chin chin is taken off. At 6 s Coconut rice folds back to one dish. At 8 s Jollof rice loses Fish and Beef.',
      typed: { ...QUOTE, 'c-coconut/v-chicken2': '16.00', [`${JOLLOF_ID}/v-beef`]: '20.50' },
      live: [
        { after: 2000, change: (c) => withCost(c, JOLLOF_ID, 'v-veg', eur(1650)) },
        { after: 4000, change: (c) => without(c, 'c-chinchin') },
        { after: 6000, change: folded },
        { after: 8000, change: (c) => without(c, JOLLOF_ID, ['v-fish', 'v-beef']) },
      ],
    }),
  costsRemovedOffline: () =>
    start({
      name: 'The only typed dish is taken off while Save costs fails',
      note: 'Only Chin chin was typed. Save costs is pressed and the connection fails; at 2 s the removal that arrived while it was in flight shows. The status line keeps both, the removal first, then the failure. Nothing is typed any more, so Save costs again says No costs changed.',
      system: 'offline',
      typed: { 'c-chinchin': '4.50' },
      pressed: true,
      answer: { kind: 'offline' },
      live: [{ after: 2000, change: (c) => without(c, 'c-chinchin') }],
    }),
  costsLeave: () =>
    start({
      name: 'Leave without saving?',
      note: 'Back to the menu with changes unsaved. Keep editing returns to the page; Leave without saving goes to Menu.',
      typed: QUOTE,
      leaving: true,
    }),
  costsEmpty: () =>
    start({
      name: 'No dishes on the menu',
      note: 'Reached by its address: the empty line and a link back to Menu.',
      courses: costSample().map((one) => ({ ...one, dishes: [] })),
    }),
  costsLoading: () => start({ name: 'Loading', note: 'Loading the menu…', system: 'loading' }),
  costsOffline: () =>
    start({
      name: 'Offline',
      note: 'The amber box above the title; the fields stay editable and Save costs is refused.',
      system: 'offline',
      typed: QUOTE,
      answer: { kind: 'offline' },
    }),
  costsCannotReach: () =>
    start({ name: 'Cannot reach Soirely', note: 'Try again loads it.', system: 'cannotReach' }),
} satisfies Record<string, () => CostsStart>;

export type CostsStateName = keyof typeof STATES;

export const isCostsState = (raw: string | null): raw is CostsStateName =>
  raw != null && Object.hasOwn(STATES, raw);

export function costsStart(raw: CostsStateName): CostsStart {
  return STATES[raw]();
}

export function costsAt(state: CostsStateName, more = ''): string {
  return `/demo/events/${MENU_EVENT}/menu/costs?state=${state}${more}`;
}

const link = (state: CostsStateName): DemoLink => ({
  to: costsAt(state),
  name: STATES[state]().name,
});

export const MENU_COSTS_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Costs: the list and Show unpriced only',
    states: (
      ['costs', 'costsOnlyUnpriced', 'costsAllPriced', 'costsOnlyNone', 'costsEmpty'] as const
    ).map(link),
  },
  {
    name: 'Costs: Save costs',
    states: (
      [
        'costsNoChange',
        'costsInvalid',
        'costsRefused',
        'costsRefusedLast',
        'costsSaved',
        'costsCurrency',
        'costsRemovedOffline',
        'costsLeave',
      ] as const
    ).map(link),
  },
  {
    name: 'Costs: other members, and the system’s states',
    states: [
      ...(['costsLive', 'costsLoading', 'costsOffline', 'costsCannotReach'] as const).map(link),
      { to: costsAt('costs', '&budget=no'), name: 'Costs, without budget.read: not found' },
      { to: costsAt('costs', '&manage=no'), name: 'Costs, without menu.manage: not found' },
    ],
  },
];
