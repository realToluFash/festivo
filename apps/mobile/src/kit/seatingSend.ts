import type { Seating } from '@soirely/api-client';

export interface SendingScreen {
  offline: () => boolean;
  adopt: (seating: Seating) => void;
  reread: () => void;
}

/** The one door every change to the seating plan goes through (sc-5034): shut while the plan shown is the one last read offline, and one change at a time. A change that answers is adopted; a refused one reads the plan again. Says whether the change went out. */
export function seatingSend() {
  let sending = false;

  const send = <Moved extends { seating: Seating }>(
    screen: SendingScreen,
    write: () => Promise<Moved>,
    done: (moved: Moved) => void,
    failed: (error: unknown) => void,
  ): boolean => {
    if (sending || screen.offline()) return false;
    sending = true;
    write()
      .then(
        (moved) => {
          screen.adopt(moved.seating);
          done(moved);
        },
        (error: unknown) => {
          failed(error);
          screen.reread();
        },
      )
      .finally(() => {
        sending = false;
      });

    return true;
  };

  return { send, busy: () => sending };
}
