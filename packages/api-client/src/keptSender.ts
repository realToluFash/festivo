export interface KeptSender {
  send: () => Promise<void>;
  use: (send: () => Promise<void>) => void;
}

/** `sendServiceTaps` already keeps each tap to once and in order; this adds the pass a moment arriving mid-send asks for, and the screen's updates after it. `use` sets the send, which is built after the read that asks for it (sc-106642). */
export function createKeptSender(): KeptSender {
  let current = (): Promise<void> => Promise.resolve();
  let running: Promise<void> | null = null;
  let again = false;

  const run = async () => {
    do {
      again = false;
      await current().catch(() => undefined);
    } while (again);
    running = null;
  };

  return {
    send: () => {
      if (running != null) {
        again = true;

        return running;
      }
      running = run();

      return running;
    },
    use: (send) => {
      current = send;
    },
  };
}

/** The screen's read, sending kept taps each time it answers: a read that succeeds is the server back (sc-106642). */
export function sentAfterRead<T>(
  read: (signal?: AbortSignal) => Promise<T>,
  sendKept: () => Promise<void>,
): (signal?: AbortSignal) => Promise<T> {
  return async (signal) => {
    const answered = await read(signal);
    void sendKept();

    return answered;
  };
}
