import { describe, expect, it } from 'vitest';

import { WAY_IN_STATES } from '../enquiries/WayInModel.ts';
import { LIST_STATES } from '../events/EventsModel.ts';
import { eventsStateOf } from './eventsHomeLinks.ts';
import { STATES } from './eventsHomeStates.ts';

describe('what a link to Events opens', () => {
  it('opens the approved look by itself, in a language, and at each of its states', () => {
    expect(eventsStateOf({})).toBe('upcomingTab');
    expect(eventsStateOf({ words: 'fr', n: '4' })).toBe('upcomingTab');
    for (const state of Object.keys(STATES)) expect(eventsStateOf({ state })).toBe(state);
  });

  it('keeps every older state, and every older setting, where it was', () => {
    for (const state of [...LIST_STATES, ...WAY_IN_STATES])
      expect(eventsStateOf({ state })).toBeNull();
    expect(eventsStateOf({ deleted: 'evt-party-2' })).toBeNull();
    expect(eventsStateOf({ switcher: 'open' })).toBeNull();
    expect(eventsStateOf({ reach: 'offline' })).toBeNull();
    expect(eventsStateOf({ sidebar: 'long' })).toBeNull();
    expect(eventsStateOf({ state: 'upcomingTab', reach: 'offline' })).toBeNull();
  });
});
