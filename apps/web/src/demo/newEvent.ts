import {
  COVER_DESCRIPTION_MAXIMUM,
  COVER_MIDDLE,
  EVENT_NAME_MAXIMUM,
  type EventDraft,
  type EventFormField,
  type EventType,
  HOST_NAME_MAXIMUM,
  VENUE_ADDRESS_MAXIMUM,
  VENUE_NAME_MAXIMUM,
  eventFormProblems,
  firstRefusedOf,
  hostProblems,
  newEventHosts,
  visibleLength,
} from '@soirely/domain';

import { type CoverPicture, SAMPLE_PICTURE } from './hostCard.ts';
import { ARRIVAL_NOTE, NOTE_WORDS } from './arrivalNote.ts';
import { EVENT_WORDS as W, type Wall } from './events.ts';

/** New event's states at a desk (sc-48607), each a ?state= on /demo/events/new; the four `photoSend…` are a HEIC's copy on its way (sc-60915). */
export const NEW_EVENT_STATES = [
  'filled',
  'refused',
  'creating',
  'notCreated',
  'server',
  'offline',
  'leave',
  'moved',
  'skipped',
  'created',
  'photo',
  'photoRefused',
  'photoSending',
  'photoSendingCreating',
  'photoSendFailed',
  'photoSendLost',
  'zonePicker',
  'zoneVenue',
  'zoneLong',
  'whole',
  'wholeSmall',
] as const;
export type NewEventState = (typeof NEW_EVENT_STATES)[number];

/** The states that open with a HEIC's copy still on its way to the server (sc-60915). */
export const SENDING_STATES: readonly NewEventState[] = [
  'photoSending',
  'photoSendingCreating',
  'photoSendLost',
];

/** A file this browser cannot show itself goes to the server for a copy first; the demo takes a HEIC as one in every browser. */
export function sentForCopy(file: File): boolean {
  return /^image\/hei[cf]$/u.test(file.type) || /\.hei[cf]$/iu.test(file.name);
}

export function newEventStateOf(raw: string | null): NewEventState | null {
  return NEW_EVENT_STATES.find((one) => one === raw) ?? null;
}

export const NEW_WORDS = {
  aboutHeading: 'About the event',
  whenHeading: 'When',
  venueHeading: 'Venue',
  zoneHeading: 'Time zone and currency',
  typePlaceholder: 'Choose what kind of event',
  typeMissing: 'Choose what kind of event it is.',
  startMissing: 'Choose when the event starts.',
  endMissing: 'Choose when the event ends.',
  venueNameTooLong: `Shorten the venue name to ${VENUE_NAME_MAXIMUM} characters or fewer.`,
  venueAddressTooLong: `Shorten the address to ${VENUE_ADDRESS_MAXIMUM} characters or fewer.`,
  currencyBlank: 'Choose a currency.',
  describeTooLong: `Shorten the description to ${COVER_DESCRIPTION_MAXIMUM} characters or fewer.`,
  zoneRefused: 'Choose a time zone.',
  create: 'Create event',
  creating: 'Creating…',
  notCreated: 'Not created. Nothing was saved. Try again.',
  created: 'Created. Opening the event.',
  leaveTitle: 'Leave without saving?',
  leave: 'Leave without saving',
  leaveBody: 'What you typed for this event will be lost.',
  problems: (count: number) =>
    count === 1
      ? '1 field needs fixing, so nothing was sent.'
      : `${count} fields need fixing, so nothing was sent.`,
  defaultsHint: (organisation: string) => `Filled in from ${organisation}’s settings.`,
  createdWithout: (reason: string) => `The event is saved without its photo. ${reason}`,
  clocksSkip: (time: string, day: string, zone: string, savedAs: string) =>
    `There is no ${time} on ${day} in ${zone}: the clocks go forward that night. It will be saved as ${savedAs}.`,
};

export interface NewTyped {
  name: string;
  type: EventType | '';
  hosts: string[];
  photo: boolean;
  position: number;
  described: string;
  /** sc-203585: the picture itself, and whether guests can open it whole. */
  picture?: CoverPicture | null;
  guests?: boolean;
  start: Wall;
  end: Wall;
  venueName: string;
  venueAddress: string;
  note: string;
  timeZone: string;
  currency: string;
}

/** A photo just chosen, and none: the cover edit's middle and no description either way. */
const UNPLACED = { position: COVER_MIDDLE, described: '', picture: null, guests: false } as const;
export const CHOSEN = { photo: true, ...UNPLACED } as const;
export const NO_PHOTO = { photo: false, ...UNPLACED } as const;

export const ORG_DEFAULTS = { timeZone: 'Europe/London', currency: 'GBP' };

export const BLANK: NewTyped = {
  name: '',
  type: '',
  hosts: [''],
  photo: false,
  position: COVER_MIDDLE,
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
  hosts: ['Adaeze Obi', 'Tunde Bakare'],
  photo: false,
  position: COVER_MIDDLE,
  described: '',
  start: { date: '2027-03-13', time: '14:00' },
  end: { date: '2027-03-13', time: '23:00' },
  venueName: 'The Savoy',
  venueAddress: 'Strand, London WC2R 0EZ',
  note: 'Use the hotel’s main entrance in Savoy Court, off the Strand. Parking is with the hotel’s valet at the front door.',
  ...ORG_DEFAULTS,
};

/** Four refusals at once: the name blank, no type, a blank second host and an end before the start. */
const REFUSED: NewTyped = {
  ...FILLED,
  name: '',
  type: '',
  hosts: ['Adaeze Obi', ''],
  start: { date: '2027-03-13', time: '18:00' },
  end: { date: '2027-03-13', time: '15:00' },
};

/** 01:30 on the night London's clocks go forward in 2027, which does not exist there. */
const SKIPPED: NewTyped = {
  ...FILLED,
  name: 'Ireti’s 30th',
  type: 'birthday',
  hosts: ['Ireti Adeyemi'],
  start: { date: '2027-03-28', time: '01:30' },
  end: { date: '2027-03-28', time: '05:00' },
  venueName: 'The Landmark',
  venueAddress: '222 Marylebone Road, London NW1 6JQ',
  note: ARRIVAL_NOTE,
  timeZone: 'Europe/London',
  currency: 'GBP',
};

export const MOVED: NewTyped = {
  ...FILLED,
  start: { date: '2027-03-14', time: '14:00' },
  end: { date: '2027-03-14', time: '23:00' },
};

/** A venue's zone as Google's Time Zone API spells it, a link the time zone list does not carry (sc-125903). */
export const VENUE_SPELLING = 'Asia/Calcutta';

/** A city long enough that its name and offset may wrap in Time zone at 320 px (sc-220501). */
export const LONG_ZONE = 'America/Argentina/Buenos_Aires';

export function typedFor(state: NewEventState | null): NewTyped {
  switch (state) {
    case null:
      return BLANK;
    case 'refused':
      return REFUSED;
    case 'skipped':
      return SKIPPED;
    case 'moved':
      return MOVED;
    case 'photo':
    case 'photoRefused':
      return { ...FILLED, photo: true };
    case 'whole':
      return { ...FILLED, photo: true, picture: SAMPLE_PICTURE, guests: false };
    case 'wholeSmall':
      return {
        ...FILLED,
        photo: true,
        picture: { ...SAMPLE_PICTURE, small: true },
        guests: false,
      };
    case 'zoneVenue':
      return { ...FILLED, timeZone: VENUE_SPELLING };
    case 'zoneLong':
      return { ...FILLED, timeZone: LONG_ZONE };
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
  nameTooLong: W.nameTooLong(EVENT_NAME_MAXIMUM),
  typeMissing: NEW_WORDS.typeMissing,
  startMissing: NEW_WORDS.startMissing,
  endMissing: NEW_WORDS.endMissing,
  endBeforeStart: W.endBeforeStart,
  venueNameTooLong: NEW_WORDS.venueNameTooLong,
  venueAddressTooLong: NEW_WORDS.venueAddressTooLong,
  arrivalNoteTooLong: NOTE_WORDS.tooLong,
  currencyBlank: NEW_WORDS.currencyBlank,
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

/** Each host row's refusal: a repeat or an overlong name as typed, a blank one only once Create was pressed. */
export function hostWords(hosts: readonly string[], tried: boolean): (string | null)[] {
  if (newEventHosts(hosts.map((name, key) => ({ key, name }))).length === 0)
    return hosts.map(() => null);

  return hostProblems(hosts).map((problem) =>
    problem == null
      ? null
      : problem.problem === 'hostBlank'
        ? tried
          ? W.hostBlank
          : null
        : problem.problem === 'hostTooLong'
          ? W.hostTooLong(HOST_NAME_MAXIMUM, problem.length)
          : W.hostDuplicate(problem.name),
  );
}

/** Describe the image's refusal, as the cover edit's: the field takes the typing, and Create refuses it. */
export function coverRefusalOf(typed: NewTyped): string | null {
  return typed.photo && visibleLength(typed.described) > COVER_DESCRIPTION_MAXIMUM
    ? NEW_WORDS.describeTooLong
    : null;
}

export function checkOf(
  typed: NewTyped,
  server: Refusals = {},
): {
  refusals: Refusals;
  cover: string | null;
  hosts: (string | null)[];
  count: number;
} {
  const refusals = { ...refusalsOf(typed), ...server };
  const cover = coverRefusalOf(typed);
  const hosts = hostWords(typed.hosts, true);

  return {
    refusals,
    cover,
    hosts,
    count:
      Object.keys(refusals).length +
      (cover == null ? 0 : 1) +
      hosts.filter((one) => one != null).length,
  };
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

export function typedSomething(typed: NewTyped): boolean {
  return JSON.stringify(typed) !== JSON.stringify(BLANK);
}
