import type { Segment } from './messages.ts';

/** A New message's Cancel answered after the host moved on: its words wait as their own row (ux #172989 on sc-172489). */
export const CANCELLED_AWAY_GROUP =
  'A New message’s Cancel answered elsewhere (sc-172489, #172989)';

export const CANCELLED_AWAY_STATES = [
  { key: 'newCancelledInFollowUp', name: 'Answered while writing a follow-up' },
  { key: 'newCancelledInNew', name: 'Answered while writing another New' },
  { key: 'newCancelledOpened', name: 'The Cancelled row, opened' },
  { key: 'newCancelledAside', name: 'Opened from another New, which waits as its own row' },
  { key: 'newCancelledTwo', name: 'Two cancelled, each its own row' },
] as const;

export type CancelledAwayState = (typeof CANCELLED_AWAY_STATES)[number]['key'];

export function isCancelledAwayState(state: string | null): state is CancelledAwayState {
  return CANCELLED_AWAY_STATES.some((one) => one.key === state);
}

export function hasWords(draft: { subject: string; body: readonly Segment[] }): boolean {
  return (
    draft.subject.trim() !== '' ||
    draft.body.some((one) => one.kind !== 'text' || one.text.trim() !== '')
  );
}

/** The samples the story's AC names: a sent conversation, its follow-up, and two New messages. */
export const AWAY = {
  dinner: {
    subject: 'Dinner starts at seven',
    text: 'Dinner is served at 19:00 in the main hall.',
    at: '09:20',
  },
  followUp: 'Parking is round the back',
  band: {
    subject: 'Band call at five',
    text: 'The band plays from 17:00 in the garden.',
    at: '09:36',
  },
  reply: {
    subject: 'Reply by Friday',
    text: 'Please let us know by Friday whether you can come.',
    at: '09:38',
  },
} as const;
