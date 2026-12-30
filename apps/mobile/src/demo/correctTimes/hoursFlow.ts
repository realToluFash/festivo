import type { HoursRow } from '@soirely/api-client';
import { wallOfZoned } from '@soirely/domain';

import { type TimesDraft, draftOf, timesProblem, typedOf } from '../../kit/staffHours.ts';

/** Where a correction's save has got to. `clockedOut` is a refusal: a clock-out was recorded after the sheet opened. */
export type Save = 'none' | 'onItsWay' | 'notSaved' | 'unconfirmed' | 'ownShift' | 'clockedOut';

export type Answer = 'saved' | Exclude<Save, 'none' | 'onItsWay'>;

export interface Sheet {
  key: string;
  opened: TimesDraft;
  draft: TimesDraft;
  save: Save;
  latest: 'unread' | 'notRead' | 'read';
  reading: boolean;
  /** Save was pressed with a time to put right: each is shown at its field from then on. */
  tried: boolean;
}

export type Question = 'discard' | 'leave';

export function sheetFor(key: string, row: HoursRow): Sheet {
  const opened = draftOf(row);

  return {
    key,
    opened,
    draft: opened,
    save: 'none',
    latest: 'unread',
    reading: false,
    tried: false,
  };
}

export const minuteOf = (at: string | null) => (at == null ? null : wallOfZoned(at).slice(0, 16));

/** Whether a save would change the shift. A shift with no clock-out is counted to its scheduled end, and saving that end records it. */
export function correctsRow(draft: TimesDraft, row: HoursRow): boolean {
  const { clockedInAt, clockedOutAt } = typedOf(draft);

  return clockedInAt !== minuteOf(row.clockedInAt) || clockedOutAt !== minuteOf(row.clockedOutAt);
}

export const problemOf = ({ draft }: Sheet, row: HoursRow) => timesProblem(draft, row.stillOn);

/** Save answers a time that is not right by showing it, except against the latest times just read: there it waits until the times are right. */
export function saveIsOn(sheet: Sheet, row: HoursRow): boolean {
  if (sheet.save !== 'none' && sheet.save !== 'notSaved') return false;
  if (problemOf(sheet, row) != null) return sheet.latest !== 'read';

  return correctsRow(sheet.draft, row);
}

export const outWaits = ({ save }: Sheet) => save === 'clockedOut';

const sameTimes = (one: TimesDraft, other: TimesDraft) =>
  one.inDate === other.inDate &&
  one.inTime === other.inTime &&
  one.outDate === other.outDate &&
  one.outTime === other.outTime;

/** What leaving asks first, if anything. A correction that may already be saved is not called unsaved. */
export function leavingAsks({ save, draft, opened }: Sheet): Question | null {
  if (save === 'unconfirmed') return 'leave';

  return sameTimes(draft, opened) ? null : 'discard';
}

export function answered(sheet: Sheet, answer: Exclude<Answer, 'saved'>): Sheet {
  return {
    ...sheet,
    save: answer,
    latest: 'unread',
    ...(answer === 'clockedOut' && { draft: { ...sheet.draft, outTime: '' } }),
  };
}

export function latestRead(sheet: Sheet, row: HoursRow): Sheet {
  const { inDate, inTime } = sheet.draft;
  const opened = draftOf(row);

  return {
    ...sheet,
    opened,
    draft: { ...opened, inDate, inTime },
    save: 'none',
    latest: 'read',
    reading: false,
    tried: true,
  };
}
