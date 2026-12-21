import { SAMPLE_RETRY_AFTER, askLiftsAt, limitEndsAt, stillLimited } from '../askLimited.ts';
import { ASK_MS, type Ask, askAnswered } from './CheckWaits.ts';

/** An ask's whole state, which a screen can keep so a remount starts where it left off (sc-190829). */
export interface KeptAsk {
  ask: Ask;
  /** When the demo's server stops refusing, for an ask opened past the hourly limit (sc-171229). */
  limit: number | null;
  liftsAt: number | null;
  pressedAt: number | null;
}

/** Where a screen keeps one ask: what it last was, and where to put the next. */
export interface AskKeeper {
  was: KeptAsk | undefined;
  keep: (ask: KeptAsk) => void;
}

/** An ask as it opens: past the limit it opens refused, with the minute the sample's Retry-After names. */
export function openAsk(start: Ask, opened: number): KeptAsk {
  return start === 'limited'
    ? {
        ask: 'failed',
        limit: limitEndsAt(opened),
        liftsAt: askLiftsAt(SAMPLE_RETRY_AFTER, opened),
        pressedAt: null,
      }
    : { ask: start, limit: null, liftsAt: null, pressedAt: null };
}

/** How long a press still waits for its answer at `now`, or null when nothing is waiting. */
export function answerIn(kept: KeptAsk, now: number): number | null {
  if (kept.ask !== 'asking' || kept.pressedAt == null) return null;

  return Math.max(0, ASK_MS - (now - kept.pressedAt));
}

/** What the demo's server answers a press at `at`. */
export function answerAsk(kept: KeptAsk, at: number): KeptAsk {
  const retryAfter = kept.limit == null ? null : stillLimited(kept.limit, at);

  return {
    ...kept,
    ask: askAnswered(kept.ask, retryAfter == null),
    liftsAt: retryAfter == null ? null : askLiftsAt(retryAfter, at),
  };
}
