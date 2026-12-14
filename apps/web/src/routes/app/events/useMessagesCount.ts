import { type ConversationCounts, realtimeTopic } from '@soirely/api-client';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../../../api.ts';
import { useHubTopics } from './useHubTopics.ts';

/** The Messages count in the event's navigation (sc-3976), read again as replies and messages arrive; null without messages.read. */
export function useMessagesCount(eventId: string, sees: boolean): ConversationCounts | null {
  const [counts, setCounts] = useState<ConversationCounts | null>(null);
  const [ask, setAsk] = useState(0);
  const again = useCallback(() => setAsk((n) => n + 1), []);
  const topics = useMemo(
    () =>
      sees ? [realtimeTopic('EventReplies', eventId), realtimeTopic('EventMessages', eventId)] : [],
    [eventId, sees],
  );

  useEffect(() => {
    if (!sees) return;
    const read = new AbortController();

    api.conversationCounts(eventId, { signal: read.signal }).then(setCounts, () => undefined);

    return () => read.abort();
  }, [eventId, sees, ask]);

  useHubTopics(topics, () => api.guestMessagesSubscription(eventId), again, again);

  return sees ? counts : null;
}
