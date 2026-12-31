import { OLUWAKEMI, OLUWAKEMI_AND_TWELVE, TWO_ALLERGIES } from '../addGuest/guestFormSample.ts';
import { PASTED_TWELVE } from './addingGuestsSample.ts';
import type { AddingStart, UnsureGuestStart, UnsureStart } from './addingGuestsStates.ts';
import type { Answer } from './addingGuestsUnsure.ts';
import { UNSURE_BEFORE, UNSURE_KELECHI, UNSURE_PASTED } from './unsureSaves.ts';

/** A list with a save nobody confirmed, at a minute that shows what its words make of the day it was sent. */
export interface DayStart
  extends Pick<AddingStart, 'now' | 'unsure'>, Partial<Pick<AddingStart, 'passes'>> {
  title: string;
  what: string;
}

/** Sat 24 Oct at 09:25 in Lagos, whose clocks never change; London's go back that night. */
const LAGOS = 'Africa/Lagos';
const FROM_LIST: UnsureStart = UNSURE_BEFORE;
const FROM_PASTE: UnsureStart = {
  ...UNSURE_PASTED,
  text: PASTED_TWELVE,
  sentAt: '2026-10-24T08:38:00Z',
};
const GUEST: UnsureGuestStart = { ...UNSURE_KELECHI, sentAt: FROM_LIST.sentAt };
const LONGEST: UnsureGuestStart = { ...GUEST, draft: OLUWAKEMI };

/** That event's clock on the days after, by the hour drawn. */
const AT = {
  sat2100: '2026-10-24T20:00:00Z',
  sun0000: '2026-10-24T23:00:00Z',
  sun0030: '2026-10-24T23:30:00Z',
  sun0900: '2026-10-25T08:00:00Z',
  sun0910: '2026-10-25T08:10:00Z',
  sun0920: '2026-10-25T08:20:00Z',
  sun0923: '2026-10-25T08:23:00Z',
  sun0924: '2026-10-25T08:24:00Z',
  sun0925: '2026-10-25T08:25:00Z',
  sun0926: '2026-10-25T08:26:00Z',
  sun0930: '2026-10-25T08:30:00Z',
  mon0000: '2026-10-25T23:00:00Z',
  mon0941: '2026-10-26T08:41:00Z',
} as const;

const FORWARD: UnsureStart = { ...FROM_LIST, sentAt: '2026-03-28T23:30:00Z' };
const BACK: UnsureStart = { ...FROM_LIST, sentAt: '2026-10-24T23:15:00Z' };
const refused = { stands: 'notSaved' } as const;

/** The minute each check comes back in: as the 24 hours end, or after them with time to dismiss its notice first. */
const COMES = {
  cutoff: {
    at: 'at the cutoff',
    passes: [{ after: 11_900, now: AT.sun0925 }],
    how: 'The day ends as the answer comes, about twelve seconds in',
  },
  late: {
    at: 'too late',
    passes: [
      { after: 4_000, now: AT.sun0925 },
      { after: 11_000, now: AT.sun0926 },
    ],
    how: 'The day ends after four seconds and the answer comes at twelve, whether or not Dismiss is pressed before it',
  },
} as const;
const CAME_TO: Readonly<Record<Answer, readonly [title: string, what: string]>> = {
  unknown: ['still unconfirmed', 'a refresh adds nobody'],
  saved: ['found saved', 'only a refresh of the list shows who was added'],
  notSaved: ['found not saved', 'a refresh adds nobody'],
};
const SENT_TODAY = '2026-10-25T07:40:00Z';
/** The save asked about, and another beside it that can still be checked. */
const ASKED = {
  guest: ['One guest', GUEST, { ...FROM_LIST, sentAt: SENT_TODAY }],
  list: ['A list', FROM_LIST, { ...GUEST, sentAt: SENT_TODAY }],
} as const;

function cameBack(whose: keyof typeof ASKED, answer: Answer, when: keyof typeof COMES): DayStart {
  const [who, save, other] = ASKED[whose];
  const { at, passes, how } = COMES[when];
  const [title, after] = CAME_TO[answer];

  return {
    title: `${who}, ${title} ${at}`,
    what: `${how}: nothing on the page changes, and ${after} (boards 234 and 235)`,
    now: AT.sun0924,
    passes,
    unsure: [other, { ...save, stands: 'checking', checkedAt: AT.sun0910, answers: [answer] }],
  };
}

const LAGOS_DAYS = {
  'day-list': {
    title: 'Sent yesterday, checked this morning',
    what: 'The send says its day, and the last check only its time (board 200)',
    now: AT.sun0924,
    unsure: [{ ...FROM_LIST, checkedAt: AT.sun0924 }],
  },
  'day-list-unchecked': {
    title: 'The same before any check',
    what: 'Yesterday, whether or not anybody has checked (board 201)',
    now: AT.sun0924,
    unsure: [FROM_LIST],
  },
  'day-list-date': {
    title: 'Still open a second day on',
    what: 'The send gives its date with its time (board 202)',
    now: AT.mon0941,
    unsure: [FROM_LIST],
  },
  'day-guest-sent': {
    title: 'One guest, the day they were sent',
    what: 'The time alone, at 21:00 (boards 203a and 212)',
    now: AT.sat2100,
    unsure: [GUEST],
  },
  'day-guest-midnight': {
    title: 'One guest, the event’s midnight past',
    what: 'Yesterday, and still Check now (boards 203a and 212)',
    now: AT.sun0000,
    unsure: [GUEST],
  },
  'day-guest-checked': {
    title: 'One guest, checked at 09:10',
    what: 'Check again, a quarter of an hour before the day is up (board 212)',
    now: AT.sun0910,
    unsure: [{ ...GUEST, checkedAt: AT.sun0910 }],
  },
  'day-guest-reopened': {
    title: 'One guest, the app opened again',
    what: 'The name is no longer held, and the day is (board 212)',
    now: AT.sun0920,
    unsure: [{ ...GUEST, reopened: true }],
  },
  'day-guest-up': {
    title: 'One guest, 24 hours after',
    what: 'Only Dismiss is left (board 212)',
    now: AT.sun0925,
    unsure: [GUEST],
  },
  'day-guest-date': {
    title: 'One guest, past a second midnight',
    what: 'The date, on a page never left (boards 203a and 212)',
    now: AT.mon0000,
    unsure: [GUEST],
  },
  'day-guest-follows': {
    title: 'One guest, followed through',
    what: 'From 21:00 the page passes midnight after six seconds, the 24 hours after twelve and a second midnight after eighteen; hold Check now across the twelfth and nothing is dismissed (board 212)',
    now: AT.sat2100,
    passes: [
      { after: 6_000, now: AT.sun0000 },
      { after: 12_000, now: AT.sun0925 },
      { after: 18_000, now: AT.mon0000 },
    ],
    unsure: [GUEST],
  },
  'day-elsewhere': {
    title: 'The phone in another time zone',
    what: 'Half past midnight where the event is: set the phone to New York, and it reads the same (board 215)',
    now: AT.sun0030,
    unsure: [{ ...FROM_LIST, checkedAt: AT.sun0030 }],
  },
  'day-pasted-sent': {
    title: 'A pasted list, the day it was sent',
    what: 'The time alone (board 216)',
    now: AT.sat2100,
    unsure: [FROM_PASTE],
  },
  'day-pasted': {
    title: 'A pasted list, the day after',
    what: 'Yesterday, with its last check (board 216)',
    now: AT.sun0924,
    unsure: [{ ...FROM_PASTE, checkedAt: AT.sun0924 }],
  },
  'day-pasted-date': {
    title: 'A pasted list, an earlier day',
    what: 'The date, and Dismiss (board 216)',
    now: AT.mon0941,
    unsure: [FROM_PASTE],
  },
  'day-refused-sent': {
    title: 'Contacts not saved, the same day',
    what: 'The detail has the time alone; Review again is read out with the save it is for (board 217)',
    now: AT.sat2100,
    unsure: [{ ...FROM_LIST, ...refused }],
  },
  'day-refused': {
    title: 'Contacts not saved, the day after',
    what: 'The detail says yesterday (board 217)',
    now: AT.sun0924,
    unsure: [{ ...FROM_LIST, ...refused }],
  },
  'day-refused-pasted': {
    title: 'A pasted list not saved, the day after',
    what: 'The detail says yesterday (board 217)',
    now: AT.sun0924,
    unsure: [{ ...FROM_PASTE, ...refused }],
  },
  'day-refused-guest': {
    title: 'One guest not saved, the day after',
    what: 'The title has the name and the detail says yesterday (board 217)',
    now: AT.sun0924,
    unsure: [{ ...GUEST, ...refused, draft: TWO_ALLERGIES }],
  },
  'day-check-out': {
    title: 'A check still out as the day ends',
    what: 'After eight seconds the name, the last check and the check go at once; the answer comes four later and changes nothing (board 234)',
    now: AT.sun0924,
    passes: [
      { after: 8_000, now: AT.sun0925 },
      { after: 11_000, now: AT.sun0926 },
    ],
    unsure: [{ ...GUEST, stands: 'checking', checkedAt: AT.sun0910, answers: ['unknown'] }],
  },
  'day-cutoff-guest-unknown': cameBack('guest', 'unknown', 'cutoff'),
  'day-cutoff-guest-saved': cameBack('guest', 'saved', 'cutoff'),
  'day-cutoff-guest-refused': cameBack('guest', 'notSaved', 'cutoff'),
  'day-cutoff-list-unknown': cameBack('list', 'unknown', 'cutoff'),
  'day-cutoff-list-saved': cameBack('list', 'saved', 'cutoff'),
  'day-cutoff-list-refused': cameBack('list', 'notSaved', 'cutoff'),
  'day-late-guest-unknown': cameBack('guest', 'unknown', 'late'),
  'day-late-guest-saved': cameBack('guest', 'saved', 'late'),
  'day-late-guest-refused': cameBack('guest', 'notSaved', 'late'),
  'day-late-list-unknown': cameBack('list', 'unknown', 'late'),
  'day-late-list-saved': cameBack('list', 'saved', 'late'),
  'day-late-list-refused': cameBack('list', 'notSaved', 'late'),
  'day-longest': {
    title: 'The longest line, checked at 09:24',
    what: 'For the largest text: a word wider than its line breaks at a syllable (boards 204 to 207, 228 to 230 and 237)',
    now: AT.sun0924,
    unsure: [{ ...LONGEST, checkedAt: AT.sun0924 }],
  },
  'day-longest-again': {
    title: 'The longest line, checked at 09:23',
    what: 'Check again leaves the page and the focus where they are, and the line has 09:24 (boards 218 to 221, 226 and 227)',
    now: AT.sun0924,
    unsure: [{ ...LONGEST, checkedAt: AT.sun0923, answers: ['unknown'] }],
  },
  'day-longest-ends': {
    title: 'The longest line, as its day ends',
    what: 'A check is out; after eleven seconds, time to scroll to it, the focus goes to the notice, which is read out once (board 235)',
    now: AT.sun0924,
    passes: [{ after: 11_000, now: AT.sun0925 }],
    unsure: [{ ...LONGEST, stands: 'checking', checkedAt: AT.sun0923, answers: ['unknown'] }],
  },
  'day-longest-up': {
    title: 'The longest line, its day up',
    what: 'The guidance, then Dismiss (boards 222 to 225)',
    now: AT.sun0925,
    unsure: [LONGEST],
  },
  'day-longest-date': {
    title: 'Twelve companions, a date',
    what: 'Sent on 28 Sept and still open two days on, in French as it is drawn (board 208)',
    now: '2026-09-30T08:41:00Z',
    unsure: [{ ...LONGEST, sentAt: '2026-09-28T08:25:00Z', draft: OLUWAKEMI_AND_TWELVE }],
  },
  'day-two': {
    title: 'Two saves of different days',
    what: 'At 09:00 both can be checked, and only one says yesterday (board 238, A)',
    now: AT.sun0900,
    unsure: [{ ...FROM_LIST, sentAt: '2026-10-25T07:40:00Z' }, FROM_LIST],
  },
  'day-two-past': {
    title: 'Two saves sent at 09:25, a day apart',
    what: 'At 09:30 one can be checked and the other dismissed, and neither takes a number aloud (board 238, B)',
    now: AT.sun0930,
    unsure: [{ ...FROM_LIST, sentAt: AT.sun0925 }, FROM_LIST],
  },
} satisfies Readonly<Record<string, DayStart>>;

const LONDON_DAYS = {
  'day-forward': {
    title: 'The clocks go forward: noon',
    what: 'Sent on Sat 28 Mar at 23:30 in London (board 213)',
    now: '2026-03-29T11:00:00Z',
    unsure: [FORWARD],
  },
  'day-forward-date': {
    title: 'The clocks go forward: a second midnight',
    what: 'Two midnights inside 24 hours: the date, and still Check now (board 213)',
    now: '2026-03-29T23:00:00Z',
    unsure: [FORWARD],
  },
  'day-forward-up': {
    title: 'The clocks go forward: 24 hours after',
    what: 'The same date, and Dismiss (board 213)',
    now: '2026-03-29T23:30:00Z',
    unsure: [FORWARD],
  },
  'day-back': {
    title: 'The clocks go back: noon',
    what: 'Sent on Sun 25 Oct at 00:15 in London, a day of 25 hours (board 214)',
    now: '2026-10-25T12:00:00Z',
    unsure: [BACK],
  },
  'day-back-up': {
    title: 'The clocks go back: 24 hours after',
    what: 'Still the day it was sent: the time alone, and Dismiss (board 214)',
    now: '2026-10-25T23:15:00Z',
    unsure: [BACK],
  },
} satisfies Readonly<Record<string, DayStart>>;

export type DayKey = keyof typeof LAGOS_DAYS | keyof typeof LONDON_DAYS;

export const DAYS: Readonly<Record<DayKey, DayStart>> = { ...LAGOS_DAYS, ...LONDON_DAYS };

export const DAY_KEYS = Object.keys(DAYS) as DayKey[];

export const zoneOf = (key: DayKey): string | null => (key in LAGOS_DAYS ? LAGOS : null);
