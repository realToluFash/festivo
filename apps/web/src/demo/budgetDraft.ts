import type { EventType } from '@soirely/domain';

import { type Basis, COST_LINES, type CostLine, DAYS, HEADS, money, totals } from './budget.ts';
import { CEILINGS } from './budgetSample.ts';
import { type Answer, type Moved, headline, whatIf } from './decide.ts';
import { DECIDE_WORDS } from './decideWords.ts';
import type { Category } from './vendors.ts';

/** sc-108: the assistant drafts a budget in the Budget area and costs a question through sc-86's what-if. The board's English, for [en]. */
export const BD = {
  draftChip: 'Draft a budget',
  draftAsked: 'Draft a budget for this event.',
  costChips: ['What would 20 more guests cost?', 'What would one more day cost?'] as const,
  includedLeft: (n: number, total: number) =>
    `${n} of ${total} included ${total === 1 ? 'draft' : 'drafts'} left this month`,
  creditsLeft: (credits: number, left: number) =>
    `A draft costs ${credits} credits · ${left} ${left === 1 ? 'credit' : 'credits'} left`,
  questionsFree: '· questions are free',
  explainsOnly: 'I can answer questions here, but I do not draft or change anything.',
  noManage:
    'Drafting costs needs permission to manage this budget, and your role can read it only.',
  questionsOnly: 'Questions only',
  explainsOnlyStatus: 'Explains only',
  draftIntro: (n: number) =>
    n === 1 ? 'Here is 1 cost to start from.' : `Here are ${n} costs to start from.`,
  noTotal:
    'No total is given: these are rates. Once accepted, the budget counts each from your guests, tables and shifts.',
  guess: 'A guess',
  accept: 'Accept',
  discard: 'Discard',
  acceptAll: (n: number) => `Accept all ${n}`,
  added: 'Added to the budget',
  undo: 'Undo',
  discardedLine: 'Discarded',
  leftOut: (name: string, reason: string) => `Left out: ${name}, because ${reason}.`,
  allDiscarded: 'Discarded. Nothing was added to the budget.',
  toastOne: (name: string) => `${name} added to the budget.`,
  toastMany: (n: number) => `${n} costs added to the budget.`,
  toastDiscarded: 'Discarded. Nothing was added.',
  undoOpen: 'Undo is open for 10 seconds.',
  oneDraft: 'Accept or discard the draft you have first.',
  stale: 'The budget changed after this was drafted.',
  notAdded: 'Not added: the budget changed',
  draftAgain: 'Draft again',
  proposedTag: 'Proposed · not counted',
  notCounted: 'Not counted',
  byAssistant: 'Proposed by the assistant',
  addedAfter: (time: string) => `Added at ${time}, after the draft was made`,
  banner: (n: number) =>
    n === 1
      ? '1 proposed cost is not counted until you accept it.'
      : `${n} proposed costs are not counted until you accept them.`,
  willCost: 'Will cost',
  ifAllCome: 'if all come',
  settled: 'settled',
  figuresOurs: 'The figures come from your budget, not from me.',
  askedAs: 'Asked as',
  whatItUsed: 'What it used',
  unmovedAbsent: 'Costs that did not move are not shown.',
  notKnown: 'Not known',
  noChange: DECIDE_WORDS.noChange,
  notPricedYet: DECIDE_WORDS.notPricedYet,
  nothingPer: {
    guests: DECIDE_WORDS.nothingPerGuest,
    days: 'Nothing in this budget is counted per day.',
  },
  unmatched:
    'I can cost guests added, tables, staff hours or days. That change is not one of them.',
  couldNotCost: 'I could not cost that change.',
  overLimit: 'A change can be 100,000 at most, either way.',
  cannotSee: 'I cannot see this event’s budget.',
  onComputer: 'Budgets are drafted on the web. Open this event on a computer to draft one.',
} as const;

export const BASIS_NAMES: Record<Basis, string> = {
  perHead: 'Per head',
  perTable: 'Per table',
  perStaffHour: 'Per staff hour',
  perDay: 'Per day',
  fixed: 'Fixed',
};

export const BASIS_UNITS: Record<Basis, string> = {
  perHead: 'a head',
  perTable: 'a table',
  perStaffHour: 'an hour',
  perDay: 'a day',
  fixed: '',
};

const TYPE_PLURALS: Partial<Record<EventType, string>> = {
  wedding: 'weddings',
  birthday: 'birthdays',
  gala: 'galas',
  conference: 'conferences',
  party: 'parties',
};

export const DRAFT_CREDITS = 13;

export function rateFigure(minor: number, currency: string): string {
  const text = money(minor, currency);

  return minor % 100 === 0 ? text.replace(/\.00$/u, '') : text;
}

export function nameKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase('en');
}

export interface Costed {
  name: string;
  category: Category;
  basis: Basis;
}

export function sameCost(one: Costed, other: Costed): boolean {
  return (
    one.category === other.category &&
    one.basis === other.basis &&
    nameKey(one.name) === nameKey(other.name)
  );
}

export interface PastCost extends Costed {
  actual: number | null;
}

export interface PastEvent {
  id: string;
  called: string;
  type: EventType;
  currency: string;
  endedOn: string;
  concluded: boolean;
  /** The asking person can read its budget: a Lead the events they lead, an Owner or Admin all (sc-96). */
  readable: boolean;
  costs: readonly PastCost[];
}

export interface DraftEvent {
  type: EventType;
  currency: string;
}

export function historyOf(event: DraftEvent, past: readonly PastEvent[]): PastEvent[] {
  return past.filter(
    (one) =>
      one.concluded &&
      one.readable &&
      one.currency === event.currency &&
      (event.type === 'other' || one.type === event.type),
  );
}

/** The median in the minor unit; an even count takes the mean of the two middle rates, rounded half up. */
export function medianOf(rates: readonly number[]): number {
  const sorted = [...rates].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  const low = sorted[middle - 1] ?? 0;
  const high = sorted[middle] ?? 0;

  return Math.floor((low + high + 1) / 2);
}

export type Source =
  | { kind: 'guess' }
  | { kind: 'pattern'; count: number; low: number; high: number; type: EventType }
  | { kind: 'few'; count: number; called: string };

export interface Raw extends Costed {
  /** The model's rate, in the minor unit, as it came: possibly zero, negative or fractional. */
  rate: number;
}

export interface Proposed extends Costed {
  id: string;
  rate: number;
  source: Source;
}

export interface LeftOut {
  name: string;
  reason: string;
}

export const REASONS = {
  inBudget: 'it is already in the budget',
  incomplete: 'it was incomplete',
} as const;

function whole(rate: number): boolean {
  return Number.isInteger(rate) && rate > 0;
}

/** What the server keeps of the model's answer: duplicates and incomplete rates left out with their reasons, and every rate history knows set from history. */
export function proposalsOf(
  raws: readonly Raw[],
  budget: readonly Costed[],
  event: DraftEvent,
  past: readonly PastEvent[],
  prefix = 'p',
): { lines: Proposed[]; leftOut: LeftOut[] } {
  const history = historyOf(event, past);
  const lines: Proposed[] = [];
  const leftOut: LeftOut[] = [];

  raws.forEach((raw, at) => {
    if (budget.some((one) => sameCost(one, raw))) {
      leftOut.push({ name: raw.name.trim(), reason: REASONS.inBudget });
      return;
    }
    const counted = history
      .flatMap((one) =>
        one.costs
          .filter((cost) => cost.actual != null && sameCost(cost, raw))
          .map((cost) => ({ event: one, rate: cost.actual ?? 0 })),
      )
      .sort((a, b) => b.event.endedOn.localeCompare(a.event.endedOn));
    const base = {
      id: `${prefix}${at}`,
      name: raw.name.trim(),
      category: raw.category,
      basis: raw.basis,
    };
    const recent = counted[0];

    if (counted.length >= 3) {
      const rates = counted.map((one) => one.rate);
      lines.push({
        ...base,
        rate: medianOf(rates),
        source: {
          kind: 'pattern',
          count: counted.length,
          low: Math.min(...rates),
          high: Math.max(...rates),
          type: event.type,
        },
      });
    } else if (recent != null) {
      lines.push({
        ...base,
        rate: recent.rate,
        source: { kind: 'few', count: counted.length, called: recent.event.called },
      });
    } else if (whole(raw.rate)) {
      lines.push({ ...base, rate: raw.rate, source: { kind: 'guess' } });
    } else {
      leftOut.push({ name: raw.name.trim(), reason: REASONS.incomplete });
    }
  });

  return { lines, leftOut };
}

function withUnit(figure: string, basis: Basis): string {
  const unit = BASIS_UNITS[basis];

  return unit === '' ? figure : `${figure} ${unit}`;
}

export function sourceWords(
  line: Proposed,
  currency: string,
): { source: string; detail: string | null } {
  const { source } = line;
  if (source.kind === 'guess') return { source: BD.guess, detail: null };
  if (source.kind === 'few')
    return {
      source: `From ${source.called}`,
      detail: `${source.count} ${source.count === 1 ? 'event' : 'events'}. Not a pattern yet.`,
    };
  const plural = source.type === 'other' ? null : (TYPE_PLURALS[source.type] ?? 'events');

  return {
    source:
      plural == null
        ? `From ${source.count} past events`
        : `From your ${source.count} past ${plural}`,
    detail: `${withUnit(`${rateFigure(source.low, currency)} to ${rateFigure(source.high, currency)}`, line.basis)}, ${rateFigure(line.rate, currency)} in the middle.`,
  };
}

export function lookedAtHistory(count: number): string {
  if (count === 0) return 'no past budgets';

  return count === 1 ? '1 past budget' : `${count} past budgets`;
}

export function costLineWords(allowance: {
  total: number;
  included: number;
  credits: number;
}): string {
  const head =
    allowance.included > 0
      ? BD.includedLeft(allowance.included, allowance.total)
      : BD.creditsLeft(DRAFT_CREDITS, allowance.credits);

  return `${head} ${BD.questionsFree}`;
}

export type Fate = 'pending' | 'accepted' | 'discarded' | 'refused';

export interface Draft {
  lines: readonly Proposed[];
  leftOut: readonly LeftOut[];
  fates: Readonly<Record<string, Fate>>;
  stale: boolean;
}

export function draftOf(found: { lines: Proposed[]; leftOut: LeftOut[] }): Draft {
  return {
    lines: found.lines,
    leftOut: found.leftOut,
    fates: Object.fromEntries(found.lines.map((one) => [one.id, 'pending' as Fate])),
    stale: false,
  };
}

export function pendingOf(draft: Draft | null): Proposed[] {
  return draft == null ? [] : draft.lines.filter((one) => draft.fates[one.id] === 'pending');
}

export function acceptedOf(draft: Draft | null): Proposed[] {
  return draft == null ? [] : draft.lines.filter((one) => draft.fates[one.id] === 'accepted');
}

export function withFates(draft: Draft, ids: readonly string[], fate: Fate): Draft {
  return {
    ...draft,
    fates: { ...draft.fates, ...Object.fromEntries(ids.map((id) => [id, fate])) },
  };
}

/** A version conflict refuses this Accept, and every line still pending with it; lines already accepted stay. */
export function refusedStale(draft: Draft): Draft {
  return {
    ...withFates(
      draft,
      pendingOf(draft).map((one) => one.id),
      'refused',
    ),
    stale: true,
  };
}

export function everyDiscarded(draft: Draft): boolean {
  return draft.lines.length > 0 && draft.lines.every((one) => draft.fates[one.id] === 'discarded');
}

export function asCostLine(line: Proposed): CostLine {
  return {
    id: line.id,
    name: line.name,
    category: line.category,
    basis: line.basis,
    rate: line.rate,
  };
}

/** The budget's own figures: only accepted lines count, pending ones never do. */
export function countedTotals(budget: readonly CostLine[], draft: Draft | null) {
  return totals([...budget, ...acceptedOf(draft).map(asCostLine)]);
}

/** The wedding's past events, as Calibration sees them for Folake (an Owner): four count, and three do not. */
export const PAST: readonly PastEvent[] = [
  {
    id: 'bello',
    called: 'the Bello wedding',
    type: 'wedding',
    currency: 'GBP',
    endedOn: '2026-09-12',
    concluded: true,
    readable: true,
    costs: [
      { name: 'Main course', category: 'catering', basis: 'perHead', actual: null },
      { name: 'canapes ', category: 'catering', basis: 'perHead', actual: 1200 },
      { name: 'Centrepieces', category: 'flowers', basis: 'perTable', actual: 4500 },
    ],
  },
  {
    id: 'okafor',
    called: 'the Okafor wedding',
    type: 'wedding',
    currency: 'GBP',
    endedOn: '2026-06-20',
    concluded: true,
    readable: true,
    costs: [
      { name: 'Main course', category: 'catering', basis: 'perHead', actual: 4800 },
      { name: 'Canapés', category: 'catering', basis: 'perHead', actual: 1400 },
      { name: 'Service staff', category: 'staffing', basis: 'perStaffHour', actual: 1500 },
    ],
  },
  {
    id: 'hart',
    called: 'the Hart wedding',
    type: 'wedding',
    currency: 'GBP',
    endedOn: '2026-03-14',
    concluded: true,
    readable: true,
    costs: [
      { name: 'Main Course', category: 'catering', basis: 'perHead', actual: 5500 },
      { name: 'Canapés', category: 'catering', basis: 'perHead', actual: 1800 },
      { name: 'Service staff', category: 'staffing', basis: 'perStaffHour', actual: 1800 },
    ],
  },
  {
    id: 'adeyemi',
    called: 'the Adeyemi wedding',
    type: 'wedding',
    currency: 'GBP',
    endedOn: '2025-08-30',
    concluded: true,
    readable: true,
    costs: [
      { name: 'Main course', category: 'catering', basis: 'perHead', actual: 5100 },
      { name: 'Canapés', category: 'catering', basis: 'perHead', actual: 1500 },
      { name: 'Service staff', category: 'staffing', basis: 'perStaffHour', actual: 1650 },
    ],
  },
  {
    id: 'lima',
    called: 'the Lima wedding',
    type: 'wedding',
    currency: 'EUR',
    endedOn: '2026-07-04',
    concluded: true,
    readable: true,
    costs: [{ name: 'Marquee hire', category: 'hire', basis: 'perDay', actual: 150000 }],
  },
  {
    id: 'moreau',
    called: 'the Moreau wedding',
    type: 'wedding',
    currency: 'GBP',
    endedOn: '2026-05-01',
    concluded: true,
    readable: false,
    costs: [{ name: 'Centrepieces', category: 'flowers', basis: 'perTable', actual: 6000 }],
  },
  {
    id: 'gala',
    called: 'the Foundation gala',
    type: 'gala',
    currency: 'GBP',
    endedOn: '2026-10-10',
    concluded: true,
    readable: true,
    costs: [{ name: 'Main course', category: 'catering', basis: 'perHead', actual: 3000 }],
  },
];

export const RAW_MIXED: readonly Raw[] = [
  { name: 'Main course', category: 'catering', basis: 'perHead', rate: 4500 },
  { name: 'Canapés', category: 'catering', basis: 'perHead', rate: 900 },
  { name: 'Service staff', category: 'staffing', basis: 'perStaffHour', rate: 1600 },
  { name: 'Centrepieces', category: 'flowers', basis: 'perTable', rate: 3500 },
  { name: 'Marquee hire', category: 'hire', basis: 'perDay', rate: 120000 },
  { name: 'DJ', category: 'music', basis: 'fixed', rate: 80000 },
  { name: 'Photographer', category: 'photography', basis: 'fixed', rate: 250000 },
  { name: 'Late-night snacks', category: 'catering', basis: 'perHead', rate: 750.5 },
];

export const RAW_COLD: readonly Raw[] = [
  { name: 'Main course', category: 'catering', basis: 'perHead', rate: 4500 },
  { name: 'Room hire', category: 'venue', basis: 'perDay', rate: 180000 },
  { name: 'Centrepieces', category: 'flowers', basis: 'perTable', rate: 3500 },
  { name: 'Photographer', category: 'photography', basis: 'fixed', rate: 200000 },
  { name: 'Service staff', category: 'staffing', basis: 'perStaffHour', rate: 1600 },
];

export const RAW_NOTHING: readonly Raw[] = [
  { name: 'Room hire', category: 'venue', basis: 'perDay', rate: 200000 },
  { name: 'Videographer', category: 'photography', basis: 'fixed', rate: 0 },
];

export const TWO_COSTS: readonly CostLine[] = COST_LINES.filter(
  (one) => one.id === 'room' || one.id === 'photo',
);

export const ADDED_MEANWHILE: CostLine = {
  id: 'cake',
  name: 'Wedding cake',
  category: 'catering',
  basis: 'fixed',
  rate: 65000,
};
export const ADDED_AT = '14:05';

export const WEDDING_EVENT: DraftEvent = { type: 'wedding', currency: 'GBP' };

export type CostKind = 'guests' | 'days';

/** sc-86's answer as it comes back, with how the question was asked: the figures are decide.ts's, never this card's own. */
export interface CostAnswer {
  kind: CostKind;
  added: number;
  askedAs: string;
  lands: string;
  answer: Answer;
}

export function costAnswer(kind: CostKind, added: number, lines: readonly CostLine[]): CostAnswer {
  return {
    kind,
    added,
    askedAs:
      kind === 'guests'
        ? `${added} more guests invited, ${HEADS.invited} to ${HEADS.invited + added}. Coming stays at ${HEADS.coming}.`
        : `${added} more ${added === 1 ? 'day' : 'days'}, ${DAYS} to ${DAYS + added}.`,
    lands: kind === 'guests' ? 'If all come' : 'Settled and if all come',
    answer: whatIf(added, lines, CEILINGS, kind === 'guests' ? 'perHead' : 'perDay'),
  };
}

/** True when the change moves no line and leaves none unknown: sc-86's No change. */
export function movesNothing(cost: CostAnswer): boolean {
  return cost.answer.moved.length === 0 && cost.answer.unknown.length === 0;
}

export function headlineOf(cost: CostAnswer, currency: string): string {
  const { answer } = cost;
  if (movesNothing(cost)) return BD.noChange;
  if (answer.moved.length === 0) return BD.notKnown;
  const figure = `+${headline(answer.delta, currency)}`;

  return answer.unknown.length > 0 ? `At least ${figure}, full cost not known` : figure;
}

export function movedWords(cost: CostAnswer, one: Moved, currency: string): string {
  const { countFrom, countTo } = cost.answer;
  const counts =
    cost.kind === 'guests'
      ? `${countFrom} → ${countTo} if all come`
      : `${countFrom} → ${countTo} days`;

  return `${counts} · ${withUnit(rateFigure(one.rate, currency), cost.kind === 'guests' ? 'perHead' : 'perDay')}`;
}

/** Each line's change, as sc-86's own answer gives it. */
export function changeOf(one: Moved, currency: string): string {
  return `+${money(one.delta, currency)}`;
}
