import { compareGuestNames } from '@soirely/domain';

import { type DaySpan, oneDay } from './daySpan.ts';
import type { SampleEvent } from './events.ts';
import type { DatesReply, Guest } from './guests.ts';
import { figure } from './guestsWords.ts';
import type { DemoLink } from './settings.ts';

/** sc-219127: what Guests knows once the host has asked about the event's current dates. */
export interface NewDates {
  now: DaySpan;
  /** A guest whose Still coming reaches the open page after a moment. */
  answering?: string;
}

export const ANSWER_ARRIVES_MS = 3000;

const NEW_DATES: DaySpan = { first: '2026-11-13', last: '2026-11-15' };
const ONE_DAY: DaySpan = { first: '2026-11-13', last: '2026-11-13' };

const parties = (count: number) =>
  count === 1 ? '1 guest party' : `${figure(count)} guest parties`;
const dates = (now: DaySpan) => (oneDay(now) ? 'the new date' : 'the new dates');

const SHORT_DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const shortDay = (day: string) => SHORT_DAY.format(new Date(`${day}T12:00:00Z`));

export function shortSpan(now: DaySpan): string {
  return oneDay(now) ? shortDay(now.first) : `${shortDay(now.first)} to ${shortDay(now.last)}`;
}

export const NDW = {
  coming: (coming: number, invited: number) =>
    `Coming (people): ${figure(coming)} of ${figure(invited)} invited`,
  agreed: (count: number, now: DaySpan) => `${parties(count)} confirmed for ${dates(now)}`,
  title: (now: DaySpan) => `Yet to confirm ${dates(now)}`,
  parties,
  asked: 'Awaiting reply',
  notAsked: 'Not yet asked',
  nobody: 'No guest parties left to confirm.',
} as const;

export interface DatesTally {
  agreed: number;
  waiting: readonly Guest[];
}

const WAITING: readonly DatesReply[] = ['asked', 'notAsked'];
const repliedOf = (guest: Guest): DatesReply => guest.newDates ?? 'notAsked';

/** One guest and their companions are one party; only Coming ones count, asked before not yet asked. */
export function datesTally(list: readonly Guest[]): DatesTally {
  const coming = list.filter((one) => one.reply === 'coming');

  return {
    agreed: coming.filter((one) => repliedOf(one) === 'agreed').length,
    waiting: WAITING.flatMap((reply) =>
      coming
        .filter((one) => repliedOf(one) === reply)
        .sort((one, two) => compareGuestNames(one, two)),
    ),
  };
}

export function agreeTo(list: readonly Guest[], id: string): Guest[] {
  return list.map((one) => (one.id === id ? { ...one, newDates: 'agreed' as const } : one));
}

export function onNewDates(event: SampleEvent, now: DaySpan): SampleEvent {
  return { ...event, startsAt: `${now.first}T18:00:00Z`, endsAt: `${now.last}T22:00:00Z` };
}

/** The AC's own example: five people coming, two parties agreed, one awaiting and one not asked. */
const EXAMPLE: Readonly<Record<string, Partial<Guest>>> = {
  musa: { newDates: 'asked' },
  amaka: { newDates: 'agreed' },
  'fatou-diop': { replied: '2026-11-03' },
  'james-whitfield': { newDates: 'notAsked' },
  'priya-shah': { newDates: 'agreed', replied: '2026-11-03' },
  'ugo-chukwu': {},
  'ulla-svensson': {},
};

function example(list: readonly Guest[], change: (guest: Guest) => Partial<Guest> = () => ({})) {
  return list.flatMap((one) => {
    const more = EXAMPLE[one.id];
    if (more == null) return [];
    const guest = { ...one, ...more };

    return [{ ...guest, ...change(guest) }];
  });
}

const declined = (guest: Guest): Partial<Guest> =>
  guest.reply === 'coming'
    ? {
        reply: 'notComing',
        replied: '2026-11-03',
        companions: guest.companions.map((one) => ({ ...one, reply: 'notComing' as const })),
      }
    : {};

const HALF: readonly DatesReply[] = ['agreed', 'asked', 'agreed', 'asked', 'notAsked'];

export const NEW_DATES_STATES = [
  { key: 'newDates', name: 'New dates: 5 people coming, 2 guest parties confirmed' },
  { key: 'newDatesAnswer', name: 'New dates: a guest confirms while the page is open' },
  { key: 'newDatesMany', name: 'New dates on a long list: two rows, then Show all' },
  { key: 'newDatesAll', name: 'New dates: every Coming guest has confirmed' },
  { key: 'newDatesNobody', name: 'New dates: nobody is still coming' },
  { key: 'newDatesOneDay', name: 'A new date, for an event of one day' },
  { key: 'newDatesNotAsked', name: 'The dates have moved and no guest has been asked yet' },
  { key: 'newDatesViewer', name: 'New dates, for someone who can only view' },
  { key: 'newDatesLoading', name: 'New dates: loading' },
  { key: 'newDatesFailed', name: 'New dates: failed, then Try again' },
] as const;

export type NewDatesState = (typeof NEW_DATES_STATES)[number]['key'];

export function isNewDatesState(value: string | null): value is NewDatesState {
  return NEW_DATES_STATES.some((one) => one.key === value);
}

export function newDatesStart(
  state: NewDatesState,
  list: readonly Guest[],
): { list: Guest[]; newDates: NewDates | null } {
  const now = NEW_DATES;

  switch (state) {
    case 'newDatesAnswer':
      return { list: example(list), newDates: { now, answering: 'musa' } };
    case 'newDatesMany':
      return {
        list: list.map((one, at) => ({ ...one, newDates: HALF[at % HALF.length] ?? 'agreed' })),
        newDates: { now },
      };
    case 'newDatesAll':
      return { list: example(list, () => ({ newDates: 'agreed' })), newDates: { now } };
    case 'newDatesNobody':
      return { list: example(list, declined), newDates: { now } };
    case 'newDatesOneDay':
      return { list: example(list), newDates: { now: ONE_DAY } };
    case 'newDatesNotAsked':
      return { list: example(list), newDates: null };
    default:
      return { list: example(list), newDates: { now } };
  }
}

export const NEW_DATES_PAGE: { name: string; states: readonly DemoLink[] } = {
  name: 'Who has confirmed the new dates (sc-219127)',
  states: NEW_DATES_STATES.map((one) => ({ to: `/demo/guests?state=${one.key}`, name: one.name })),
};
