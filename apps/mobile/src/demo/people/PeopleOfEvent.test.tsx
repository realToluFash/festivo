// @vitest-environment jsdom
import { type ReactNode, act, createContext, useContext } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { begun, eventOf, keepVisit } from '../overviewStages/overviewStagesVisit.ts';
import { PeopleOfEvent } from './PeopleOfEvent.tsx';

const { Shell } = vi.hoisted(() => ({ Shell: { at: null as unknown } }));
const useInShell = () => useContext(Shell.at as ReturnType<typeof createContext<boolean>>);

vi.mock('expo-router', () => ({ router: {} }));
vi.mock('../events/EventFrame.tsx', () => ({
  EventBehindAt: createContext(null),
  EventBellAt: createContext(null),
}));
vi.mock('../events/Route.tsx', () => {
  const Inside = createContext(false);
  Shell.at = Inside;

  return {
    EventsShell: ({ children }: { children: ReactNode }) => (
      <Inside.Provider value>{children}</Inside.Provider>
    ),
  };
});
vi.mock('../overviewStages/useBehind.ts', () => ({
  useBehind: () => null,
  useLanguageUnder: () => 'fr',
}));
vi.mock('../overviewStages/useEventWays.ts', () => ({
  useEventWays: () => ({}),
  useToGuests: () => () => undefined,
}));
vi.mock('../overviewStages/useStageBell.tsx', () => ({
  useStageBell: () => {
    if (!useInShell()) throw new Error('the bell is read outside the shell');

    return null;
  },
}));
vi.mock('./People.tsx', () => ({ PeopleSection: () => <p>People</p> }));
vi.mock('./PeopleFrame.tsx', () => ({ PeopleInEvent: createContext(null) }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
  keepVisit(begun('planning'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('reads the bell inside the shell it opens its list in, so the page is drawn (sc-190507)', () => {
  act(() => root.render(<PeopleOfEvent id={eventOf('planning')} />));

  expect(host.textContent).toBe('People');
});
