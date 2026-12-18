import { describe, expect, it } from 'vitest';

import { areaOf } from './EventsSample.ts';
import { openerOf } from './opener.ts';
import { TAB_ROOT_BOARDS, rootBackOf, sidebarBackOf } from './rootBack.ts';

const LAYOUTS = ['phone', 'portrait'] as const;
const root = { pushed: false, contextual: false };

describe('Back at an event tab root (sc-190507)', () => {
  it.each(LAYOUTS)('leaves for the opener on %s', (layout) => {
    expect(rootBackOf({ ...root, layout, opener: true })).toBe('opener');
  });

  it.each(LAYOUTS)('reads Events with nothing behind the event on %s', (layout) => {
    expect(rootBackOf({ ...root, layout, opener: false })).toBe('events');
  });

  it.each(LAYOUTS)("keeps a page's own way back inside its area on %s", (layout) => {
    expect(rootBackOf({ layout, pushed: true, contextual: false, opener: true })).toBe('pushed');
  });

  it("keeps Seating's ‹ Guests for a guest on the phone", () => {
    expect(rootBackOf({ layout: 'phone', pushed: false, contextual: true, opener: true })).toBe(
      'contextual',
    );
  });

  it('gives the opener, not a contextual way back, upright', () => {
    expect(rootBackOf({ layout: 'portrait', pushed: false, contextual: true, opener: true })).toBe(
      'opener',
    );
  });
});

describe("landscape's sidebar Back (sc-190507)", () => {
  const toEvents = () => {};
  const events = { label: 'Events', heard: 'Back to Events', onPress: toEvents };

  it('leaves for the opener, named by its title', () => {
    const toToday = () => {};
    const back = sidebarBackOf(
      { name: 'Today', short: 'Back', heard: 'Back to Today', onPress: toToday },
      events,
    );

    expect(back).toEqual({ label: 'Today', heard: 'Back to Today', onPress: toToday });
  });

  it('reads the short Back for an opener with no title, still heard by name', () => {
    const back = sidebarBackOf(
      { name: null, short: 'Back', heard: 'Back to Notifications', onPress: () => {} },
      events,
    );

    expect(back.label).toBe('Back');
    expect(back.heard).toBe('Back to Notifications');
  });

  it('reads Events with nothing behind the event', () => {
    expect(sidebarBackOf(undefined, events)).toBe(events);
  });
});

describe('the sc-190507 boards', () => {
  it('opens from Today, switches tabs, and ends on a cold link', () => {
    const hrefs = TAB_ROOT_BOARDS.map(({ href }) => href);

    expect(hrefs[0]).toBe('/demo/today');
    expect(hrefs).toContain('/demo/events/evt-wed-4?from=today&area=people');
    expect(hrefs).toContain('/demo/events/evt-wed-4?from=today&area=guests&state=guest');
    expect(hrefs.at(-1)).toBe('/demo/events/evt-wed-4?area=guests');
  });

  it('names only areas and openers the demo knows', () => {
    for (const { href } of TAB_ROOT_BOARDS.slice(1)) {
      const query = new URLSearchParams(href.split('?')[1]);
      const area = query.get('area');
      const from = query.get('from');

      expect(area == null || areaOf(area) != null).toBe(true);
      expect(from == null || openerOf(from) != null).toBe(true);
    }
  });
});
