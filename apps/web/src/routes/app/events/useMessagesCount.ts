import { type ConversationCounts, realtimeTopic } from '@soirely/api-client';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../../../api.ts';
import { gate } from './messagesGate.ts';
import { useHubTopics } from './useHubTopics.ts';

/** The Messages count in the event's navigation (sc-3976), read again as replies and messages arrive; null without messages.read. */
export function useMessagesCount(eventId: string, sees: boolean): ConversationCounts | null {
  const [counted, setCounted] = useState<{ eventId: string; counts: ConversationCounts } | null>(
    null,
  );
  const [ask, setAsk] = useState(0);
  const again = useCallback(() => setAsk((n) => n + 1), []);
  const topics = useMemo(
    () =>
      sees ? [realtimeTopic('EventReplies', eventId), realtimeTopic('EventMessages', eventId)] : [],
    [eventId, sees],
  );

  useEffect(() => {
    if (!sees) return;
    let current = true;

    gate(
      (signal) => api.conversationCounts(eventId, { signal }),
      () => !current,
    ).then(
      (counts) => current && setCounted({ eventId, counts }),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, sees, ask]);

  useHubTopics(topics, () => api.guestMessagesSubscription(eventId), again, again);

  return sees && counted?.eventId === eventId ? counted.counts : null;
}
