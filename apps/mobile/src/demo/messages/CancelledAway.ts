/** ux #172989 on sc-172489: a New message's Cancel answered after the host moved on waits as its own Cancelled row. */
export const CANCELLED_AWAY_STATES = [
  'newCancelledInFollowUp',
  'newCancelledInNew',
  'newCancelledOpened',
  'newCancelledAside',
  'newCancelledTwo',
] as const;

export type CancelledAwayState = (typeof CANCELLED_AWAY_STATES)[number];

export function isCancelledAwayState(state: string | null): state is CancelledAwayState {
  return CANCELLED_AWAY_STATES.some((one) => one === state);
}

export const CANCELLED_AWAY_BOARDS: Record<CancelledAwayState, readonly [string, string]> = {
  newCancelledInFollowUp: [
    'a New cancelled while writing a follow-up',
    'The follow-up box keeps its words and focus; Band call at five waits as a Cancelled row',
  ],
  newCancelledInNew: [
    'a New cancelled while writing another New',
    'That New keeps its To, Subject and words; the same Cancelled row',
  ],
  newCancelledOpened: [
    'the Cancelled row, opened',
    'New with its words as sent and the cancelled line; the banner on a phone',
  ],
  newCancelledAside: [
    'the Cancelled row, opened from another New',
    'The other New waits as its own New message row, with no tag',
  ],
  newCancelledTwo: [
    'two New messages cancelled elsewhere',
    'Each its own row, never merged, the latest sent first',
  ],
};

/** dev #174751 on sc-172489: a follow-up's Cancel answered while the host is on its conversation's Who it reached. */
export const FOLLOW_UP_ON_REACHED = 'followUpCancelledOnReached';

export const FOLLOW_UP_ON_REACHED_BOARD: Record<
  typeof FOLLOW_UP_ON_REACHED,
  readonly [string, string]
> = {
  followUpCancelledOnReached: [
    'a follow-up cancelled while on Who it reached',
    'Who it reached stays as it is; Back finds the words in the box, with the cancelled line',
  ],
};

/** The samples the story's AC names: a sent conversation, its follow-up, and two New messages. */
export const AWAY = {
  dinner: {
    subject: 'Dinner starts at seven',
    body: 'Dinner is served at 19:00 in the main hall.',
    time: '09:20',
  },
  followUp: 'Parking is round the back',
  band: {
    subject: 'Band call at five',
    body: 'The band plays from 17:00 in the garden.',
    time: '09:36',
  },
  reply: {
    subject: 'Reply by Friday',
    body: 'Please let us know by Friday whether you can come.',
    time: '09:38',
  },
} as const;

/** The rows sort by when each was sent, the latest first. */
export function latestFirst<T extends { draft: { time: string } }>(rows: readonly T[]): T[] {
  return [...rows].sort((one, two) => two.draft.time.localeCompare(one.draft.time));
}
