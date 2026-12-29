import {
  type PlanWay as LimitWay,
  batchCapacityOf,
  limitLiftLine,
  peopleCeilingWords,
  peopleLimitWords,
  planRoom,
} from '@soirely/domain';

import type { NoticeLine } from './AddingGuestsFilled.tsx';
import type { Summary } from './addingGuestsRules.ts';
import { type Say, story } from './addingGuestsWords.ts';

/** How many people an event has, and how many it can have. */
export interface EventRoom {
  event: string;
  listed: number;
  plan: string;
  /** Null where the plan has no limit. */
  allowed: number | null;
  /** While Soirely support has raised the limit: what the plan allows after that. */
  raised: { planAllowed: number; endsAt: string } | null;
  /** The lowest plan with room for more, and how many it allows. Null where none is named: a raised limit, or a plan with no limit. */
  lift: NonNullable<LimitWay['lift']> | null;
  /** The most any event can have, whatever its plan. */
  ceiling: number;
  mayChangePlan: boolean;
}

interface After extends NonNullable<ReturnType<typeof planRoom>> {
  by: 'plan' | 'ceiling';
}

/** How an event stands with these added; nothing while its plan is far from full, and the ceiling only once it is passed. */
export function roomAfter(room: EventRoom | null, adding: number): After | null {
  if (room == null) return null;
  const { listed, allowed, ceiling } = room;
  const past = batchCapacityOf(listed, adding, ceiling);
  if (past != null)
    return {
      by: 'ceiling',
      after: past.after,
      allowed: ceiling,
      room: ceiling - past.after,
      over: true,
    };
  const plan = planRoom({ allowed, people: listed }, adding);

  return plan && { by: 'plan', ...plan };
}

export function missing({ after, allowed }: After): number {
  return Math.max(0, after - allowed);
}

/** What the reader can do about the limit itself: ask an owner, be told the plan is not changed in the app, or nothing at the ceiling. */
type PlanWay = 'ask' | 'inApp' | null;

function limitOf(
  t: Say,
  { plan, raised, lift, mayChangePlan }: EventRoom,
  { by, after, allowed }: After,
): {
  title: string;
  raised: string | null;
  figure: string;
  lift: string | null;
  way: PlanWay;
} {
  const until = raised && { ...raised, until: story(t, 'raisedUntil') };
  const words =
    by === 'ceiling'
      ? peopleCeilingWords(allowed, after, t)
      : peopleLimitWords({ plan, allowed, count: after, raised: until }, t);
  const planWay = mayChangePlan ? 'inApp' : 'ask';

  return {
    ...words,
    figure: words.figure.replaceAll(' ·', '\u00a0·'),
    lift:
      by === 'ceiling' || lift == null
        ? null
        : limitLiftLine({ limit: 'guests_per_event', lift }, t),
    way: by === 'ceiling' ? null : planWay,
  };
}

export function limitWords(
  t: Say,
  room: EventRoom,
  after: After,
): { title: string; lines: NoticeLine[]; way: PlanWay } {
  const { title, raised, figure, lift, way } = limitOf(t, room, after);
  const { event, listed } = room;

  return {
    title,
    way,
    lines: [
      ...(raised == null ? [] : [{ words: raised }]),
      { words: figure },
      { words: t('fromContacts.makeRoom', { event, listed, count: missing(after) }), as: 'apart' },
      ...waysToMakeRoom(t).map((words) => ({ words, as: 'point' as const })),
      ...(lift == null ? [] : [{ words: lift, as: 'apart' as const }]),
      ...(way === 'inApp' ? [{ words: t('limitReached.inApp'), as: 'apart' as const }] : []),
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
): { line: string } & ReturnType<typeof limitOf> {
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
