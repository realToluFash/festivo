import { useState } from 'react';

import { MW, filled } from './messages.ts';
import type { FailedState } from './messagesFailedStates.ts';

export type FailWhat = 'answer' | 'done' | 'waiting' | 'choose' | 'change';
export type FailWhy = 'offline' | 'refused' | 'role' | 'unconfirmed';

/** The boards' English for a sort that did not save; an answer that did not go says what a message does (MW.fail*). */
export const FW = {
  notMarkedDone: 'Not marked done. It is still in Needs you.',
  notMarkedWaiting: 'Not marked as waiting. It is still in Done.',
  notMatched: 'Not saved. {{address}} is still not matched to a guest.',
  notChanged: 'Not changed. This conversation is still {{name}}’s.',
  whyOffline: 'Check your connection and try again.',
  whyRefused: 'Try again in a moment.',
  whyRole: 'Your role does not include the permission this needs.',
  savedUnconfirmed:
    'Soirely could not confirm this was saved. Try again. Doing it twice changes nothing.',
  twoSentences: '{{what}} {{why}}',
} as const;

const CASES: Record<FailedState, { what: FailWhat; why: FailWhy }> = {
  answerOffline: { what: 'answer', why: 'offline' },
  answerRefused: { what: 'answer', why: 'refused' },
  answerRole: { what: 'answer', why: 'role' },
  answerUnconfirmed: { what: 'answer', why: 'unconfirmed' },
  markDoneFailed: { what: 'done', why: 'offline' },
  markWaitingFailed: { what: 'waiting', why: 'refused' },
  chooseGuestFailed: { what: 'choose', why: 'role' },
  changeGuestFailed: { what: 'change', why: 'unconfirmed' },
};

export function failOf(state: string | null): { what: FailWhat; why: FailWhy } | null {
  return state != null && state in CASES ? CASES[state as FailedState] : null;
}

const ANSWER_LINE: Record<FailWhy, string> = {
  offline: MW.failOffline,
  refused: MW.failRefused,
  role: MW.failRole,
  unconfirmed: MW.failUnconfirmed,
};

const WHY: Record<Exclude<FailWhy, 'unconfirmed'>, string> = {
  offline: FW.whyOffline,
  refused: FW.whyRefused,
  role: FW.whyRole,
};

/** What the alert says: an answer in a message's words, a sort as what is still true, then why. An outcome nobody knows claims neither. */
export function failLine(
  what: FailWhat,
  why: FailWhy,
  { name = '', address = '' }: { name?: string; address?: string } = {},
): string {
  if (what === 'answer') return ANSWER_LINE[why];
  if (why === 'unconfirmed') return FW.savedUnconfirmed;

  const still = {
    done: FW.notMarkedDone,
    waiting: FW.notMarkedWaiting,
    choose: filled(FW.notMatched, { address }),
    change: filled(FW.notChanged, { name }),
  }[what];

  return filled(FW.twoSentences, { what: still, why: WHY[why] });
}

/** The first press of the state's action fails, and every press after a permission refusal; the next one goes. */
export function useFailOnce(state: string | null, what: FailWhat) {
  const kase = failOf(state);
  const armed = kase?.what === what;
  const [left, setLeft] = useState(armed ? (kase.why === 'role' ? Infinity : 1) : 0);
  const [failed, setFailed] = useState<FailWhy | null>(null);

  function fails(): boolean {
    if (left > 0 && kase != null) {
      setLeft(left - 1);
      setFailed(kase.why);
      return true;
    }
    setFailed(null);
    return false;
  }

  return { failed, fails, clear: () => setFailed(null) };
}
