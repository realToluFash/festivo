import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { MessagesState } from './messages.ts';
import { type Audience, type ToApi, type ToPick, countOf } from './messagesTo.ts';

/** sc-203614: New message while To's guests are counted, and what each answer leaves on screen. */
export const COUNT_STATES = [
  { key: 'countPending', name: 'Hasn’t replied, still being counted, then 25 guests' },
  { key: 'countPendingNobody', name: 'Hasn’t replied, still being counted, then nobody' },
  { key: 'countNobody', name: 'Hasn’t replied, counted: nobody' },
  { key: 'countSwitched', name: 'Now Coming, the count for Hasn’t replied still to come' },
  { key: 'countFailed', name: 'The count failed; picked again, it finds nobody' },
  { key: 'countTimedOut', name: 'The count times out after 10 seconds; picked again, nobody' },
] as const;

export const COUNT_GROUP = 'New message while its guests are counted (sc-203614)';
export const COUNTING_MS = 600;
export const COUNT_TIMES_OUT_MS = 10_000;

export type CountState = (typeof COUNT_STATES)[number]['key'];
/** What becomes of the first count asked for Hasn’t replied. */
export type CountPlan = 'held' | 'fails' | 'timesOut';

export function isCountState(state: string | null): state is CountState {
  return COUNT_STATES.some((one) => one.key === state);
}

export function countPlanOf(state: MessagesState | null): CountPlan | null {
  switch (state) {
    case 'countPending':
    case 'countPendingNobody':
    case 'countSwitched':
      return 'held';
    case 'countFailed':
      return 'fails';
    case 'countTimedOut':
      return 'timesOut';
    default:
      return null;
  }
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

/** To's guests, counted a moment after To changes, each answer kept only for the conditions it was asked for. */
export function useCounted(to: Audience | undefined, event: ToApi): Counted & CountHold {
  const { plan, world } = event;
  const groups = event.book.groups;
  const key = countKeyOf(to);
  const pick = to?.kind === 'who' ? (to.pick ?? 'who') : 'who';
  const live = to == null ? null : countOf(to, groups, world);
  const spent = useRef(false);
  const [held, setHeld] = useState(plan === 'held');
  const [got, setGot] = useState<Answered | null>(() =>
    key == null || !event.countedAtOpen() || (plan != null && key === PLANNED)
      ? null
      : { key, pick, count: live },
  );
  const answer = useEffectEvent((asked: string, failed: boolean) => {
    if (failed) spent.current = true;
    setGot({ key: asked, pick, count: failed ? null : live });
  });

  useEffect(() => {
    if (key == null) return;

    const planned = key === PLANNED && !spent.current ? plan : null;

    if (planned === 'held' && held) return;

    const failed = planned === 'fails' || planned === 'timesOut';
    const timer = window.setTimeout(
      () => answer(key, failed),
      planned === 'timesOut' ? COUNT_TIMES_OUT_MS : COUNTING_MS,
    );

    return () => window.clearTimeout(timer);
  }, [key, held, plan]);

  const answered = key != null && got?.key === key;
  const counting = key != null && !answered;
  const unknown = counting || (answered && got.count == null);
  const last = got?.pick === pick ? got.count : null;

  return {
    count: unknown ? null : live,
    unknown,
    counting,
    onChip: counting ? last : unknown ? null : live,
    held,
    letGo: () => setHeld(false),
  };
}
