import { beforeEach, describe, expect, it, vi } from 'vitest';

import { eventsBehind } from '../eventsHome/eventsBehind.ts';
import { toEvents } from './toEvents.ts';

const dismissTo = vi.hoisted(() => vi.fn());

vi.mock('expo-router', () => ({ router: { dismissTo } }));

describe('the way from an event to Events', () => {
  beforeEach(() => dismissTo.mockReset());

  it('goes back to the list left open behind it', () => {
    const goesBack = vi.fn(() => true);
    const letGo = eventsBehind.keep(goesBack);
    toEvents();
    letGo();

    expect(goesBack).toHaveBeenCalledOnce();
    expect(dismissTo).not.toHaveBeenCalled();
  });

  it('opens the list of the visit where none is behind, or another is nearer', () => {
    toEvents();
    const letGo = eventsBehind.keep(() => false);
    toEvents();
    letGo();

    expect(dismissTo.mock.calls).toEqual([
      ['/demo/overview-stages-events'],
      ['/demo/overview-stages-events'],
    ]);
  });
});
