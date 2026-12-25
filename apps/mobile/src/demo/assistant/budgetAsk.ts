import { money, whole } from '../budget/BudgetModel.ts';
import { EVENT_DAYS, GUESTS, HEADS_IF_ALL_COME, LINES, type Line } from '../budget/BudgetSample.ts';

const LOCALE = 'en-GB';

export const BA = {
  draftAsked: 'Draft a budget for this event.',
  costChips: ['What would 20 more guests cost?', 'What would one more day cost?'] as const,
  onComputer: 'Budgets are drafted on the web. Open this event on a computer to draft one.',
  figuresOurs: 'The figures come from your budget, not from me.',
  ifAllCome: 'If all come',
  settledAndIfAll: 'Settled and if all come',
  askedAs: 'Asked as',
  whatItUsed: 'What it used',
  unmovedAbsent: 'Costs that did not move are not shown.',
  notKnown: 'Not known',
  notPricedYet: 'Not priced yet, so its cost is not known',
  noChange: 'No change',
  nothingPer: {
    guests: 'Nothing in this budget is counted per guest.',
    days: 'Nothing in this budget is counted per day.',
  },
  unmatched:
    'I can cost guests added, tables, staff hours or days. That change is not one of them.',
  couldNotCost: 'I could not cost that change.',
  overLimit: 'A change can be 100,000 at most, either way.',
  cannotSee: 'I cannot see this event’s budget.',
  rise: 'Up by',
} as const;

export const Q_REMOVE = 'What if 10 guests drop out?';
export const Q_HUGE = 'What would 200,000 more guests cost?';

export type CostKind = 'guests' | 'days';

export interface MovedLine {
  name: string;
  rate: number;
  delta: number;
}

/** sc-86's answer as it comes back: guests added move only If all come, days move both. */
export interface CostCard {
  kind: CostKind;
  askedAs: string;
  lands: string;
  delta: number;
  countFrom: number;
  countTo: number;
  moved: readonly MovedLine[];
  unknown: readonly string[];
}

export const NOT_KNOWN_LINES: readonly Line[] = LINES.map((line) =>
  line.key === 'drinks' ? { ...line, rate: null } : line,
);
export const NO_DAY_LINES: readonly Line[] = LINES.filter((line) => line.basis !== 'perDay');

export function costCard(kind: CostKind, added: number, lines: readonly Line[] = LINES): CostCard {
  const per = kind === 'guests' ? 'perHead' : 'perDay';
  const counted = lines.filter((line) => line.basis === per);
  const moved = counted.flatMap((line) =>
    line.rate == null ? [] : [{ name: line.name, rate: line.rate, delta: line.rate * added }],
  );
  const countFrom = kind === 'guests' ? HEADS_IF_ALL_COME : EVENT_DAYS;

  return {
    kind,
    askedAs:
      kind === 'guests'
        ? `${added} more guests invited, ${GUESTS.invited} to ${GUESTS.invited + added}. Coming stays at ${GUESTS.coming}.`
        : `${added} more ${added === 1 ? 'day' : 'days'}, ${EVENT_DAYS} to ${EVENT_DAYS + added}.`,
    lands: kind === 'guests' ? BA.ifAllCome : BA.settledAndIfAll,
    delta: moved.reduce((sum, one) => sum + one.delta, 0),
    countFrom,
    countTo: countFrom + added,
    moved,
    unknown: counted.filter((line) => line.rate == null).map((line) => line.name),
  };
}

export function movesNothing(card: CostCard): boolean {
  return card.moved.length === 0 && card.unknown.length === 0;
}

/** Whole units, and a change under one unit in pence, so a rise never reads +£0 (pm, 7 Nov). */
function figure(pence: number): string {
  return pence < 100 ? money(pence, LOCALE) : whole(pence, LOCALE);
}

export function headlineOf(card: CostCard): string {
  if (movesNothing(card)) return BA.noChange;
  if (card.moved.length === 0) return BA.notKnown;
  const rise = `+${figure(card.delta)}`;

  return card.unknown.length > 0 ? `At least ${rise}, full cost not known` : rise;
}

export function movedWords(card: CostCard, line: MovedLine): string {
  const counts =
    card.kind === 'guests'
      ? `${card.countFrom} → ${card.countTo} if all come`
      : `${card.countFrom} → ${card.countTo} days`;

  return `${counts} · ${figure(line.rate)} ${card.kind === 'guests' ? 'a head' : 'a day'}`;
}

export function changeOf(line: MovedLine): string {
  return `+${figure(line.delta)}`;
}

/** What the card says aloud, in its reading order. */
export function spokenCard(card: CostCard): string {
  if (movesNothing(card))
    return [BA.noChange, `${BA.askedAs} ${card.askedAs}`, BA.nothingPer[card.kind]].join(' ');
  const lines = [
    ...card.moved.map((one) => `${one.name}, ${movedWords(card, one)}, ${changeOf(one)}`),
    ...card.unknown.map((name) => `${name}, ${BA.notPricedYet}, ${BA.notKnown}`),
  ];

  const plainRise = card.unknown.length === 0 && card.moved.length > 0;
  const headline = plainRise ? `${BA.rise} ${headlineOf(card)}` : headlineOf(card);

  return [
    `${headline}, ${card.lands}.`,
    `${BA.askedAs} ${card.askedAs}`,
    `${BA.whatItUsed}: ${lines.join('. ')}.`,
    BA.unmovedAbsent,
  ].join(' ');
}

export interface BudgetReply {
  words: readonly string[];
  cost: CostCard | null;
  lookedAt: readonly string[];
}

function typed(question: string): string {
  return question
    .trim()
    .replace(/[?.!\s]+$/u, '')
    .toLocaleLowerCase(LOCALE);
}

/** The app's answers in sc-108: no draft (sc-93), and a cost question answered by sc-86, never by the model. The app sends the budget with every Budget turn it may read, so each of those turns looked at it. */
export function budgetReplyOf(
  question: string,
  seesBudget: boolean,
  lines: readonly Line[] = LINES,
): BudgetReply | null {
  if (/draft/iu.test(question))
    return { words: [BA.onComputer], cost: null, lookedAt: seesBudget ? ['the budget'] : [] };
  const asked = typed(question);
  const known = [...BA.costChips, Q_REMOVE, Q_HUGE].find((one) => typed(one) === asked);
  if (known == null) return null;
  if (!seesBudget) return { words: [BA.cannotSee], cost: null, lookedAt: [] };
  if (known === Q_REMOVE) return { words: [BA.unmatched], cost: null, lookedAt: ['the budget'] };
  if (known === Q_HUGE)
    return { words: [BA.couldNotCost, BA.overLimit], cost: null, lookedAt: ['the budget'] };
  const card =
    known === BA.costChips[1] ? costCard('days', 1, lines) : costCard('guests', 20, lines);

  return { words: [BA.figuresOurs], cost: card, lookedAt: ['the budget'] };
}
