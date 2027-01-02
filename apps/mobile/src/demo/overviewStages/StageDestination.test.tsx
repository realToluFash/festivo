// @vitest-environment jsdom
import { type PropsWithChildren, type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { homeOf } from '../eventsHome/eventsHomeRules.ts';
import { startOf } from '../eventsHome/eventsHomeStates.ts';
import { seenOf } from '../eventsHome/eventsHomeTold.ts';
import { StageDestination } from './StageDestination.tsx';
import { openListed } from './overviewStagesVisit.ts';

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: PropsWithChildren) => children,
}));
vi.mock('./StageMarks.tsx', () => ({ Words: ({ children }: PropsWithChildren) => children }));
vi.mock('../pagePattern/PagePatternParts.tsx', () => ({
  PageHeader: ({ title, keyLine }: { title: string; keyLine?: string }) => (
    <header>{[title, keyLine].join(' | ')}</header>
  ),
  SectionCard: ({ children }: PropsWithChildren) => <p>{children}</p>,
}));
vi.mock('../pagePattern/PagePatternScreen.tsx', () => ({
  PatternPage: ({ children }: { children: (side: number, tablet: boolean) => ReactNode }) =>
    children(20, false),
}));

const stop = (event?: string) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<StageDestination to="checkIn" event={event} />));
  const words = [...host.children].map((part) => part.textContent);
  act(() => root.unmount());

  return words;
};

beforeEach(() => void vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => void vi.unstubAllGlobals());

it('names the event the demo stopped at, of two that are under way (EL-12)', () => {
  const { at, reads, can, events } = startOf('twoOn');
  const now = new Date(at);
  const list = { state: 'twoOn' };
  for (const event of homeOf(events, now, 'en-GB').upcoming)
    openListed(list, seenOf(event, { now, reads, can }));

  const [dinner, wedding] = [stop('evt-halden-dinner-1'), stop('evt-wed-4')];
  expect(dinner[0]).toMatch(/^Check-in \| Halden Bank client dinner · /u);
  expect(dinner[1]).toBe(
    'In the product, this opens Check-in for Halden Bank client dinner. The demo stops here, and nothing has changed.',
  );
  expect(wedding[0]).toMatch(/^Check-in \| Adaeze & Tunde’s wedding · /u);
});

it('names none where the event is not one of this visit’s', () => {
  expect(stop('evt-gone')).toEqual([
    'Check-in | ',
    'In the product, this opens Check-in for the same event. The demo stops here, and nothing has changed.',
  ]);
});
