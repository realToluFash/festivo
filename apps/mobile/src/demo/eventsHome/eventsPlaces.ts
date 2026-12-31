import { type RefObject, useMemo } from 'react';

import type { Tell } from '../../components/TodayParts.tsx';
import { NEW_ID } from '../newEvent/newEventSample.ts';
import { newEventFrom } from '../newEvent/newEventStates.ts';
import type { Told } from '../overviewStages/overviewStagesSample.ts';
import { type FromList, openListed, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { type LeftAt, useLeftAt } from '../useLeftAt.ts';
import { type AsListed, seenOf } from './eventsHomeTold.ts';
import { type Replies, noPage, overviewWay, repliesWay, stepWay } from './eventsHomeWays.ts';
import type { Listed, Step } from './eventsHomeRules.ts';

/** Where everything pressed on Events leads. `from` is what was pressed, which has the focus again on the way back. */
export interface Goes extends Omit<LeftAt, 'go'> {
  event: (event: Listed, from: string) => void;
  replies: (event: Listed, replies: Replies, from: string) => void;
  step: (event: Listed, step: Step, from: string) => void;
  enquiries: (from: string) => void;
  create: (from: string) => void;
}

/** The event made over the page is in the visit already, as its own pages left it. */
function toldOf(event: Listed, list: FromList, at: AsListed): Told {
  const made = event.id === NEW_ID ? visitNow().events[NEW_ID] : undefined;

  return (made ?? openListed(list, seenOf(event, at))).told;
}

export function useEventsPlaces(
  phone: boolean,
  tell: Tell,
  list: FromList,
  at: RefObject<AsListed>,
): Goes {
  const { nodes, from, go } = useLeftAt(phone);

  return useMemo(() => {
    const goIn = (event: Listed, pressed: string, way: (told: Told) => string) => {
      const why = noPage(event, at.current.can);
      if (why == null) go(way(toldOf(event, list, at.current)), pressed);
      else tell(why);
    };
    const { state } = list;

    return {
      nodes,
      from,
      event: (event, pressed) => goIn(event, pressed, () => overviewWay(event, state)),
      replies: (event, replies, pressed) =>
        goIn(event, pressed, () => repliesWay(event, replies, state)),
      step: (event, step, pressed) => {
        if (step.kind === 'paused') tell(`The demo does not resume ${event.name} yet.`);
        else goIn(event, pressed, (told) => stepWay(event, step, told, state));
      },
      enquiries: (pressed) => go('/demo/enquiries', pressed),
      create: (pressed) => go(newEventFrom('events'), pressed),
    };
  }, [tell, nodes, from, go, list, at]);
}
