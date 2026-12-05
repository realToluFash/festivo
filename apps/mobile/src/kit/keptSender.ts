import { type Connection } from '@soirely/domain';
import type { AppStateStatus } from 'react-native';

import type { TopicFollower } from '../followTopic.ts';
import { cameToForeground } from '../updateRequired.ts';

export interface AppStateLike {
  currentState: string | null | undefined;
  addEventListener(
    type: 'change',
    listener: (next: AppStateStatus) => void,
  ): {
    remove: () => void;
  };
}

/** Sends kept taps when the app comes to the front and when the device's network returns (sc-4028's rule, as the web does on `online`). */
export function sendKeptOnReturn(
  sendKept: () => Promise<void>,
  appState: AppStateLike,
  connection: Pick<Connection, 'subscribe'>,
): () => void {
  let last = appState.currentState;
  const front = appState.addEventListener('change', (next) => {
    if (cameToForeground(last, next)) void sendKept();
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
