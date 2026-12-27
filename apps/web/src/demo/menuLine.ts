import { type CostLine, LOCALE, money } from './budget.ts';
import { type DemoGroup, budgetAt } from './budgetSample.ts';

export interface MenuVariant {
  name: string;
  cost: number | null;
  forChildren: boolean;
  guests: number;
}

export interface MenuDish {
  name: string;
  cost: number | null;
  guests: number;
  variants?: readonly MenuVariant[];
}

export interface MenuCourse {
  name: string;
  dishes: readonly MenuDish[];
  kitchen: number;
  skipped: number;
}

export interface NoPick {
  notChosen: number;
  needsHost: number;
  menuChanged: number;
  notNamed: number;
}

export interface MenuSample {
  courses: readonly MenuCourse[];
  noPick: NoPick;
  /** sc-84's extra heads: its upper head count less the number coming. */
  extra: number;
  /** Companions waiting on their guest's answer, inside `extra`. */
  waiting: number;
  coming: number;
  /** The event's currency; the sample wedding's is the budget's own. */
  currency?: string;
}

export const MW = {
  basis: 'From the menu',
  rate: 'From the menu · each dish’s cost per cover',
  coming: (n: number) => `${n} coming`,
  openMenu: 'Open the menu',
  howCosted: 'How it is costed',
  noMenu: 'No menu yet',
  nobody: 'Nobody has said yes yet',
  dish: 'Dish',
  guests: 'Guests',
  cost: 'Cost',
  subtotal: 'Subtotal',
  kitchen: 'Kitchen’s choice',
  skipped: 'Skipped',
  noCost: 'No cost',
  theAverage: 'the course’s average',
  noCostYet: 'No cost yet · not counted',
  noAverage: 'No average yet · not counted',
  setCost: 'Set its cost',
  atAverage: 'Costed at the course’s average',
  notChosen: 'Not chosen',
  needsHost: 'Needs the host',
  menuChanged: 'Menu changed',
  notNamed: 'Not yet named',
  subtotalFor: (course: string) => `Subtotal for ${course}`,
  opened: 'Its cost comes from the menu, so it takes no rate here.',
  refused: 'The budget already has a cost from the menu.',
  notBack: 'Not put back. The budget already has a cost from the menu.',
  picked:
    'No rate on this line. It adds up each dish’s cost from the menu, so there is one place to change a price.',
  onBudget: 'On the budget',
  taken: (name: string) =>
    `Already on the budget as ${name}. One line holds the menu, so no cover is counted twice.`,
  picksIn: (picks: number, room: number) =>
    `Each dish’s cost per cover, from the menu: ${picks} of ${room} picks in.`,
} as const;

const LIST = new Intl.ListFormat(LOCALE, { style: 'long', type: 'conjunction' });

export const listOf = (names: readonly string[]): string => LIST.format(names);

/** Half up to the minor unit (ISO 4217); the course's average itself is never rounded. */
export const roundHalfUp = (minor: number): number => Math.round(Number(minor.toFixed(6)));

type Average =
  | { priced: true; minor: number }
  | { priced: false; why: 'unpriced'; dishes: readonly string[] }
  | { priced: false; why: 'children' };

export function dishEntry(dish: MenuDish): { minor: number | null } | null {
  if (dish.variants == null || dish.variants.length === 0) return { minor: dish.cost };
  const everyone = dish.variants.filter((one) => !one.forChildren);
  if (everyone.length === 0) return null;
  if (everyone.some((one) => one.cost == null)) return { minor: null };

  return { minor: everyone.reduce((sum, one) => sum + (one.cost ?? 0), 0) / everyone.length };
}

export function averageOf(course: MenuCourse): Average {
  const entries = course.dishes
    .map((dish) => ({ dish, entry: dishEntry(dish) }))
    .filter((one) => one.entry != null);
  if (entries.length === 0) return { priced: false, why: 'children' };
  const unpriced = entries.filter((one) => one.entry?.minor == null).map((one) => one.dish.name);
  if (unpriced.length > 0) return { priced: false, why: 'unpriced', dishes: unpriced };

  return {
    priced: true,
    minor: entries.reduce((sum, one) => sum + (one.entry?.minor ?? 0), 0) / entries.length,
  };
}

export interface TableRow {
  kind: 'dish' | 'head' | 'variant' | 'kitchen' | 'skipped' | 'group' | 'average';
  name: string;
  guests: number | null;
  /** The cost per cover, unrounded for the average; null where there is none. */
  cost: number | null;
  subtotal: number | null;
  unpriced?: boolean;
}

export interface CourseTable {
  name: string;
  average: Average;
  rows: readonly TableRow[];
  guests: number;
  subtotal: number;
  noCost: readonly { name: string; guests: number }[];
  noAverage: number;
}

function costed(name: string, guests: number, cost: number | null): TableRow {
  return cost == null
    ? { kind: 'dish', name, guests, cost: null, subtotal: null, unpriced: true }
    : { kind: 'dish', name, guests, cost, subtotal: roundHalfUp(guests * cost) };
}

export function tableOf(course: MenuCourse, noPick: NoPick): CourseTable {
  const average = averageOf(course);
  const rows: TableRow[] = [];
  const noCost: { name: string; guests: number }[] = [];
  const atAverage = (kind: TableRow['kind'], name: string, guests: number): TableRow =>
    average.priced
      ? { kind, name, guests, cost: average.minor, subtotal: roundHalfUp(guests * average.minor) }
      : { kind, name, guests, cost: null, subtotal: null, unpriced: true };

  for (const dish of course.dishes) {
    if (dish.variants == null || dish.variants.length === 0) {
      rows.push(costed(dish.name, dish.guests, dish.cost));
      if (dish.cost == null) noCost.push({ name: dish.name, guests: dish.guests });
      continue;
    }
    rows.push({ kind: 'head', name: dish.name, guests: null, cost: null, subtotal: null });
    for (const variant of dish.variants) {
      rows.push({ ...costed(variant.name, variant.guests, variant.cost), kind: 'variant' });
      if (variant.cost == null)
        noCost.push({ name: `${dish.name} · ${variant.name}`, guests: variant.guests });
    }
  }
  if (course.kitchen > 0) rows.push(atAverage('kitchen', MW.kitchen, course.kitchen));
  if (course.skipped > 0)
    rows.push({
      kind: 'skipped',
      name: MW.skipped,
      guests: course.skipped,
      cost: null,
      subtotal: null,
    });
  const four = (
    [
      [MW.notChosen, noPick.notChosen],
      [MW.needsHost, noPick.needsHost],
      [MW.menuChanged, noPick.menuChanged],
      [MW.notNamed, noPick.notNamed],
    ] as const
  ).filter(([, n]) => n > 0);
  if (four.length > 0 && average.priced)
    rows.push({ kind: 'group', name: MW.atAverage, guests: null, cost: null, subtotal: null });
  for (const [name, n] of four) rows.push(atAverage('average', name, n));

  const noPickAll = noPick.notChosen + noPick.needsHost + noPick.menuChanged + noPick.notNamed;

  return {
    name: course.name,
    average,
    rows,
    guests: rows.reduce((sum, row) => sum + (row.kind === 'head' ? 0 : (row.guests ?? 0)), 0),
    subtotal: rows.reduce((sum, row) => sum + (row.subtotal ?? 0), 0),
    noCost,
    noAverage: average.priced ? 0 : course.kitchen + noPickAll,
  };
}

export interface MenuFigures {
  tables: readonly CourseTable[];
  confirmed: number;
  potential: number;
  coming: number;
  room: number;
  picksIn: number;
}

export function figuresOf(sample: MenuSample): MenuFigures {
  const courses = sample.courses.filter((one) => one.dishes.length > 0);
  const tables = courses.map((one) => tableOf(one, sample.noPick));
  const confirmed = tables.reduce((sum, one) => sum + one.subtotal, 0);
  const upper = tables.reduce(
    (sum, one) => sum + (one.average.priced ? roundHalfUp(sample.extra * one.average.minor) : 0),
    0,
  );
  const { notChosen, needsHost, menuChanged, notNamed } = sample.noPick;
  const room = sample.coming - notNamed;

  return {
    tables,
    confirmed,
    potential: confirmed + upper,
    coming: sample.coming,
    room,
    picksIn: room - notChosen - needsHost - menuChanged,
  };
}

const part = (n: number, words: string): string | null => (n > 0 ? `${n} ${words}` : null);

export function averageSentence(sample: MenuSample): string | null {
  const { notChosen, needsHost, menuChanged, notNamed } = sample.noPick;
  const parts = [
    part(notChosen, 'haven’t chosen'),
    part(needsHost, 'waiting on you to choose'),
    part(menuChanged, `whose dish changed`),
    part(notNamed, 'not yet named'),
  ].filter((one) => one != null);

  return parts.length === 0 ? null : `${MW.atAverage}: ${parts.join(', ')}.`;
}

export function leftOutSentence(sample: MenuSample, figures: MenuFigures): string | null {
  const parts: string[] = [];
  for (const table of figures.tables)
    for (const one of table.noCost)
      if (one.guests > 0) parts.push(`${one.guests} on ${one.name} (no cost yet)`);
  for (const table of figures.tables) {
    if (table.noAverage === 0 || table.average.priced) continue;
    const why =
      table.average.why === 'children'
        ? 'no dish is for everyone'
        : table.average.dishes.length === 1
          ? 'a dish has no cost'
          : `${table.average.dishes.length} dishes have no cost`;
    parts.push(`${table.noAverage} on ${table.name} (no average yet: ${why})`);
  }
  if (sample.waiting > 0)
    parts.push(
      `${sample.waiting} ${sample.waiting === 1 ? 'companion' : 'companions'} waiting on their guest’s answer (in the upper figure)`,
    );

  return parts.length === 0 ? null : `Not counted yet: ${parts.join(', ')}.`;
}

export function captionWhy(table: CourseTable): string | null {
  if (table.average.priced) return null;
  if (table.average.why === 'children')
    return `No average yet: no dish on ${table.name} is for everyone.`;
  const names = table.average.dishes;

  return `No average yet: ${listOf(names)} ${names.length === 1 ? 'has' : 'have'} no cost.`;
}

export function waitingLine(waiting: number): string | null {
  if (waiting === 0) return null;

  return waiting === 1
    ? '1 companion waiting on their guest’s answer: not in this figure, counted in the upper one at each course’s average.'
    : `${waiting} companions waiting on their guest’s answer: not in this figure, counted in the upper one at each course’s average.`;
}

/** The priced Per head lines in Catering that the hint names, and the switch reads. */
export function perHeadNamed(lines: readonly CostLine[]): CostLine[] {
  return lines.filter(
    (one) => one.category === 'catering' && one.basis === 'perHead' && one.rate != null,
  );
}

export function perHeadHint(lines: readonly CostLine[]): string | null {
  const named = perHeadNamed(lines).map((one) => `${one.name}, ${money(one.rate ?? 0)} a head`);
  if (named.length === 0) return null;

  // Each "name, rate" is set off by commas, so the list's own comma is not doubled.
  const listed = LIST.formatToParts(named)
    .map((one, index, all) =>
      one.type === 'element' && all[index + 1]?.value.startsWith(',') !== true
        ? `${one.value},`
        : one.value,
    )
    .join('');

  return `${listed} ${named.length === 1 ? 'is' : 'are'} also on the budget, so the same guests may be counted twice.`;
}

// The sample wedding's menu: 167 coming, 2 of them companions not yet named, so See picks' room is 165.
const STARTERS = (fish: number | null, soup = 50): MenuCourse => ({
  name: 'Starters',
  dishes: [
    { name: 'Pepper soup', cost: 950, guests: soup },
    { name: 'Prawn cocktail', cost: 1200, guests: 30 },
    { name: 'Garden salad', cost: 800, guests: 20 },
    {
      name: 'Small chops',
      cost: null,
      guests: 0,
      variants: [
        { name: 'Meat', cost: 1100, forChildren: false, guests: 15 },
        { name: 'Fish', cost: fish, forChildren: false, guests: 10 },
        { name: 'Kids’ platter', cost: 600, forChildren: true, guests: 6 },
      ],
    },
  ],
  kitchen: 4,
  skipped: 2,
});

const MAINS = (beef: number, chicken: number): MenuCourse => ({
  name: 'Mains',
  dishes: [
    { name: 'Jollof rice with chicken', cost: 4200, guests: chicken },
    { name: 'Beef suya', cost: 4800, guests: beef },
    { name: 'Sea bass with plantain', cost: 5500, guests: 0 },
  ],
  kitchen: 10,
  skipped: 0,
});

const DESSERTS = (tart: number | null, sorbet: number | null, more: number): MenuCourse => ({
  name: 'Desserts',
  dishes: [
    { name: 'Puff-puff sundae', cost: 900, guests: 60 + more },
    { name: 'Vegan tart', cost: tart, guests: 12 },
    { name: 'Sorbet', cost: sorbet, guests: 50 + more },
  ],
  kitchen: 0,
  skipped: 5,
});

const CHILDREN_DESSERTS: MenuCourse = {
  name: 'Desserts',
  dishes: [
    {
      name: 'Ice cream',
      cost: null,
      guests: 0,
      variants: [
        { name: 'Vanilla', cost: 400, forChildren: true, guests: 70 },
        { name: 'Chocolate', cost: 450, forChildren: true, guests: 62 },
      ],
    },
  ],
  kitchen: 0,
  skipped: 5,
};

const FOUR: NoPick = { notChosen: 20, needsHost: 3, menuChanged: 5, notNamed: 2 };

export type MenuSampleKey =
  | 'worked'
  | 'average'
  | 'notCounted'
  | 'twoUnpriced'
  | 'variant'
  | 'children'
  | 'noMenu'
  | 'nobody'
  | 'naira';

/** AC's worked mains: 167 coming, 100 on £48, 37 on £42, 10 kitchen's choice, 20 not chosen. */
const WORKED: MenuSample = {
  courses: [STARTERS(1300, 60), MAINS(100, 37), DESSERTS(850, 600, 10)],
  noPick: { notChosen: 20, needsHost: 0, menuChanged: 0, notNamed: 0 },
  extra: 15,
  waiting: 0,
  coming: 167,
};

const AVERAGE: MenuSample = {
  courses: [STARTERS(1300), MAINS(100, 27), DESSERTS(850, 600, 5)],
  noPick: FOUR,
  extra: 15,
  waiting: 0,
  coming: 167,
};

/** An NGN event's menu: six-figure costs per cover and seven-figure subtotals, the widest the table holds (sc-163895, #180041). */
const NAIRA_PER_POUND = 1950;

function inNaira(course: MenuCourse): MenuCourse {
  const naira = (cost: number | null): number | null =>
    cost == null ? null : cost * NAIRA_PER_POUND;

  return {
    ...course,
    dishes: course.dishes.map((dish) => ({
      ...dish,
      cost: naira(dish.cost),
      ...(dish.variants == null
        ? {}
        : { variants: dish.variants.map((one) => ({ ...one, cost: naira(one.cost) })) }),
    })),
  };
}

export const MENU_SAMPLES: Readonly<Record<MenuSampleKey, MenuSample>> = {
  worked: WORKED,
  average: AVERAGE,
  notCounted: {
    ...AVERAGE,
    courses: [STARTERS(1300), MAINS(100, 27), DESSERTS(null, 600, 5)],
    waiting: 4,
  },
  twoUnpriced: {
    ...AVERAGE,
    courses: [STARTERS(1300), MAINS(100, 27), DESSERTS(null, null, 5)],
    waiting: 4,
  },
  variant: { ...AVERAGE, courses: [STARTERS(null), MAINS(100, 27), DESSERTS(850, 600, 5)] },
  children: { ...AVERAGE, courses: [STARTERS(1300), MAINS(100, 27), CHILDREN_DESSERTS] },
  noMenu: { ...AVERAGE, courses: [] },
  naira: { ...AVERAGE, courses: AVERAGE.courses.map(inNaira), currency: 'NGN' },
  nobody: {
    courses: [
      { ...STARTERS(1300), dishes: STARTERS(1300).dishes.map(empty), kitchen: 0, skipped: 0 },
      { ...MAINS(0, 0), kitchen: 0 },
      { ...DESSERTS(850, 600, 0), dishes: DESSERTS(850, 600, 0).dishes.map(empty), skipped: 0 },
    ],
    noPick: { notChosen: 0, needsHost: 0, menuChanged: 0, notNamed: 0 },
    extra: 182,
    waiting: 0,
    coming: 0,
  },
};

function empty(dish: MenuDish): MenuDish {
  return {
    ...dish,
    guests: 0,
    ...(dish.variants == null
      ? {}
      : { variants: dish.variants.map((one) => ({ ...one, guests: 0 })) }),
  };
}

export const MENU_LINE_ID = 'menu';

export function menuLineOf(menu: MenuSampleKey, name = 'Wedding breakfast'): CostLine {
  return { id: MENU_LINE_ID, name, category: 'catering', basis: 'fromMenu', rate: 0, menu };
}

export const sampleOf = (line: CostLine): MenuSample => MENU_SAMPLES[line.menu ?? 'average'];

export const MENU_STATES: Readonly<Record<string, MenuSampleKey>> = {
  menu_line: 'worked',
  menu_average: 'average',
  menu_not_counted: 'notCounted',
  menu_two_unpriced: 'twoUnpriced',
  menu_variant_unpriced: 'variant',
  menu_children_only: 'children',
  menu_cannot_set: 'notCounted',
  menu_no_menu: 'noMenu',
  menu_nobody: 'nobody',
  menu_ngn: 'naira',
  menu_opened: 'average',
  menu_removed: 'average',
  menu_undo_refused: 'average',
  add_cost_menu_taken: 'average',
};

export const ADD_MENU_STATES: readonly string[] = [
  'add_cost_menu',
  'add_cost_menu_picked',
  'add_cost_menu_one',
  'add_cost_menu_taken',
  'add_cost_menu_refused',
  'add_cost_menu_blank',
];

export const isMenuState = (state: string): boolean =>
  Object.hasOwn(MENU_STATES, state) || ADD_MENU_STATES.includes(state);

export function menuHeads(state: string): { coming: number; ifAllCome: number } {
  const sample = MENU_SAMPLES[MENU_STATES[state] ?? 'average'];

  return { coming: sample.coming, ifAllCome: sample.coming + sample.extra };
}

export const canSetCost = (state: string): boolean => state !== 'menu_cannot_set';

const at = budgetAt;

export const MENU_LINE_PAGES: DemoGroup = {
  name: 'A catering line from the menu (sc-163895, BudgetMenuLine and AddCost-FromTheMenu)',
  states: [
    { to: at('menu_line'), name: 'Everything costed: the AC’s mains, 167 coming, £7,804.00' },
    { to: at('menu_line', { costed: 'open' }), name: 'The same, How it is costed open' },
    {
      to: at('menu_average'),
      name: 'Costed at the course’s average: not chosen, waiting on you, dish changed, not yet named',
    },
    { to: at('menu_average', { costed: 'open' }), name: 'The same, How it is costed open' },
    {
      to: at('menu_not_counted', { costed: 'open' }),
      name: 'Not counted yet: Vegan tart has no cost, so Desserts has no average; 4 companions waiting',
    },
    {
      to: at('menu_two_unpriced', { costed: 'open' }),
      name: 'Two dishes with no cost: Vegan tart and Sorbet',
    },
    {
      to: at('menu_variant_unpriced', { costed: 'open' }),
      name: 'A variant with no cost: Small chops · Fish',
    },
    {
      to: at('menu_children_only', { costed: 'open' }),
      name: 'Every dish on Desserts Children only',
    },
    {
      to: at('menu_cannot_set', { costed: 'open' }),
      name: 'Read by a role that may not set a dish’s cost: no Set its cost',
    },
    { to: at('menu_no_menu'), name: 'No menu yet, with Open the menu' },
    { to: at('menu_nobody'), name: 'Nobody has said yes yet: £0.00, the upper figure still adds' },
    {
      to: at('menu_ngn', { costed: 'open' }),
      name: 'The menu line alone in NGN: six-figure costs, How it is costed open (open at 320 to see the columns hold). The budget around it stays the sample wedding’s, in pounds',
    },
    { to: at('menu_opened'), name: 'Opened by its name: Cancel and Remove, no rate' },
    { to: at('menu_removed'), name: 'Removed, with Undo' },
    {
      to: at('menu_undo_refused'),
      name: 'Removed, then a cost from the menu added in another tab: press Undo',
    },
    {
      to: at('add_cost_menu'),
      name: 'Add a cost: From the menu offered, two Per head Catering lines',
    },
    { to: at('add_cost_menu_picked'), name: 'Add a cost: From the menu picked, no rate field' },
    { to: at('add_cost_menu_one'), name: 'Add a cost: one Per head Catering line beside it' },
    { to: at('add_cost_menu_taken'), name: 'Add a cost: From the menu already on the budget' },
    {
      to: at('add_cost_menu_refused'),
      name: 'Add a cost: refused by the server, one added in another tab',
    },
    { to: at('add_cost_menu_blank'), name: 'Add a cost: From the menu, What it is blank on Add' },
  ],
};
