// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { TextHandle } from '../../components/Text.tsx';
import type { HomeEvent } from './todayHomeSample.ts';
import { STATES } from './todayHomeStates.ts';
import { useEndedRow } from './useEndedRow.ts';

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
const nodes = new Map(events.map(({ id }) => [`event.${id}`, { id }]));
const page = { leaves: (_: readonly HomeEvent[]) => null as Promise<void> | null };
let root: Root;

function Page() {
  const leaves = useEndedRow({
    nodes: nodes as unknown as ReadonlyMap<string, ViewInstance>,
    heading: { current: heading as unknown as TextHandle },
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
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Page />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('takes a screen reader off a row that leaves, once, and says whose event has ended (sc-203809)', async () => {
  reader.on = nodes.get(`event.${events[1]!.id}`)!;
  await page.leaves(events.slice(0, 2));
  expect(reader.did).toEqual(['to the heading', `${events[1]!.name} has ended.`]);
});

it('leaves one that is anywhere else where it is, and says nothing (sc-203809)', async () => {
  reader.on = nodes.get(`event.${events[2]!.id}`)!;
  await page.leaves(events.slice(0, 2));
  expect(reader.did).toEqual([]);
});

it('has nothing to ask about as nothing ends (sc-203809)', () => {
  expect(page.leaves([])).toBeNull();
});
