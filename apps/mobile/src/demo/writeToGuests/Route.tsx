import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { guestsHref } from '../overviewStages/overviewStagesLinks.ts';
import type { Told } from '../overviewStages/overviewStagesSample.ts';
import { useEventWays, useToGuests } from '../overviewStages/useEventWays.ts';
import {
  keepVisit,
  triedAgain,
  useVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { openBox } from './writeForEvent.ts';
import type { Guests } from './writeFlow.ts';
import { WriteShell } from './WriteScreen.tsx';
import { useTriesAgain } from './useTriesAgain.ts';
import type { Blocker } from './WriteBlocked.tsx';
import { type Start, type StateKey, STARTS } from './writeStates.ts';
import type { Language } from './writeWords.ts';

/** A draft has its way to go live in place of a first message, or what keeps it from that. */
function stageOf({ event, now }: Told): Pick<Start, 'stage' | 'blocked'> {
  if (event.status !== 'draft') return { stage: 'planning' };
  const blocked: Blocker[] = [
    ...(Date.parse(event.endsAt) <= Date.parse(now) ? (['dates'] as const) : []),
    ...(event.hosts.length === 0 ? (['hosts'] as const) : []),
  ];

  return { stage: 'draft', blocked };
}

/** The message box for one event's guests, opened from its list or from a guest's page, and gone back from to there. */
export function WriteForEvent({
  event,
  asked,
  typed = null,
  language,
}: {
  event: string;
  asked: string | null;
  /** The state whose words are in it already, with the keyboard up. */
  typed?: StateKey | null;
  language: Language;
}) {
  const [{ box, times }, setOpened] = useState(() => ({
    box: openBox(event, asked, typed == null ? undefined : STARTS[typed]().flow.written.wire),
    times: 0,
  }));
  const [counted, setCounted] = useState<Guests | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!box.isPast()) return;
      const again = openBox(event, null);
      setCounted(null);
      setOpened((was) => ({ box: again, times: was.times + 1 }));
    }, [box, event]),
  );
  const seen = useVisit().events[event] ?? box.seen;
  const { told } = seen;
  const ways = useEventWays(seen, language);
  const toGuests = useToGuests(told);
  const retry = useTriesAgain({
    finds: () => {
      keepVisit(triedAgain(visitNow(), event));
      if (visitNow().events[event]?.told.offlineAsOf != null) return false;
      setCounted(box.read());

      return true;
    },
    alone: visitNow().events[event]?.returns?.alone,
    language,
  });

  return (
    <WriteShell
      key={times}
      begin={() => ({
        ...STARTS.new(),
        flow: box.flow,
        typing: typed == null || 'anywhere',
        conversations: false,
        ...stageOf(told),
        sends: told.reader.messages,
      })}
      language={language}
      about={{
        told,
        counted,
        retry,
        facts: box.facts,
        ways,
        leave: () => {
          if (router.canGoBack()) router.back();
          else router.replace(guestsHref(event) as Href);
        },
        root: asked == null && typed == null,
        toGuests: () => toGuests(),
        onFlow: box.keep,
      }}
    />
  );
}
