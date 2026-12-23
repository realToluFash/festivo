import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { MessagesState } from './messages.ts';
import { type Audience, type ToApi, type ToPick, countOf } from './messagesTo.ts';

/** sc-203614: New message while To's guests are counted, and what each answer leaves on screen. */
export const COUNT_STATES = [
  { key: 'countPending', name: 'Hasn’t replied, still being counted, then 25 guests' },
  { key: 'countPendingNobody', name: 'Hasn’t replied, still being counted, then nobody' },
  { key: 'countNobody', name: 'Hasn’t replied, counted: nobody' },
  { key: 'countSwitched', name: 'Now Coming, the count for Hasn’t replied still to come' },
  { key: 'countFailed', name: 'The count failed; Try again finds 25 guests' },
  { key: 'countFailedNobody', name: 'The count failed; Try again finds nobody' },
  { key: 'countFailedAgain', name: 'The count failed; Try again fails too, then finds 25 guests' },
  { key: 'countTimedOut', name: 'The count times out after 10 seconds; Try again finds 25 guests' },
  {
    key: 'countTimedOutAgain',
    name: 'The count times out; Try again times out too, then finds 25 guests',
  },
] as const;

export const COUNT_GROUP = 'New message while its guests are counted (sc-203614)';
export const COUNTING_MS = 600;
export const COUNT_TIMES_OUT_MS = 10_000;

export type CountState = (typeof COUNT_STATES)[number]['key'];
/** What becomes of the first counts asked for Hasn’t replied: one held back, or so many lost. */
export type CountPlan = { kind: 'held' } | { kind: 'fails' | 'timesOut'; times: number };

const PLANS: Record<CountState, CountPlan | null> = {
  countPending: { kind: 'held' },
  countPendingNobody: { kind: 'held' },
  countNobody: null,
  countSwitched: { kind: 'held' },
  countFailed: { kind: 'fails', times: 1 },
  countFailedNobody: { kind: 'fails', times: 1 },
  countFailedAgain: { kind: 'fails', times: 2 },
  countTimedOut: { kind: 'timesOut', times: 1 },
  countTimedOutAgain: { kind: 'timesOut', times: 2 },
};

/** l10n's line for a lost count (#203791), here until sc-203792 puts it in the product's catalogue. */
const COUNT_FAILED: Record<string, string> = {
  en: 'We could not count the guests for this audience.',
  es: 'No se ha podido contar a los invitados de este público.',
  fr: 'Impossible de compter les invités de cette audience.',
  pt: 'Não foi possível contar os convidados deste público.',
};

export function countFailedLine(locale: string): string | undefined {
  return COUNT_FAILED[locale] ?? COUNT_FAILED.en;
}

export function isCountState(state: string | null): state is CountState {
  return COUNT_STATES.some((one) => one.key === state);
}

export function countPlanOf(state: MessagesState | null): CountPlan | null {
  return isCountState(state) ? PLANS[state] : null;
}

/** The conditions a count is asked for; null where To needs none: everyone, chosen guests, one guest or no condition. */
export function countKeyOf(to: Audience | undefined): string | null {
  if (to?.kind !== 'who' || to.pick === 'chosen' || to.conditions.length === 0) return null;

  return to.conditions.join('|');
}

/** Hasn’t replied, the audience every plan here is about. */
export const PLANNED = 'notReplied';

export interface Counted {
  /** How many To reaches; null while that is not known, and with no condition added. */
  count: number | null;
  /** Asked and not yet answered, or the answer never came. */
  unknown: boolean;
  counting: boolean;
  /** The count for To as it stands failed or timed out. */
  failed: boolean;
  /** The number To's chip may show: the last one only while the same pick is counted again. */
  onChip: number | null;
}

interface Answered {
  key: string;
  pick: ToPick;
  count: number | null;
}

export interface CountHold {
  held: boolean;
  letGo: () => void;
}

export interface CountAsk {
  /** Counts the same conditions again after a lost count. */
  again: () => void;
  /** Takes the number the check before sending came back with. */
  learn: (to: Audience) => void;
}

/** To's guests, counted a moment after To changes, each answer kept only for the conditions it was asked for. */
export function useCounted(to: Audience | undefined, event: ToApi): Counted & CountHold & CountAsk {
  const { plan, world } = event;
  const groups = event.book.groups;
  const key = countKeyOf(to);
  const pick = to?.kind === 'who' ? (to.pick ?? 'who') : 'who';
  const live = to == null ? null : countOf(to, groups, world);
  const lost = useRef(0);
  const [asks, setAsks] = useState(0);
  const [held, setHeld] = useState(plan?.kind === 'held');
  const [got, setGot] = useState<Answered | null>(() =>
    key == null || !event.countedAtOpen() || (plan != null && key === PLANNED)
      ? null
      : { key, pick, count: live },
  );
  const [askedFor, setAskedFor] = useState(key);

  if (askedFor !== key) {
    setAskedFor(key);
    if (got?.count == null) setGot(null);
  }

  const answer = useEffectEvent((asked: string, failed: boolean) => {
    if (failed) lost.current += 1;
    if (failed && got?.key === asked && got.count != null) return;
    setGot({ key: asked, pick, count: failed ? null : live });
  });

  useEffect(() => {
    if (key == null) return;

    const planned = key === PLANNED ? plan : null;

    if (planned?.kind === 'held' && held) return;

    const failed = planned != null && planned.kind !== 'held' && lost.current < planned.times;
    const timer = window.setTimeout(
      () => answer(key, failed),
      failed && planned.kind === 'timesOut' ? COUNT_TIMES_OUT_MS : COUNTING_MS,
    );

    return () => window.clearTimeout(timer);
  }, [key, held, plan, asks]);

  const answered = key != null && got?.key === key;
  const counting = key != null && !answered;
  const failed = answered && got.count == null;
  const unknown = counting || failed;
  const last = got?.pick === pick ? got.count : null;

  return {
    count: unknown ? null : live,
    unknown,
    counting,
    failed,
    onChip: counting ? last : unknown ? null : live,
    held,
    letGo: () => setHeld(false),
    again: () => {
      setGot(null);
      setAsks((count) => count + 1);
    },
    learn: (asked) => {
      const of = countKeyOf(asked);

      if (of == null || asked.kind !== 'who') return;
      setGot({ key: of, pick: asked.pick ?? 'who', count: countOf(asked, groups, world) });
    },
  };
}
