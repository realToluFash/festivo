import type { Channel, Person } from '../writeToGuests/writeRules.ts';
import { GOES_AT, type StateKey } from '../writeToGuests/writeStates.ts';
import { type Counted, type Reach, channelsGone, countOf, reachOf } from './automaticPaid.ts';
import { type Message, type Setup, nowOf } from './automaticRules.ts';
import { SEEN } from './automaticSample.ts';

export type Gone =
  | { kind: 'automatic'; message: Message; reach: Reach; by: readonly Channel[] }
  | { kind: 'shuttle'; reach: Counted };

export interface Inbox {
  /** Before you come has gone, so only what nobody could match still waits for an answer. */
  morning: boolean;
  scheduled: boolean;
  done: readonly Gone[];
}

/** What stands under the way in on a day something has gone by itself; null while the tab's own sample holds. */
export function inboxOf(setup: Setup): Inbox | null {
  if (setup.went.length === 0) return null;
  const shuttle = Date.parse(GOES_AT);
  const scheduled = nowOf(setup) < shuttle;
  const gone = [
    ...setup.went.map((went) => ({
      at: Date.parse(`${went.day}T10:00Z`),
      row: {
        kind: 'automatic' as const,
        message: went.message,
        reach: reachOf(setup, went),
        by: channelsGone(setup, went),
      },
    })),
    ...(scheduled
      ? []
      : [{ at: shuttle, row: { kind: 'shuttle' as const, reach: countOf(setup, setup.written) } }]),
  ];

  return {
    morning: setup.went.some(({ message }) => message === 'before'),
    scheduled,
    done: gone.sort((a, b) => b.at - a.at).map(({ row }) => row),
  };
}

/** Which of Write to guests' inboxes stands under the timeline. The planner writes Shuttle times there on the morning of the 24th, so it waits here from the next day on. */
export function tabOf(setup: Setup): StateKey {
  if (!setup.live) return 'draft-event';

  return nowOf(setup) > Date.parse(SEEN.sat24Oct) ? 'scrolled' : 'messages';
}

/** The guests as the Messages tab counts them, with what this state changed. */
export const peopleOf = ({ guests, event }: Setup): readonly Person[] =>
  guests.map((guest) => ({ ...guest, language: guest.language ?? event.language }));
