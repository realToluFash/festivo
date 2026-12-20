import { describe, expect, it } from 'vitest';

import { startOf } from '../assistant/assistantModel.ts';
import { STAFF_TOP_BOARDS, staffTopStart } from './staffTop.ts';

describe('the phone Staff top (sc-198028)', () => {
  it('heads Staff with Assistant closed and ‹ Overview, asked in Staff', () => {
    expect(staffTopStart('staff', undefined)).toEqual({
      ...startOf('closedOverview'),
      area: 'staff',
    });
  });

  it('puts the controls in French with ?lang=fr', () => {
    expect(staffTopStart('staff', 'fr')).toMatchObject({
      open: false,
      titleIn: 'fr',
      tabBack: 'overview',
      area: 'staff',
    });
  });

  it.each(['guests', 'seating', 'overview', null] as const)('lends no assistant to %s', (area) => {
    expect(staffTopStart(area, undefined)).toBeNull();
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
