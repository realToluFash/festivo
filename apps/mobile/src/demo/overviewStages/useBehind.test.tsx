// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type TopScreen, openedFrom } from '../openedFrom.ts';
import { useBehind } from './useBehind.ts';

const page = vi.hoisted(() => ({ dismissTo: vi.fn() }));

vi.mock('expo-router', () => ({
  router: { dismissTo: page.dismissTo },
  useRoute: () => ({ key: 'wedding' }),
}));
vi.mock('../events/EventFrame.tsx', () => ({ useFrameWord: () => (key: string) => key }));

let letGo: (() => void) | null = null;
const back = vi.fn();
const openOver = (screen: TopScreen) => {
  letGo = openedFrom.keep({ under: () => ({ screen, pages: 1 }), back });
};

function behind() {
  const held: { now: ReturnType<typeof useBehind> | null } = { now: null };
  function Page() {
    Object.assign(held, { now: useBehind() });

    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Page />));
  act(() => root.unmount());

  return held.now!;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  page.dismissTo.mockReset();
  back.mockReset();
});
afterEach(() => {
  letGo?.();
  letGo = null;
  vi.unstubAllGlobals();
});

describe('‹ of an event', () => {
  it.each([
    ['today', 'backTo:today'],
    ['events', 'backTo:events'],
    ['calendar', 'backTo:calendar'],
  ] as const)('names %s where the event was opened there, and goes back to it', (screen, heard) => {
    openOver(screen);
    const way = behind();

    expect(way).toMatchObject({ name: screen, short: screen, heard, screen });
    way.onPress();
    expect(back).toHaveBeenCalledExactlyOnceWith(1);
    expect(page.dismissTo).not.toHaveBeenCalled();
  });

  it('names Events and opens it where none is under it', () => {
    const way = behind();

    expect(way).toMatchObject({ name: 'events', heard: 'backTo:events' });
    way.onPress();
    expect(page.dismissTo).toHaveBeenCalledExactlyOnceWith('/demo/events');
  });

  it('opens Events in the language its link asked for where none is under it (sc-190507)', () => {
    const routes = () => [{ name: 'guest-list', params: { words: 'fr', over: 'outside' } }];
    letGo = openedFrom.keep({ under: () => null, routes, back });
    behind().onPress();

    expect(page.dismissTo).toHaveBeenCalledExactlyOnceWith('/demo/events?words=fr');
  });

  it('goes back to the overview’s own list of events from an event opened there', () => {
    const routes = () => [{ name: 'overview-stages-events' }, { name: 'overview-stages' }];
    letGo = openedFrom.keep({ under: () => null, routes, back });
    behind().onPress();

    expect(page.dismissTo).toHaveBeenCalledExactlyOnceWith('/demo/overview-stages-events');
  });
});

it('asks for the screen under its own page, not under the one in front (sc-190507)', () => {
  const under = vi.fn((asked?: string) => ({
    screen: asked === 'wedding' ? ('today' as const) : ('event' as const),
    pages: 1,
  }));
  letGo = openedFrom.keep({ under, back });

  expect(behind().name).toBe('today');
});
