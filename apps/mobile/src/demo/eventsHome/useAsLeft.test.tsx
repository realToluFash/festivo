// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type Guest, stateOf } from '../guestList/guestListRules.ts';
import { SORTED } from '../guestList/guestListSample.ts';
import { NEW_ID, NOW } from '../newEvent/newEventSample.ts';
import { TOLD, type Told, wentLive } from '../overviewStages/overviewStagesSample.ts';
import {
  type Switches,
  arrive,
  backOnline,
  guestsIn,
  keepVisit,
  kept,
  openListed,
  startVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import type { Read } from './eventsHomeReads.ts';
import { homeOf, repliesOf, totalsOf } from './eventsHomeRules.ts';
import type { ListEvent } from './eventsHomeSample.ts';
import { startOf } from './eventsHomeStates.ts';
import { overviewWay, repliesWay, stepWay } from './eventsHomeWays.ts';
import { seenOf } from './eventsHomeTold.ts';
import { type AsLeft, useAsLeft } from './useAsLeft.ts';

const page = vi.hoisted(() => ({
  shown: (): void | (() => void) => undefined,
  leave: (): void => undefined,
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (shown: () => void | (() => void)) => {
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
const { events: LISTED, at, reads, can } = startOf('upcomingTab');
const NOTHING: readonly ListEvent[] = [];
let left: AsLeft;
let row: ListEvent | null;
function Page({ events = NOTHING }: { events?: readonly ListEvent[] }) {
  const now = useAsLeft(events, 'upcomingTab');
  useEffect(() => {
    left = now;
    row = now.events.find(({ id }) => id === NEW_ID) ?? null;
  });

  return null;
}
const listed = (id: string) => {
  const found = left.events.find((one) => one.id === id);
  if (found == null) throw new Error(`${id} is not on the list`);

  return found;
};
/** Presses a row, and changes its event on its own pages. */
const opens = (id: string, change: (told: Told) => Told = (told) => told) => {
  page.leave();
  const [event] = homeOf([listed(id)], new Date(at), 'en-GB').upcoming;
  const [draft] = homeOf([listed(id)], new Date(at), 'en-GB').drafts;
  const { told } = openListed(
    left.list,
    seenOf((event ?? draft)!, { now: new Date(at), reads, can }),
  );
  keepVisit(kept(visitNow(), id, { told: change(told) }));
};
const comesBack = () =>
  act(() => {
    page.leave();
    page.leave = page.shown() ?? (() => undefined);
  });
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  arrive('planning', null);
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  page.leave();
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
  expect(overviewWay(draft!, 'upcomingTab')).toBe('/demo/overview-stages?event=evt-new');
  expect(
    stepWay(draft!, { kind: 'draft', ended: false, acts: true }, TOLD.setup, 'upcomingTab'),
  ).toBe(overviewWay(draft!, 'upcomingTab'));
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
  expect(repliesWay(live!, 'coming', 'upcomingTab')).toBe(
    '/demo/guest-list?event=evt-new&filter=coming',
  );
  expect(repliesWay(live!, 'waiting', 'upcomingTab')).toBe(
    '/demo/guest-list?event=evt-new&filter=noreply',
  );
});

it('leaves out an event made before the page was opened', () => {
  making('Ada’s dinner');
  act(() => root.render(<Page />));
  comesBack();
  expect(row).toBeNull();
});

it('lists one a link made just now, once, where Events opens after it (DR-190508-04)', () => {
  making('Ada’s dinner');
  keepVisit({ ...visitNow(), justMade: true });
  act(() => root.render(<Page />));
  comesBack();
  expect(row?.name).toBe('Ada’s dinner');
  expect(visitNow().justMade).toBeUndefined();

  act(() => root.render(<Page key="another" />));
  comesBack();
  expect(row).toBeNull();
});

it('leaves every event as it was where nothing was done on it', () => {
  act(() => root.render(<Page events={LISTED} />));
  LISTED.filter(({ id }) => !id.startsWith('evt-past-')).forEach(({ id }) => opens(id));
  comesBack();

  expect(left.events).toEqual(LISTED);
});

it('has what was changed on an event’s own pages, and opens it again as they left it', () => {
  act(() => root.render(<Page events={LISTED} />));
  opens('evt-wed-4', (told) => ({
    ...told,
    event: { ...told.event, name: 'Adaeze & Tunde’s white wedding' },
    replyBy: '2026-10-28',
  }));
  comesBack();
  const wedding = listed('evt-wed-4');
  expect(wedding.name).toBe('Adaeze & Tunde’s white wedding');
  expect(wedding.due.find(({ kind }) => kind === 'repliesClose')?.at).toMatch(/^2026-10-28/u);

  opens('evt-party-2');
  opens('evt-wed-4');
  expect(visitNow().events['evt-wed-4']?.told.replyBy).toBe('2026-10-28');
});

it('has a draft among the upcoming once it is made live', () => {
  act(() => root.render(<Page events={LISTED} />));
  opens('evt-draft-4', wentLive);
  comesBack();
  const { upcoming, drafts } = homeOf(left.events, new Date(at), 'en-GB');

  expect(upcoming.map(({ id }) => id)).toContain('evt-draft-4');
  expect(drafts).toEqual([]);
});

it('keeps what was done on an event as another is made over the page, or looked at elsewhere', () => {
  act(() => root.render(<Page events={LISTED} />));
  opens('evt-wed-4', (told) => ({ ...told, event: { ...told.event, name: 'The wedding' } }));
  comesBack();
  making('Ada’s dinner');
  comesBack();
  expect([listed('evt-wed-4').name, row?.name]).toEqual(['The wedding', 'Ada’s dinner']);

  arrive('day', null);
  comesBack();
  expect(visitNow().events['evt-wed-4']?.told.event.name).toBe('The wedding');
  expect(Object.keys(visitNow().events)).toEqual(['evt-wed-4', NEW_ID]);
});

it('says when an event it opened offline has been read again', () => {
  act(() => root.render(<Page events={LISTED} />));
  const [event] = homeOf([listed('evt-wed-4')], new Date(at), 'en-GB').upcoming;
  const offline = { ...reads, list: { kind: 'kept', at: Date.parse(at) - 540_000 } as const };
  const { told } = openListed(
    left.list,
    seenOf(event!, { now: new Date(at), reads: offline, can }),
  );
  comesBack();
  expect([told.offlineAsOf, left.read]).toEqual(['09:32', []]);

  keepVisit(backOnline(visitNow(), 'evt-wed-4'));
  comesBack();
  expect(left.read).toEqual(['evt-wed-4']);
});

it('says so at once of an event opened with a connection, where the list’s own read of it is old (EL-05)', () => {
  act(() => root.render(<Page events={LISTED} />));
  const now = new Date('2026-11-05T19:14:00Z');
  const [event] = homeOf([listed('evt-wed-4')], now, 'en-GB').upcoming;
  const open = (people: Read) => {
    openListed(
      left.list,
      seenOf(event!, { now, reads: { ...reads, people: { 'evt-wed-4': people } }, can }),
    );
    comesBack();
  };
  open({ kind: 'fresh' });
  expect(left.read).toEqual([]);
  open({ kind: 'kept', at: now.getTime() - 240_000 });

  expect(left.read).toEqual(['evt-wed-4']);
});

it('shows what lands on an event while the list is in front (sc-204075)', () => {
  act(() => root.render(<Page events={LISTED} />));
  comesBack();
  opens('evt-wed-4');
  comesBack();
  const { told } = visitNow().events['evt-wed-4']!;
  const event = { ...told.event, name: 'Landed late' };
  act(() => keepVisit(kept(visitNow(), 'evt-wed-4', { told: { ...told, event } })));

  expect(listed('evt-wed-4').name).toBe('Landed late');
});
