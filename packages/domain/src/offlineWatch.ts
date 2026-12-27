import { ApiUnreachableError } from '@soirely/api-client';

import { type Connection, NO_ANSWER_MS, answeredWithin } from './connection.ts';

/** A load that never reached Soirely: the connection fell silent while it was out, or it had no answer for 20 s. */
export class NotReached extends Error {
  constructor(readonly reason: unknown = null) {
    super('Soirely was not reached');
    this.name = 'NotReached';
  }
}

/** Whether a failed load keeps what the screen already shows: only when Soirely never answered it. */
export function keepsWhatLoaded(error: unknown): boolean {
  return error instanceof NotReached;
}

/** Whether a load never reached Soirely, watched or not: the watch's own verdict, the fetch's failure, or the client's wrap of one. A 5xx on the load itself arrives as an `ApiError`; the wrap with no cause is the token refresh's 5xx (`client.ts`, `refresh`), an answer too. */
export function neverReached(error: unknown): boolean {
  return (
    keepsWhatLoaded(error) ||
    error instanceof TypeError ||
    (error instanceof ApiUnreachableError && error.cause != null)
  );
}

/** What a read beside the screen's watched load shows, the event's dates beside the event (sc-98386): what loaded stays through a read that never reached Soirely only while the band is up to say the screen is from before; once the screen's own load answers and the band clears, the read's failure, as before. */
export function shownBeside<L>(load: L, kept: boolean, underBand: boolean, failed: L): L {
  return kept && !underBand ? failed : load;
}

export interface OfflineState {
  /** When Soirely last answered a load of this screen: the band's "since". */
  at: Date | null;
  stale: boolean;
  out: number;
  /** Counts the presses of Try again that came back unanswered, each one announced again. */
  unanswered: number;
}

export interface OfflineWatch {
  /** Every load of the screen goes through here, or the band never learns that Soirely answered again. */
  watch<T>(load: Promise<T>): Promise<T>;
  /** A read the screen starts beside its watched load, the list's hosts beside Events' list: changes nothing on the band, but one a press starts, or its answer within a second, is the press's while it is out, for 20 s at most like a watched load, so its answer reloads no other screen (sc-145433). */
  beside<T>(read: Promise<T>): Promise<T>;
  retry(): void;
  /** The screen shows what an earlier load kept, because this one never reached Soirely (sc-65646): stale as of that load, until one answers. */
  keep(at: Date): void;
  /** Something new happened, so a screen under the band loads once; a load out is joined, and one that ends unanswered is not followed by another (sc-27673), unless Soirely answered another load meanwhile (sc-145433). */
  askAgain(): void;
  /** The screen's own reason to load, band or no band: coming back to it, or to the foreground. A load out is joined. */
  freshen(): void;
  /** The screen as it stands this render: whether it shows a load, how it loads again, and where focus goes after a press. */
  setScreen(screen: Screen): void;
  state(): OfflineState;
  subscribe(listener: () => void): () => void;
  start(): () => void;
}

export interface Screen {
  loaded: boolean;
  reload: () => void;
  pressAnswered: () => void;
}

/** The watches started on each connection, so the answer to one screen's Try again does not reload another screen on the same page (sc-27096). */
const watching = new WeakMap<Connection, Set<{ pressing(): boolean }>>();

/** How long after a press is answered a read beside is still the press's: the screen's areas load again from that answer, the guest numbers from the event (sc-146314). */
export const PRESS_ANSWER_FOLLOWS_MS = 1_000;

export function createOfflineWatch({
  connection,
  now = () => new Date(),
}: {
  connection: Connection;
  now?: () => Date;
}): OfflineWatch {
  let state: OfflineState = { at: null, stale: false, out: 0, unanswered: 0 };
  let screen: Screen = { loaded: false, reload: () => {}, pressAnswered: () => {} };
  let pressed = false;
  let pressAnswer: ReturnType<typeof setTimeout> | null = null;
  let followed = false;
  let started = 0;
  const outLoads = new Set<{ lost: boolean; answeredBeside: boolean }>();
  const pressReads = new Set<{ lost: boolean }>();
  const listeners = new Set<() => void>();
  const pressing = () =>
    (pressed && [...outLoads].some((load) => !load.lost)) ||
    [...pressReads].some((read) => !read.lost);
  const self = { pressing };

  const set = (change: Partial<OfflineState>) => {
    state = { ...state, ...change };
    for (const listener of [...listeners]) listener();
  };

  const freshen = () => {
    if (state.out === 0) screen.reload();
  };

  const askAgain = () => {
    if (state.stale) freshen();
  };

  // Soirely answered another load while this one was out, so the silence was this load's alone: one more, and none after it until this screen is answered, pressed or the device is back (sc-145433). The mark is the watch's, not a load's: one reload may start several loads, now or after a render.
  const follow = () => {
    if (followed || started === 0 || !state.stale || state.out > 0) return;
    followed = true;
    screen.reload();
  };

  return {
    watch<T>(load: Promise<T>): Promise<T> {
      const heard = { lost: false, answeredBeside: false };
      outLoads.add(heard);
      set({ out: state.out + 1 });
      const asked = screen.loaded
        ? answeredWithin(load, () => new NotReached(), NO_ANSWER_MS)
        : load;

      return asked.then(
        (value) => {
          outLoads.delete(heard);
          followed = false;
          set({ out: state.out - 1, at: now(), stale: false });

          if (pressed) {
            pressed = false;
            if (pressAnswer != null) clearTimeout(pressAnswer);
            pressAnswer = setTimeout(() => {
              pressAnswer = null;
            }, PRESS_ANSWER_FOLLOWS_MS);
            screen.pressAnswered();
          }

          return value;
        },
        (error: unknown) => {
          outLoads.delete(heard);
          const reached = !(heard.lost || error instanceof NotReached);
          const pressAnsweredNot = pressed && !reached;
          pressed = false;
          if (reached) followed = false;
          set({
            out: state.out - 1,
            ...(reached ? { stale: false } : {}),
            ...(pressAnsweredNot ? { unanswered: state.unanswered + 1 } : {}),
          });

          // After the screen has heard this load's failure, so the follow-up's load is not overwritten by it.
          if (!reached && heard.answeredBeside) setTimeout(follow, 0);

          throw reached || error instanceof NotReached ? error : new NotReached(error);
        },
      );
    },
    beside<T>(read: Promise<T>): Promise<T> {
      if (!pressed && pressAnswer == null) return read;

      const heard = { lost: false };
      pressReads.add(heard);
      const settled = () => {
        clearTimeout(givenUp);
        pressReads.delete(heard);
      };
      const givenUp = setTimeout(settled, NO_ANSWER_MS);
      read.then(settled, settled);

      return read;
    },
    retry() {
      pressed = true;
      followed = false;
      // A press while a load is out joins it: no second load, and its 20 s keep counting from the first.
      freshen();
    },
    keep(at) {
      if (state.at == null) set({ at, stale: true });
    },
    askAgain,
    freshen,
    setScreen(now) {
      screen = now;
    },
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    start() {
      const others = watching.get(connection) ?? new Set();
      watching.set(connection, others.add(self));
      started += 1;
      const stop = connection.subscribe((change) => {
        if (change === 'answered') {
          if ([...others].some((other) => other !== self && other.pressing())) return;
          for (const load of outLoads) load.answeredBeside = true;
        }
        if (change === 'deviceBack') followed = false;
        if (change !== 'lost') {
          askAgain();
          return;
        }

        for (const load of outLoads) load.lost = true;
        for (const read of pressReads) read.lost = true;
        if (screen.loaded) set({ stale: true });
      });

      return () => {
        started -= 1;
        stop();
        others.delete(self);
      };
    },
  };
}
