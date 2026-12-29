import { peopleLimitWords, planRoom } from '@soirely/domain';

import type { NoticeLine } from './AddingGuestsFilled.tsx';
import type { Summary } from './addingGuestsRules.ts';
import { type Say, story } from './addingGuestsWords.ts';

/** How many people an event has, and how many its plan lets it have. */
export interface EventRoom {
  event: string;
  plan: string;
  allowed: number;
  listed: number;
}

type After = NonNullable<ReturnType<typeof planRoom>>;

/** How an event stands with these added; nothing while its plan is far from full. */
export function roomAfter(room: EventRoom | null, adding: number): After | null {
  return room == null ? null : planRoom({ allowed: room.allowed, people: room.listed }, adding);
}

export function missing({ after, allowed }: After): number {
  return Math.max(0, after - allowed);
}

function limitOf(t: Say, { plan }: EventRoom, { after, allowed }: After) {
  const { title, figure } = peopleLimitWords({ plan, allowed, count: after }, t);

  return { title, figure: figure.replaceAll(' ·', '\u00a0·') };
}

export function limitWords(
  t: Say,
  room: EventRoom,
  after: After,
): { title: string; lines: NoticeLine[] } {
  const { title, figure } = limitOf(t, room, after);
  const { event, listed } = room;

  return {
    title,
    lines: [
      { words: figure },
      { words: t('fromContacts.makeRoom', { event, listed, count: missing(after) }), as: 'apart' },
      ...waysToMakeRoom(t).map((words) => ({ words, as: 'point' as const })),
    ],
  };
}

export function waysToMakeRoom(t: Say): string[] {
  return [t('fromContacts.removeRows'), t('fromContacts.removeOnWeb')];
}

/** What the plan has left for these, in the one line at Add. */
export function roomLine(t: Say, after: After): string {
  if (after.over) return story(t, 'makeRoom', { count: missing(after) });

  return after.room === 0
    ? story(t, 'noRoomLeft')
    : t('fromContacts.roomFor', { count: after.room });
}

export interface AtAdd {
  over: boolean;
  words: string;
}

/** Each line Add can have over it while from nobody up to `most` people are added, at its longest: the most left, none left, and the most too many. */
export function roomLinesWithin(t: Say, room: EventRoom | null, most: number): AtAdd[] {
  const all = Array.from({ length: most + 1 }, (_unused, adding) => roomAfter(room, adding)).filter(
    (after) => after != null,
  );
  const longest = [
    all.find(({ over }) => !over),
    all.find((after) => after.room === 0),
    all.findLast(({ over }) => over),
  ].filter((after) => after != null);
  const lines = longest.map((after) => ({ over: after.over, words: roomLine(t, after) }));

  return [...new Map(lines.map((line) => [line.words, line])).values()];
}

export function notAddedWords(
  t: Say,
  room: EventRoom,
  after: After,
  { guests, places }: Summary,
): { line: string; title: string; figure: string } {
  const { event, listed } = room;
  const values = {
    count: guests,
    event,
    listed: t('fromContacts.notAddedListed', { count: listed }),
  };

  return {
    ...limitOf(t, room, after),
    line:
      places === 0
        ? t('fromContacts.notAddedLinePeople', values)
        : t('fromContacts.notAddedLine', {
            ...values,
            companions: t('fromContacts.notAddedCompanions', { count: places }),
          }),
  };
}
