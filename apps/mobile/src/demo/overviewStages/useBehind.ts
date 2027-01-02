import { type Href, router, useRoute } from 'expo-router';
import { useState } from 'react';

import { type Language, languageOf } from '../addingGuests/addingGuestsWords.ts';
import { useFrameWord } from '../events/EventFrame.tsx';
import { backHref } from '../events/opener.ts';
import { useStarts } from '../settings/savedName.ts';
import { openedFrom } from '../openedFrom.ts';
import { EVENTS_HREF } from './overviewStagesRules.ts';

export function toOpener(): void {
  if (openedFrom.goBack()) return;
  const events = backHref('events', languageOf(openedFrom.words() ?? undefined));
  router.dismissTo((openedFrom.stagesList() ? EVENTS_HREF : events) as Href);
}

/** The language of an event's page: its link's own, else that of the list, or of the page of the event, it was opened from (sc-190507). */
export function useLanguageUnder(asked?: string): Language {
  const { key } = useRoute();
  const [under] = useState(() => openedFrom.words(key));

  return languageOf(asked ?? under ?? undefined);
}

/** ‹ over the screen the event was opened from, and Events where none is under it. Read from this page's own place, as it may be drawn again under another event (sc-190507). */
export function useBehind() {
  // A link from outside to the page in front draws nothing again by itself.
  useStarts();
  const word = useFrameWord();
  const { key } = useRoute();
  const screen = openedFrom.screen(key) ?? 'events';
  const name = word(screen);

  return { name, short: name, heard: word(`backTo:${screen}`), screen, onPress: toOpener };
}
