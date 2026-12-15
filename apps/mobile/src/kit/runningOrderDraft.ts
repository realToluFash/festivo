import {
  ApiError,
  type AssistantDrafting,
  type AssistantTools,
  type ProposalOutcome,
  type ScheduleItem,
  type ScheduleItemDetails,
} from '@soirely/api-client';
import { type AssistantTurn, type Conversation, formatWallClock } from '@soirely/domain';
import type { TFunction } from 'i18next';

export const RUN_TOOL = 'propose_running_order';
export const SCHEDULE_CONTEXT = 'schedule';
export const MOST_ITEMS = 200;
export const NO_LENGTH = -1;

export const CHIPS = ['chipDraft', 'chipSpeech'] as const;
export type Chip = (typeof CHIPS)[number];

export function scheduleResources(eventId: string, readsSchedule: boolean): string[] {
  return [
    `soirely://events/${eventId}`,
    ...(readsSchedule ? [`soirely://events/${eventId}/schedule`] : []),
  ];
}

export type Offer = 'loading' | 'chips' | 'questionsOnly' | 'explainsOnly';

export function offerOf(said: { manage: boolean; tools: AssistantTools | null }): Offer {
  if (!said.manage) return 'explainsOnly';
  if (said.tools == null) return 'loading';
  if (!said.tools.drafting.on) return 'questionsOnly';
  if (!said.tools.tools.includes(RUN_TOOL)) return 'explainsOnly';

  return 'chips';
}

export type LineAt =
  'open' | 'added' | 'saved' | 'changed' | 'deleted' | 'limit' | 'discarded' | 'cleared';

export interface RunLine {
  key: string;
  kind: 'new' | 'change';
  itemId: string;
  /** If-Match for the next change: the proposal's, then whatever Undo left the item at. */
  version: number;
  startsAt: string;
  lengthMinutes: number;
  title: string;
  place: string;
  ownerName: string;
  ownerRole: string;
  wasStartsAt: string;
  wasLengthMinutes: number;
  at: LineAt;
  refused: boolean;
  /** The item's version once this line saved it, which Undo must still find. */
  savedVersion: number | null;
  /** On a change, the item as it was before the save, for Undo to put back. */
  before: ScheduleItemDetails | null;
  notBack: boolean;
  /** An open line whose last Accept failed with a network error or a 422. */
  notSaved: boolean;
}

export interface RunLeftOut {
  key: string;
  /** None for sc-3985's two reasons, which may name what the person cannot see. */
  shown: { startsAt: string; title: string } | null;
  reason: string;
}

export interface RunCard {
  interactionId: string;
  callId: string;
  lines: readonly RunLine[];
  leftOut: readonly RunLeftOut[];
  discarded: 'all' | 'rest' | null;
  recorded: ProposalOutcome | null;
}

export interface RunTurn extends AssistantTurn {
  schedule?: RunCard;
}

export interface RunConversation extends Conversation {
  turns: readonly RunTurn[];
}

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
}

function list(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

const textOf = (raw: unknown): string => (typeof raw === 'string' ? raw : '');

function lineOf(raw: unknown, key: string): RunLine | null {
  const part = record(raw);
  const { itemId, version, startsAt, lengthMinutes, title, wasLengthMinutes } = part;
  if (
    typeof itemId !== 'string' ||
    typeof version !== 'number' ||
    typeof startsAt !== 'string' ||
    typeof lengthMinutes !== 'number' ||
    typeof title !== 'string'
  )
    return null;

  return {
    key,
    kind: itemId === '' ? 'new' : 'change',
    itemId,
    version,
    startsAt,
    lengthMinutes,
    title,
    place: textOf(part.place),
    ownerName: textOf(part.ownerName),
    ownerRole: textOf(part.ownerRole),
    wasStartsAt: textOf(part.wasStartsAt),
    wasLengthMinutes: typeof wasLengthMinutes === 'number' ? wasLengthMinutes : NO_LENGTH,
    at: 'open',
    refused: false,
    savedVersion: null,
    before: null,
    notBack: false,
    notSaved: false,
  };
}

/** Only a line the server built carries its event and its was-length; a raw argument it refused does not, and may name what the person cannot see. */
function shownOf(raw: unknown): RunLeftOut['shown'] {
  const part = record(raw);
  const { eventId, startsAt, title, wasLengthMinutes } = part;

  return typeof eventId === 'string' &&
    typeof startsAt === 'string' &&
    typeof title === 'string' &&
    typeof wasLengthMinutes === 'number'
    ? { startsAt, title }
    : null;
}

export function runCardOf(
  answer: { interactionId: string },
  callId: string,
  result: unknown,
): RunCard {
  const lines = list(record(result).parts).flatMap((raw, at) => lineOf(raw, `${at}`) ?? []);
  const leftOut = list(record(result).leftOut).flatMap((raw, at): RunLeftOut[] => {
    const one = record(raw);
    const reason = textOf(one.reason);

    return reason === '' ? [] : [{ key: `out-${at}`, shown: shownOf(one.part), reason }];
  });

  return {
    interactionId: answer.interactionId,
    callId,
    lines: inTimeOrder(lines),
    leftOut,
    discarded: null,
    recorded: null,
  };
}

export function inTimeOrder<T extends { startsAt: string; key: string }>(lines: readonly T[]): T[] {
  return [...lines].sort(
    (a, b) => a.startsAt.localeCompare(b.startsAt) || Number(a.key) - Number(b.key),
  );
}

export const isOpen = (line: RunLine): boolean => line.at === 'open';

export const isRefused = (line: RunLine): boolean =>
  line.at === 'changed' || line.at === 'deleted' || line.at === 'limit';

export const isDone = (line: RunLine): boolean => line.at === 'added' || line.at === 'saved';

export function shownLines(card: RunCard): RunLine[] {
  return inTimeOrder(card.lines.filter((line) => line.at !== 'discarded' && line.at !== 'cleared'));
}

export function openCount(card: RunCard | null): number {
  return card == null ? 0 : card.lines.filter(isOpen).length;
}

export function nothingToAccept(card: RunCard): boolean {
  return card.lines.length === 0;
}

export function nextOpen(lines: readonly RunLine[], key: string): string | null {
  const order = inTimeOrder(lines);
  const at = order.findIndex((one) => one.key === key);

  return [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find(isOpen)?.key ?? null;
}

export function withLine(card: RunCard, key: string, change: (line: RunLine) => RunLine): RunCard {
  return { ...card, lines: card.lines.map((line) => (line.key === key ? change(line) : line)) };
}

export function discardLine(card: RunCard, key: string): RunCard {
  return withLine(card, key, (line) =>
    isOpen(line) || isRefused(line) ? { ...line, at: 'discarded' } : line,
  );
}

export function discardRest(card: RunCard): RunCard {
  const lines = card.lines.map((line) =>
    isOpen(line) || isRefused(line) ? { ...line, at: 'cleared' as const } : line,
  );

  return { ...card, lines, discarded: lines.some(isDone) ? 'rest' : 'all' };
}

export type Refused = 'changed' | 'deleted' | 'limit';

export function refusedAt(error: unknown): Refused | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 412) return 'changed';
  if (error.status === 404) return 'deleted';
  if (error.status === 409 && error.is('schedule_item_limit')) return 'limit';

  return null;
}

export function refused(line: RunLine, at: Refused): RunLine {
  return { ...line, at, refused: true, notSaved: false };
}

/** A schedule item's start as the form sends it: RFC 3339 in the event zone's offset, cut to its wall clock. */
export function wallOf(startsAt: string): string {
  return startsAt.slice(0, 16);
}

export function detailsOf(item: ScheduleItem): ScheduleItemDetails {
  return {
    title: item.title,
    startsAt: wallOf(item.startsAt),
    lengthMinutes: item.lengthMinutes,
    place: item.place,
    ownerName: item.ownerName,
    ownerRole: item.ownerRole,
    note: item.note,
    fixedTime: item.fixedTime,
    showToGuests: item.showToGuests,
  };
}

const orNull = (text: string): string | null => (text.trim() === '' ? null : text);

export function addedDetails(line: RunLine): ScheduleItemDetails {
  return {
    title: line.title,
    startsAt: line.startsAt,
    lengthMinutes: line.lengthMinutes,
    place: orNull(line.place),
    ownerName: orNull(line.ownerName),
    ownerRole: orNull(line.ownerRole),
    note: null,
    fixedTime: false,
    showToGuests: false,
  };
}

/** A change moves Starts and Lasts only; every other field goes as the item has it. */
export function changedDetails(line: RunLine, item: ScheduleItem): ScheduleItemDetails {
  return { ...detailsOf(item), startsAt: line.startsAt, lengthMinutes: line.lengthMinutes };
}

export function savedLine(
  line: RunLine,
  saved: { itemId: string; version: number },
  before: ScheduleItemDetails | null,
): RunLine {
  return {
    ...line,
    itemId: saved.itemId,
    at: line.kind === 'new' ? 'added' : 'saved',
    savedVersion: saved.version,
    before,
    notBack: false,
    notSaved: false,
  };
}

export function undoneLine(line: RunLine, version: number | null): RunLine {
  return {
    ...line,
    itemId: line.kind === 'new' ? '' : line.itemId,
    version: line.kind === 'new' ? 0 : (version ?? line.version),
    at: 'open',
    savedVersion: null,
    before: null,
    notBack: false,
    notSaved: false,
  };
}

export function settledOutcome(card: RunCard): ProposalOutcome | null {
  if (card.lines.some(isOpen)) return null;
  const accepted = card.lines.filter(isDone).length;
  const stale = card.lines.some((line) => line.refused);
  const rest = card.lines.filter((line) => line.at === 'discarded' || line.at === 'cleared').length;

  if (accepted > 0) return rest === 0 && !stale ? 'accepted' : 'partly_accepted';
  if (stale) return 'stale_refused';
  if (rest === 0) return null;
  return 'discarded';
}

export function latestCard(turns: readonly RunTurn[]): RunCard | null {
  return [...turns].reverse().find((turn) => turn.schedule != null)?.schedule ?? null;
}

export function withCard(
  turns: readonly RunTurn[],
  callId: string,
  change: (card: RunCard) => RunCard,
): RunTurn[] {
  return turns.map((turn) =>
    turn.schedule?.callId === callId ? { ...turn, schedule: change(turn.schedule) } : turn,
  );
}

const asUtc = (wall: string): Date => new Date(`${wall.slice(0, 16)}:00Z`);

export function cardDay(card: RunCard): string {
  return (
    shownLines(card)[0]?.startsAt ??
    card.leftOut.find((one) => one.shown != null)?.shown?.startsAt ??
    ''
  ).slice(0, 10);
}

export function dayWords(day: string, locale: string): string {
  if (day === '') return '';

  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(asUtc(`${day}T12:00`));
}

export function whenWords(t: TFunction, startsAt: string, day: string, locale: string): string {
  const time = formatWallClock(startsAt, locale);
  if (startsAt.slice(0, 10) === day) return time;
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'short' }).format(
    asUtc(startsAt),
  );

  return t('runningOrder.dayTime', { day: weekday, time });
}

export function lengthWords(t: TFunction, minutes: number): string {
  return minutes < 0 ? t('runningOrder.noLength') : t('runningOrder.minutes', { count: minutes });
}

export function whoWords(t: TFunction, line: RunLine): string {
  return [
    line.place === '' ? t('runningOrder.main') : line.place,
    line.ownerRole,
    line.ownerName === '' ? t('runningOrder.noOwner') : line.ownerName,
  ]
    .filter((one) => one !== '')
    .join(' · ');
}

export function acceptName(t: TFunction, line: RunLine, day: string, locale: string): string {
  return t('runningOrder.acceptAt', {
    title: line.title,
    time: whenWords(t, line.startsAt, day, locale),
  });
}

export function discardName(t: TFunction, line: RunLine, day: string, locale: string): string {
  return t('runningOrder.discardAt', {
    title: line.title,
    time: whenWords(t, line.startsAt, day, locale),
  });
}

export function refusedWords(t: TFunction, line: RunLine): string | null {
  if (line.at === 'changed') return t('runningOrder.changedSince');
  if (line.at === 'deleted') return t('runningOrder.deletedSince');
  if (line.at === 'limit') return t('runningOrder.limit', { max: MOST_ITEMS });

  return null;
}

export function discardedWords(t: TFunction, card: RunCard): string | null {
  if (card.discarded === 'all') return t('runningOrder.allDiscarded');
  if (card.discarded === 'rest') return t('runningOrder.restDiscarded');

  return null;
}

export function leftShownWords(t: TFunction, one: RunLeftOut, locale: string): string | null {
  if (one.shown == null) return null;

  return t('runningOrder.leftAt', {
    day: dayWords(one.shown.startsAt.slice(0, 10), locale),
    time: formatWallClock(one.shown.startsAt, locale),
    title: one.shown.title,
  });
}

export function landedWords(t: TFunction, card: RunCard): string {
  return nothingToAccept(card)
    ? t('runningOrder.nothingToAccept')
    : t('runningOrder.changes', { count: card.lines.length });
}

export function costWords(t: TFunction, drafting: AssistantDrafting): string | null {
  const { includedLeft, includedTotal } = drafting;

  if (includedTotal === 'unlimited' || includedLeft === 'unlimited') return null;
  if (includedLeft > 0)
    return t('assistant.draftsLeft', { left: includedLeft, count: includedTotal });

  return t('assistant.draftCosts', {
    cost: t('assistant.credits', { count: drafting.creditsPerDraft }),
    balance: t('assistant.creditsLeft', { count: drafting.creditsLeft }),
  });
}

export function backOnDate(backOn: string | null, today: Date): Date {
  return backOn == null ? today : new Date(`${backOn.slice(0, 10)}T00:00:00Z`);
}
