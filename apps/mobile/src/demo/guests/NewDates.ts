import { compareGuestNames } from '@soirely/domain';

import { dayCount } from '../events/EventsModel.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { GUESTS, type SampleGuest, TODAY } from './GuestsSample.ts';

/** sc-219127: Guests once the host has asked who can still come on the event's current dates. */
export const NEW_DATES_STATES = [
  'newDates',
  'newDatesAnswer',
  'newDatesMany',
  'newDatesAll',
  'newDatesNobody',
  'newDatesOneDay',
  'newDatesNotAsked',
  'newDatesViewer',
  'newDatesLoading',
  'newDatesFailed',
] as const;

export type NewDatesState = (typeof NEW_DATES_STATES)[number];

export function isNewDatesState(state: string | null): state is NewDatesState {
  return state != null && (NEW_DATES_STATES as readonly string[]).includes(state);
}

/** How long the open page waits before the guest's Still coming reaches it. */
export const ANSWER_ARRIVES_MS = 3000;

/** The guest who confirms while the page is open. */
export const answeringOf = (state: string | null): string | null =>
  state === 'newDatesAnswer' ? 'musa' : null;

/** Whether the host has asked about the current dates; until then Guests reads as it does today. */
export const datesAsked = (state: string | null): boolean =>
  isNewDatesState(state) && state !== 'newDatesNotAsked';

/** The event a week later than guests agreed to, or on one new day. */
export function onNewDates(state: string | null, event: SampleEvent): SampleEvent {
  if (!isNewDatesState(state)) return event;

  return {
    ...event,
    startsAt: '2026-11-13T18:00:00Z',
    endsAt: state === 'newDatesOneDay' ? '2026-11-13T22:00:00Z' : '2026-11-15T15:00:00Z',
  };
}

const figure = (count: number) => count.toLocaleString('en-US');
const parties = (count: number) =>
  count === 1 ? '1 guest party' : `${figure(count)} guest parties`;
const dates = (event: Pick<SampleEvent, 'startsAt' | 'endsAt' | 'timeZone'>) =>
  dayCount(event) > 1 ? 'the new dates' : 'the new date';

type Dated = Parameters<typeof dates>[0];

export const NDW = {
  coming: (coming: number, invited: number) =>
    `Coming (people): ${figure(coming)} of ${figure(invited)} invited`,
  agreed: (count: number, event: Dated) => `${parties(count)} confirmed for ${dates(event)}`,
  title: (event: Dated) => `Yet to confirm ${dates(event)}`,
  parties,
  asked: 'Awaiting reply',
  notAsked: 'Not yet asked',
  nobody: 'No guest parties left to confirm.',
} as const;

export interface DatesTally {
  agreed: number;
  waiting: readonly SampleGuest[];
}

/** A guest and their companions are one party; only Coming ones count, those asked before those not yet asked. */
export function datesTally(guests: readonly SampleGuest[]): DatesTally {
  const coming = guests.filter((one) => one.kind === 'coming');
  const by = (wanted: SampleGuest['newDates']) =>
    coming
      .filter((one) => one.newDates === wanted)
      .sort((one, two) => compareGuestNames({ name: one.name }, { name: two.name }));

  return { agreed: by('agreed').length, waiting: [...by('asked'), ...by(undefined)] };
}

export function agreeTo(guests: readonly SampleGuest[], key: string): SampleGuest[] {
  return guests.map((one) => (one.key === key ? { ...one, newDates: 'agreed' as const } : one));
}

/** The AC's own example: five people coming, two parties confirmed, one awaiting a reply and one not asked. */
const EXAMPLE: Readonly<Record<string, Partial<SampleGuest>>> = {
  musa: { newDates: 'asked' },
  amaka: { newDates: 'agreed' },
  camille: { when: TODAY },
  joaquin: {},
  kwame: {},
  marta: { newDates: 'agreed', when: TODAY },
  nadia: {},
};

const declined = (guest: SampleGuest): SampleGuest =>
  guest.kind === 'coming'
    ? {
        ...guest,
        kind: 'notcoming',
        when: TODAY,
        companions: guest.companions.map((one) => ({ ...one, kind: 'notcoming' as const })),
      }
    : guest;

const ASKED_OF_MANY = ['musa', 'ines', 'marta', 'sophie'];

export function newDatesGuests(state: NewDatesState): SampleGuest[] {
  const example = GUESTS.flatMap((one) => {
    const more = EXAMPLE[one.key];

    return more == null ? [] : [{ ...one, ...more }];
  });

  switch (state) {
    case 'newDatesMany':
      return GUESTS.map((one) =>
        ASKED_OF_MANY.includes(one.key) ? { ...one, newDates: 'asked' as const } : one,
      );
    case 'newDatesAll':
      return example.map((one) => ({ ...one, newDates: 'agreed' as const }));
    case 'newDatesNobody':
      return example.map(declined);
    case 'newDatesNotAsked':
      return example.map(({ newDates: _, ...one }) => one);
    default:
      return example;
  }
}
