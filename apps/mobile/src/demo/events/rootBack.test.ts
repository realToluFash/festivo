import { describe, expect, it } from 'vitest';

import { AREAS, areaOf } from './EventsSample.ts';
import { openerOf } from './opener.ts';
import { TAB_ROOT_BOARDS, rootBackOf } from './rootBack.ts';

const LAYOUTS = ['phone', 'portrait', 'landscape'] as const;
const root = { pushed: false, contextual: false };

describe('Back at an event tab root (sc-190507)', () => {
  it.each(LAYOUTS)('leaves for the opener from every area on %s', (layout) => {
    for (const area of AREAS)
      expect(rootBackOf({ ...root, layout, area, opener: true })).toBe('opener');
  });

  it.each(LAYOUTS)('reads Events with nothing behind the event on %s', (layout) => {
    for (const area of AREAS)
      expect(rootBackOf({ ...root, layout, area, opener: false })).toBe('events');
  });

  it('never steps back to Overview on the phone', () => {
    expect(rootBackOf({ ...root, layout: 'phone', area: 'guests', opener: false })).toBe('events');
  });

  it("keeps a page's own way back inside its area", () => {
    const guest = {
      layout: 'phone',
      area: 'guests',
      pushed: true,
      contextual: false,
      opener: true,
    } as const;

    expect(rootBackOf(guest)).toBe('pushed');
    expect(rootBackOf({ ...guest, layout: 'portrait' })).toBe('pushed');
  });

  it("keeps Seating's ‹ Guests for a guest on the phone", () => {
    expect(
      rootBackOf({
        layout: 'phone',
        area: 'seating',
        pushed: false,
        contextual: true,
        opener: true,
      }),
    ).toBe('contextual');
  });

  it("leaves landscape's sidebar Back to the opener while a guest sits beside the list", () => {
    expect(
      rootBackOf({
        layout: 'landscape',
        area: 'guests',
        pushed: true,
        contextual: false,
        opener: true,
      }),
    ).toBe('opener');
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
