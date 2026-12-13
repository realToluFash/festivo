import {
  type AssistantAnswer,
  type AssistantTools,
  type BudgetLine,
  type MovedLine,
  type ProposalOutcome,
  type VendorCategory,
  type WhatIf,
  type WhatIfChange,
  VENDOR_CATEGORIES,
  asWhatIf,
} from '@soirely/api-client';
import { minorDigits, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

export const BUDGET_TOOL = 'propose_budget_lines';
export const COST_TOOL = 'cost_change';
export const BUDGET_CONTEXT = 'budget';

/** The budget always; its past rates only when a draft may be asked for, since only a draft reads them (sc-108). */
export function budgetResources(eventId: string, forDraft: boolean): string[] {
  const at = `soirely://events/${eventId}`;

  return [at, `${at}/budget`, ...(forDraft ? [`${at}/budget/history`] : [])];
}

export const DRAFT_BASES = ['per_head', 'per_table', 'per_day', 'fixed'] as const;
export type DraftBasis = (typeof DRAFT_BASES)[number];

export type Fate = 'pending' | 'accepted' | 'discarded' | 'refused';

export interface DraftLine {
  key: string;
  name: string;
  category: VendorCategory;
  basis: DraftBasis;
  /** The API's decimal string in the event's currency, set by the server from history where history has it. */
  rate: string;
  source: 'history' | 'guess';
  events: number;
  fromEvent: string;
  low: string;
  high: string;
  fate: Fate;
  /** The budget line an Accept made, for Undo and for "Proposed by the assistant". */
  lineId: string | null;
}

export interface AddedSince {
  lineId: string;
  label: string;
  at: string;
}

/** The asker's own draft, kept in their conversation on this device (sc-3982), never the event's. */
export interface BudgetCard {
  interactionId: string;
  callId: string;
  currency: string;
  lines: readonly DraftLine[];
  leftOut: readonly { name: string; reason: string }[];
  /** Once a changed budget refused an Accept: the costs added since the draft, possibly none. */
  stale: readonly AddedSince[] | null;
  recorded: ProposalOutcome | null;
}

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
}

function list(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

const text = (raw: unknown): string => (typeof raw === 'string' ? raw : '');

function lineOf(raw: unknown, at: number): DraftLine | null {
  const one = record(raw);
  const category = VENDOR_CATEGORIES.find((each) => each === one.category);
  const basis = DRAFT_BASES.find((each) => each === one.basis);

  if (category == null || basis == null || typeof one.name !== 'string' || text(one.rate) === '')
    return null;

  return {
    key: `l${at}`,
    name: one.name,
    category,
    basis,
    rate: text(one.rate),
    source: one.source === 'history' ? 'history' : 'guess',
    events: typeof one.events === 'number' ? one.events : 0,
    fromEvent: text(one.fromEvent),
    low: text(one.low),
    high: text(one.high),
    fate: 'pending',
    lineId: null,
  };
}

export function budgetCardOf(
  answer: Pick<AssistantAnswer, 'interactionId'>,
  callId: string,
  result: unknown,
  currency: string,
): BudgetCard {
  const body = record(result);

  return {
    interactionId: answer.interactionId,
    callId,
    currency,
    lines: list(body.parts).flatMap((raw, at) => lineOf(raw, at) ?? []),
    leftOut: list(body.leftOut).flatMap((raw) => {
      const one = record(raw);
      const reason = text(one.reason);

      return reason === '' ? [] : [{ name: text(record(one.part).name).trim(), reason }];
    }),
    stale: null,
    recorded: null,
  };
}

export const pendingOf = (card: BudgetCard | null): DraftLine[] =>
  card == null ? [] : card.lines.filter((one) => one.fate === 'pending');

export function withFates(
  card: BudgetCard,
  keys: readonly string[],
  change: (line: DraftLine) => DraftLine,
): BudgetCard {
  return {
    ...card,
    lines: card.lines.map((one) => (keys.includes(one.key) ? change(one) : one)),
  };
}

/** A changed budget refused an Accept: every line still pending is refused with it, and lines already accepted stay. */
export function refusedStale(card: BudgetCard, added: readonly AddedSince[]): BudgetCard {
  return {
    ...card,
    lines: card.lines.map((one) => (one.fate === 'pending' ? { ...one, fate: 'refused' } : one)),
    stale: added,
  };
}

export const everyDiscarded = (card: BudgetCard): boolean =>
  card.lines.length > 0 && card.lines.every((one) => one.fate === 'discarded');

/** What the draft came to once nothing is pending; a stale refusal is recorded by the server itself. */
export function settledBudgetOutcome(card: BudgetCard): ProposalOutcome | null {
  if (card.stale != null || card.lines.length === 0 || pendingOf(card).length > 0) return null;
  const accepted = card.lines.filter((one) => one.fate === 'accepted').length;
  if (accepted === card.lines.length) return 'accepted';

  return accepted > 0 ? 'partly_accepted' : 'discarded';
}

/** The Draft chip and Draft again, while the person may draft here; `null` when they may not draft at all. */
export type DraftOffer = 'loading' | 'chip' | 'pending' | 'out' | null;

export function draftOfferOf(said: {
  manage: boolean;
  tools: AssistantTools | null;
  card: BudgetCard | null;
}): DraftOffer {
  if (!said.manage) return null;
  if (said.tools == null) return 'loading';
  if (!said.tools.drafting.on || !said.tools.tools.includes(BUDGET_TOOL)) return 'out';

  return pendingOf(said.card).length > 0 ? 'pending' : 'chip';
}

/** The price shown before anyone asks, never on a card: the included drafts or the credits, then that questions are free. */
export function priceLine(t: TFunction, cost: string | null): string | null {
  return cost == null ? null : `${cost} ${t('budgetAssist.andFree')}`;
}

export function rateFigure(amount: string, currency: string, locale: string): string {
  const digits = /\.0*$/u.test(amount) || !amount.includes('.') ? 0 : minorDigits(currency);

  return numberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount as unknown as number);
}

export function unitOf(t: TFunction, basis: string): string {
  return basis === 'fixed' || basis === 'per_staff_hour' ? '' : t(`budgetAssist.unit.${basis}`);
}

const PAST_TYPES = ['wedding', 'birthday', 'gala', 'conference', 'party'] as const;

export function sourceWords(
  t: TFunction,
  line: DraftLine,
  eventType: string,
  currency: string,
  locale: string,
): { source: string; detail: string | null } {
  if (line.source === 'guess') return { source: t('budgetAssist.guess'), detail: null };
  if (line.events < 3)
    return {
      source: t('budgetAssist.fromEvent', { event: line.fromEvent }),
      detail: t('budgetAssist.notPattern', { count: line.events }),
    };
  const type = PAST_TYPES.find((one) => one === eventType);
  const unit = unitOf(t, line.basis);
  const range = t('budgetAssist.range', {
    low: rateFigure(line.low, currency, locale),
    high: rateFigure(line.high, currency, locale),
  });

  return {
    source:
      eventType === 'other'
        ? t('budgetAssist.fromPastOther', { count: line.events })
        : t(type == null ? 'budgetAssist.fromPastEvents' : `budgetAssist.fromPast.${type}`, {
            count: line.events,
          }),
    detail: t('budgetAssist.middle', {
      range: unit === '' ? range : t('budgetAssist.withUnit', { figure: range, unit }),
      middle: rateFigure(line.rate, currency, locale),
    }),
  };
}

/** The hour and minute in the event's zone, with the date before it when it is not today there (CLDR). */
export function addedAtWords(at: string, zone: string, locale: string, now = new Date()): string {
  const when = new Date(at);
  const day = (date: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, dateStyle: 'short' }).format(date);

  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    ...(day(when) === day(now) ? {} : { day: 'numeric', month: 'short' }),
  }).format(when);
}

export function staleWords(
  t: TFunction,
  added: readonly AddedSince[],
  zone: string,
  locale: string,
): string {
  const last = added.at(-1);
  const after =
    last == null
      ? null
      : added.length === 1
        ? t('budgetAssist.addedOne', {
            name: last.label,
            time: addedAtWords(last.at, zone, locale),
          })
        : t('budgetAssist.addedMany', {
            count: added.length,
            time: addedAtWords(last.at, zone, locale),
          });

  return after == null ? t('budgetAssist.stale') : `${t('budgetAssist.stale')} ${after}`;
}

/** sc-86's answer to a cost question as it came back, or why it was not costed. */
export type CostCard =
  | {
      kind: 'costed';
      whatIf: WhatIf;
      changes: Readonly<Record<WhatIfChange, number>>;
      now: Readonly<Record<WhatIfChange, number>> & { coming: number };
    }
  | { kind: 'unmatched' }
  | {
      kind: 'refused';
      reason: 'too_large' | 'below_zero' | 'refused';
      change: string;
      count: number;
    };

const CHANGES: readonly WhatIfChange[] = ['guests', 'tables', 'staff_hours', 'days'];

function counts(raw: unknown): Record<WhatIfChange, number> {
  const one = record(raw);

  return Object.fromEntries(
    CHANGES.map((change) => [change, typeof one[change] === 'number' ? one[change] : 0]),
  ) as Record<WhatIfChange, number>;
}

export function costCardOf(result: unknown): CostCard {
  const body = record(result);

  if (body.costed === true) {
    const whatIf = asWhatIf(body);
    const asked = record(body.asked);
    const now = record(asked.now);
    if (whatIf != null)
      return {
        kind: 'costed',
        whatIf,
        changes: counts(asked.changes),
        now: { ...counts(now), coming: typeof now.coming === 'number' ? now.coming : 0 },
      };
  }
  if (body.reason === 'unmatched') return { kind: 'unmatched' };

  return {
    kind: 'refused',
    reason: body.reason === 'too_large' || body.reason === 'below_zero' ? body.reason : 'refused',
    change: text(body.change),
    count: typeof body.count === 'number' ? body.count : 0,
  };
}

/** What a change that moves nothing says in place of the lines it used. */
export function stillWords(
  t: TFunction,
  card: Extract<CostCard, { kind: 'costed' }>,
): string | null {
  if (card.changes.guests !== 0) return t('decisionAnswer.nothingPerGuest');
  if (card.changes.days !== 0) return t('budgetAssist.nothingPerDay');

  return null;
}

/** The words a cost question gets with no card: an unmatched change, or one sc-86 refused, each with no figure. */
export function costRefusalWords(t: TFunction, card: CostCard): string | null {
  if (card.kind === 'costed') return null;
  if (card.kind === 'unmatched') return t('budgetAssist.unmatched');
  if (card.reason === 'too_large')
    return `${t('budgetAssist.couldNotCost')} ${t('budgetAssist.overLimit')}`;
  if (card.reason === 'below_zero' && CHANGES.some((one) => one === card.change))
    return `${t('budgetAssist.couldNotCost')} ${t(`budgetAssist.belowZero.${card.change}`, { count: card.count })}`;

  return t('budgetAssist.couldNotCost');
}

const isZero = (amount: string): boolean => Number(amount) === 0;

/** A change in money with its sign, whole when it is whole, as decide's headline is. */
export function signed(amount: string, currency: string, locale: string): string {
  const digits = Number.isInteger(Number(amount)) ? 0 : minorDigits(currency);

  return numberFormat(locale, {
    style: 'currency',
    currency,
    signDisplay: 'exceptZero',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount as unknown as number);
}

/** Which of the budget's two figures a change lands on, and by how much; `up` is `null` when it moves nothing. */
export function headlineWords(
  t: TFunction,
  whatIf: WhatIf,
  locale: string,
): { figure: string; lands: string | null; up: boolean | null } {
  const settled = whatIf.confirmed.delta;
  const ifAll = whatIf.potential.delta;
  const money = (amount: string) => signed(amount, whatIf.currency, locale);

  if (isZero(settled) && isZero(ifAll) && whatIf.lines.length === 0)
    return { figure: t('budgetAssist.noChange'), lands: null, up: null };
  const moved = isZero(ifAll) ? settled : ifAll;
  const up = Number(moved) >= 0;
  const lands = isZero(settled)
    ? t('budgetAssist.ifAllCome')
    : settled === ifAll
      ? t('budgetAssist.both')
      : null;
  const figure =
    lands == null
      ? t('budgetAssist.split', { settled: money(settled), ifAll: money(ifAll) })
      : money(moved);

  return {
    figure: whatIf.fullCostKnown ? figure : t('budgetAssist.atLeast', { amount: figure }),
    lands,
    up,
  };
}

/** The change as it was sent, so a misread question shows. */
export function askedAsWords(t: TFunction, card: Extract<CostCard, { kind: 'costed' }>): string {
  return CHANGES.filter((change) => card.changes[change] !== 0)
    .map((change) => {
      const by = card.changes[change];
      const from = card.now[change];
      const words = t(`budgetAssist.asked.${change}_${by > 0 ? 'more' : 'fewer'}`, {
        count: Math.abs(by),
        from,
        to: from + by,
      });

      return change === 'guests'
        ? `${words} ${t('budgetAssist.comingStays', { count: card.now.coming })}`
        : words;
    })
    .join(' ');
}

const COUNTED: Readonly<Record<string, string>> = {
  per_head: 'heads',
  per_table: 'tables',
  per_staff_hour: 'staffHours',
  per_day: 'days',
};

/** One moved line: its count change on the figure that moved, its rate, and its change in money. */
export function movedWords(
  t: TFunction,
  line: MovedLine,
  rate: BudgetLine | null,
  currency: string,
  locale: string,
): { counts: string; change: string | null } {
  const settledMoved = line.quantity.confirmed.from !== line.quantity.confirmed.to;
  const count =
    settledMoved && line.basis !== 'per_head' ? line.quantity.confirmed : line.quantity.potential;
  const counted = t(`budgetAssist.counted.${COUNTED[line.basis] ?? 'heads'}`, {
    count: count.to,
    from: count.from,
    to: count.to,
  });
  const price = rate == null ? null : (rate.rate ?? rate.amount);
  const unit = unitOf(t, line.basis);
  const rateText =
    price == null
      ? null
      : unit === ''
        ? rateFigure(price, currency, locale)
        : t('budgetAssist.withUnit', { figure: rateFigure(price, currency, locale), unit });
  const cost = line.cost;
  const change =
    cost == null
      ? null
      : isZero(cost.confirmed.delta) || cost.confirmed.delta === cost.potential.delta
        ? signed(
            isZero(cost.confirmed.delta) ? cost.potential.delta : cost.confirmed.delta,
            currency,
            locale,
          )
        : t('budgetAssist.split', {
            settled: signed(cost.confirmed.delta, currency, locale),
            ifAll: signed(cost.potential.delta, currency, locale),
          });

  return { counts: rateText == null ? counted : `${counted} · ${rateText}`, change };
}
