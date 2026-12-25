import { hoursWords, rowsOf, sampleClocks, summaryOf } from './hours.ts';
import { samplePlan } from './shifts.ts';
import { CLOCKS } from './events.ts';

export const STAFF_ERASED = {
  title: 'Staff details were erased',
  line: 'Names, hours for each person and pay for this event were erased after it ended. They can’t come back.',
  worked: (hours: string) => `${hours} worked in all`,
  hidden: 'The hours are not shown, because they could show who worked.',
  pay: 'Staff pay was erased',
  excludes: 'Excludes staff pay.',
  coming: (n: number) => `${n} coming. Excludes staff pay.`,
  planned: (words: string) => `${words}. Excludes staff pay.`,
  ceiling: 'Not compared with the costs, because staff pay was erased.',
  needed: (n: number) => (n === 1 ? '1 person needed' : `${n} people needed`),
  notCounted: 'Not counted',
  notSaved: 'Not saved. This event’s staff details were erased.',
  refused: 'Not saved. This event’s staff details were erased, so its times can’t be corrected.',
};

/** A year on, the event is over: the sample's own finished clock. */
export const ERASED_CLOCK = CLOCKS.finished;

export const erasedTotal = () =>
  STAFF_ERASED.worked(hoursWords(summaryOf(rowsOf(samplePlan(), sampleClocks())).worked));
