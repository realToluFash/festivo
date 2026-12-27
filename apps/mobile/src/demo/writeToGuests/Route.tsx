import { type Href, router } from 'expo-router';
import { useState } from 'react';

import { guestsHref } from '../overviewStages/overviewStagesLinks.ts';
import { keepLetters, openEvent, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { useEventWays } from '../overviewStages/useEventWays.ts';
import { shut } from './writeFlow.ts';
import { factsOf, flowIn } from './writeForEvent.ts';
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
  const [opened] = useState(() => {
    const seen = openEvent(event);
    const flow = flowIn(visitNow(), event, asked);

    return { seen, flow, facts: factsOf(seen.told, flow.people) };
  });
  const { told } = opened.seen;
  const ways = useEventWays(opened.seen, language);

  return (
    <WriteShell
      begin={() => ({
        ...STARTS.new(),
        flow: opened.flow,
        conversations: false,
        sends: told.reader.messages,
      })}
      language={language}
      about={{
        told,
        facts: opened.facts,
        ways,
        leave: () => {
          if (router.canGoBack()) router.back();
          else router.replace(guestsHref(event) as Href);
        },
        onFlow: (flow) => keepLetters(event, shut(flow)),
      }}
    />
  );
}
