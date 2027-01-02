// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { stateOf } from '../guestList/guestListRules.ts';
import { TOLD, VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import {
  arrive,
  eventOf,
  guestsIn,
  keepVisit,
  relisted,
  seatsIn,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import type { Step } from './seatingPad.ts';
import type { PadStart } from './seatingPadStates.ts';
import type { Act, Floor } from './seatingRoomFlow.ts';
import { table } from './seatingRoomSample.ts';
import { SpeechProvider, useSpeech } from './SeatingRoomSpeech.tsx';
import { SeatingOfEvent } from './SeatingOfEvent.tsx';
import { useToArea } from './seatingInEvent.ts';
import { ANSWERS_MS, useSeatingDesk } from './useSeatingDesk.ts';
import { useSeatingPad } from './useSeatingPad.ts';

const drawn = vi.hoisted(() => ({
  focus: [] as (() => void)[],
  went: [] as (string | number)[],
  told: [] as string[],
  routes: [] as { name: string; params?: object }[],
  looking: undefined as unknown,
  notice: null as { id: string; area: string } | null,
}));

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');

  return {
    router: {
      push: (href: string) => drawn.went.push(href),
      dismissTo: (href: string) => drawn.went.push(href.replace(/&n=\d+$/u, '')),
      dismiss: (pages: number) => drawn.went.push(pages),
    },
    useFocusEffect: (heard: () => void) =>
      useEffect(() => {
        drawn.focus = [heard];
        heard();
      }, [heard]),
    useNavigation: () => ({ getState: () => ({ routes: drawn.routes }) }),
  };
});
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ looking, children }: { looking?: unknown; children: ReactNode }) => {
    drawn.looking = looking;

    return children;
  },
}));
vi.mock('../events/EventFrame.tsx', () => ({ useFrameWord: () => (key: string) => key }));
vi.mock('../overviewStages/AreaOfEvent.tsx', () => ({
  AreaOfEvent: (named: { id: string; area: string }) => {
    drawn.notice = named;

    return null;
  },
}));

const ID = eventOf('planning');
const page = {
  floor: null as Floor | null,
  act: (_: Act) => undefined as void,
  toArea: (_: 'overview' | 'guests' | 'menu') => undefined as void,
  pad: null as PadStart | null,
  step: (_: Step) => undefined as void,
};

function Phone() {
  const { floor, act: press } = useSeatingDesk('no-plan', 'en');
  Object.assign(page, { floor, act: press, toArea: useToArea((what) => drawn.told.push(what)) });

  return null;
}

function IPad() {
  const { start, act: step } = useSeatingPad(undefined, useSpeech());
  Object.assign(page, { pad: start, step });

  return null;
}

let root: Root;

const open = (id = ID, children: ReactNode = <Phone />) =>
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <SeatingOfEvent id={id}>{children}</SeatingOfEvent>
      </SpeechProvider>,
    ),
  );
const press = (...acts: Act[]) => acts.forEach((one) => act(() => page.act(one)));
const answers = () => act(() => vi.advanceTimersByTime(ANSWERS_MS));
const unseated = () => visitNow().events[ID]?.told.unseated;
const waiting = () => {
  const guest = guestsIn(visitNow(), ID)?.find(
    (one) => stateOf(one) === 'coming' && seatsIn(visitNow(), ID)?.has(one.id) === false,
  );
  if (guest == null) throw new Error('everybody has a seat');

  return guest;
};
const seat = (guestId: string) =>
  press({ act: 'pick', guestId }, { act: 'seatHere', placeId: table(8) });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { focus: [], went: [], told: [], routes: [], looking: null, notice: null });
  Object.assign(page, { floor: null, pad: null });
  arrive('planning', null);
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('gives the event each save once it is answered, and not before', () => {
  const { id } = waiting();
  open();
  seat(id);
  expect([page.floor?.sending != null, unseated()]).toEqual([true, 40]);

  answers();
  expect(unseated()).toBe(39);
  expect(seatsIn(visitNow(), ID)?.get(id)).toMatchObject({ table: 'Table 8', seat: 1 });

  press({ act: 'undo' });
  answers();
  expect(unseated()).toBe(40);
});

it('gives the event nothing where the save did not reach the server', () => {
  open();
  seat(waiting().id);
  press({ act: 'online', online: false });
  answers();
  expect(page.floor?.failed).not.toBeNull();
  expect(unseated()).toBe(40);
  expect(visitNow().plans[ID]).toBeUndefined();
});

it('finishes a save that is on its way when the page is left', () => {
  open();
  seat(waiting().id);
  act(() => root.render(null));
  expect(unseated()).toBe(39);
});

it('opens again with a guest list changed on another page, and stays as it is otherwise', () => {
  open();
  seat(waiting().id);
  answers();
  const gone = waiting();
  press({ act: 'tray', open: true });
  act(() => drawn.focus.forEach((heard) => heard()));
  expect(page.floor).toMatchObject({ tray: true, said: { kind: 'seated' } });

  const guests = guestsIn(visitNow(), ID) ?? [];
  keepVisit(
    relisted(
      visitNow(),
      ID,
      guests.filter((one) => one.id !== gone.id),
    ),
  );
  act(() => drawn.focus.forEach((heard) => heard()));
  expect(page.floor?.plan?.guests.some((one) => one.id === gone.id)).toBe(false);
  expect(page.floor?.tray).toBe(false);
});

it('goes to the event’s own Overview, Guests and other areas (sc-190507)', () => {
  drawn.routes = [
    { name: 'overview-stages', params: { state: 'planning' } },
    { name: 'seating-room', params: { event: ID } },
  ];
  open();
  page.toArea('overview');
  page.toArea('guests');
  page.toArea('menu');
  expect(drawn.went).toEqual([
    1,
    `/demo/guest-list?event=${ID}`,
    `/demo/event-area?event=${ID}&area=menu`,
  ]);
  expect(drawn.told).toEqual([]);
});

it('opens on the room alone on an iPad, with the same guests', () => {
  open(ID, <IPad />);
  const floor = page.pad?.pad.floor;

  expect([floor?.tray, page.pad?.pad.view, floor?.picked]).toEqual([false, 'room', null]);
  expect(floor?.plan?.guests.filter(({ seat: at }) => at != null)).toHaveLength(56);
});

it('keeps a wheelchair space for the visit, for a phone too', () => {
  open(ID, <IPad />);
  act(() => page.step({ pad: 'space', chair: { kind: 'table', id: table(8), seat: 2 } }));
  answers();
  act(() => root.render(null));
  open();

  expect(page.floor?.plan?.tables.find(({ id }) => id === table(8))?.wheelchairSpaces).toEqual([2]);
});

it('opens the wedding’s plan from its own link alone, in the viewer’s shell for a viewer', () => {
  arrive('small', null);
  open();
  expect(drawn.notice).toBeNull();
  expect(drawn.looking).toBeUndefined();
  expect(visitNow().events[ID]?.told).toBe(TOLD.planning);

  act(() => root.render(null));
  arrive('canView', null);
  open();
  expect(drawn.looking).toBe(VIEWER_LOOKING);
  expect(page.floor?.may.manageSeating).toBe(false);
});

it.each(['day', 'dayLarge', 'finished'] as const)(
  'explains Seating for an event at %s',
  (state) => {
    arrive(state, null);
    const event = eventOf(state);
    open(event);
    expect([drawn.notice, page.floor]).toEqual([
      { id: event, area: 'seating', language: 'en' },
      null,
    ]);
  },
);
