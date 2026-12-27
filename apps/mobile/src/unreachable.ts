import { type Timers, answeredWithin, globalTimers } from '@soirely/domain';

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

/** A network that has just come back can take a few seconds to carry anything: tries start until this long after its return, so the screen goes on by itself within 10 s. */
export const RETURN_MS = 9_000;

export interface Retry {
  tap(): void;
  deviceBack(): void;
  stop(): void;
}

/** `ask` resolves when Soirely answers and rejects when it does not. A try still out when the connection comes back is left to end by itself, and a fresh one asks. */
export function retry(
  ask: (signal: AbortSignal) => Promise<unknown>,
  on: { trying: (now: boolean) => void; answered: () => void },
  timers: Timers = globalTimers,
): Retry {
  let attempt = 0;
  let out = false;
  let pause: unknown = null;
  let deadline: unknown = null;
  let returning = false;
  let stopped = false;

  const clearPause = () => {
    if (pause != null) timers.clear(pause);
    pause = null;
  };

  function start() {
    if (stopped) return;
    clearPause();
    attempt += 1;
    const mine = attempt;
    out = true;
    on.trying(true);

    answeredWithin(ask, () => new Error('unanswered'), TRY_MS, timers).then(
      () => {
        if (mine !== attempt || stopped) return;
        stop();
        on.answered();
      },
      () => {
        if (mine !== attempt || stopped) return;
        out = false;
        on.trying(false);
        if (!returning) return;
        pause = timers.set(() => {
          if (returning) start();
        }, AGAIN_MS);
      },
    );
  }

  function stop() {
    stopped = true;
    attempt += 1;
    clearPause();
    if (deadline != null) timers.clear(deadline);
    deadline = null;
  }

  return {
    tap() {
      if (!out) start();
    },
    deviceBack() {
      if (deadline != null) timers.clear(deadline);
      returning = true;
      deadline = timers.set(() => {
        returning = false;
        deadline = null;
      }, RETURN_MS);
      start();
    },
    stop,
  };
}
