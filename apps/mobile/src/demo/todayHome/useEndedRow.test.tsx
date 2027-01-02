// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { TextHandle } from '../../components/Text.tsx';
import type { HomeEvent } from './todayHomeSample.ts';
import { STATES } from './todayHomeStates.ts';
import { ALSO, useEndedRow } from './useEndedRow.ts';

const reader = vi.hoisted(() => ({ on: null as object | null, did: [] as string[] }));

vi.mock('../../components/ReadOut.tsx', () => ({
  useAnnounce: () => (words: string) => reader.did.push(words),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  screenReaderHolds: (view: object) => Promise.resolve(view === reader.on),
  focusScreenReaderWithFallback: (view: object, now: () => object) => {
    reader.did.push(view === now() && view === heading ? 'to the heading' : 'astray');

    return Promise.resolve();
  },
}));

const events = STATES.threeLive.events;
const heading = { heading: true };
const nodes = new Map([...events.map(({ id }) => `event.${id}`), ALSO].map((id) => [id, { id }]));
const page = {
  leaves: (_: readonly HomeEvent[], _also: HomeEvent | null) => null as Promise<void> | null,
  lands: () => undefined as void,
};
let root: Root;

function Page() {
  const leaves = useEndedRow({
    nodes: nodes as unknown as ReadonlyMap<string, ViewInstance>,
    heading: { current: heading as unknown as TextHandle },
    settled: () => Promise.resolve(page.lands()),
    bring: () => {
      reader.did.push('brings it');

      return Promise.resolve();
    },
    words: ({ name }) => `${name} has ended.`,
  });
  useEffect(() => {
    page.leaves = leaves;
  });

  return null;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  reader.did.length = 0;
  page.lands = () => undefined;
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Page />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('takes a screen reader off a row that leaves, once, and says whose event has ended (sc-203809)', async () => {
  reader.on = nodes.get(`event.${events[1]!.id}`)!;
  await page.leaves(events.slice(0, 2), null);
  expect(reader.did).toEqual(['to the heading', `${events[1]!.name} has ended.`]);
});

it('leaves one that is anywhere else where it is, and says nothing (sc-203809)', async () => {
  reader.on = nodes.get(`event.${events[2]!.id}`)!;
  await page.leaves(events.slice(0, 2), null);
  expect(reader.did).toEqual([]);
});

it('has nothing to ask about as nothing ends (sc-203809)', () => {
  expect(page.leaves([], null)).toBeNull();
});

it('brings the heading before it takes a screen reader off Also live (sc-203809)', async () => {
  reader.on = nodes.get(ALSO)!;
  await page.leaves([events[1]!], events[1]!);
  expect(reader.did).toEqual(['brings it', 'to the heading', `${events[1]!.name} has ended.`]);
});

it('leaves one on Also live there while that stays (sc-203809)', async () => {
  reader.on = nodes.get(ALSO)!;
  await page.leaves([events[1]!], null);
  expect(reader.did).toEqual([]);
});

it('asks where a screen reader is after a jump has landed (sc-203809)', async () => {
  reader.on = nodes.get(ALSO)!;
  page.lands = () => {
    reader.on = nodes.get(`event.${events[1]!.id}`)!;
  };
  await page.leaves([events[1]!], events[1]!);
  expect(reader.did).toEqual(['to the heading', `${events[1]!.name} has ended.`]);
});
