import type { GuestMessageRow } from '@soirely/api-client';
import { type CountdownNow, countdownEdges, countdownNow } from '@soirely/domain';
import { type ReactNode, type Ref, useEffect, useState } from 'react';
import { Platform, type ViewInstance } from 'react-native';

import { rowHeard } from '../../kit/countdownHeard.ts';
import { useServerNowAt } from '../../kit/serverNow.ts';
import { screenReaderHolds } from '../screenReaderFocus.ts';
import { screenReaderNow } from '../screenReaderNow.ts';

const HOLD_MS = 250;

/** A list row keeps its countdown's clock to itself: kept by the screen, each second draws every message of the open conversation again (sc-134137). */
export function CountedRow({
  message,
  beside = false,
  children,
}: {
  message: Pick<GuestMessageRow, 'id' | 'sendsAt' | 'countdownShownAt' | 'state'>;
  /** Its conversation is open beside the list, and says the countdown itself. */
  beside?: boolean;
  children: (
    counting: CountdownNow | null,
    heard: number | null,
    ref: Ref<ViewInstance>,
  ) => ReactNode;
}) {
  const counts = message.state === 'countdown';
  useServerNowAt(counts ? countdownEdges([message]) : []);
  const counting = counts ? countdownNow(message) : null;
  const shown = counting == null || counting.sending ? null : counting.count;
  const [view, setView] = useState<ViewInstance | null>(null);
  const [said, setSaid] = useState(shown);
  // TalkBack reads a focused view again whenever its label changes (sc-172032); VoiceOver does not.
  const talkBack = Platform.OS === 'android' && screenReaderNow() === true;

  useEffect(() => {
    if (!talkBack || shown == null) return;
    let gone = false;
    // Asked between seconds too, so a swipe off and back within one second hears the second on screen.
    const ask = () =>
      void screenReaderHolds(view).then((held) => {
        if (!gone) setSaid((was) => rowHeard(was, shown, held, beside));
      });
    ask();
    const timer = setInterval(ask, HOLD_MS);

    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [talkBack, shown, beside, view]);

  return children(counting, shown == null || !talkBack ? shown : (said ?? shown), setView);
}
