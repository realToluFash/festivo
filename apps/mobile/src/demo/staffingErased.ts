import { hoursWords } from './shiftClock/clock.ts';
import { sampleRows, summaryOf } from './shiftClock/staffHoursModel.ts';

export const STAFF_ERASED = {
  title: 'Staff details were erased',
  line: 'Names, hours for each person and pay for this event were erased after it ended. They can’t come back.',
  worked: (hours: string) => `${hours} worked in all`,
  hidden: 'The hours are not shown, because they could show who worked.',
  pay: 'Staff pay was erased',
  excludes: 'Excludes staff pay.',
  notCounted: 'Not counted',
  notCompared: 'Not compared with the costs, because staff pay was erased.',
  ceiling: (amount: string) => `Ceiling ${amount} · not compared`,
};

export const erasedTotal = () => STAFF_ERASED.worked(hoursWords(summaryOf(sampleRows()).worked));

export const HOURS_ERASED = '/demo/staff-hours?state=staff_erased';
