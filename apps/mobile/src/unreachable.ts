import { type Timers, globalTimers } from '@soirely/domain';

/** The link Try again on Cannot reach Soirely returns to: a request to join, or a password reset. */
export type HeldLink = { kind: 'join' | 'reset'; token: string };

/** The unreachable screen, remembering the link so Try again can return to it. */
export function unreachableFrom(link?: HeldLink) {
  return link == null
    ? ({ pathname: '/unreachable' } as const)
    : ({ pathname: '/unreachable', params: { link: link.token, to: link.kind } } as const);
}

/** Where Try again carries on to once Soirely answers: the link it came from, else launch. */
export function carryOn(link: string | undefined, to: string | undefined) {
  if (link == null || link === '') return '/' as const;

  return to === 'reset'
    ? ({ pathname: '/reset-password', params: { token: link } } as const)
    : ({ pathname: '/join/[token]', params: { token: link } } as const);
}

/** How long one try may last: Android's fetch has no limit of its own, and "Trying again…" ends within 10 s (sc-35415). */
export const TRY_MS = 5_000;

/** The pause between one unanswered try and the next, once the connection is back. */
export const AGAIN_MS = 1_000;

/** A network that has just come back can take a few seconds to carry anything, so its return gets several tries. */
export const TRIES_ON_RETURN = 4;

export interface Retry {
  tap(): void;
  deviceBack(): void;
  stop(): void;
}

/** `ask` resolves when Soirely answers and rejects when it does not. A try still out when the connection comes back is dropped for a fresh one. */
export function retry(
  ask: (signal: AbortSignal) => Promise<unknown>,
  on: { trying: (now: boolean) => void; answered: () => void },
  timers: Timers = globalTimers,
): Retry {
  let current: AbortController | null = null;
  let limit: unknown = null;
  let pause: unknown = null;
  let left = 0;
  let stopped = false;

  const clear = () => {
    if (limit != null) timers.clear(limit);
    if (pause != null) timers.clear(pause);
    limit = null;
    pause = null;
    current?.abort();
    current = null;
  };

  const unanswered = (attempt: AbortController) => {
    if (current !== attempt) return;
    clear();
    on.trying(false);
    if (left > 0) {
      left -= 1;
      pause = timers.set(start, AGAIN_MS);
    }
  };

  function start() {
    if (stopped) return;
    clear();
    const attempt = new AbortController();
    current = attempt;
    on.trying(true);
    limit = timers.set(() => unanswered(attempt), TRY_MS);

    ask(attempt.signal).then(
      () => {
        if (current !== attempt) return;
        if (limit != null) timers.clear(limit);
        limit = null;
        current = null;
        stopped = true;
        on.answered();
      },
      () => unanswered(attempt),
    );
  }

  return {
    tap() {
      if (current == null) start();
    },
    deviceBack() {
      left = TRIES_ON_RETURN - 1;
      start();
    },
    stop() {
      stopped = true;
      clear();
    },
  };
}
