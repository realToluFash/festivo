import type { DemoLink } from './settings.ts';

/** sc-130910: an event's Messages address opened before the event has loaded. `loads` arrives after a moment; `failed` arrives after Try again. */
export const EVENT_LOAD_STATES = ['loading', 'loads', 'failed', 'unavailable'] as const;
export type EventLoadState = (typeof EVENT_LOAD_STATES)[number];

export type EventLoad = 'loading' | 'loaded' | 'failed' | 'unavailable';

export const EVENT_LOAD_MS = 1600;

export function eventLoadOf(value: string | null): EventLoadState | null {
  return EVENT_LOAD_STATES.find((state) => state === value) ?? null;
}

/** What the event's read answers: the first time, and after Try again (`attempt` counts those). */
export function eventAnswerOf(state: EventLoadState, attempt: number): EventLoad {
  if (state === 'loading') return 'loading';
  if (state === 'unavailable') return 'unavailable';
  if (state === 'failed' && attempt === 0) return 'failed';

  return 'loaded';
}

const AT = '/demo/events/evt-wed-4/messages';

export const EVENT_LOAD_PAGE: { name: string; states: readonly DemoLink[] } = {
  name: 'Messages while the event itself loads (sc-130910)',
  states: [
    {
      to: `${AT}?event=loading`,
      name: 'The event loading: Messages’ two panes, the bell in place',
    },
    {
      to: `${AT}/automatic?event=loading`,
      name: 'The event loading at Automatic messages: its heading and the bell',
    },
    { to: `${AT}?event=loads`, name: 'The event arriving: Messages draws, nothing moves' },
    {
      to: `${AT}/automatic?event=loads`,
      name: 'The event arriving at Automatic messages: nothing moves',
    },
    { to: `${AT}?event=failed`, name: 'The event did not load: Try again draws the two panes' },
    { to: `${AT}?event=unavailable`, name: 'This event is not available, as today' },
  ],
};
