import { realtimeTopic, type ConversationCounts } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.ts';
import { followReadingAgain } from '../../followTopic.ts';

export interface ConversationBadge {
  count: number;
  name: string;
  words: string;
}

export function conversationBadge(
  { waiting, notMatched }: ConversationCounts,
  t: TFunction,
): ConversationBadge | null {
  const count = waiting + notMatched;
  if (!count) return null;
  const parts = [
    ...(waiting ? [t('eventMessages.waitingCount', { count: waiting })] : []),
    ...(notMatched ? [t('eventMessages.notMatchedCount', { count: notMatched })] : []),
  ];
  return { count, words: parts.join(' · '), name: [t('eventNav.messages'), ...parts].join(', ') };
}

export function useConversationBadge(eventId: string | null): ConversationBadge | null {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<{ eventId: string; counts: ConversationCounts } | null>(
    null,
  );
  useEffect(() => {
    if (eventId == null) return;
    let active: AbortController | null = null;
    const read = () => {
      active?.abort();
      const request = new AbortController();
      active = request;
      api.conversationCounts(eventId, { signal: request.signal }).then(
        (counts) => {
          if (!request.signal.aborted) setLoaded({ eventId, counts });
        },
        () => undefined,
      );
    };
    read();
    const stop = followReadingAgain(
      [realtimeTopic('EventMessages', eventId), realtimeTopic('EventReplies', eventId)],
      () => api.guestMessagesSubscription(eventId),
      read,
      30_000,
    );
    return () => {
      stop();
      active?.abort();
    };
  }, [eventId]);
  return loaded && loaded.eventId === eventId ? conversationBadge(loaded.counts, t) : null;
}
