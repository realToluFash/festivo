import type {
  AssistantAnswer,
  AssistantTools,
  ProposalOutcome,
  ScheduleItem,
  ScheduleItemDetails,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { type Reader, dayAndTime, dayName, detailsOfItem, timeOf } from './scheduleArea.ts';

export const RUN_TOOL = 'propose_running_order';

export const SCHEDULE_RESOURCES = (eventId: string): string[] => [
  `soirely://events/${eventId}`,
  `soirely://events/${eventId}/schedule`,
];

export type RunOffer = 'loading' | 'chips' | 'questionsOnly' | 'explainsOnly';

export type RunChip = 'draft' | 'speech';

export const RUN_CHIPS: readonly RunChip[] = ['draft', 'speech'];

/** `discarded` is a line its own Discard took off; `cleared` one the card's Discard took off. */
export type LineAt =
  'open' | 'added' | 'saved' | 'changed' | 'deleted' | 'limit' | 'discarded' | 'cleared';

/** A line of the draft. `version` is what a change sends as If-Match, and after a save the item's version then, so Undo and a second Accept send what the item is at. */
export interface RunLine {
  key: string;
  kind: 'new' | 'change';
  itemId: string | null;
  version: number;
  startsAt: string;
  lengthMinutes: number;
  title: string;
  place: string | null;
  ownerName: string | null;
  ownerRole: string | null;
  wasStartsAt: string | null;
  wasLengthMinutes: number | null;
  at: LineAt;
  before: ScheduleItemDetails | null;
  notBack: boolean;
  refused: boolean;
}

/** A line the server took out. `shown` is the line itself for the schedule's own rules, and none for sc-3985's two, which may name what the person cannot see. */
export interface RunLeftOut {
  shown: { startsAt: string; title: string } | null;
  reason: string;
}

/** The asker's own draft, kept in their conversation on this device, never the event's. */
export interface RunCard {
  interactionId: string;
  callId: string;
  lines: readonly RunLine[];
  leftOut: readonly RunLeftOut[];
  discarded: 'all' | 'rest' | null;
  recorded: ProposalOutcome | null;
}

export function runOfferOf(said: { manage: boolean; tools: AssistantTools | null }): RunOffer {
  if (!said.manage) return 'explainsOnly';
  if (said.tools == null) return 'loading';
  if (!said.tools.drafting.on || !said.tools.tools.includes(RUN_TOOL)) return 'questionsOnly';
  return 'chips';
}

export function runChipWords(t: TFunction, chip: RunChip): string {
  return t(chip === 'draft' ? 'runningOrder.chipDraft' : 'runningOrder.chipSpeech');
}

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
}

function list(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

const textOr = (raw: unknown): string | null =>
  typeof raw === 'string' && raw.trim() !== '' ? raw : null;

function lineOf(raw: unknown, at: number): RunLine | null {
  const part = record(raw);
  const { itemId, version, startsAt, lengthMinutes, title, wasStartsAt, wasLengthMinutes } = part;
  if (
    typeof itemId !== 'string' ||
    typeof version !== 'number' ||
    typeof startsAt !== 'string' ||
    typeof lengthMinutes !== 'number' ||
    typeof title !== 'string'
  )
    return null;
  const change = itemId !== '';

  return {
    key: `line-${at}`,
    kind: change ? 'change' : 'new',
    itemId: change ? itemId : null,
    version,
    startsAt,
    lengthMinutes,
    title,
    place: textOr(part.place),
    ownerName: textOr(part.ownerName),
    ownerRole: textOr(part.ownerRole),
    wasStartsAt: change ? textOr(wasStartsAt) : null,
    wasLengthMinutes:
      change && typeof wasLengthMinutes === 'number' && wasLengthMinutes >= 0
        ? wasLengthMinutes
        : null,
    at: 'open',
    before: null,
    notBack: false,
    refused: false,
  };
}

/** A left-out part is a whole line only when the server held it to the schedule's rules: it then carries `wasLengthMinutes`. */
function leftOutOf(raw: unknown): RunLeftOut | null {
  const one = record(raw);
  const reason = typeof one.reason === 'string' ? one.reason : '';
  if (reason === '') return null;
  const part = record(one.part);
  const whole =
    typeof part.wasLengthMinutes === 'number' &&
    typeof part.startsAt === 'string' &&
    typeof part.title === 'string';

  return {
    shown: whole ? { startsAt: part.startsAt as string, title: part.title as string } : null,
    reason,
  };
}

export function runCardOf(
  answer: Pick<AssistantAnswer, 'interactionId'>,
  call: { callId: string },
  result: unknown,
): RunCard {
  const lines = list(record(result).parts).flatMap((raw, at) => lineOf(raw, at) ?? []);

  return {
    interactionId: answer.interactionId,
    callId: call.callId,
    lines: inTimeOrder(lines),
    leftOut: list(record(result).leftOut).flatMap((raw) => leftOutOf(raw) ?? []),
    discarded: null,
    recorded: null,
  };
}

export function inTimeOrder(lines: readonly RunLine[]): RunLine[] {
  return [...lines].sort(
    (a, b) => a.startsAt.localeCompare(b.startsAt) || a.key.localeCompare(b.key, 'en'),
  );
}

export const isOpen = (line: RunLine): boolean => line.at === 'open';

export const isRefused = (line: RunLine): boolean =>
  line.at === 'changed' || line.at === 'deleted' || line.at === 'limit';

export const isSaved = (line: RunLine): boolean => line.at === 'added' || line.at === 'saved';

/** The lines the card still draws: none its own Discard or the card's took off. */
export function shownLines(card: RunCard): RunLine[] {
  return inTimeOrder(card.lines.filter((line) => line.at !== 'discarded' && line.at !== 'cleared'));
}

export function withLine(card: RunCard, key: string, change: (line: RunLine) => RunLine): RunCard {
  return { ...card, lines: card.lines.map((line) => (line.key === key ? change(line) : line)) };
}

/** The card's Discard: every open and refused line off, and the one line that takes their place. */
export function discardRest(card: RunCard): RunCard {
  const lines = card.lines.map((line) =>
    isOpen(line) || isRefused(line) ? { ...line, at: 'cleared' as const } : line,
  );

  return { ...card, lines, discarded: lines.some(isSaved) ? 'rest' : 'all' };
}

export function settledRunOutcome(card: RunCard): ProposalOutcome | null {
  if (card.lines.some((line) => isOpen(line) || isRefused(line))) return null;
  const accepted = card.lines.filter(isSaved).length;
  const refused = card.lines.some((line) => line.refused);
  const rest = card.lines.filter((line) => line.at === 'discarded' || line.at === 'cleared').length;

  if (accepted > 0) return rest === 0 && !refused ? 'accepted' : 'partly_accepted';
  if (refused) return 'stale_refused';
  if (rest === 0) return null;
  return 'discarded';
}

/** A new item as one added by hand with Fixed time, Show to guests, the note and the course left alone. */
export function newDetails(line: RunLine): ScheduleItemDetails {
  return {
    title: line.title,
    startsAt: line.startsAt,
    lengthMinutes: line.lengthMinutes,
    place: line.place,
    ownerName: line.ownerName,
    ownerRole: line.ownerRole,
    note: null,
    fixedTime: false,
    showToGuests: false,
  };
}

/** A change moves Starts and Lasts only; every other field goes as the item has it, and its course is left out so the link stays. */
export function changeDetails(line: RunLine, item: ScheduleItem): ScheduleItemDetails {
  return { ...detailsOfItem(item), startsAt: line.startsAt, lengthMinutes: line.lengthMinutes };
}

export function cardDay(card: RunCard): string | null {
  const first =
    inTimeOrder(card.lines)[0]?.startsAt ??
    card.leftOut.find((one) => one.shown != null)?.shown?.startsAt ??
    null;

  return first?.slice(0, 10) ?? null;
}

/** A start on another day than the card's carries its weekday, as the Schedule writes one after midnight. */
export function whenOn(wall: string, day: string | null, reader: Reader, t: TFunction): string {
  if (day == null || wall.slice(0, 10) === day) return timeOf(wall, reader);
  const weekday = new Intl.DateTimeFormat(reader.locale, {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(new Date(`${wall.slice(0, 10)}T12:00:00Z`));

  return t('schedule.weekdayAndTime', { weekday, time: timeOf(wall, reader) });
}

export function dayLine(card: RunCard, reader: Reader): string | null {
  const day = cardDay(card);

  return day == null ? null : dayName(day, reader);
}

export function lengthWords(lengthMinutes: number | null, t: TFunction): string {
  return lengthMinutes == null
    ? t('schedule.noLength')
    : t('schedule.minutes', { count: lengthMinutes });
}

export function whoOf(line: RunLine, t: TFunction): string {
  return [line.place ?? t('schedule.main'), line.ownerRole, line.ownerName ?? t('schedule.noOwner')]
    .filter((one): one is string => one != null && one !== '')
    .join(' · ');
}

export function leftShown(one: RunLeftOut, reader: Reader, t: TFunction): string | null {
  if (one.shown == null) return null;

  return t('runningOrder.leftWhat', {
    when: dayAndTime(one.shown.startsAt, reader, t),
    title: one.shown.title,
  });
}

export function refusedWords(line: RunLine, t: TFunction, itemsMaximum: number): string {
  if (line.at === 'changed') return t('runningOrder.changedSince');
  if (line.at === 'deleted') return t('runningOrder.deletedSince');
  if (line.at === 'limit') return t('schedule.limit', { max: itemsMaximum });
  return '';
}

/** After Accept or Discard: the next open line after this one, wrapping to the first. */
export function nextOpen(lines: readonly RunLine[], key: string): RunLine | null {
  const order = inTimeOrder(lines);
  const at = order.findIndex((one) => one.key === key);

  return [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find(isOpen) ?? null;
}
