import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { readOut } from '../../components/ReadOut.tsx';
import { listWords } from '../guestList/guestListWords.ts';
import { guestsHref } from '../overviewStages/overviewStagesLinks.ts';
import { toGuests, useEventWays } from '../overviewStages/useEventWays.ts';
import {
  keepVisit,
  triedAgain,
  useVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { openBox } from './writeForEvent.ts';
import type { Guests } from './writeFlow.ts';
import { WriteShell } from './WriteScreen.tsx';
import { type StateKey, STARTS } from './writeStates.ts';
import type { Language } from './writeWords.ts';

const ANSWERS_MS = 1200;
const RETURNS_MS = 5000;

/** Reads an event's guests again, when asked or by itself as the connection comes back. */
function useTriesAgain(event: string, onRead: () => void, language: Language): () => void {
  const answer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  });
  const ask = useCallback(
    (after: number) => {
      if (answer.current != null) clearTimeout(answer.current);
      answer.current = setTimeout(() => {
        keepVisit(triedAgain(visitNow(), event));
        const asOf = visitNow().events[event]?.told.offlineAsOf;
        if (asOf == null) read.current();
        else readOut(listWords(language).offlineWords(asOf));
      }, after);
    },
    [event, language],
  );
  useEffect(() => {
    if (visitNow().events[event]?.returns?.alone) ask(RETURNS_MS);

    return () => {
      if (answer.current != null) clearTimeout(answer.current);
    };
  }, [event, ask]);

  return useCallback(() => ask(ANSWERS_MS), [ask]);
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
  const tryAgain = useTriesAgain(event, () => setCounted(box.read()), language);

  return (
    <WriteShell
      key={times}
      begin={() => ({
        ...STARTS.new(),
        flow: box.flow,
        typing: typed == null || 'anywhere',
        conversations: false,
        sends: told.reader.messages,
      })}
      language={language}
      about={{
        told,
        counted,
        tryAgain,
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
