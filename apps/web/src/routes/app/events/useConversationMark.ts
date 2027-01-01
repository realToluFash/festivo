import { useState } from 'react';

import { api } from '../../../api.ts';
import { actionFailureOf, type ConversationActionFailure } from './messagesConversations.ts';

export function useConversationMark(eventId: string, onMarked: (done: boolean) => void) {
  const [marking, setMarking] = useState(false);
  const [failed, setFailed] = useState<{
    done: boolean;
    failure: ConversationActionFailure;
  } | null>(null);

  async function mark(key: string, done: boolean): Promise<void> {
    if (marking) return;
    setFailed(null);
    if (!navigator.onLine) {
      setFailed({ done, failure: 'offline' });
      return;
    }

    setMarking(true);
    try {
      await api.markConversationDone(eventId, key, done);
    } catch (error) {
      setFailed({ done, failure: actionFailureOf(error) });
      return;
    } finally {
      setMarking(false);
    }
    onMarked(done);
  }

  return { mark, marking, failed };
}
