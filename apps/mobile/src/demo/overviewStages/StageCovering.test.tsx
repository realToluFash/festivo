// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { longListAt } from '../guestList/longList.ts';
import { useVisitEvent } from './StageCovering.tsx';
import {
  arrive,
  eventOf,
  guestsIn,
  keepVisit,
  kept,
  startVisit,
  visitNow,
} from './overviewStagesVisit.ts';

const page = vi.hoisted(() => ({ toFront: (): unknown => undefined }));

vi.mock('expo-router', () => ({
  useFocusEffect: (run: () => unknown) =>
    useEffect(() => {
      page.toFront = run;
      run();
    }, [run]),
}));
vi.mock('../../components/ReadOut.tsx', () => ({ useAnnounce: () => () => undefined }));
vi.mock('./StageCoverPanel.tsx', () => ({ StageCoverPanel: () => null }));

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
