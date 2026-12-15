import { useContext, useState } from 'react';

import { ORGANISATION } from './events.ts';
import { type Change, type Inbox, changed, keepInbox, keptInbox } from './messages.ts';
import { InboxContext } from './messagesContext.ts';
import { ROSTER_STOPPED_AT } from './rosterStopped.ts';
import {
  type AfterPress,
  type Surface,
  NOT_STOPPED,
  noticeShows,
  pressConfirm,
  pressSend,
  refusalWords,
  stoppedWhen,
} from './sendingStopped.ts';

export const STOPPED_FOCUS = 'stopped';

/** Who it reached's Resend and its check share one place, so a refusal in the check shows at Resend. */
export const RESEND_AT = 'resend';

const ZONE = 'Europe/London';

export interface SendingStopped {
  notice: { organisation: string; when: string } | null;
  /** How many times Send was refused here: the refusal is keyed by it, so each press reads out again. */
  refusals: number;
  words: string;
  /** The composer's Send: true when it is refused and nothing goes on to the check. */
  press: () => boolean;
  /** A press the server answers (the check's Send, Later's Schedule, an answer's Send): true when it refuses. */
  confirm: () => boolean;
  /** Forget the refusal kept for this place, so whatever opens there next starts without it. */
  clear: () => void;
}

/** Messages' own inbox, or the kept one on a page outside it (the event page, Guests), which carries the stop there. */
function useStopSource(): { inbox: Inbox; act: (change: Change) => void } {
  const api = useContext(InboxContext);
  const [kept, setKept] = useState(keptInbox);

  if (api != null) return api;

  return {
    inbox: kept,
    act: (change) => {
      const next = changed(keptInbox(), change);

      keepInbox(next);
      setKept(next);
    },
  };
}

/** `at` names the place Send was pressed, so a refusal shows where it was pressed and nowhere else. */
export function useSendingStopped(surface: Surface, at: string): SendingStopped {
  const { inbox, act } = useStopSource();
  const halt = inbox.halt ?? NOT_STOPPED;

  function settle(after: AfterPress): boolean {
    const refused = after.then === 'refuse';

    if (refused || after.halt !== halt)
      act({ kind: 'halted', halt: after.halt, refusedAt: refused ? at : null });

    return refused;
  }

  return {
    notice: noticeShows(halt)
      ? { organisation: ORGANISATION, when: stoppedWhen(ROSTER_STOPPED_AT, ZONE) }
      : null,
    refusals: inbox.refused?.at === at ? inbox.refused.count : 0,
    words: refusalWords(surface, ORGANISATION),
    press: () => settle(pressSend(halt)),
    confirm: () => settle(pressConfirm(halt)),
    clear: () => act({ kind: 'unrefused', at }),
  };
}
