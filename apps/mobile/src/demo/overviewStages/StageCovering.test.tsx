// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { longListAt } from '../guestList/longList.ts';
import type { CoverProps } from './StageCoverPanel.tsx';
import { useCovering, useVisitEvent } from './StageCovering.tsx';
import type { Told } from './overviewStagesSample.ts';
import {
  arrive,
  eventOf,
  guestsIn,
  keepVisit,
  kept,
  startVisit,
  visitNow,
} from './overviewStagesVisit.ts';

const page = vi.hoisted(() => ({
  toFront: (): unknown => undefined,
  cover: null as CoverProps | null,
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (run: () => unknown) =>
    useEffect(() => {
      page.toFront = run;
      run();
    }, [run]),
}));
vi.mock('../../components/ReadOut.tsx', () => ({ useAnnounce: () => () => undefined }));
vi.mock('./StageCoverPanel.tsx', () => ({ StageCoverPanel: () => null }));
vi.mock('./StageCoverWindow.tsx', () => ({
  StageCoverWindow: (props: CoverProps) => {
    page.cover = props;

    return null;
  },
}));

const WEDDING = eventOf('planning');
let host: HTMLElement;
let root: Root;

function Page({ seen }: { seen: ReturnType<typeof arrive>['seen'] }) {
  return useVisitEvent(seen).told.event.name;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
  const { seen } = arrive('planning', null);
  act(() => root.render(<Page seen={seen} />));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('takes what a page over it left, once in front again', () => {
  const { told } = visitNow().events[WEDDING] ?? arrive('planning', null).seen;
  keepVisit(
    kept(visitNow(), WEDDING, { told: { ...told, event: { ...told.event, name: 'Renamed' } } }),
  );
  act(() => void page.toFront());
  expect(host.textContent).toBe('Renamed');
});

it('has its own state back where another demo began the visit again, and not the event’s day (AD-01)', () => {
  startVisit(longListAt('planning', 'manager'), []);
  expect(visitNow().events[WEDDING]).toBeUndefined();

  act(() => void page.toFront());
  expect(visitNow().events[WEDDING]?.state).toBe('planning');
  expect(guestsIn(visitNow(), WEDDING)).toHaveLength(150);
});

it('sends nothing pressed with no connection, then or once it is back, until it is pressed again', () => {
  const seen = arrive('dayNarrowCoverOffline', null).seen;
  const held: { told: Told | null; back: () => void } = { told: null, back: () => undefined };
  function Covers() {
    const event = useVisitEvent(seen);
    const { told, setTold } = event;
    useEffect(() => {
      held.told = told;
      held.back = () => setTold({ ...told, offlineAsOf: null });
    }, [told, setTold]);

    return useCovering({ ...event, start: { station: 'Bar', chosen: 'chidi' }, fills: true }).panel;
  }
  act(() => root.render(<Covers />));
  const { staff } = seen.told;

  act(() => page.cover?.onMove());
  expect(held.told?.staff).toBe(staff);
  act(() => held.back());
  expect(page.cover).toMatchObject({ connected: true, chosen: 'chidi', open: true });
  expect(held.told?.staff).toBe(staff);
  act(() => page.cover?.onMove());
  expect(held.told?.staff.find((one) => one.id === 'chidi')?.station).toBe('Bar');
});
