import { type Href, router } from 'expo-router';

import { useFrameWord } from '../events/EventFrame.tsx';
import type { FrameKey } from '../events/frameWords.ts';
import { type TopScreen, openedFrom } from '../openedFrom.ts';
import { EVENTS_HREF } from './overviewStagesRules.ts';

const HEARD: Readonly<Record<TopScreen, FrameKey>> = {
  today: 'backToToday',
  events: 'backToEvents',
  calendar: 'backToCalendar',
};

export function toOpener(): void {
  if (!openedFrom.goBack()) router.dismissTo(EVENTS_HREF as Href);
}

/** ‹ over the screen the event was opened from, and Events where none is under it. */
export function useBehind() {
  const word = useFrameWord();
  const screen = openedFrom.screen() ?? 'events';
  const name = word(screen);

  return { name, short: name, heard: word(HEARD[screen]), screen, onPress: toOpener };
}
