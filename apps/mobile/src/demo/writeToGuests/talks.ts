import { wallDay } from '@soirely/domain';

import type { Channel } from './writeRules.ts';
import { WRITER } from './writeSample.ts';

interface Told {
  who: string;
  at: string;
  by: Channel;
  seen: string | null;
}

export type Entry =
  | { kind: 'guest'; at: string; by: Channel; words: string }
  | (Told & { kind: 'invitation' })
  | (Told & {
      kind: 'answer';
      words: string;
      /** The hour it waits for, on the guest's own clock. */
      waitsUntil?: string;
      onItsWay?: true;
    });

export interface Talk {
  id: string;
  /** Null for a guest the list has no name for. */
  name: string | null;
  /** False for a sender no guest was found for, whom nobody can answer. */
  matched: boolean;
  address: string;
  by: Channel;
  entries: readonly Entry[];
  waiting: boolean;
  done: { by: string; at: string } | null;
}

export type Talks = readonly Talk[];

export interface Waiting {
  guests: number;
  unmatched: number;
}

export const newest = (talk: Talk): Entry | null => talk.entries.at(-1) ?? null;

export function waitingIn(talks: Talks): Waiting {
  const waiting = talks.filter((one) => one.waiting);
  const guests = waiting.filter((one) => one.matched).length;

  return { guests, unmatched: waiting.length - guests };
}

export function settledTalk(talk: Talk, done: boolean, at: string): Talk {
  return { ...talk, waiting: !done, done: done ? { by: WRITER, at } : null };
}

export function answeredTalk(talk: Talk, words: string, at: string): Talk {
  const { by } = talk;

  return {
    ...talk,
    waiting: false,
    entries: [
      ...talk.entries,
      { kind: 'answer', who: WRITER, at, by, words: words.trim(), seen: null, onItsWay: true },
    ],
  };
}

export function arrivedTalk(talk: Talk): Talk {
  return {
    ...talk,
    entries: talk.entries.map((one) => {
      if (one.kind !== 'answer' || one.onItsWay == null) return one;
      const { onItsWay: _, ...arrived } = one;

      return arrived;
    }),
  };
}

export const isOnItsWay = (talk: Talk): boolean =>
  talk.entries.some((one) => one.kind === 'answer' && one.onItsWay === true);

export interface Day<One> {
  day: string;
  entries: readonly One[];
}

/** Each day's own, oldest first, by the event's clock. */
export function byDay<One>(
  entries: readonly One[],
  zone: string,
  at: (one: One) => string,
): readonly Day<One>[] {
  const days: { day: string; entries: One[] }[] = [];
  for (const one of entries) {
    const day = wallDay(at(one), zone);
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(one);
    else days.push({ day, entries: [one] });
  }

  return days;
}

/** The day `Done by` stands under: the last one that had begun when it was marked. */
export function dayOfDone<One>(days: readonly Day<One>[], at: string, zone: string): number {
  const marked = wallDay(at, zone);

  return days.findLastIndex(({ day }) => day <= marked);
}
