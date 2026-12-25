import { realtimeTopic } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../../api.ts';
import { followReadingAgain } from '../../followTopic.ts';
import type { ConversationCountsRead } from '../../kit/eventNeeds.ts';

const PENDING: ConversationCountsRead = { counts: null, failed: false };

export function useConversationCounts({
  eventId,
  readerId,
  manages,
  overview,
  refresh,
}: {
  eventId: string | null;
  readerId: string | null;
  manages: boolean;
  overview: boolean;
  refresh: number;
}) {
  const scope = JSON.stringify([eventId, readerId, manages]);
  const [result, setResult] = useState({ scope, read: PENDING });
  if (result.scope !== scope) setResult({ scope, read: PENDING });

  const active = useRef<AbortController | null>(null);
  const read = useCallback(() => {
    if (eventId == null || readerId == null) return;
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    void api.conversationCounts(eventId, { signal: request.signal }).then(
      (counts) => {
        if (!request.signal.aborted) setResult({ scope, read: { counts, failed: false } });
      },
      () => {
        if (!request.signal.aborted) {
          setResult((current) =>
            current.scope === scope
              ? { scope, read: { counts: current.read.counts, failed: true } }
              : current,
          );
        }
      },
    );
  }, [eventId, readerId, scope]);

  useEffect(() => {
    if (eventId == null || readerId == null) return;
    const stop = followReadingAgain(
      [realtimeTopic('EventMessages', eventId), realtimeTopic('EventReplies', eventId)],
      () => api.guestMessagesSubscription(eventId),
      read,
      30_000,
    );
    return () => {
      stop();
      active.current?.abort();
    };
  }, [eventId, readerId, read]);

  useEffect(() => {
    read();
  }, [overview, read, refresh]);

  return { result: result.scope === scope ? result.read : PENDING, retry: read };
}
