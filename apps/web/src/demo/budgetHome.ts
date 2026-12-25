import {
  type CostLine,
  COST_LINES,
  CURRENCY,
  DAYS,
  HEADS,
  TABLES,
  lineState,
  money,
  whole,
} from './budget.ts';
import { type CeilingKey, CEILINGS, budgetAt, ceilingState } from './budgetSample.ts';
import { type DemoGroup } from './budgetSample.ts';
import { type CeilingState } from './BudgetParts.tsx';
import { type Category } from './vendors.ts';
import { NO_COSTS_STATES, exampleIn, typedMinor } from './quotes.ts';
import {
  ADD_MENU_STATES,
  MENU_LINE_PAGES,
  MENU_SAMPLES,
  MENU_STATES,
  MW,
  figuresOf,
  menuHeads,
  menuLineOf,
  sampleOf,
} from './menuLine.ts';
import { headlineOf, ratesSample } from './staffRates.ts';
import { SWITCH_PAGES, isSwitchState, switchLinesOf } from './switchToMenu.ts';
import { CATEGORY_WORDS } from './vendorsWords.ts';

/** The Budget home's states (spec §9: the Web board, the Ceiling board, and the margin and templates states drawn on the home). */
export const WEB_STATES = [
  'populated',
  'first_time',
  'loading',
  'zero_heads',
  'all_priced',
  'live_heads',
  'one_figure',
  'live_upper',
  'live_upper_down',
  'not_live',
  'failed',
  'not_found',
  'read_only',
  'rate_editing',
  'rate_blank',
  'rate_invalid',
  'rate_decimals',
  'rate_saving',
  'rate_saved',
  'rate_failed',
  'add_price',
  'removed_priced',
  'removed_not_priced',
  'removed_nothing_yet',
  'removed_last',
  'removed_last_currency',
  'removed_last_expired',
  'undo_refused_currency',
  'undo_refused_expired',
  'removed_emptying',
  'removed_filling',
  'add_cost',
  'add_cost_blank',
  'add_cost_fixed',
  'add_cost_staff',
  'add_cost_failed',
  'add_cost_long_name',
  'add_cost_long_note',
  'add_cost_refused',
  'add_cost_negative',
  'add_cost_nan',
  'add_cost_decimals',
  'add_cost_adding',
  'add_cost_added',
] as const;

export const CEILING_STATES = [
  'ceiling_within',
  'ceiling_close',
  'ceiling_overif',
  'ceiling_over',
  'ceiling_none',
  'ceiling_set',
  'ceiling_change',
  'ceiling_negative',
  'ceiling_currency',
  'ceiling_nan',
  'ceiling_decimals',
  'ceiling_saved',
  'ceiling_cleared',
  'rate_warning',
  'ceiling_categories_only',
  'ceiling_live_set',
  'ceiling_live_changed',
  'ceiling_live_cleared',
  'ceiling_saving',
  'ceiling_refused',
  'ceiling_cleared_one',
  'ceiling_no_costs',
  'rate_warning_category',
  'rate_down_while_over',
  'rate_first_price',
] as const;

export const MARGIN_STATES = [
  'margin',
  'margin_before_paid',
  'markup',
  'markup_negative',
  'markup_cap',
  'markup_decimals',
  'markup_nan',
  'margin_zero_price',
  'price_negative',
  'price_decimals',
  'margin_live',
  'margin_unset',
  'fee_priced',
  'fee_beside_not_priced',
  'free',
  'margin_locked',
] as const;

export const HOME_TEMPLATE_STATES = ['nothing_to_start', 'save_taken', 'save_blank', 'save_long'];

export const DUE_NOW_STATES = [
  'due_now',
  'due_marked',
  'due_changed',
  'due_refused',
  'due_done',
  'due_read_only',
  'due_several',
  'due_refused_paid',
  'due_refused_plan',
  'due_done_several',
  'due_done_long',
  'due_done_one_word',
  'due_not_found',
  'due_loading',
  'due_failed',
] as const;

/** sc-164881: the Staff line opened in place, removed, put back or refused, and Add a cost after. */
export const STAFF_LINE_STATES = [
  'staff_opened',
  'staff_erased',
  'staff_erased_range',
  'staff_erased_no_line',
  'staff_erased_only',
  'staff_removed',
  'staff_removed_taken',
  'staff_undo_refused',
  'staff_add_cost',
  'staff_add_cost_picked',
] as const;

export const HOME_STATES: readonly string[] = [
  ...WEB_STATES,
  ...STAFF_LINE_STATES,
  ...CEILING_STATES,
  ...MARGIN_STATES,
  ...HOME_TEMPLATE_STATES,
  ...DUE_NOW_STATES,
];

export interface Heads {
  coming: number;
  ifAllCome: number;
}

export function lineAmounts(line: CostLine, heads: Heads): { settled: number; ifAll: number } {
  if (lineState(line) !== 'priced' || line.rate == null) return { settled: 0, ifAll: 0 };
  switch (line.basis) {
    case 'perHead':
      return { settled: line.rate * heads.coming, ifAll: line.rate * heads.ifAllCome };
    case 'perDay':
      return { settled: line.rate * DAYS, ifAll: line.rate * DAYS };
    case 'perTable':
      return { settled: line.rate * TABLES, ifAll: line.rate * TABLES };
    case 'perStaffHour': {
      const staff = headlineOf(ratesSample()).total;

      return { settled: staff, ifAll: staff };
    }
    case 'fromMenu': {
      // The NGN sample shows the menu line's own figures; the budget around it stays the sample wedding's, in pounds.
      const sample = sampleOf(line);
      const menu = figuresOf(sample.currency == null ? sample : MENU_SAMPLES.average);

      return { settled: menu.confirmed, ifAll: menu.potential };
    }
    default:
      return { settled: line.rate, ifAll: line.rate };
  }
}

export function sumLines(
  lines: readonly CostLine[],
  heads: Heads,
): { settled: number; ifAll: number; notPriced: number } {
  return lines.reduce(
    (sum, line) => {
      const each = lineAmounts(line, heads);

      return {
        settled: sum.settled + each.settled,
        ifAll: sum.ifAll + each.ifAll,
        notPriced: sum.notPriced + (lineState(line) === 'notPriced' ? 1 : 0),
      };
    },
    { settled: 0, ifAll: 0, notPriced: 0 },
  );
}

export function headsOf(state: string): Heads {
  if (Object.hasOwn(MENU_STATES, state) || ADD_MENU_STATES.includes(state) || isSwitchState(state))
    return menuHeads(state);
  if (state === 'zero_heads') return { coming: 0, ifAllCome: HEADS.ifAllCome };
  if (state === 'live_heads') return { coming: HEADS.coming + 2, ifAllCome: HEADS.ifAllCome };
  if (state === 'one_figure' || state === 'live_upper_down' || state === 'staff_erased')
    return { coming: HEADS.coming, ifAllCome: HEADS.coming };
  if (state === 'live_upper') return { coming: HEADS.coming, ifAllCome: HEADS.coming + 1 };

  return { coming: HEADS.coming, ifAllCome: HEADS.ifAllCome };
}

const GUESTS_CHANGED = 'The guest counts changed';

/** sc-160227: the settled total stayed, so the line says how the printed upper figure moved. */
export function upperWords(opening: string, before: number, after: number): string {
  const moved = Math.round(after / 100) - Math.round(before / 100);
  if (moved === 0) return `${opening}, so the total is the same.`;

  return `${opening}, so the settled total is the same and the upper figure went ${moved > 0 ? 'up' : 'down'} by ${whole(Math.abs(moved) * 100)}.`;
}

/** An invited guest with no reply is added on the one-figure card, then recorded Not coming. */
export function upperLiveWords(state: string): string | null {
  const ifAll = (heads: string) => sumLines(linesOf(state), headsOf(heads)).ifAll;
  if (state === 'live_upper')
    return upperWords(GUESTS_CHANGED, ifAll('one_figure'), ifAll('live_upper'));
  if (state === 'live_upper_down')
    return upperWords(GUESTS_CHANGED, ifAll('live_upper'), ifAll('live_upper_down'));

  return null;
}

export const isStaffErased = (state: string) =>
  state === 'staff_erased' ||
  state === 'staff_erased_range' ||
  state === 'staff_erased_no_line' ||
  state === 'staff_erased_only';

export function linesOf(state: string): CostLine[] {
  const lines = COST_LINES.map((line) => ({ ...line }));
  const set = (id: string, rate: number | null) => {
    const line = lines.find((one) => one.id === id);
    if (line != null) line.rate = rate;
  };

  if (state === 'all_priced' || isStaffErased(state) || FEE_STATES.includes(state)) {
    set('arch', state === 'fee_beside_not_priced' ? null : 45000);
    set('shuttle', 40000);
  }
  if (FEE_STATES.includes(state)) lines.push({ ...FEE_LINE });
  if (state === 'rate_saved') set('dinner', 7000);
  if (state === 'removed_priced') return lines.filter((one) => one.id !== 'dj');
  if (state === 'removed_not_priced') return lines.filter((one) => one.id !== 'arch');
  if (state === 'removed_nothing_yet') return lines.filter((one) => one.id !== 'centre');
  if (state === REMOVED_EMPTYING) return lines.filter((one) => one.id === 'drinks');
  if (state === REMOVED_FILLING) return [];
  if (
    state === 'first_time' ||
    state === 'nothing_to_start' ||
    LAST_REMOVED.includes(state) ||
    NO_COSTS_STATES.includes(state)
  )
    return [];
  if (state === 'add_cost_added') return [...lines, { ...WELCOME_DRINKS }];
  if (state === 'staff_line' || state === 'staff_opened') return [...lines, { ...STAFF_LINE }];
  if (state === 'staff_erased_no_line') return lines;
  if (state === 'staff_erased_only') return [{ ...STAFF_LINE, erased: true }];
  if (isStaffErased(state)) return [...lines, { ...STAFF_LINE, erased: true }];
  if (state === 'add_cost_menu_one') return lines.filter((one) => one.id !== 'drinks');
  if (isSwitchState(state)) return switchLinesOf(state, lines);
  const menu = MENU_STATES[state];
  if (menu != null) {
    const name = state === 'menu_undo_refused' ? 'Catering' : undefined;
    const withMenu = lines.map((one) => (one.id === 'dinner' ? menuLineOf(menu, name) : one));

    return state === 'menu_removed' ? withMenu.filter((one) => one.basis !== 'fromMenu') : withMenu;
  }

  return lines;
}

/** The ceilings a state starts with: the sample's, one of the Ceiling board's four for the whole event, or none. */
export function ceilingsOf(state: string): Partial<Record<CeilingKey, number>> {
  const whole = { ceiling_within: 2600000, ceiling_close: 2400000, ceiling_over: 1900000 }[
    state as 'ceiling_within' | 'ceiling_close' | 'ceiling_over'
  ];

  if (['ceiling_none', 'ceiling_set', 'ceiling_cleared', 'ceiling_live_cleared'].includes(state))
    return {};
  if (state === 'ceiling_saved') return { ...CEILINGS, hire: 0 };
  if (state === 'ceiling_categories_only') return { catering: 1300000, flowers: 150000 };
  if (state === 'staff_erased_only') return { whole: 2200000, staffing: 160000 };
  if (isStaffErased(state) && state !== 'staff_erased_no_line')
    return { ...CEILINGS, staffing: 160000 };
  if (state === 'ceiling_cleared_one') return { whole: 2200000, catering: 1300000 };
  if (state === 'ceiling_no_costs') return { ...CEILINGS, hire: 0, other: 50000 };
  if (state === 'ceiling_live_changed') return { ...CEILINGS, whole: 2400000 };
  if (state === 'rate_warning_category' || state === 'rate_first_price')
    return { ...CEILINGS, whole: 2600000 };
  if (whole != null) return { ...CEILINGS, whole };

  return { ...CEILINGS };
}

export function ceilingOf(
  key: CeilingKey,
  ceiling: number,
  lines: readonly CostLine[],
  heads: Heads,
): { state: CeilingState; settled: number; ifAll: number } {
  const sum = sumLines(
    key === 'whole' ? lines : lines.filter((line) => line.category === key),
    heads,
  );

  return { state: ceilingState(sum.settled, sum.ifAll, ceiling), ...sum };
}

export const CEILING_KEYS: readonly CeilingKey[] = [
  'whole',
  ...(Object.keys(CATEGORY_WORDS) as Category[]),
];

export function ceilingName(key: CeilingKey): string {
  return key === 'whole' ? 'Whole event' : CATEGORY_WORDS[key];
}

// The checks that run on Save, at the field, before anything is sent (sc-83, sc-90, sc-92).
export function minorOf(typed: string, currency = CURRENCY): number {
  const found = typedMinor(typed.trim().replace(/^£/, ''), currency);

  return 'minor' in found ? found.minor : 0;
}

export function rateProblem(
  typed: string,
  label: 'rate' | 'amount' = 'rate',
  currency = CURRENCY,
): string | null {
  const found = typedMinor(typed, currency);

  if ('minor' in found) return null;
  if (found.wrong === 'blank') return label === 'rate' ? 'Enter the rate.' : 'Enter the amount.';
  if (found.wrong === 'decimals')
    return `That has too many decimal places for this event’s currency. Enter the ${label} like ${exampleIn(12, currency)}.`;

  return 'Enter a rate of 0 or more, in numbers only.';
}

/** A client price (sc-92): 0 or more, sc-83's decimals key; never a markup's words. */
export function priceProblem(typed: string, currency = CURRENCY, removable = false): string | null {
  const found = typedMinor(typed, currency);

  if ('minor' in found || (removable && found.wrong === 'blank')) return null;
  if (found.wrong === 'decimals')
    return `That has too many decimal places for this event’s currency. Enter the price like ${exampleIn(12, currency)}.`;

  return 'Enter a price of 0 or more, in numbers only.';
}

export const WHAT_MAX = 100;
export const NOTE_MAX = 500;

/** Add a cost's two text checks (sc-85), the house over-limit shape. */
export function whatProblem(typed: string): string | null {
  if (typed.trim() === '') return 'Enter what it is.';

  return [...typed.trim()].length > WHAT_MAX
    ? `Shorten what it is to ${WHAT_MAX} characters or fewer.`
    : null;
}

export function noteProblem(typed: string): string | null {
  return [...typed.trim()].length > NOTE_MAX
    ? `Shorten the note to ${NOTE_MAX} characters or fewer.`
    : null;
}

/** The cost Add a cost's sample adds: Welcome drinks, £12.00 a head (Budget-A-Web-More, frame 34). */
export const WELCOME_DRINKS: CostLine = {
  id: 'new-welcome-drinks',
  name: 'Welcome drinks',
  category: 'catering',
  basis: 'perHead',
  rate: 1200,
};

/** sc-101: the Budget's one staff-time line, its amount the Staff rates headline. */
export const STAFF_LINE: CostLine = {
  id: 'staff',
  name: 'Staff',
  category: 'staffing',
  basis: 'perStaffHour',
  rate: 0,
};

export const STAFF_TAKEN = 'The budget already has a staff-time cost.';

export const STAFF_REFUSED = `${STAFF_TAKEN} Choose another way it is counted.`;

export function ceilingProblem(typed: string, currency = CURRENCY): string | null {
  const text = typed.trim();
  const example = exampleIn(20000, currency);

  if (/[€$¥£₦]/.test(text) && !text.startsWith(currency === 'GBP' ? '£' : '\u0000'))
    return `Enter the ceiling in ${currency}, the currency this event uses.`;
  const found = typedMinor(text.replace(/^£/, ''), currency);
  if ('minor' in found || found.wrong === 'blank') return null;
  if (found.wrong === 'negative') return 'The ceiling cannot be below 0. Enter 0 or more.';
  if (found.wrong === 'decimals')
    return `That has too many decimal places for this event’s currency. Enter the ceiling like ${example}.`;

  return `Enter the ceiling as a number, like ${example}.`;
}

function decimalsOf(typed: string): number {
  return typed.includes('.') ? (typed.split('.')[1]?.length ?? 0) : 0;
}

export function markupProblem(typed: string, removable = false): string | null {
  const text = typed.trim();

  if (removable && text === '') return null;
  if (/^[-−]/.test(text))
    return 'A markup cannot be below 0. To sell below cost, enter the price instead.';
  if (!/^\d+(\.\d+)?$/.test(text)) return 'Enter the markup as a number, like 12.5.';
  if (decimalsOf(text) > 1) return 'Enter a markup with at most one decimal place.';
  if (Number(text) > 999.9) return 'Enter a markup of 999.9% or less.';

  return null;
}

export function fieldsWrong(count: number): string {
  return count === 1
    ? 'One field needs fixing, so nothing was sent.'
    : `${count} fields need fixing, so nothing was sent.`;
}

export function categoryCeilingsLine(ceilings: Partial<Record<CeilingKey, number>>): string | null {
  const whole_ = ceilings.whole;
  const parts = Object.entries(ceilings).filter(([key]) => key !== 'whole');

  if (whole_ == null || parts.length === 0) return null;
  const sum = parts.reduce((total, [, amount]) => total + (amount ?? 0), 0);
  const gap = Math.abs(whole_ - sum);
  if (gap === 0) return null;
  const said = gap < 100 ? money : whole;

  return `The category ceilings come to ${said(sum)}, ${said(gap)} ${
    sum < whole_ ? 'less' : 'more'
  } than the event’s ceiling.`;
}

/** sc-173259: Dinner removed with Undo focused, then another session empties or fills Costs. */
export const REMOVED_EMPTYING = 'removed_emptying';
export const REMOVED_FILLING = 'removed_filling';
export const REMOVED_LIVE: readonly string[] = [REMOVED_EMPTYING, REMOVED_FILLING];

/** The states where the event's only cost, Dinner, has just been removed. */
export const LAST_REMOVED: readonly string[] = [
  'removed_last',
  'removed_last_quoted',
  'removed_last_currency',
  'removed_last_expired',
  'undo_refused_currency',
  'undo_refused_expired',
];

export type UndoRefusal = 'currency' | 'expired' | 'staff' | 'menu';

/** Why Undo cannot put a removed line back (sc-85, decided 19 Nov, #72349 and #72668). */
export const UNDO_REFUSED: Readonly<Record<UndoRefusal, string>> = {
  currency: 'Not put back. The event’s currency has changed since it was removed.',
  expired: 'Not put back. It was removed more than a day ago.',
  staff: `Not put back. ${STAFF_TAKEN}`,
  menu: MW.notBack,
};

/** The states where the Staff line has just been removed; in staff_removed_taken one was added since in another tab. */
export const STAFF_REMOVED: readonly string[] = [
  'staff_removed',
  'staff_removed_taken',
  'staff_undo_refused',
  'staff_add_cost',
  'staff_add_cost_picked',
];

export function undoRefusalOf(state: string): UndoRefusal | null {
  if (state.endsWith('_currency') && LAST_REMOVED.includes(state)) return 'currency';
  if (state.endsWith('_expired') && LAST_REMOVED.includes(state)) return 'expired';

  return null;
}

export function removedWords(line: CostLine, settled: number): string {
  if (lineState(line) === 'notPriced')
    return `${line.name} removed. It had no price, so the total is the same.`;
  if (lineState(line) === 'nothingYet')
    return `${line.name} removed. Nothing was counted for it yet, so the total is the same.`;

  return `${line.name} removed. The settled total fell by ${whole(settled)}.`;
}

const at = budgetAt;

export const BUDGET_PAGES: readonly DemoGroup[] = [
  {
    name: 'The Budget page (Budget-A-Web)',
    states: [
      { to: at('populated'), name: 'In use: the card, the costs, Due next and the ceiling' },
      { to: at('first_time'), name: 'First time: what the event already knows' },
      { to: at('loading'), name: 'Loading' },
      { to: at('zero_heads'), name: 'Nobody has said yes yet' },
      { to: at('all_priced'), name: 'Every cost priced' },
      { to: at('live_heads'), name: 'A live change: 2 more said yes' },
      {
        to: at('one_figure'),
        name: 'Everybody has replied: one figure, Replies do not change this',
      },
      {
        to: at('live_upper'),
        name: 'A live change: a guest invited, only the upper figure went up',
      },
      {
        to: at('live_upper_down'),
        name: 'A live change: that guest not coming, the upper figure went down',
      },
      { to: at('not_live'), name: 'Not live, with Try now' },
      { to: at('failed'), name: 'Did not load' },
      { to: at('not_found', { as: 'kemi' }), name: 'Can edit: not available (as Kemi)' },
      { to: at('read_only'), name: 'Read only after a downgrade' },
      { to: at('early_on'), name: 'Early on: costs not priced, nothing scheduled, Add a price' },
      { to: at('nothing_due'), name: 'Near the end: nothing due, the ceiling’s sentence' },
    ],
  },
  {
    name: 'A cost, edited in place',
    states: [
      { to: at('rate_editing'), name: 'Dinner’s rate opened in place' },
      { to: at('rate_blank'), name: 'Blank' },
      { to: at('rate_invalid'), name: 'Not a number' },
      { to: at('rate_decimals'), name: 'Too many decimal places' },
      { to: at('rate_saving'), name: 'Saving' },
      { to: at('rate_saved'), name: 'Saved' },
      { to: at('rate_failed'), name: 'Not saved' },
      { to: at('add_price'), name: 'Add a price to Aisle arch' },
      { to: at('removed_priced'), name: 'DJ removed, with Undo' },
      { to: at('removed_not_priced'), name: 'A cost with no price removed' },
      { to: at('removed_nothing_yet'), name: 'A cost with nothing yet removed' },
      { to: at('removed_last'), name: 'The only cost removed: the bar above No costs yet' },
      {
        to: at('removed_last_currency'),
        name: 'The only cost removed, the currency since changed in another tab: press Undo',
      },
      {
        to: at('removed_last_expired'),
        name: 'The only cost removed more than a day ago: press Undo',
      },
      { to: at('undo_refused_currency'), name: 'Undo refused: the currency has changed' },
      { to: at('undo_refused_expired'), name: 'Undo refused: removed more than a day ago' },
      {
        to: at(REMOVED_EMPTYING),
        name: 'One of two costs removed, the other removed in another tab: Costs empties, Undo keeps focus',
      },
      {
        to: at(REMOVED_FILLING),
        name: 'The only cost removed, a cost added in another tab: Costs fills, Undo keeps focus',
      },
    ],
  },
  {
    name: 'The Staff line, opened and removed (sc-164881)',
    states: [
      {
        to: at('staff_line'),
        name: 'The Staff line: its name opens it, Staff rates is its own link',
      },
      { to: at('staff_opened'), name: 'Opened in place: Cancel and Remove, no rate' },
      {
        to: at('staff_erased'),
        name: 'Staff pay erased: Not counted, and the total excludes it (sc-206777)',
      },
      { to: at('staff_erased_range'), name: 'Staff pay erased, the total a range (sc-206777)' },
      {
        to: at('staff_erased_only'),
        name: 'Staff pay erased, and no other cost: Not counted in place of every total (sc-206777)',
      },
      {
        to: at('staff_erased_no_line'),
        name: 'Staffing erased with no Staff line: See margin stays, and Add a cost leaves Per staff hour out (sc-206777)',
      },
      { to: at('staff_removed'), name: 'Removed: the range down by Staff rates’ total, with Undo' },
      {
        to: at('staff_removed_taken'),
        name: 'Removed, a staff-time cost since added in another tab: press Undo',
      },
      { to: at('staff_undo_refused'), name: 'Undo refused: the budget already has one' },
      { to: at('staff_add_cost'), name: 'Add a cost after the removal: Per staff hour offered' },
      {
        to: at('staff_add_cost_picked'),
        name: 'Add a cost after the removal: Per staff hour picked',
      },
    ],
  },
  {
    name: 'Add a cost',
    states: [
      { to: at('add_cost'), name: 'Add a cost, per head' },
      { to: at('add_cost_blank'), name: 'Refused: three blank fields' },
      { to: at('add_cost_fixed'), name: 'A fixed amount' },
      { to: at('add_cost_staff'), name: 'Staff time, already in the budget' },
      { to: at('add_cost_failed'), name: 'Not saved' },
      { to: at('add_cost_long_name'), name: 'Refused: what it is over 100 characters' },
      { to: at('add_cost_long_note'), name: 'Refused: a note over 500 characters' },
      {
        to: at('add_cost_refused'),
        name: 'Refused by the server: staff time added in another tab',
      },
      { to: at('add_cost_negative'), name: 'Refused: a rate below 0' },
      { to: at('add_cost_nan'), name: 'Refused: a rate that is not a number' },
      { to: at('add_cost_decimals'), name: 'Refused: too many decimal places' },
      { to: at('add_cost_adding'), name: 'Adding…, a second press does nothing' },
      { to: at('add_cost_added'), name: 'Added: the sheet closes, the new cost lit, Saved.' },
    ],
  },
  {
    name: 'The ceiling (Budget-A-Ceiling)',
    states: [
      { to: at('ceiling_within'), name: 'Within: £26,000' },
      { to: at('ceiling_close'), name: 'Close: £24,000' },
      { to: at('ceiling_overif'), name: 'Over if all come: £22,000' },
      { to: at('ceiling_over'), name: 'Over: £19,000' },
      { to: at('ceiling_none'), name: 'No ceiling' },
      { to: at('ceiling_set'), name: 'Set a ceiling' },
      { to: at('ceiling_change'), name: 'Change the ceiling' },
      { to: at('ceiling_negative'), name: 'Refused: below 0' },
      { to: at('ceiling_currency'), name: 'Refused: another currency' },
      { to: at('ceiling_nan'), name: 'Refused: not a number' },
      { to: at('ceiling_decimals'), name: 'Refused: too many decimal places' },
      { to: at('ceiling_decimals', { currency: 'JPY' }), name: 'The same, in yen' },
      { to: at('ceiling_decimals', { currency: 'KWD' }), name: 'The same, in dinars' },
      { to: at('ceiling_saved'), name: 'Saved, each category in the column' },
      { to: at('ceiling_cleared'), name: 'Cleared' },
      { to: at('rate_warning'), name: 'A rate that takes the event over its ceiling' },
      { to: at('rate_warning_category'), name: 'A rate that takes Catering over its ceiling' },
      { to: at('rate_down_while_over'), name: 'A rate lowered while over: no warning' },
      { to: at('rate_first_price'), name: 'A first price that takes Flowers over its ceiling' },
      { to: at('ceiling_categories_only'), name: 'Category ceilings only, no whole event' },
      { to: at('ceiling_live_set'), name: 'Live: set in another tab' },
      { to: at('ceiling_live_changed'), name: 'Live: changed in another tab' },
      { to: at('ceiling_live_cleared'), name: 'Live: cleared in another tab' },
      { to: at('ceiling_saving'), name: 'Saving' },
      { to: at('ceiling_refused'), name: 'Refused by the server on its field' },
      { to: at('ceiling_cleared_one'), name: 'One ceiling cleared: Flowers' },
      { to: at('ceiling_no_costs'), name: 'A ceiling on a category with no costs' },
    ],
  },
  {
    name: 'Due now, from the payment reminder (Budget-A-Payments)',
    states: [
      { to: at('due_now'), name: 'Due now: two payments, Paid or Paid a different amount' },
      { to: at('due_marked'), name: 'One marked paid, with Undo' },
      {
        to: at('due_changed'),
        name: 'Changed since the reminder: paid, cancelled, no longer on the schedule',
      },
      { to: at('due_refused'), name: 'A tap refused: cancelled' },
      { to: at('due_refused_paid'), name: 'A tap refused: already paid by someone else' },
      { to: at('due_refused_plan'), name: 'A tap refused by the plan: the sheet read only' },
      { to: at('due_done'), name: 'Nothing left to pay, one event' },
      { to: at('due_read_only'), name: 'Read only after a downgrade' },
      { to: at('due_several'), name: 'Across two events, each in its own currency' },
      { to: at('due_done_several'), name: 'Nothing left to pay, a link for each event' },
      {
        to: at('due_done_long'),
        name: 'Nothing left to pay, one event named in 120 characters (sc-103479)',
      },
      {
        to: at('due_done_one_word'),
        name: 'Nothing left to pay, one event named in a single 60-letter word (sc-103479)',
      },
      { to: at('due_not_found'), name: 'Not found' },
      { to: at('due_loading'), name: 'Loading the payments' },
      { to: at('due_failed'), name: 'The payments did not load, with Try again' },
    ],
  },
  {
    name: 'Margin on the card, Enterprise (Budget-A-Plan)',
    states: [
      { to: at('margin'), name: 'Margin: the card’s four figures, Cost and Charged at' },
      { to: at('margin_before_paid'), name: 'Before any payment is marked paid' },
      { to: at('markup'), name: 'Markup' },
      { to: at('markup_negative'), name: 'Refused: below 0' },
      { to: at('markup_cap'), name: 'Refused: over 999.9%' },
      { to: at('markup_decimals'), name: 'Refused: two decimal places' },
      { to: at('markup_nan'), name: 'Refused: not a number' },
      { to: at('margin_zero_price'), name: 'A price of 0: no margin figure' },
      { to: at('price_negative'), name: 'A price refused: below 0' },
      { to: at('price_decimals'), name: 'A price refused: too many decimal places' },
      { to: at('margin_live'), name: 'Live: a markup changed in another tab' },
      { to: at('margin_unset'), name: 'No markup set anywhere: each line at its cost' },
      { to: at('populated'), name: 'The plain Budget, with See margin in the title row' },
      {
        to: at('fee_priced'),
        name: 'The plain Budget with a Planning fee: £0.00, priced, no count',
      },
      {
        to: at('fee_beside_not_priced'),
        name: 'The fee priced beside Aisle arch, not priced: 1 cost not priced yet',
      },
      {
        to: at('margin_locked', { plan: 'free' }),
        name: 'Free, budget.margin: See margin shows Available on Solo, Buy Solo (sc-181860)',
      },
      {
        to: at('margin_locked', { plan: 'free', billing: 'other' }),
        name: 'Free, without billing.manage: Available on Solo, Ask an owner',
      },
      {
        to: at('margin_locked', { plan: 'free', sold: 'no' }),
        name: 'Free, paid plans not sold here: Available on Solo, Talk to us',
      },
      {
        to: at('free', { plan: 'free', margin: 'no' }),
        name: 'Free, without budget.margin: no See margin',
      },
    ],
  },
  {
    name: 'Templates on the Budget page (Budget-A-Templates)',
    states: [{ to: at('nothing_to_start'), name: 'First time with nothing to start from' }],
  },
  MENU_LINE_PAGES,
  SWITCH_PAGES,
];

export interface Markups {
  event: number | null;
  categories: Partial<Record<Category, number>>;
  costs: Readonly<Record<string, number>>;
  prices: Readonly<Record<string, number>>;
}

/** sc-92's sample: 20% on the event, Photography at 15%, Venue at cost (chosen), and a planning fee at its own price. */
export const MARKUPS: Markups = {
  event: 20,
  categories: { photography: 15, venue: 0 },
  costs: {},
  prices: {},
};

/** sc-92, 19 Nov: nothing set on the event, a category or a line, so every line is charged at its cost. */
export const NO_MARKUPS: Markups = { event: null, categories: {}, costs: {}, prices: {} };

export const PLANNING_FEE = 300000;

/** sc-75696: the agency's fee as a fixed line at 0 with a client price of its own, which makes it priced. */
export const FEE_LINE: CostLine = {
  id: 'fee',
  name: 'Planning fee',
  category: 'other',
  basis: 'fixed',
  rate: 0,
};

export const FEE_STATES: readonly string[] = ['fee_priced', 'fee_beside_not_priced'];

export const FEE_MARKUPS: Markups = { ...MARKUPS, prices: { [FEE_LINE.id]: PLANNING_FEE } };

/** The plain face's lines (sc-75696): a line at 0 is priced only with a client price of its own above 0. */
export function plainLines(lines: readonly CostLine[], markups: Markups): CostLine[] {
  return lines.map((line) =>
    line.rate === 0 &&
    line.basis !== 'perStaffHour' &&
    line.basis !== 'fromMenu' &&
    !((markups.prices[line.id] ?? 0) > 0)
      ? { ...line, rate: null }
      : line,
  );
}

const percentWords = (n: number): string => `${n}%`;

/** sc-92, 19 Nov: an emptied markup or price is removed, and the line falls to the next in the order. */
export function withoutChoice(
  markups: Markups,
  scope: 'event' | 'category' | 'cost' | 'price',
  key: string,
): Markups {
  const drop = <T>(from: Readonly<Record<string, T>>) =>
    Object.fromEntries(Object.entries(from).filter(([one]) => one !== key));

  if (scope === 'event') return { ...markups, event: null };
  if (scope === 'category') return { ...markups, categories: drop(markups.categories) };

  return scope === 'cost'
    ? { ...markups, costs: drop(markups.costs) }
    : { ...markups, prices: drop(markups.prices) };
}

export function markupWords(line: CostLine, markups: Markups): string {
  if (markups.prices[line.id] != null) return 'its own price';
  const own = markups.costs[line.id];
  if (own != null) return own === 0 ? 'at cost, chosen' : `${percentWords(own)} markup, its own`;
  const category = markups.categories[line.category];
  if (category != null)
    return category === 0
      ? 'at cost, chosen'
      : `${percentWords(category)} markup, ${CATEGORY_WORDS[line.category]}’s`;

  if (markups.event == null) return 'no markup set';

  return markups.event === 0
    ? 'at cost, chosen'
    : `${percentWords(markups.event)} markup, the event’s`;
}

export function chargedOf(
  line: CostLine,
  heads: Heads,
  markups: Markups,
): { cost: readonly [number, number]; charged: readonly [number, number] } {
  const each = lineAmounts(line, heads);
  const price = markups.prices[line.id];
  const percent = markups.costs[line.id] ?? markups.categories[line.category] ?? markups.event ?? 0;
  const up = (minor: number) => Math.round((minor * (1000 + percent * 10)) / 1000);

  return {
    cost: [each.settled, each.ifAll],
    charged: price != null ? [price, price] : [up(each.settled), up(each.ifAll)],
  };
}

export const shareOf = (margin: number, client: number): string =>
  `${client === 0 ? '0.0' : ((margin / client) * 100).toFixed(1)}%`;

export function marginOf(
  lines: readonly CostLine[],
  heads: Heads,
  markups: Markups,
  fee = PLANNING_FEE,
): {
  client: [number, number];
  cost: [number, number];
  margin: [number, number];
  share: [string, string];
} {
  const priced = lines.filter((line) => lineState(line) === 'priced');
  const sums = priced.reduce(
    (sum, line) => {
      const each = chargedOf(line, heads, markups);

      return {
        client: [sum.client[0] + each.charged[0], sum.client[1] + each.charged[1]] as [
          number,
          number,
        ],
        cost: [sum.cost[0] + each.cost[0], sum.cost[1] + each.cost[1]] as [number, number],
      };
    },
    { client: [fee, fee] as [number, number], cost: [0, 0] as [number, number] },
  );
  const margin: [number, number] = [sums.client[0] - sums.cost[0], sums.client[1] - sums.cost[1]];

  return {
    ...sums,
    margin,
    share: [shareOf(margin[0], sums.client[0]), shareOf(margin[1], sums.client[1])],
  };
}
