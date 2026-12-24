import { useRef, useState } from 'react';

import { useLater } from '../useLater.ts';
import { type Closed, ALL_CLOSED, TWO_CLOSED } from './cannotText.ts';
import { COUNTING_MS, COUNT_TIMES_OUT_MS } from './messagesCount.ts';
import type { Ticks } from './messages.ts';
import type { Hour } from './messagesSms.ts';

export type SendCheckPlan =
  { kind: 'held'; firstFails: boolean } | { kind: 'fails' | 'timesOut'; times: number };

const OPENINGS = {
  '': { name: 'Email alone, checked. Tick SMS: 1 of 4', plan: null },
  Held: {
    name: 'Tick SMS: every check is held back, to let through in any order',
    plan: { kind: 'held', firstFails: false },
  },
  HeldFails: {
    name: 'Tick SMS: the same, and the first check fails',
    plan: { kind: 'held', firstFails: true },
  },
  Zero: { name: 'SMS alone, no destination available: 0 of 4', plan: null },
  NoCredits: { name: 'Tick SMS with no credits: Send without SMS waits too', plan: null },
  Failed: {
    name: 'Tick SMS: the check fails; Try again finds 1 of 4',
    plan: { kind: 'fails', times: 1 },
  },
  FailedAgain: {
    name: 'Tick SMS: the check fails; Try again fails too, then finds 1 of 4',
    plan: { kind: 'fails', times: 2 },
  },
  TimedOut: {
    name: 'Tick SMS: the check times out after 10 seconds; Try again finds 1 of 4',
    plan: { kind: 'timesOut', times: 1 },
  },
  TimedOutAgain: {
    name: 'Tick SMS: the check times out; Try again times out too, then finds 1 of 4',
    plan: { kind: 'timesOut', times: 2 },
  },
} as const satisfies Record<string, { name: string; plan: SendCheckPlan | null }>;

type Opening = keyof typeof OPENINGS;

const EVERY = Object.keys(OPENINGS) as Opening[];

function statesOf<P extends string, O extends Opening>(prefix: P, openings: readonly O[]) {
  return openings.map((opening) => ({
    key: `${prefix}${opening}` as const,
    name: OPENINGS[opening].name as string,
  }));
}

export const FOLLOW_CHECK_STATES = statesOf('followCheck', EVERY);
export const MESSAGE_CHECK_STATES = statesOf('messageRecheck', EVERY);
/** An invitation by email and SMS has no "Send without SMS", so it has no state for one. */
export const INVITE_CHECK_STATES = statesOf(
  'inviteRecheck',
  EVERY.filter((opening) => opening !== 'NoCredits'),
).map((one) =>
  one.key === 'inviteRecheckZero'
    ? { ...one, name: 'SMS alone, no destination available: refused' }
    : one,
);

/** The 101 of All guests, 87 of them already invited and every one reachable by email. */
export const INVITE_ALL_CHECK_STATES = [
  { key: 'inviteRecheckAll', name: 'All guests, 87 already invited: 14, or 101 with Send again' },
  { key: 'inviteRecheckAllHeld', name: 'All guests, tick SMS: every check is held back' },
  { key: 'inviteRecheckAllFailed', name: 'All guests, tick SMS: the check fails' },
  { key: 'inviteRecheckAllTimedOut', name: 'All guests, tick SMS: the check times out' },
] as const;

export type FollowCheckState = (typeof FOLLOW_CHECK_STATES)[number]['key'];
export type MessageCheckState = (typeof MESSAGE_CHECK_STATES)[number]['key'];
export type InviteCheckState =
  (typeof INVITE_CHECK_STATES)[number]['key'] | (typeof INVITE_ALL_CHECK_STATES)[number]['key'];

export const SEND_CHECK_GROUPS = [
  {
    name: 'A follow-up’s send check while its channels change (sc-204301)',
    states: FOLLOW_CHECK_STATES,
  },
  {
    name: 'A new message’s send check while its channels change (sc-204340)',
    states: MESSAGE_CHECK_STATES,
  },
  {
    name: 'An invitation’s send check while its channels change (sc-204340)',
    states: [...INVITE_CHECK_STATES, ...INVITE_ALL_CHECK_STATES],
  },
] as const;

const FLOWS = [
  ['followUp', FOLLOW_CHECK_STATES, 'followCheck'],
  ['message', MESSAGE_CHECK_STATES, 'messageRecheck'],
  ['invite', INVITE_CHECK_STATES, 'inviteRecheck'],
  ['inviteAll', INVITE_ALL_CHECK_STATES, 'inviteRecheckAll'],
] as const;

const EMAIL_ALONE: Ticks = { email: true, sms: false, whatsApp: false };
const SMS_ALONE: Ticks = { email: false, sms: true, whatsApp: false };

export interface SendCheckSeed {
  flow: (typeof FLOWS)[number][0];
  plan: SendCheckPlan | null;
  ticks: Ticks;
  closed: Closed | undefined;
  hour: Hour | undefined;
  credits: boolean;
}

export function sendCheckSeedOf(state: string | null): SendCheckSeed | null {
  for (const [flow, states, prefix] of FLOWS) {
    const key = states.find((one) => one.key === state)?.key;
    if (key == null) continue;

    const opening = key.slice(prefix.length) as Opening;
    const zero = opening === 'Zero';
    const all = flow === 'inviteAll';

    return {
      flow,
      plan: OPENINGS[opening].plan,
      ticks: zero ? SMS_ALONE : EMAIL_ALONE,
      closed: all ? undefined : zero ? ALL_CLOSED : TWO_CLOSED,
      hour: all || zero ? undefined : 'early',
      credits: opening !== 'NoCredits',
    };
  }

  return null;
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

export interface SendCheck {
  at: 'known' | 'checking' | 'failed';
  /** Which check this is, so each one is announced once. */
  id: number;
  /** To changed since the last answer, which was for other guests. */
  others: boolean;
  kept: readonly KeptCheck[];
  ask: (ticks: Ticks, others?: boolean) => void;
  letThrough: (id: number) => void;
  /** Send pressed in the composer: a new check, so nothing asked before it counts. */
  open: () => void;
}

const FIRST = { at: 'known', id: 0, others: false } as const;

/** The delivery check before a send, asked again for each change of channels or of To: only the latest one's answer counts. */
export function useSendCheck(plan: SendCheckPlan | null): SendCheck {
  const later = useLater();
  const asked = useRef(0);
  const lost = useRef(0);
  const [now, setNow] = useState<Pick<SendCheck, 'at' | 'id' | 'others'>>(FIRST);
  const [kept, setKept] = useState<readonly KeptCheck[]>([]);

  function answer(id: number, fails: boolean): void {
    setNow((was) => (fails ? { ...was, at: 'failed', id } : { at: 'known', id, others: false }));
  }

  function ask(ticks: Ticks, others = false): void {
    const id = (asked.current += 1);
    const keep = () => setKept((was) => [...was, { id, ticks, came: null }]);

    setNow((was) => ({ at: 'checking', id, others: others || was.others }));
    if (plan?.kind === 'held') return keep();

    const loses = plan != null && lost.current < plan.times;
    const timesOut = loses && plan.kind === 'timesOut';

    later(timesOut ? COUNT_TIMES_OUT_MS : COUNTING_MS, () => {
      if (asked.current !== id) return;
      if (loses) lost.current += 1;
      if (timesOut) keep();
      answer(id, loses);
    });
  }

  function letThrough(id: number): void {
    const counts = now.id === id && now.at === 'checking';
    const fails = plan?.kind === 'held' && plan.firstFails && id === 1;

    setKept((was) =>
      was.map((one) => (one.id === id ? { ...one, came: counts ? 'counted' : 'late' } : one)),
    );
    if (counts) answer(id, fails);
  }

  function open(): void {
    asked.current = 0;
    lost.current = 0;
    setNow(FIRST);
    setKept([]);
  }

  return { ...now, kept, ask, letThrough, open };
}
