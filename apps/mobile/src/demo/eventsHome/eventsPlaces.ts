import { useMemo } from 'react';

import type { Tell } from '../../components/TodayParts.tsx';
import { newEventFrom } from '../newEvent/newEventStates.ts';
import { type LeftAt, useLeftAt } from '../useLeftAt.ts';
import { type Replies, overviewWay, repliesWay, stepWay } from './eventsHomeWays.ts';
import type { Listed, Step } from './eventsHomeRules.ts';

/** Where everything pressed on Events leads. `from` is what was pressed, which has the focus again on the way back. */
export interface Goes extends Omit<LeftAt, 'go'> {
  event: (event: Listed, from: string) => void;
  replies: (event: Listed, replies: Replies, from: string) => void;
  step: (event: Listed, step: Step, from: string) => void;
  enquiries: (from: string) => void;
  create: (from: string) => void;
}

export function useEventsPlaces(phone: boolean, tell: Tell): Goes {
  const { nodes, from, go } = useLeftAt(phone);

  return useMemo(() => {
    const goIn = ({ name }: Listed, href: string | null, pressed: string) =>
      href == null ? tell(`The demo has no page for ${name}.`) : go(href, pressed);

    return {
      nodes,
      from,
      event: (event, pressed) => goIn(event, overviewWay(event), pressed),
      replies: (event, replies, pressed) => goIn(event, repliesWay(event, replies), pressed),
      step: (event, step, pressed) => goIn(event, stepWay(event, step), pressed),
      enquiries: (pressed) => go('/demo/enquiries', pressed),
      create: (pressed) => go(newEventFrom('events'), pressed),
    };
  }, [tell, nodes, from, go]);
}
