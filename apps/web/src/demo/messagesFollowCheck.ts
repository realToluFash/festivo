import { useRef, useState } from 'react';

import { useLater } from '../useLater.ts';
import { type Closed, ALL_CLOSED, TWO_CLOSED } from './cannotText.ts';
import { COUNTING_MS, COUNT_TIMES_OUT_MS } from './messagesCount.ts';
import type { Ticks } from './messages.ts';
import type { Hour } from './messagesSms.ts';

export const FOLLOW_CHECK_GROUP = 'A follow-up’s send check while its channels change (sc-204301)';

export const FOLLOW_CHECK_STATES = [
  { key: 'followCheck', name: 'Email alone, checked. Tick SMS: 1 of 4' },
  {
    key: 'followCheckHeld',
    name: 'Tick SMS: every check is held back, to let through in any order',
  },
  { key: 'followCheckHeldFails', name: 'Tick SMS: the same, and the first check fails' },
  { key: 'followCheckZero', name: 'SMS alone, no destination available: 0 of 4' },
  { key: 'followCheckNoCredits', name: 'Tick SMS with no credits: Send without SMS waits too' },
  { key: 'followCheckFailed', name: 'Tick SMS: the check fails; Try again finds 1 of 4' },
  {
    key: 'followCheckFailedAgain',
    name: 'Tick SMS: the check fails; Try again fails too, then finds 1 of 4',
  },
  {
    key: 'followCheckTimedOut',
    name: 'Tick SMS: the check times out after 10 seconds; Try again finds 1 of 4',
  },
  {
    key: 'followCheckTimedOutAgain',
    name: 'Tick SMS: the check times out; Try again times out too, then finds 1 of 4',
  },
] as const;

export type FollowCheckState = (typeof FOLLOW_CHECK_STATES)[number]['key'];

/** What happens to the checks after the one the state opens on. */
export type FollowCheckPlan =
  { kind: 'held'; firstFails: boolean } | { kind: 'fails' | 'timesOut'; times: number };

export function isFollowCheckState(state: string | null): state is FollowCheckState {
  return FOLLOW_CHECK_STATES.some((one) => one.key === state);
}

const PLANS: Record<FollowCheckState, FollowCheckPlan | null> = {
  followCheck: null,
  followCheckHeld: { kind: 'held', firstFails: false },
  followCheckHeldFails: { kind: 'held', firstFails: true },
  followCheckZero: null,
  followCheckNoCredits: null,
  followCheckFailed: { kind: 'fails', times: 1 },
  followCheckFailedAgain: { kind: 'fails', times: 2 },
  followCheckTimedOut: { kind: 'timesOut', times: 1 },
  followCheckTimedOutAgain: { kind: 'timesOut', times: 2 },
};

export function followCheckPlanOf(state: string | null): FollowCheckPlan | null {
  return isFollowCheckState(state) ? PLANS[state] : null;
}

const EMAIL_ALONE: Ticks = { email: true, sms: false, whatsApp: false };
const SMS_ALONE: Ticks = { email: false, sms: true, whatsApp: false };

export function followCheckSeedOf(state: FollowCheckState): {
  ticks: Ticks;
  closed: Closed;
  hour: Hour | undefined;
  credits: boolean;
} {
  const zero = state === 'followCheckZero';

  return {
    ticks: zero ? SMS_ALONE : EMAIL_ALONE,
    closed: zero ? ALL_CLOSED : TWO_CLOSED,
    hour: zero ? undefined : 'early',
    credits: state !== 'followCheckNoCredits',
  };
}

/** Approved by l10n on sc-204301 (#204318), not in the catalogue yet; Checking… and Try again are the catalogue's own. */
const CHECK_FAILED: Record<string, string> = {
  en: 'We could not check who this message can reach.',
  es: 'No se ha podido comprobar a quién puede llegar este mensaje.',
  fr: 'Impossible de vérifier qui peut recevoir ce message.',
  pt: 'Não foi possível verificar a quem pode chegar esta mensagem.',
};

export function checkFailedLine(locale: string): string | undefined {
  return CHECK_FAILED[locale] ?? CHECK_FAILED.en;
}

/** An answer the demo keeps back. `came` says whether it counted once let through, or was too late to. */
export interface KeptCheck {
  id: number;
  ticks: Ticks;
  came: 'counted' | 'late' | null;
}

export interface FollowCheck {
  at: 'known' | 'checking' | 'failed';
  /** Which check this is, so each one is announced once. */
  id: number;
  kept: readonly KeptCheck[];
  ask: (ticks: Ticks) => void;
  letThrough: (id: number) => void;
}

/** A follow-up's delivery check, asked again for each change of channels: only the latest one's answer counts. */
export function useFollowCheck(plan: FollowCheckPlan | null): FollowCheck {
  const later = useLater();
  const asked = useRef(0);
  const lost = useRef(0);
  const [now, setNow] = useState<Pick<FollowCheck, 'at' | 'id'>>({ at: 'known', id: 0 });
  const [kept, setKept] = useState<readonly KeptCheck[]>([]);

  function ask(ticks: Ticks): void {
    const id = (asked.current += 1);
    const keep = () => setKept((was) => [...was, { id, ticks, came: null }]);

    setNow({ at: 'checking', id });
    if (plan?.kind === 'held') return keep();

    const loses = plan != null && lost.current < plan.times;
    const timesOut = loses && plan.kind === 'timesOut';

    later(timesOut ? COUNT_TIMES_OUT_MS : COUNTING_MS, () => {
      if (loses) lost.current += 1;
      if (timesOut) keep();
      setNow({ at: loses ? 'failed' : 'known', id });
    });
  }

  function letThrough(id: number): void {
    const counts = now.id === id && now.at === 'checking';
    const fails = plan?.kind === 'held' && plan.firstFails && id === 1;

    setKept((was) =>
      was.map((one) => (one.id === id ? { ...one, came: counts ? 'counted' : 'late' } : one)),
    );
    if (counts) setNow({ at: fails ? 'failed' : 'known', id });
  }

  return { ...now, kept, ask, letThrough };
}
