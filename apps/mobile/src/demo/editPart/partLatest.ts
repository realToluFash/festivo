import type { Told } from '../overviewStages/overviewStagesSample.ts';
import type { Latest, Refusal } from './partFlow.ts';

type Change = (last: Told) => Told;

const later = (at: string, minutes: number) =>
  new Date(Date.parse(at) + minutes * 60_000).toISOString();

const over: Change = (last) => ({ ...last, now: later(last.event.endsAt, 1) });

const LATEST: Record<Exclude<Latest, 'notRead'>, Change> = {
  moved: (last) => ({
    ...last,
    event: { ...last.event, endsAt: later(last.event.endsAt, 60) },
  }),
  over,
  calledOff: (last) => ({
    ...last,
    event: { ...last.event, status: 'ended', concludedAt: last.now },
  }),
};

/** The version somebody else saved: an end an hour later, unless the event is over or was called off. */
export const latestOf = (latest: Exclude<Latest, 'notRead'>): Change => LATEST[latest];

/** What a refusal says of the event itself: one that is over by now. */
export const refusedNow = (refusal: Refusal): Change =>
  refusal === 'ended' ? over : (last) => last;
