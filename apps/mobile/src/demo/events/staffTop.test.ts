import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { STAFF_TOP_BOARDS, staffTopStart } from './staffTop.ts';

const route = readFileSync(join(import.meta.dirname, 'Route.tsx'), 'utf8');

describe('the phone Staff top (sc-198028)', () => {
  it('heads Staff with Assistant closed and ‹ Overview, asked in Staff', () => {
    expect(staffTopStart('staff', 'populated', undefined)).toMatchObject({
      open: false,
      titleIn: 'en',
      tabBack: 'overview',
      area: 'staff',
    });
  });

  it('puts the controls in French with ?lang=fr', () => {
    expect(staffTopStart('staff', 'populated', 'fr')).toMatchObject({
      open: false,
      titleIn: 'fr',
      tabBack: 'overview',
      area: 'staff',
    });
  });

  it.each(['guests', 'seating', 'overview', null] as const)('lends no assistant to %s', (area) => {
    expect(staffTopStart(area, null, undefined)).toBeNull();
  });

  it('lends none to Staff without staff.read, which opens the event page instead', () => {
    expect(staffTopStart('staff', 'noRead', undefined)).toBeNull();
  });

  it('is what the event route wraps the page in, from its area and roster', () => {
    expect(route).toMatch(/const staffTop = staffTopStart\(area, staff, params\.lang\);/u);
    expect(route).toMatch(
      /staffTop == null \? page : <AssistantProvider start=\{staffTop\}>\{page\}<\/AssistantProvider>/u,
    );
  });

  it('links the populated roster at both control layouts, then empty and failed', () => {
    expect(STAFF_TOP_BOARDS.map(({ href }) => href)).toEqual([
      '/demo/events/evt-wed-4?area=staff&staff=smsOn&shift=several_shifts',
      '/demo/events/evt-wed-4?area=staff&staff=smsOn&shift=several_shifts&lang=fr',
      '/demo/events/evt-wed-4?area=staff&staff=empty',
      '/demo/events/evt-wed-4?area=staff&staff=failed',
    ]);
  });
});
