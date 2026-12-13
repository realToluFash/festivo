import type { Problem } from '@soirely/api-client';

interface Ended {
  ended: boolean;
  why?: Problem;
}

/** The signed-out redirect, held back while launch asks who is signed in, so a held sign-up can win (sc-927). */
export function signedOutHold(redirect: (why?: Problem) => void) {
  let held: Ended | null = null;
  let launched = false;
  // A request sent before launch can spend the refused session first, while nothing can be redirected yet (sc-151702).
  let beforeLaunch: Ended | null = null;

  return {
    /** `why` is the API's reason when it gave one, such as an organisation's inactivity limit (sc-69). */
    onSignedOut(why?: Problem): void {
      if (held != null) {
        held.ended = true;
        if (why != null) held.why = why;
        return;
      }

      beforeLaunch = launched ? null : why == null ? { ended: true } : { ended: true, why };
      redirect(why);
    },

    /** The first navigator is up, so a later end redirects itself; launches that never ask, from a tapped notification or a link, close the window here. */
    ready(): void {
      launched = true;
    },

    /** A new session: an end before it was never this one's. */
    onSignedIn(): void {
      beforeLaunch = null;
    },

    async during<T>(work: () => Promise<T>): Promise<({ value: T } | { error: unknown }) & Ended> {
      const hold: Ended = beforeLaunch ?? { ended: false };
      launched = true;
      beforeLaunch = null;
      held = hold;

      try {
        return { value: await work(), ...hold };
      } catch (error) {
        return { error, ...hold };
      } finally {
        if (held === hold) held = null;
      }
    },
  };
}
