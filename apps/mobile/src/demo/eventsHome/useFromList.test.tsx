// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { arrive, keepVisit, kept, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { useFromList } from './useFromList.ts';

const DINNER = 'evt-halden-dinner-1';

function Page({ id, state }: { id: string | null; state: string | undefined }) {
  useFromList(id, state);

  return null;
}

let root: Root;
const opens = (id: string | null, state?: string) => {
  act(() => root.render(<Page key={`${id} ${state}`} id={id} state={state} />));
};
const again = () => {
  act(() => root.unmount());
  root = createRoot(document.createElement('div'));
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  arrive('planning', null);
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('opens the event a link names, as the list it names has it', () => {
  expect(visitNow().events[DINNER]).toBeUndefined();
  opens(DINNER, 'twoOn');

  expect(visitNow().list?.state).toBe('twoOn');
  expect(visitNow().events[DINNER]?.told).toMatchObject({
    ...{ arrived: 38, offlineAsOf: null },
    event: { id: DINNER, name: 'Halden Bank client dinner' },
  });
});

it('leaves an event as it was left, where the visit is already that list’s', () => {
  opens(DINNER, 'twoOn');
  const seen = visitNow().events[DINNER];
  if (seen == null) throw new Error('the dinner is not open');
  keepVisit(kept(visitNow(), DINNER, { told: { ...seen.told, unseated: 9 } }));
  const left = visitNow();
  again();
  opens(DINNER, 'twoOn');

  expect(visitNow()).toBe(left);
});

it('leaves the visit alone where a link names no list, or an event that is not on it', () => {
  const was = visitNow();
  opens(DINNER);
  opens(DINNER, 'nowhere');
  opens('evt-nobody', 'twoOn');

  expect(visitNow()).toBe(was);
});
