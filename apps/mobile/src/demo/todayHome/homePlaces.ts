import { router } from 'expo-router';
import { type RefObject, useMemo } from 'react';

import { eventHref } from '../events/EventsModel.ts';
import { withFrom } from '../events/opener.ts';
import { newEventFrom } from '../newEvent/newEventStates.ts';
import { overviewNow } from '../overviewStages/overviewWay.ts';
import { type LeftAt, useLeftAt } from '../useLeftAt.ts';
import type { Need } from './todayHomeRules.ts';
import type { HomeEvent } from './todayHomeSample.ts';

/** What the sidebar holds, which the page's scroll does not move. */
export const BESIDE = 'side.';

/** Where everything pressed on Today leads. `from` is what was pressed, which has the focus again on the way back. */
export interface Opens extends Omit<LeftAt, 'go'> {
  event: (event: HomeEvent, from: string) => void;
  need: (need: Need) => void;
  run: (event: HomeEvent, from: string) => void;
  events: () => void;
  calendar: () => void;
  create: (from: string) => void;
}

/** `clock` is the page's own hour, which says the stage an event is opened at. */
export function useHomePlaces(phone: boolean, clock: RefObject<Date>): Opens {
  const { nodes, from, go } = useLeftAt(phone);

  return useMemo(() => {
    const older = (href: string, pressed: string) => go(withFrom(href, 'today'), pressed);
    const event = (opened: HomeEvent, pressed: string) => {
      const approved = overviewNow(opened, clock.current);
      if (approved == null) older(eventHref(opened.id), pressed);
      else go(approved, pressed);
    };

    return {
      nodes,
      from,
      event,
      need: (need) => event(need.event, `need.${need.key}`),
      run: ({ id }, pressed) => older(eventHref(id, { area: 'schedule' }), pressed),
      events: () => router.replace('/demo/events'),
      calendar: () => router.replace('/demo/calendar'),
      create: (pressed) => go(newEventFrom('today'), pressed),
    };
  }, [nodes, from, go, clock]);
}
