import { describe, expect, it } from 'vitest';

import { asEarlierSchedule, asScheduleSources } from './scheduleSources.ts';

const SOURCE = {
  id: 'ev_0',
  name: 'Rafael & Inês’s wedding',
  type: 'wedding',
  startsOn: '2026-10-17',
  city: null,
  items: 1,
};

const ITEM = {
  id: 'speeches',
  title: 'Speeches',
  startsAt: '2030-11-15T19:15:00+00:00',
  day: '2030-11-15',
  lengthMinutes: 30,
  place: null,
  ownerRole: 'MC',
  fixedTime: false,
  ranMinutes: 47,
  leftOut: null,
};

const PREVIEW = { source: SOURCE, finished: true, seal: 'abc', items: [ITEM] };

describe('schedule sources (sc-206154)', () => {
  it('reads the list and a preview as the API writes them', () => {
    const list = { typed: true, groups: [{ kind: 'same_type', sources: [SOURCE] }] };

    expect(asScheduleSources(list)).toEqual(list);
    expect(asEarlierSchedule(PREVIEW)).toEqual(PREVIEW);
  });

  it('refuses a preview with an item it cannot read, rather than leave the item out', () => {
    expect(asEarlierSchedule({ ...PREVIEW, items: [ITEM, { ...ITEM, day: null }] })).toBeNull();
    expect(asEarlierSchedule(undefined)).toBeNull();
    expect(asScheduleSources({})).toBeNull();
  });
});
