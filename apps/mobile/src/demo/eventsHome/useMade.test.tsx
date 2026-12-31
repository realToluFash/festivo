// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type Guest, stateOf } from '../guestList/guestListRules.ts';
import { SORTED } from '../guestList/guestListSample.ts';
import { NEW_ID, NOW } from '../newEvent/newEventSample.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import {
  type Switches,
  arrive,
  guestsIn,
  startVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { homeOf, repliesOf, totalsOf } from './eventsHomeRules.ts';
import type { ListEvent } from './eventsHomeSample.ts';
import { startOf } from './eventsHomeStates.ts';
import { overviewWay, repliesWay, stepWay } from './eventsHomeWays.ts';
import { useMade } from './useMade.ts';

const page = vi.hoisted(() => ({ shown: () => undefined as void }));

vi.mock('expo-router', () => ({
  useFocusEffect: (shown: () => void) => {
    page.shown = shown;
  },
}));

const alone = (state: ReturnType<typeof stateOf>): Guest => {
  const guest = SORTED.find((one) => stateOf(one) === state && one.companions.length === 0);
  if (guest == null) throw new Error(`nobody alone is ${state}`);

  return guest;
};
const THREE = [alone('coming'), alone('noReply'), alone('notComing')];
const SWITCHES: Switches = { guestsWrite: false, muted: [] };
const CAN = { ...startOf('upcomingTab').can, guests: true };

const making = (
  name: string,
  guests: readonly Guest[] = [],
  status: ListEvent['status'] = 'draft',
) => {
  const event = { ...TOLD.setup.event, id: NEW_ID, name, status };
  startVisit(
    { state: 'setup', told: { ...TOLD.setup, event, now: NOW }, bar: null, allOpen: false },
    guests,
    (visit) => ({ ...visit, switches: { [NEW_ID]: SWITCHES } }),
  );
};
let row: ListEvent | null;
function Page() {
  const made = useMade();
  useEffect(() => {
    row = made;
  });

  return null;
}
const comesBack = () => act(() => page.shown());
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  arrive('planning', null);
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('lists an event made over the page among the drafts, and opens it as it was left', () => {
  act(() => root.render(<Page />));
  comesBack();
  expect(row).toBeNull();

  making('Ada’s dinner');
  comesBack();
  const [draft] = homeOf([row!], new Date(NOW), 'en-GB').drafts;
  expect(draft?.name).toBe('Ada’s dinner');
  expect(overviewWay(draft!)).toBe('/demo/overview-stages?event=evt-new');
  expect(stepWay(draft!, { kind: 'draft', ended: false, acts: true })).toBe(overviewWay(draft!));
});

it('puts the event back for its pages after a look at another, its guests and switches with it', () => {
  act(() => root.render(<Page />));
  making('Ada’s dinner', THREE);
  comesBack();
  arrive('planning', null);
  expect(visitNow().events[NEW_ID]).toBeUndefined();

  comesBack();
  expect(row?.name).toBe('Ada’s dinner');
  expect(visitNow().events[NEW_ID]?.told.event.name).toBe('Ada’s dinner');
  expect(visitNow().events[NEW_ID]?.told.guests.invited).toBe(3);
  expect(guestsIn(visitNow(), NEW_ID)).toEqual(THREE);
  expect(visitNow().switches[NEW_ID]).toEqual(SWITCHES);
});

it('counts the guests of one made live, and opens them at the replies pressed', () => {
  act(() => root.render(<Page />));
  making('Ada’s dinner', THREE, 'live');
  comesBack();
  const home = homeOf([row!], new Date(NOW), 'en-GB');
  const [live] = home.upcoming;
  expect(repliesOf(live!, CAN)).toEqual({ kind: 'replies', coming: 1, waiting: 1 });
  expect(totalsOf(home, CAN)).toEqual({ invited: 3, coming: 1, waiting: 1, replied: 2 });
  expect(repliesWay(live!, 'coming')).toBe('/demo/guest-list?event=evt-new&filter=coming');
  expect(repliesWay(live!, 'waiting')).toBe('/demo/guest-list?event=evt-new&filter=noreply');
});

it('leaves out an event made before the page was opened', () => {
  making('Ada’s dinner');
  act(() => root.render(<Page />));
  comesBack();
  expect(row).toBeNull();
});
