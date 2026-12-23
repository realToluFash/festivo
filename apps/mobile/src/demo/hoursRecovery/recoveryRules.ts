import {
  type Recorded,
  type TimesDraft,
  dateOf,
  clock,
  draftOf,
  minutesOf,
} from '../shiftClock/clock.ts';
import {
  CORRECTED_AT,
  type HoursRow,
  LIVE_NOW,
  YOU,
  corrected,
  liveRows,
  sampleRows,
  stillOnOf,
} from '../shiftClock/staffHoursModel.ts';

export type Original = 'unknown' | 'saved' | 'refused';

const DENIED = ['staffLost', 'eventLost', 'otherManager'] as const;

/** Why a check is refused. `otherManager` is someone who did not send this correction, so there is no draft of theirs to show. */
export type Denied = (typeof DENIED)[number];

/** What a check of the original submission answers. `unknown` is a request still running, no result, or current times that happen to match. */
export type CheckAnswer =
  | 'saved'
  | 'refused'
  | 'savedChanged'
  | 'refusedChanged'
  | 'unknown'
  | 'unknownChanged'
  | 'failed'
  | Denied;

export interface Recovery {
  submitted: TimesDraft;
  original: Original;
  check: 'idle' | 'checking' | 'unavailable';
  /** Known from a check, apart from what became of the original. */
  shiftChanged: boolean;
  latest: 'unread' | 'loading' | 'failed' | 'shown';
  access: 'allowed' | Denied;
}

export const lost = (submitted: TimesDraft): Recovery => ({
  submitted,
  original: 'unknown',
  check: 'idle',
  shiftChanged: false,
  latest: 'unread',
  access: 'allowed',
});

export function afterCheck(now: Recovery, answer: CheckAnswer): Recovery {
  if (answer === 'failed') return { ...now, check: 'unavailable' };
  const denied = DENIED.find((one) => one === answer);
  if (denied != null) return { ...lost(now.submitted), access: denied };
  const shiftChanged = now.shiftChanged || answer.endsWith('Changed');
  const original = answer.startsWith('saved')
    ? 'saved'
    : answer.startsWith('refused')
      ? 'refused'
      : 'unknown';

  return { ...now, check: 'idle', original, shiftChanged };
}

/** What the sheet holds: the submitted times to read or to edit, the confirmed times, or the submitted beside the latest. */
export type Fields =
  'none' | 'submitted' | 'editSubmitted' | 'confirmed' | 'readLatest' | 'editLatest';

export function fieldsOf(now: Recovery): Fields {
  if (now.access === 'otherManager') return 'none';
  if (now.latest === 'shown') return now.original === 'unknown' ? 'readLatest' : 'editLatest';
  if (now.original === 'unknown' || now.shiftChanged) return 'submitted';

  return now.original === 'saved' ? 'confirmed' : 'editSubmitted';
}

export type Action = 'check' | 'latest';

/** The first keeps its place, and screen reader focus, as Check saved times gives way to Show the latest. */
export function actionsOf(now: Recovery): Action[] {
  if (now.access !== 'allowed') return [];

  return [
    ...(now.original === 'unknown' ? (['check'] as const) : []),
    ...(now.shiftChanged && now.latest !== 'shown' ? (['latest'] as const) : []),
  ];
}

/** Whether an answer takes away the action under screen reader focus: `held` is its place among the actions, null with focus anywhere else, which stays there. */
export const focusGoes = (after: Recovery, held: number | null): boolean =>
  held != null && held >= actionsOf(after).length;

export const recordedFrom = (draft: TimesDraft): Recorded => ({
  clockIn: minutesOf(draft.inDate, draft.inTime),
  clockOut: draft.outTime.trim() === '' ? null : minutesOf(draft.outDate, draft.outTime),
});

export function sameTimes(draft: TimesDraft, times: Recorded): boolean {
  const typed = recordedFrom(draft);

  return typed.clockIn === times.clockIn && typed.clockOut === times.clockOut;
}

/** Off while the original is unknown or a newer shift is unread; over the latest times, off until one is changed. */
export function saveOn(now: Recovery | null, draft: TimesDraft, row: Recorded): boolean {
  if (now == null) return true;
  const fields = fieldsOf(now);

  return fields === 'editSubmitted' || (fields === 'editLatest' && !sameTimes(draft, row));
}

export type CloseAsk = 'leave' | 'discard' | null;

export function closeAsk(
  now: Recovery | null,
  draft: TimesDraft,
  first: TimesDraft,
  row: Recorded,
): CloseAsk {
  if (now == null) return sameTimes(draft, recordedFrom(first)) ? null : 'discard';
  if (now.access === 'otherManager') return null;
  if (now.original === 'unknown') return 'leave';
  if (now.latest === 'shown') return sameTimes(draft, row) ? null : 'discard';

  if (now.original === 'saved') return null;

  return sameTimes(draft, recordedFrom(first)) ? null : 'discard';
}

/** Whether an answer overtakes the question on screen, as "may already be saved" is once the result is known. */
export const askOvertaken = (asked: CloseAsk, now: CloseAsk): boolean =>
  asked != null && asked !== now;

export const OTHER = 'Ngozi Eze';
const OTHER_OUT = 25 * 60 + 40;

/** The shift as Soirely holds it once a check has answered: the original's one correction if it saved, then whatever came after. */
export function shiftAfter(
  row: HoursRow,
  submitted: TimesDraft,
  answer: CheckAnswer,
  live: boolean,
): HoursRow {
  const at = live ? LIVE_NOW : CORRECTED_AT;
  const own = answer.startsWith('saved') ? corrected(row, submitted, YOU, at) : row;
  if (!answer.endsWith('Changed')) return own;
  const out = live ? LIVE_NOW - 2 : OTHER_OUT;
  if (stillOnOf(own, live)) return { ...own, clockOut: out };

  return corrected(own, draftOf(own, { clockIn: own.clockIn, clockOut: out }), OTHER, at + 5);
}

export const RECOVERY_STATES = [
  'hours',
  'unconfirmed',
  'checking',
  'unavailable',
  'saved',
  'refused',
  'savedChanged',
  'refusedChanged',
  'latestLoading',
  'latestFailed',
  'latestAfterSaved',
  'latestAfterRefused',
  'unknownChanged',
  'latestWhileUnknown',
  'clockOut',
  'clockOutLatest',
  'staffLost',
  'eventLost',
  'otherManager',
  'leave',
  'leaveUnavailable',
] as const;

export type RecoveryState = (typeof RECOVERY_STATES)[number];

export const recoveryStateOf = (raw: string | undefined): RecoveryState =>
  RECOVERY_STATES.find((state) => state === raw) ?? 'hours';

export interface RecoveryStart {
  live: boolean;
  rows: HoursRow[];
  open: { id: string; first: TimesDraft; recovery: Recovery } | null;
  asking: boolean;
}

const ANSWERED: Partial<Record<RecoveryState, CheckAnswer>> = {
  unavailable: 'failed',
  leaveUnavailable: 'failed',
  saved: 'saved',
  refused: 'refused',
  savedChanged: 'savedChanged',
  refusedChanged: 'refusedChanged',
  latestLoading: 'savedChanged',
  latestFailed: 'savedChanged',
  latestAfterSaved: 'savedChanged',
  latestAfterRefused: 'refusedChanged',
  unknownChanged: 'unknownChanged',
  latestWhileUnknown: 'unknownChanged',
  clockOut: 'refusedChanged',
  clockOutLatest: 'refusedChanged',
  staffLost: 'staffLost',
  eventLost: 'eventLost',
  otherManager: 'otherManager',
};

const READ: Partial<Record<RecoveryState, Recovery['latest']>> = {
  latestLoading: 'loading',
  latestFailed: 'failed',
  latestAfterSaved: 'shown',
  latestAfterRefused: 'shown',
  latestWhileUnknown: 'shown',
  clockOutLatest: 'shown',
};

export function recoveryStart(state: RecoveryState): RecoveryStart {
  const live = state === 'clockOut' || state === 'clockOutLatest';
  const rows = live ? liveRows() : sampleRows();
  if (state === 'hours') return { live, rows, open: null, asking: false };
  const id = live ? 'chidi' : 'tope';
  const row = rows.find((one) => one.id === id) as HoursRow;
  const first = draftOf(row, row, live);
  const submitted = live ? { ...first, inTime: '12:45' } : { ...first, outTime: '01:15' };
  const answer = ANSWERED[state];
  const sent = lost(submitted);
  const answered = answer == null ? sent : afterCheck(sent, answer);

  return {
    live,
    rows:
      answer == null
        ? rows
        : rows.map((one) => (one.id === id ? shiftAfter(one, submitted, answer, live) : one)),
    open: {
      id,
      first,
      recovery: {
        ...answered,
        latest: READ[state] ?? 'unread',
        ...(state === 'checking' && { check: 'checking' as const }),
      },
    },
    asking: state === 'leave' || state === 'leaveUnavailable',
  };
}

export const wallOf = (minutes: number) => ({ date: dateOf(minutes), time: clock(minutes) });
