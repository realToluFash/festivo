import { visibleLength } from './visibleText.ts';
/** The API's event name limit, counted in characters after trimming. */
export const EVENT_NAME_MAXIMUM = 120;

/** The API's EventType, in the order the forms offer them, Other last (sc-3588). */
export const EVENT_TYPES = [
  'wedding',
  'birthday',
  'anniversary',
  'engagement',
  'baby_shower',
  'graduation',
  'memorial',
  'religious',
  'cultural',
  'party',
  'gala',
  'conference',
  'corporate',
  'other',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export function isEventType(value: unknown): value is EventType {
  return (EVENT_TYPES as readonly unknown[]).includes(value);
}

export type EventField = 'name' | 'type' | 'startsAt' | 'endsAt';

export type EventProblem =
  'nameBlank' | 'nameTooLong' | 'typeMissing' | 'startMissing' | 'endMissing' | 'endBeforeStart';

export interface EventDraft {
  name: string;
  /** Empty until one is chosen, on a new event only. */
  type: EventType | '';
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

export function eventNameOf(typed: string): string {
  return typed.trim();
}

export function eventNameLength(typed: string): number {
  return visibleLength(eventNameOf(typed));
}

/** ISO 8601 with no offset, as the API takes it: the time is local to the event's zone. */
export function localDateTime(date: string, time: string): string | null {
  return date === '' || time === '' ? null : `${date}T${time}`;
}

/** In the order the form shows its fields, so the first is the one focus goes to. */
export function eventProblems(
  draft: EventDraft,
  timeZone: string,
): { field: EventField; problem: EventProblem }[] {
  const problems: { field: EventField; problem: EventProblem }[] = [];
  const length = eventNameLength(draft.name);
  const startsAt = savedWallClock(draft.startDate, draft.startTime, timeZone);
  const endsAt = savedWallClock(draft.endDate, draft.endTime, timeZone);

  if (length === 0) problems.push({ field: 'name', problem: 'nameBlank' });
  else if (length > EVENT_NAME_MAXIMUM) problems.push({ field: 'name', problem: 'nameTooLong' });

  if (draft.type === '') problems.push({ field: 'type', problem: 'typeMissing' });

  if (startsAt == null) problems.push({ field: 'startsAt', problem: 'startMissing' });

  if (endsAt == null) problems.push({ field: 'endsAt', problem: 'endMissing' });
  else if (startsAt != null && endsAt < startsAt)
    problems.push({ field: 'endsAt', problem: 'endBeforeStart' });

  return problems;
}

const MINUTE = 60_000;
const DAY = 86_400_000;

/** As the API's LocalTimeResolver saves it (RFC 5545 §3.3.5): a time the clocks skip moves later by the gap. */
export function savedWallClock(date: string, time: string, timeZone: string): string | null {
  const typed = localDateTime(date, time);

  if (typed == null) return null;

  return resolved(typed, timeZone)?.wallClock ?? typed;
}

/** The instant the API's LocalTimeResolver stores a date and time in a zone at, or null when either is blank or the zone is not one. */
export function resolvedInstant(date: string, time: string, timeZone: string): number | null {
  const typed = localDateTime(date, time);

  return typed == null ? null : (resolved(typed, timeZone)?.instant ?? null);
}

export function skippedTime(
  date: string,
  time: string,
  timeZone: string,
): { savedAs: string } | null {
  const typed = localDateTime(date, time);
  const saved = typed == null ? null : resolved(typed, timeZone);

  return saved == null || saved.wallClock === typed ? null : { savedAs: saved.wallClock };
}

/** As the API's EventDuplicator ends a copy: the original's length on the clock after the saved start (sc-3593). */
export function copiedEnd(
  date: string,
  time: string,
  timeZone: string,
  original: { startsAt: string; endsAt: string },
): Date | null {
  const typed = localDateTime(date, time);
  const start = typed == null ? null : resolved(typed, timeZone);
  const length = clockMinutes(original, timeZone);

  if (start == null || length == null) return null;

  const end = clockAfter(start.wallClock, length);
  const instant = end == null ? null : resolved(end, timeZone)?.instant;

  return instant == null ? null : new Date(instant);
}

/** End minus start as the event's page shows them, whatever the clocks did in between. */
export function clockMinutes(
  event: { startsAt: string; endsAt: string },
  timeZone: string,
): number | null {
  const offsetAt = timeZone === '' ? null : zoneOffsets(timeZone);
  const startsAt = Date.parse(event.startsAt);
  const endsAt = Date.parse(event.endsAt);

  if (offsetAt == null || Number.isNaN(startsAt) || Number.isNaN(endsAt)) return null;

  return Math.round((endsAt + offsetAt(endsAt) - startsAt - offsetAt(startsAt)) / MINUTE);
}

/** The API's LocalTimeResolver: a skipped time moves later by the gap, a repeated one takes the earlier offset. */
function resolved(typed: string, timeZone: string): { instant: number; wallClock: string } | null {
  const local = Date.parse(`${typed}Z`);
  const offsetAt = Number.isNaN(local) || timeZone === '' ? null : zoneOffsets(timeZone);

  if (offsetAt == null) return null;

  const before = offsetAt(local - DAY);
  const after = offsetAt(local + DAY);
  const held = [before, after].filter((offset) => offsetAt(local - offset) === offset);
  const instant = local - (held[0] ?? before);

  return { instant, wallClock: new Date(instant + offsetAt(instant)).toISOString().slice(0, 16) };
}

/** The zone's offset from UTC at an instant, in milliseconds; null when the zone is not one. */
export function zoneOffsets(timeZone: string): ((instant: number) => number) | null {
  let format: Intl.DateTimeFormat;

  try {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
  } catch {
    return null;
  }

  return (instant) => {
    const parts = format.formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes): number =>
      Number(parts.find((one) => one.type === type)?.value);
    const wall = Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
    );

    return wall - Math.floor(instant / MINUTE) * MINUTE;
  };
}

/** The end date follows the start date, typed partial dates included, until the host chooses one. */
export function filledEndDate(startDate: string, endDate: string, endChosen: boolean): string {
  return endChosen ? endDate : startDate;
}

/** A new start carries a set end with it, `length` minutes after it on the clock as sc-3593 has it; with no length, or an end before the start the host is fixing, the end date follows as filledEndDate has it. */
export function startMoved(
  draft: EventDraft,
  start: Partial<Pick<EventDraft, 'startDate' | 'startTime'>>,
  endChosen: boolean,
  timeZone: string,
  length: number | null = draftLength(draft, timeZone),
): EventDraft {
  const next = { ...draft, ...start };
  const startsAt = savedWallClock(next.startDate, next.startTime, timeZone);
  const typed =
    length == null || length < 0 || startsAt == null ? null : clockAfter(startsAt, length);
  const carried = typed == null ? null : (resolved(typed, timeZone)?.wallClock ?? typed);

  if (carried == null || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(carried))
    return { ...next, endDate: filledEndDate(next.startDate, draft.endDate, endChosen) };

  return { ...next, endDate: carried.slice(0, 10), endTime: carried.slice(11, 16) };
}

/** End minus start on the clock as they would be saved, or null until both are complete. */
export function draftLength(draft: EventDraft, timeZone: string): number | null {
  const startsAt = savedWallClock(draft.startDate, draft.startTime, timeZone);
  const endsAt = savedWallClock(draft.endDate, draft.endTime, timeZone);
  const minutes = (Date.parse(`${endsAt}Z`) - Date.parse(`${startsAt}Z`)) / MINUTE;

  return startsAt == null || endsAt == null || Number.isNaN(minutes) ? null : minutes;
}

function clockAfter(wallClock: string, minutes: number): string | null {
  const clock = Date.parse(`${wallClock}Z`) + minutes * MINUTE;

  return Number.isNaN(clock) ? null : new Date(clock).toISOString().slice(0, 16);
}

/** An event's saved values as the form types them: its wall-clock date and time, read off the offset form the API serves. */
export function draftOf(event: {
  name: string;
  type: EventType;
  startsAt: string;
  endsAt: string;
}): EventDraft {
  return {
    name: event.name,
    type: event.type,
    startDate: event.startsAt.slice(0, 10),
    startTime: event.startsAt.slice(11, 16),
    endDate: event.endsAt.slice(0, 10),
    endTime: event.endsAt.slice(11, 16),
  };
}

/** A Finished event's schedule is locked, so what was typed into it before the end passed is put back (sc-3585). */
export function scheduleKept<T extends { draft: EventDraft; timeZone: string }>(
  typed: T,
  saved: { draft: EventDraft; timeZone: string },
): T {
  const { startDate, startTime, endDate, endTime } = saved.draft;

  return {
    ...typed,
    draft: { ...typed.draft, startDate, startTime, endDate, endTime },
    timeZone: saved.timeZone,
  };
}

/** The API's venue limits, counted in characters after trimming (sc-3589). */
export const VENUE_NAME_MAXIMUM = 120;
export const VENUE_ADDRESS_MAXIMUM = 300;
export const ARRIVAL_NOTE_MAXIMUM = 500;

/** `addressId` is the suggestion the address was picked from, and is cleared by typing in it. `note` is the arrival note, which the form keeps in the Venue section (sc-24385). */
export interface VenueDraft {
  name: string;
  address: string;
  addressId: string | null;
  note: string;
}

export interface SavedVenue {
  name: string | null;
  address: { formatted: string } | null;
}

/** What the API takes: both blank is null, which removes the venue. */
export interface VenueSent {
  name: string | null;
  address: string | null;
  addressId?: string | null;
}

export type VenueField = 'venueName' | 'venueAddress' | 'arrivalNote';

export type VenueProblem = 'venueNameTooLong' | 'venueAddressTooLong' | 'arrivalNoteTooLong';

export function venueDraftOf(venue: SavedVenue | null, note: string | null = null): VenueDraft {
  return {
    name: venue?.name ?? '',
    address: venue?.address?.formatted ?? '',
    addressId: null,
    note: note ?? '',
  };
}

/** The note as it is saved, as the API's ArrivalNote has it: trimmed and otherwise as typed; only spaces or blank lines is no note. */
export function arrivalNoteSent(typed: string): string | null {
  const kept = typed.trim();

  return kept === '' ? null : kept;
}

/** Counted on what is saved, as the API counts it. */
export function arrivalNoteLength(typed: string): number {
  return visibleLength(arrivalNoteSent(typed) ?? '');
}

export function arrivalNoteTooLong(typed: string): boolean {
  return arrivalNoteLength(typed) > ARRIVAL_NOTE_MAXIMUM;
}

export function venueProblems(draft: VenueDraft): { field: VenueField; problem: VenueProblem }[] {
  const problems: { field: VenueField; problem: VenueProblem }[] = [];

  if (visibleLength(draft.name.trim()) > VENUE_NAME_MAXIMUM)
    problems.push({ field: 'venueName', problem: 'venueNameTooLong' });
  if (visibleLength(draft.address.trim()) > VENUE_ADDRESS_MAXIMUM)
    problems.push({ field: 'venueAddress', problem: 'venueAddressTooLong' });
  if (arrivalNoteTooLong(draft.note))
    problems.push({ field: 'arrivalNote', problem: 'arrivalNoteTooLong' });

  return problems;
}

export function venueSent(draft: VenueDraft): VenueSent | null {
  const name = draft.name.trim();
  const address = draft.address.trim();

  if (name === '' && address === '') return null;

  return {
    name: name === '' ? null : name,
    address: address === '' ? null : address,
    ...(draft.addressId == null || address === '' ? {} : { addressId: draft.addressId }),
  };
}

export type EventFormField = EventField | VenueField | 'timeZone' | 'currency';

/** In the order both clients' forms show them, so the first refused is the one focus goes to. */
export const EVENT_FORM_FIELDS: readonly EventFormField[] = [
  'name',
  'type',
  'startsAt',
  'endsAt',
  'venueName',
  'venueAddress',
  'arrivalNote',
  'timeZone',
  'currency',
];

/** Every check the event form makes before it sends anything, the first problem per field only. */
export function eventFormProblems(typed: {
  draft: EventDraft;
  venue: VenueDraft;
  timeZone: string;
  currency: string;
}): { field: EventFormField; problem: EventProblem | VenueProblem | 'currencyBlank' }[] {
  const found = [
    ...eventProblems(typed.draft, typed.timeZone),
    ...venueProblems(typed.venue),
    ...(typed.currency === ''
      ? [{ field: 'currency' as const, problem: 'currencyBlank' as const }]
      : []),
  ];

  return EVENT_FORM_FIELDS.flatMap((field) => found.find((one) => one.field === field) ?? []);
}

export interface EventDetails {
  name: string;
  type: EventType;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  currency: string;
}

/** Only what differs from the saved event, in the API's terms; empty when nothing changed, and then nothing is sent (sc-3587). */
export function eventChanges(
  saved: EventDetails & { venue: SavedVenue | null; arrivalNote: string | null },
  typed: { draft: EventDraft; timeZone: string; currency: string; venue: VenueDraft },
  savedDraft = draftOf(saved),
): Partial<EventDetails & { venue: VenueSent | null; arrivalNote: string | null }> {
  const was = { ...savedDraft, timeZone: saved.timeZone, currency: saved.currency };
  const changes: Partial<EventDetails & { venue: VenueSent | null; arrivalNote: string | null }> =
    {};
  const note = arrivalNoteSent(typed.venue.note);
  const venue = venueSent(typed.venue);
  const savedVenue = venueSent(venueDraftOf(saved.venue));
  const startsAt = localDateTime(typed.draft.startDate, typed.draft.startTime) ?? '';
  const endsAt = localDateTime(typed.draft.endDate, typed.draft.endTime) ?? '';

  if (eventNameOf(typed.draft.name) !== was.name) changes.name = eventNameOf(typed.draft.name);
  if (typed.draft.type !== '' && typed.draft.type !== was.type) changes.type = typed.draft.type;
  if (startsAt !== localDateTime(was.startDate, was.startTime)) changes.startsAt = startsAt;
  if (endsAt !== localDateTime(was.endDate, was.endTime)) changes.endsAt = endsAt;
  if (typed.timeZone !== was.timeZone) changes.timeZone = typed.timeZone;
  if (typed.currency !== was.currency) changes.currency = typed.currency;
  if (
    venue?.addressId != null ||
    venue?.name !== savedVenue?.name ||
    venue?.address !== savedVenue?.address
  )
    changes.venue = venue;
  if (note !== saved.arrivalNote) changes.arrivalNote = note;

  return changes;
}
