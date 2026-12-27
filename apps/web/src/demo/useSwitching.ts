import { useState } from 'react';

import { focusWhenFree } from '../layers.ts';
import {
  type SupportSwitchState,
  type Visit,
  firstVisit,
  nextVisit,
  visitKey,
} from './supportSwitch.ts';

export interface Switching {
  visit: Visit;
  answer: (change: Partial<Visit>) => void;
}

export function useSwitching(state: SupportSwitchState | null, org: string | null): Switching {
  const at = visitKey(state, org);
  const [held, setVisit] = useState(() => firstVisit(state, org));
  const visit = held.at === at ? held : nextVisit(held, state, org);
  if (visit !== held) setVisit(visit);

  const answer = (change: Partial<Visit>) => {
    setVisit((now) => ({ ...now, ...change }));
    if (change.identity != null)
      focusWhenFree(() => document.querySelector<HTMLElement>('#content h1'));
  };

  return { visit, answer };
}
