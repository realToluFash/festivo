import {
  COVER_DESCRIPTION_MAXIMUM,
  type EventDraft,
  type EventFormField,
  type EventType,
  eventFormProblems,
  firstRefusedOf,
  newEventHosts,
  visibleLength,
} from '@soirely/domain';

import type { Position } from '../../components/EventEdits.tsx';
import { ARRIVAL_NOTE, NOTE_WORDS } from './ArrivalNote.ts';
import { W, say } from './EventsWords.ts';
import { hostErrorWords } from './hostErrors.ts';

/** New event's states (sc-48607), each a ?state= on /demo/events with the form open over the list. */
export const NEW_STATES = [
  'new',
  'newFilled',
  'newRefused',
  'newCreating',
  'newNotCreated',
  'newServer',
  'newOffline',
  'newLeave',
  'newMoved',
  'newSkipped',
  'newCreated',
  'newPhoto',
  'newPhotoRefused',
  'newWhole',
  'newZone',
  'newZoneVenue',
  'newLagos',
  'newLagosZone',
  'newLagosCurrency',
  'newAden',
  'newZoneUnlisted',
  'newNewYork',
  'newNewYorkZone',
  'newClockChange',
  'newNoStart',
  'newNoStartZone',
] as const;
export type NewState = (typeof NEW_STATES)[number];

export function isNewState(state: string | null): state is NewState {
  return NEW_STATES.some((one) => one === state);
}

export interface Moment {
  date: string;
  time: string;
}

export interface NewTyped {
  name: string;
  type: EventType | '';
  hosts: { key: number; name: string }[];
  photo: boolean;
  position: Position;
  described: string;
  /** sc-203585's state alone: the photo has more to open, and whether guests can. */
  whole?: boolean;
  guests?: boolean;
  start: Moment;
  end: Moment;
  venueName: string;
  venueAddress: string;
  note: string;
  timeZone: string;
  currency: string;
}

export const ORG_DEFAULTS = { timeZone: 'Europe/London', currency: 'GBP' };

export const BLANK: NewTyped = {
  name: '',
  type: '',
  hosts: [{ key: 0, name: '' }],
  photo: false,
  position: 'middle',
  described: '',
  start: { date: '', time: '' },
  end: { date: '', time: '' },
  venueName: '',
  venueAddress: '',
  note: '',
  ...ORG_DEFAULTS,
};

export const FILLED: NewTyped = {
  name: 'Adaeze & Tunde’s wedding',
  type: 'wedding',
  hosts: [
    { key: 0, name: 'Adaeze Obi' },
    { key: 1, name: 'Tunde Bakare' },
  ],
  photo: false,
  position: 'middle',
  described: '',
  start: { date: '2027-03-13', time: '14:00' },
  end: { date: '2027-03-13', time: '23:00' },
  venueName: 'The Ashcombe Rooms',
  venueAddress: '14 Wrenfield Square, London W1',
  note: ARRIVAL_NOTE,
  ...ORG_DEFAULTS,
};

/** Four refusals at once: the name blank, no type, a blank second host and an end before the start. */
const REFUSED: NewTyped = {
  ...FILLED,
  name: '',
  type: '',
  hosts: [
    { key: 0, name: 'Adaeze Obi' },
    { key: 1, name: '' },
  ],
  start: { date: '2027-03-13', time: '18:00' },
  end: { date: '2027-03-13', time: '15:00' },
};

/** 01:30 on the night London's clocks go forward in 2027, which does not exist there. */
const SKIPPED: NewTyped = {
  ...FILLED,
  name: 'Ireti’s 30th',
  type: 'birthday',
  hosts: [{ key: 0, name: 'Ireti Adeyemi' }],
  start: { date: '2027-03-28', time: '01:30' },
  end: { date: '2027-03-28', time: '05:00' },
};

export const MOVED: NewTyped = {
  ...FILLED,
  start: { date: '2027-03-14', time: '14:00' },
  end: { date: '2027-03-14', time: '23:00' },
};

/** A venue's zone as Google's Time Zone API spells it, a link the time zone list does not carry (sc-125903). */
export const VENUE_SPELLING = 'Asia/Calcutta';

/** sc-190508's examples: a zone the list names, and one it lacks, shown by the last part of its ID. */
export const LAGOS = { timeZone: 'Africa/Lagos', currency: 'NGN' };
export const ADEN = 'Asia/Aden';
export const UNLISTED_ZONE = 'America/Argentina/Rio_Gallegos';

/** sc-190508's offsets at the start (18 Dec): New York on 20 March 2027 is UTC-04:00, though today it is UTC-05:00. */
export const NEW_YORK = 'America/New_York';
const NEW_YORK_MARCH: NewTyped = {
  ...FILLED,
  timeZone: NEW_YORK,
  start: { date: '2027-03-20', time: '14:00' },
  end: { date: '2027-03-20', time: '23:00' },
};
/** 01:30 to 03:30 on the night New York's clocks go forward: the field names the start's offset, UTC-05:00. */
const NEW_YORK_CLOCKS: NewTyped = {
  ...FILLED,
  timeZone: NEW_YORK,
  start: { date: '2027-03-14', time: '01:30' },
  end: { date: '2027-03-14', time: '03:30' },
};

export function typedFor(state: NewState | null): NewTyped {
  switch (state) {
    case null:
    case 'new':
      return BLANK;
    case 'newRefused':
      return REFUSED;
    case 'newSkipped':
      return SKIPPED;
    case 'newMoved':
      return MOVED;
    case 'newPhoto':
    case 'newPhotoRefused':
      return { ...FILLED, photo: true };
    case 'newWhole':
      return { ...FILLED, photo: true, whole: true, guests: false };
    case 'newZoneVenue':
      return { ...FILLED, timeZone: VENUE_SPELLING };
    case 'newLagos':
    case 'newLagosZone':
    case 'newLagosCurrency':
      return { ...FILLED, ...LAGOS };
    case 'newAden':
      return { ...FILLED, timeZone: ADEN };
    case 'newZoneUnlisted':
      return { ...FILLED, timeZone: UNLISTED_ZONE };
    case 'newNewYork':
    case 'newNewYorkZone':
      return NEW_YORK_MARCH;
    case 'newClockChange':
      return NEW_YORK_CLOCKS;
    case 'newNoStart':
    case 'newNoStartZone':
      return { ...BLANK, timeZone: NEW_YORK };
    default:
      return FILLED;
  }
}

export function draftOf(typed: NewTyped): EventDraft {
  return {
    name: typed.name,
    type: typed.type,
    startDate: typed.start.date,
    startTime: typed.start.time,
    endDate: typed.end.date,
    endTime: typed.end.time,
  };
}

export type Refusals = Partial<Record<EventFormField, string>>;

const WORDS: Record<string, string> = {
  nameBlank: W.nameBlank,
  nameTooLong: W.nameTooLong,
  typeMissing: W.typeMissing,
  startMissing: W.startMissing,
  endMissing: W.endMissing,
  endBeforeStart: W.endBeforeStart,
  venueNameTooLong: W.venueNameTooLong,
  venueAddressTooLong: W.venueAddressTooLong,
  arrivalNoteTooLong: NOTE_WORDS.tooLong,
  currencyBlank: W.currencyBlank,
};

export function refusalsOf(typed: NewTyped): Refusals {
  const found: Refusals = {};
  for (const one of eventFormProblems({
    draft: draftOf(typed),
    venue: {
      name: typed.venueName,
      address: typed.venueAddress,
      addressId: null,
      note: typed.note,
    },
    timeZone: typed.timeZone,
    currency: typed.currency,
  }))
    found[one.field] = WORDS[one.problem] ?? one.problem;

  return found;
}

export const DESCRIBE_TOO_LONG = `Shorten the description to ${COVER_DESCRIPTION_MAXIMUM} characters or fewer.`;

/** Describe the image's refusal, as the cover edit's: the field takes the typing, and Create refuses it. */
export function coverRefusalOf(typed: NewTyped): string | null {
  return typed.photo && visibleLength(typed.described) > COVER_DESCRIPTION_MAXIMUM
    ? DESCRIBE_TOO_LONG
    : null;
}

/** What Create checks before it sends: the fields', the photo's description, then each host row's, with a blank Host 1 alone let through. */
export function checkOf(typed: NewTyped): {
  refusals: Refusals;
  cover: string | null;
  hosts: (string | null)[];
  count: number;
  summary: string | null;
} {
  const refusals = refusalsOf(typed);
  const cover = coverRefusalOf(typed);
  const sent = newEventHosts(typed.hosts);
  const hosts =
    sent.length === 0
      ? typed.hosts.map(() => null)
      : hostErrorWords(
          typed.hosts.map((row) => row.name),
          true,
        );
  const count =
    Object.keys(refusals).length +
    (cover == null ? 0 : 1) +
    hosts.filter((one) => one != null).length;

  return { refusals, cover, hosts, count, summary: count === 0 ? null : say.problems(count) };
}

/** Where focus lands on a refusal, in the form's order: Event name and Type, the hosts, the photo's description, then the rest (sc-22143). */
export function firstRefused(
  refusals: Refusals,
  hosts: readonly (string | null)[],
  cover: string | null = null,
): { field: EventFormField } | { host: number } | { cover: true } | null {
  const rows = hosts.map((_, key) => ({ key, name: '' }));
  const hostErrors = Object.fromEntries(
    hosts.flatMap((one, key) => (one == null ? [] : [[key, one]])),
  );
  const first = firstRefusedOf(refusals, hostErrors, rows);
  if (cover == null || (first != null && ('host' in first || ABOVE_COVER.has(first.field))))
    return first;

  return { cover: true };
}

const ABOVE_COVER: ReadonlySet<EventFormField> = new Set(['name', 'type']);

/** Anything typed or chosen beyond what the form opened with, which Cancel asks about first. */
export function typedSomething(typed: NewTyped): boolean {
  return (
    JSON.stringify({ ...typed, hosts: typed.hosts.map((one) => one.name) }) !==
    JSON.stringify({ ...BLANK, hosts: BLANK.hosts.map((one) => one.name) })
  );
}
