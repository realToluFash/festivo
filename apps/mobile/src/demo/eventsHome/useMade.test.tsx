// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { NEW_ID, NOW } from '../newEvent/newEventSample.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { arrive, startVisit, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { homeOf } from './eventsHomeRules.ts';
import type { ListEvent } from './eventsHomeSample.ts';
import { overviewWay, stepWay } from './eventsHomeWays.ts';
import { useMade } from './useMade.ts';

const page = vi.hoisted(() => ({ shown: () => undefined as void }));

vi.mock('expo-router', () => ({
  useFocusEffect: (shown: () => void) => {
    page.shown = shown;
  },
}));

const making = (name: string) => {
  const event = { ...TOLD.setup.event, id: NEW_ID, name };
  startVisit(
    { state: 'setup', told: { ...TOLD.setup, event, now: NOW }, bar: null, allOpen: false },
    [],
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

it('tells the event again to its pages after a look at another', () => {
  act(() => root.render(<Page />));
  making('Ada’s dinner');
  comesBack();
  arrive('planning', null);
  expect(visitNow().events[NEW_ID]).toBeUndefined();

  comesBack();
  expect(row?.name).toBe('Ada’s dinner');
  expect(visitNow().events[NEW_ID]?.told.event.name).toBe('Ada’s dinner');
});

it('leaves out an event made before the page was opened', () => {
  making('Ada’s dinner');
  act(() => root.render(<Page />));
  comesBack();
  expect(row).toBeNull();
});
