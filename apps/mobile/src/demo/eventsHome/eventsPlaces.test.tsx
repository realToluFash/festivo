// @vitest-environment jsdom
import { act, useEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { type Listed, homeOf } from './eventsHomeRules.ts';
import { type StateName, startOf } from './eventsHomeStates.ts';
import type { AsListed } from './eventsHomeTold.ts';
import { type Goes, useEventsPlaces } from './eventsPlaces.ts';

const page = vi.hoisted(() => ({ went: [] as string[], said: [] as string[] }));

vi.mock('../useLeftAt.ts', () => ({
  useLeftAt: () => ({
    nodes: new Map(),
    from: () => () => undefined,
    go: (href: string) => page.went.push(href),
  }),
}));

const tell = (words: string) => page.said.push(words);
let goes: Goes;
let root: Root;

function Page({ state }: { state: StateName }) {
  const { at, reads, can } = startOf(state);
  const asListed = useRef<AsListed>({ now: new Date(at), reads, can });
  const places = useEventsPlaces(true, tell, { state }, asListed);
  useEffect(() => {
    goes = places;
  });

  return null;
}

const drawn = (state: StateName, id: string): Listed => {
  act(() => root.render(<Page state={state} />));
  const { events, at } = startOf(state);
  const found = homeOf(events, new Date(at), 'en-GB').upcoming.find((one) => one.id === id);
  if (found == null) throw new Error(`${id} is not upcoming`);

  return found;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(page, { went: [], said: [] });
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('opens the dinner under way as the list has it at that minute (EL-04)', () => {
  const dinner = drawn('twoOn', 'evt-halden-dinner-1');
  goes.event(dinner, 'row');

  expect(page.went).toEqual(['/demo/overview-stages?event=evt-halden-dinner-1&list=twoOn']);
  expect(visitNow().events[dinner.id]?.told).toMatchObject({
    ...{ arrived: 38, now: '2026-11-05T19:10:00.000Z', event: { name: dinner.name } },
  });
});

it('opens the wedding’s 21 who have not replied, and not another day’s (EL-02)', () => {
  goes.replies(drawn('upcomingTab', 'evt-wed-4'), 'waiting', 'row');

  expect(visitNow().events['evt-wed-4']?.told.guests.noReply).toBe(21);
});

it('opens a paused event still paused, from its row and from Review pause (EL-03)', () => {
  const ireti = drawn('pausedLead', 'evt-ireti-2');
  const itsPage = '/demo/overview-stages?event=evt-ireti-2&list=pausedLead';
  goes.event(ireti, 'row');
  goes.step(ireti, { kind: 'paused', acts: true }, 'row');

  expect(page.went).toEqual([itsPage, itsPage]);
  expect(page.said).toEqual([]);
  expect(visitNow().events['evt-ireti-2']?.told.event.status).toBe('paused');
});
