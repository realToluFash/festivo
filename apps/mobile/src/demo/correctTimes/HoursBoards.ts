import { STATE_KEYS, type StateKey } from './hoursStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  page: ['Hours', 'Correct any shift; Tariq Hassan’s first save does not go through'],
  correct: ['Correct times', 'A finish typed in, and Save ready'],
  refused: ['No finish', 'Refused at its Time'],
  leaving: ['Leaving with a change', 'Keep editing, or discard it'],
  'not-saved': ['Not saved', 'The next press goes through'],
  saved: ['Saved', 'The new times, and who corrected them'],
  'view-only': ['Seen, not corrected', 'The reason, and nothing to press'],
  removed: ['Off the roster since', 'Chidi Okeke’s hours stay, and the card says so'],
  'on-shift': ['While shifts are on', 'Chidi Okeke clocks out as you save; Ngozi Eze stays on'],
  'on-shift-correct': ['Correct times, still on shift', 'Not recorded, and no finish is asked for'],
  loading: ['Loading', 'Before the hours have been read'],
  empty: ['Nobody on a shift', 'Until people are assigned'],
  'not-loaded': ['Could not load', 'Try again fails once, then gets through'],
  unconfirmed: ['A save that cannot be confirmed', 'The correction stays, and Save is off'],
  'leaving-unconfirmed': ['Leaving it unconfirmed', 'It may already be saved: Stay, or Leave'],
  'clocked-out': [
    'A clock-out recorded meanwhile',
    'Show the latest fails once, then gets through',
  ],
  'latest-not-loaded': ['The latest did not load', 'The correction stays; Show the latest again'],
  'latest-loaded': ['The latest times', 'The clock-out filled in, the typed clock-in kept'],
  'no-start': ['No start', 'Refused at its Time'],
  'end-before-start': ['The end before the start', 'Refused at its Time'],
  'over-a-day': ['More than 24 hours', 'Refused at the finish’s Date'],
  'never-confirmed': ['Hours, no save confirmed', 'Correct any shift and lose the answer'],
  'on-two-days': ['Shifts on two days', 'Each day over its shifts, and Chidi Okeke on both'],
  'two-days': ['One person, two shifts', 'And your own, which somebody else has to correct'],
  'the-day-before': ['A shift past midnight', 'Both its days under the name'],
  'own-shift': ['Your own shift', 'Refused, with nothing to try again'],
};

export const stateHref = (state: StateKey) => `/demo/correct-times?state=${state}` as const;

export const CORRECT_TIMES_BOARDS = STATE_KEYS.map((state) => {
  const [title, what] = SAYS[state];

  return { state, title, what, href: stateHref(state) };
});
