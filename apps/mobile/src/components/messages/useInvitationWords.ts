import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { api } from '../../api.ts';
import { answerWithin } from '../../kit/answerWithin.ts';
import { type InvitationWords, invitationCardOf } from '../../kit/invitationCard.ts';

const INVITATION_PREVIEW_WAIT_MS = 10_000;
const PLAIN: InvitationWords = { kind: 'plain' };

// Fetch once per opening. If still waiting after 10 s or when the Offline banner appears,
// keep Invitation alone until the conversation reopens (sc-174700).
export function useInvitationWords(
  eventId: string,
  guestId: string | null,
  offline: boolean,
): InvitationWords {
  const [openedOffline] = useState(offline);
  const [words, setWords] = useState<InvitationWords>(() =>
    openedOffline ? PLAIN : { kind: 'loading' },
  );
  const pending = useRef<AbortController | null>(null);
  const isOffline = useEffectEvent(() => offline);

  useEffect(() => {
    if (guestId == null || openedOffline) return;

    const request = new AbortController();
    pending.current = request;

    void answerWithin(
      INVITATION_PREVIEW_WAIT_MS,
      (signal) => api.guestMessagePreview(eventId, guestId, 'invitation', { signal }),
      { signal: request.signal },
    ).then(
      (preview) => {
        if (request.signal.aborted) return;
        pending.current = null;
        setWords(isOffline() ? PLAIN : invitationCardOf(preview));
      },
      () => {
        if (request.signal.aborted) return;
        pending.current = null;
        setWords(PLAIN);
      },
    );

    return () => {
      pending.current = null;
      request.abort();
    };
  }, [eventId, guestId, openedOffline]);

  useEffect(() => {
    if (!offline || pending.current == null) return;

    pending.current.abort();
    pending.current = null;
    setWords(PLAIN);
  }, [offline]);

  return guestId == null || (offline && words.kind === 'loading') ? PLAIN : words;
}
