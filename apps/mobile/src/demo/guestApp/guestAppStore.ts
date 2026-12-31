import { useSyncExternalStore } from 'react';

import { type GuestState, START } from './guestAppModel.ts';

let held = START;
const heard = new Set<() => void>();

export const guestState = (): GuestState => held;

export function change(to: (state: GuestState) => GuestState): GuestState {
  held = to(held);
  heard.forEach((tell) => tell());

  return held;
}

function subscribe(tell: () => void): () => void {
  heard.add(tell);

  return () => heard.delete(tell);
}

export const useGuestState = (): GuestState => useSyncExternalStore(subscribe, guestState);
