import { eventPhase } from '@soirely/domain';

import type { Listed } from '../eventsHome/eventsHomeRules.ts';
import { PLANNING, dueOn } from '../eventsHome/eventsHomeSample.ts';
import type { DeadlineKind } from '../todayHome/todayHomeSample.ts';
import type { CalEvent, Diary } from './calendarSample.ts';

const KIND: Record<string, DeadlineKind> = {
  'Give final numbers to the kitchen': 'finalNumbers',
  'Share tables': 'shareTables',
  'Picks close': 'picksClose',
  'Replies close': 'repliesClose',
};

/** A booking as Events lists it, with the deadlines this diary still has for it, or null for one Events does not list. */
export function listedAs({ id, kept }: CalEvent, diary: Diary, now: Date): Listed | null {
  const listed = PLANNING.find((event) => event.id === id);
  if (listed == null) return null;
  const event = {
    ...listed,
    ...(kept === 'paused' && { status: 'paused' as const }),
    due: diary.milestones.flatMap(({ title, day, event: whose }) => {
      const kind = whose.id === id ? KIND[title] : undefined;

      return kind == null ? [] : [dueOn(kind, day)];
    }),
  };

  return { ...event, phase: eventPhase(event, now) };
}
