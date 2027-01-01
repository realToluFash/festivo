import { eventPhase } from '@soirely/domain';

import type { SampleEvent } from './EventsSample.ts';

/** One event's guests, as sc-3971 (Invited) and sc-1439 (Coming, Not coming, Not sure yet) will return them: `replied` counts every answer, `coming` the Coming ones. */
export interface Guests {
  invited: number;
  coming: number;
  replied: number;
}

export interface GuestCounts {
  invited: number;
  coming: number;
  replied: number;
  notReplied: number;
}

/** The web demo's numbers, so both demos show the same organisation; a draft has nobody invited (`draftBody`). */
export const SAMPLE_GUESTS: Readonly<Record<string, Guests>> = {
  'evt-wed-4': { invited: 142, coming: 96, replied: 117 },
  'evt-ireti-2': { invited: 60, coming: 31, replied: 38 },
  'evt-gala-4': { invited: 120, coming: 64, replied: 85 },
  'evt-party-2': { invited: 45, coming: 20, replied: 26 },
};

/** sc-23284: the same events once every guest has answered, so no event is left for Replies in. */
export function allRepliedOf(
  guests: Readonly<Record<string, Guests>>,
): Readonly<Record<string, Guests>> {
  return Object.fromEntries(
    Object.entries(guests).map(([id, one]) => [id, { ...one, replied: one.invited }]),
  );
}

const COUNTED = new Set(['live', 'happening_now', 'paused']);

export function countsGuests(phase: string): boolean {
  return COUNTED.has(phase);
}

/** An event's row on Events (sc-3786): the figures the tiles add up, or none for an event they leave out. */
export function rowGuests(
  event: Omit<SampleEvent, 'photo'>,
  guests: Readonly<Record<string, Guests>>,
  now: Date,
): { coming: number; notReplied: number } | null {
  const one = guests[event.id];
  if (one == null || !countsGuests(eventPhase(event, now))) return null;
  return { coming: one.coming, notReplied: one.invited - one.replied };
}

/** A reply landing (sc-99): one guest who owed an answer says Coming, and every figure that counts it changes in place. */
export function withReply(
  guests: Readonly<Record<string, Guests>>,
  id: string,
): Readonly<Record<string, Guests>> {
  const one = guests[id];
  if (one == null || one.replied >= one.invited) return guests;

  return { ...guests, [id]: { ...one, coming: one.coming + 1, replied: one.replied + 1 } };
}

export type GuestsTile = 'invited' | 'replied';

/** sc-3786: People invited opens the events with invited guests, Replies in the events with guests who haven't replied. */
export function eventsOfTile<E extends Omit<SampleEvent, 'photo'>>(
  tile: GuestsTile,
  events: readonly E[],
  guests: Readonly<Record<string, Guests>>,
  now: Date,
): E[] {
  return events.filter((event) => {
    const row = rowGuests(event, guests, now);
    if (row == null) return false;

    return tile === 'invited' ? (guests[event.id]?.invited ?? 0) > 0 : row.notReplied > 0;
  });
}

/** sc-23284: which words a tile left with no event shows, or null while it still narrows to some; with nobody invited it says so, whichever tile was pressed. */
export function tileNoneOf(tile: GuestsTile, shown: number, invited: number): GuestsTile | null {
  if (shown > 0) return null;

  return invited === 0 ? 'invited' : tile;
}

/** The guests a list state starts with: none on `noGuests`, every guest answered on `tileRepliedNone`. */
export function sampleGuestsOf(state: string | null): Readonly<Record<string, Guests>> {
  if (state === 'noGuests') return {};

  return state === 'tileRepliedNone' ? allRepliedOf(SAMPLE_GUESTS) : SAMPLE_GUESTS;
}

/** sc-3786: the figures on an event's line are links into its Guests, with Coming or No reply chosen in the filter menu. */
export const FIGURE_OPENS = { coming: 'coming', notReplied: 'noreply' } as const;

/** sc-23284: over the organisation's Live, Happening now and Paused events; a finished or called-off one drops out. */
export function guestCountsOf(
  events: readonly Omit<SampleEvent, 'photo'>[],
  guests: Readonly<Record<string, Guests>>,
  now: Date,
): GuestCounts {
  const total = events
    .filter((event) => countsGuests(eventPhase(event, now)))
    .reduce(
      (sum, event) => {
        const one = guests[event.id];

        return one == null
          ? sum
          : {
              invited: sum.invited + one.invited,
              coming: sum.coming + one.coming,
              replied: sum.replied + one.replied,
            };
      },
      { invited: 0, coming: 0, replied: 0 },
    );

  return { ...total, notReplied: total.invited - total.replied };
}

/** A figure in the language's digits and grouping (CLDR), as "1,250" in English. */
export function figureOf(count: number, locale = 'en'): string {
  return new Intl.NumberFormat(locale).format(count);
}

export const GUEST_WORDS = {
  invited: 'People invited',
  coming: (count: number, locale?: string) => `${figureOf(count, locale)} coming`,
  replied: 'Replies in',
  notReplied: (count: number, locale?: string) =>
    count === 1 ? '1 hasn’t replied' : `${figureOf(count, locale)} haven’t replied`,
  comingOpens: (event: string) => `opens the guests coming to ${event}`,
  notRepliedOpens: (event: string) => `opens the guests of ${event} with no reply`,
  tileReads: {
    invited: (figure: string, line: string) =>
      `People invited, ${figure}. ${line}. Shows events with invited guests.`,
    replied: (figure: string, line: string) =>
      `Replies in, ${figure}, ${line}, shows the events with guests who haven’t replied`,
  },
  tileShown: {
    invited: (shown: number, total: number) => `Events with invited guests · ${shown} of ${total}`,
    replied: (shown: number, total: number) =>
      `Events with guests who haven’t replied · ${shown} of ${total}`,
  },
  tileNone: {
    replied: {
      title: 'Everyone has replied',
      line: 'Every guest invited has answered, so no event is waiting on a reply.',
    },
    invited: {
      title: 'No guests invited yet',
      line: 'An event shows here once it has invited guests.',
    },
  },
  clear: 'Clear',
} as const;
