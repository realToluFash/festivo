import { useState } from 'react';

import { ORGANISATION } from './events.ts';
import { ROSTER_STOPPED_AT } from './rosterStopped.ts';
import {
  type Halt,
  type Surface,
  haltOf,
  noticeShows,
  pressConfirm,
  pressSend,
  refusalWords,
  stoppedWhen,
} from './sendingStopped.ts';

export const STOPPED_FOCUS = 'stopped';

const ZONE = 'Europe/London';

export interface SendingStopped {
  notice: { organisation: string; when: string } | null;
  /** How many times Send was refused: the refusal is keyed by it, so each press reads out again. */
  refusals: number;
  words: string;
  /** The composer's Send: true when it is refused and nothing goes on to the check. */
  press: () => boolean;
  /** The check's own Send: true when the server refuses it. */
  confirm: () => boolean;
}

export function useSendingStopped(state: string | null, surface: Surface): SendingStopped {
  const [halt, setHalt] = useState<Halt>(() => haltOf(state));
  const [refusals, setRefusals] = useState(0);

  function settle(after: { halt: Halt; then: 'refuse' | 'go' }): boolean {
    setHalt(after.halt);
    if (after.then === 'go') return false;
    setRefusals((was) => was + 1);
    return true;
  }

  return {
    notice: noticeShows(halt)
      ? { organisation: ORGANISATION, when: stoppedWhen(ROSTER_STOPPED_AT, ZONE) }
      : null,
    refusals,
    words: refusalWords(surface, ORGANISATION),
    press: () => settle(pressSend(halt)),
    confirm: () => settle(pressConfirm(halt)),
  };
}
