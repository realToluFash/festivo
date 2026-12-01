import { type Connection } from '@soirely/domain';

import type { TopicFollower } from '../followTopic.ts';

export interface KeptSender {
  send: () => Promise<void>;
  use: (send: () => Promise<void>) => void;
}

/** One send at a time: a moment that arrives during a send asks for one more after it, so each kept tap goes once and in order. `use` sets the send, which is built after the read that asks for it (sc-106642). */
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

export interface AppStateLike {
  addEventListener(type: 'change', listener: (next: string) => void): { remove: () => void };
}

/** Sends kept taps when the app comes to the front and when the device's network returns (sc-4028's rule, as the web does on `online`). */
export function sendKeptOnReturn(
  sendKept: () => Promise<void>,
  appState: AppStateLike,
  connection: Pick<Connection, 'subscribe'>,
): () => void {
  let last = 'active';
  const front = appState.addEventListener('change', (next) => {
    if (next === 'active' && last !== 'active') void sendKept();
    last = next;
  });
  const network = connection.subscribe((change) => {
    if (change === 'deviceBack') void sendKept();
  });

  return () => {
    front.remove();
    network();
  };
}

/** The service topic's follower, sending kept taps at each message, heartbeat or data, and at each line that opens after a gap (sc-106642). */
export function sendingKeptOnTopic(
  follower: TopicFollower,
  sendKept: () => Promise<void>,
): TopicFollower {
  return {
    ...follower,
    onData: (data) => {
      void sendKept();
      follower.onData(data);
    },
    onGap: () => {
      void sendKept();
      follower.onGap();
    },
  };
}
