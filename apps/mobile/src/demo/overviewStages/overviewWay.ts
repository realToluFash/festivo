import { type Stage, stageOf, stagesHref } from './overviewStagesRules.ts';

/** The one event the approved Overview has pages for. */
export const WEDDING = 'evt-wed-4';

const SEEN_AT = {
  setup: 'planning',
  planning: 'planning',
  day: 'day',
  finished: 'finished',
} as const;

/** The approved Overview of an event at the stage it is at, or null for one that keeps what the older demo opens. */
export function overviewAt(id: string, stage: Stage): string | null {
  return id === WEDDING ? stagesHref(SEEN_AT[stage]) : null;
}

export function overviewNow(
  { id, startsAt, endsAt }: { id: string; startsAt: string; endsAt: string },
  now: Date,
): string | null {
  return overviewAt(id, stageOf({ draft: false, startsAt, endsAt }, now.toISOString()));
}
