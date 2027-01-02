import { useState } from 'react';

import { openListed, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { homeOf } from './eventsHomeRules.ts';
import { isStateName, startOf } from './eventsHomeStates.ts';
import { seenOf } from './eventsHomeTold.ts';
import { noPage } from './eventsHomeWays.ts';

/** An event's id alone cannot say which day it is seen on. A link that names the list it is on opens it as that list does. Where the visit is that list's and has it already it is left as it was, unless the link has an `n` of its own, which starts it again. */
export function useFromList(id: string | null, state: string | undefined, n?: string): void {
  const link = [id, state, n].join(' ');
  const [opened, setOpened] = useState<string | null>(null);
  if (opened === link) return;

  setOpened(link);
  openFromList(id, state, n);
}

function openFromList(id: string | null, state: string | undefined, n: string | undefined): void {
  const { list, events } = visitNow();
  if (id == null || !isStateName(state)) return;
  if (n == null && list?.state === state && events[id] != null) return;
  const { at, events: listed, reads, can, resumeFails } = startOf(state);
  const now = new Date(at);
  const { upcoming, drafts, past } = homeOf(listed, now, 'en-GB');
  const event = [...upcoming, ...drafts, ...past].find((one) => one.id === id);
  if (event != null && noPage(event, can) == null)
    openListed({ state }, seenOf(event, { now, reads, can, resumeFails }));
}
