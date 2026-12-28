import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { guestsHref } from '../overviewStages/overviewStagesLinks.ts';
import { toGuests, useEventWays } from '../overviewStages/useEventWays.ts';
import { openBox } from './writeForEvent.ts';
import { WriteShell } from './WriteScreen.tsx';
import { STARTS } from './writeStates.ts';
import type { Language } from './writeWords.ts';

/** The message box for one event's guests, opened from its list or from a guest's page, and gone back from to there. */
export function WriteForEvent({
  event,
  asked,
  language,
}: {
  event: string;
  asked: string | null;
  language: Language;
}) {
  const [{ box, times }, setOpened] = useState(() => ({ box: openBox(event, asked), times: 0 }));
  useFocusEffect(
    useCallback(() => {
      if (!box.isPast()) return;
      const again = openBox(event, null);
      setOpened((was) => ({ box: again, times: was.times + 1 }));
    }, [box, event]),
  );
  const { told } = box.seen;
  const ways = useEventWays(box.seen, language);

  return (
    <WriteShell
      key={times}
      begin={() => ({
        ...STARTS.new(),
        flow: box.flow,
        conversations: false,
        sends: told.reader.messages,
      })}
      language={language}
      about={{
        told,
        facts: box.facts,
        ways,
        leave: () => {
          if (router.canGoBack()) router.back();
          else router.replace(guestsHref(event) as Href);
        },
        toGuests: () => toGuests(told),
        onFlow: box.keep,
      }}
    />
  );
}
