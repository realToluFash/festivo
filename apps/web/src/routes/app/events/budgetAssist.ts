import {
  type AssistantAnswer,
  type AssistantTools,
  type ProposalOutcome,
  type VendorCategory,
  VENDOR_CATEGORIES,
  rateFigure,
  unitOf,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';

export const BUDGET_TOOL = 'propose_budget_lines';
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

export function refusedStale(card: BudgetCard, added: readonly AddedSince[]): BudgetCard {
  return {
    ...card,
    lines: card.lines.map((one) => (one.fate === 'pending' ? { ...one, fate: 'refused' } : one)),
    stale: added,
  };
}

/** Undo hands lines back to the draft: pending again, or refused with the rest once the draft is stale. */
export function undone(card: BudgetCard, keys: readonly string[]): BudgetCard {
  return withFates(card, keys, (one) => ({
    ...one,
    fate: card.stale == null ? 'pending' : 'refused',
    lineId: null,
  }));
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

export function priceLine(t: TFunction, cost: string | null): string | null {
  return cost == null ? null : `${cost} ${t('budgetAssist.andFree')}`;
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
