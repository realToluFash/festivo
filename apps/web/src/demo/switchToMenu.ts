import { type CostLine, CURRENCY, LOCALE } from './budget.ts';
import { type DemoGroup, budgetAt } from './budgetSample.ts';
import { menuLineOf, perHeadNamed } from './menuLine.ts';

export type SwitchRefusal = 'gone' | 'currency' | 'failed';

export const SWM = {
  action: 'Cost it from the menu instead',
  switched: (name: string, rate: string) =>
    `${name} is costed from the menu now. Its rate of ${rate} a head is gone.`,
  back: (name: string, rate: string) => `${name} is back at ${rate} a head.`,
  refused: {
    gone: (name: string) => `Not put back. ${name} is no longer on the budget.`,
    currency: () => 'Not put back. The event’s currency has changed since.',
    failed: () => 'Not put back. Check your connection and try again.',
  },
  guard:
    'Demo only: a viewer without budget.manage. No role on main reaches this today, so it is a guard: the lines keep no action if a role ever holds budget.read alone.',
} as const;

/** A rate as the locale writes it, with no minor unit when it has none (CLDR). */
export function rateOf(minor: number, currency = CURRENCY, locale = LOCALE): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);
}

export const canSwitch = (line: CostLine): boolean => line.basis === 'perHead';

export function switchedOf(line: CostLine): CostLine {
  return { ...line, basis: 'fromMenu', rate: 0, menu: 'average' };
}

/** Add a cost offers the switch only when the hint names exactly one line. */
export function onlyPerHeadCatering(lines: readonly CostLine[]): CostLine | null {
  const named = perHeadNamed(lines);

  return named.length === 1 ? (named[0] ?? null) : null;
}

const SWITCH_LINE: CostLine = {
  id: 'dinner',
  name: 'Catering',
  category: 'catering',
  basis: 'perHead',
  rate: 4800,
};

export const SWITCH_OPENED: Readonly<Record<string, string>> = {
  switch_opened: SWITCH_LINE.id,
  switch_second_menu: SWITCH_LINE.id,
  switch_read_only: SWITCH_LINE.id,
  switch_per_table: 'centre',
};

/** sc-173259: Catering is the only cost; another session removes it while Undo has focus. */
export const SWITCH_EMPTYING = 'switch_emptying';
export const SWITCH_EMPTIED = 'switch_emptied';
export const EMPTIED_AFTER_MS = 2500;

export const SWITCH_DONE: Readonly<Record<string, SwitchRefusal | null>> = {
  switch_done: null,
  switch_undo_gone: 'gone',
  switch_undo_currency: 'currency',
  switch_undo_failed: 'failed',
  [SWITCH_EMPTYING]: null,
  [SWITCH_EMPTIED]: null,
};

export const SWITCH_STATES: readonly string[] = [
  ...Object.keys(SWITCH_OPENED),
  ...Object.keys(SWITCH_DONE),
];

export const isSwitchState = (state: string): boolean => SWITCH_STATES.includes(state);

export function switchLinesOf(state: string, lines: readonly CostLine[]): CostLine[] {
  if (state === SWITCH_EMPTIED) return [];
  if (state === SWITCH_EMPTYING) return [switchedOf(SWITCH_LINE)];
  const own = lines.map((one) => (one.id === SWITCH_LINE.id ? { ...SWITCH_LINE } : one));
  if (state === 'switch_second_menu') return [...own, menuLineOf('average', 'Dinner')];
  if (state === 'switch_undo_gone') return own.filter((one) => one.id !== SWITCH_LINE.id);
  if (Object.hasOwn(SWITCH_DONE, state))
    return own.map((one) => (one.id === SWITCH_LINE.id ? switchedOf(one) : one));

  return own;
}

const at = budgetAt;

export const SWITCH_PAGES: DemoGroup = {
  name: 'A Per head catering line costed from the menu instead (sc-164563, BudgetSwitchToMenu)',
  states: [
    {
      to: at('switch_opened'),
      name: 'An opened Per head line, with Cost it from the menu instead',
    },
    { to: at('switch_done'), name: 'Switched: the row lit, the sentence and Undo focused' },
    {
      to: at('switch_undo_gone'),
      name: 'Switched, then removed in another tab: press Undo, refused',
    },
    {
      to: at(SWITCH_EMPTYING),
      name: 'Switched the only cost, then removed in another tab: Costs empties, Undo keeps focus',
    },
    {
      to: at(SWITCH_EMPTIED),
      name: 'Switched the only cost, removed in another tab: the bar above the first card, Undo focused',
    },
    {
      to: at('switch_undo_currency'),
      name: 'Switched, then the event’s currency changed: press Undo, refused',
    },
    {
      to: at('switch_undo_failed'),
      name: 'Switched, then the connection drops: press Undo, Undo stays to try again',
    },
    {
      to: at('switch_second_menu'),
      name: 'Dinner already from the menu: press the action, refused',
    },
    { to: at('switch_per_table'), name: 'An opened Per table line: no action' },
    {
      to: at('switch_read_only'),
      name: 'Without budget.manage (a guard no role reaches): the opened line has no action, no plan line',
    },
    {
      to: at('add_cost_menu_one'),
      name: 'Add a cost: one Per head Catering line, the action under the hint',
    },
    { to: at('add_cost_menu'), name: 'Add a cost: two Per head Catering lines, no action' },
  ],
};
