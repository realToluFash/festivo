import { describe, expect, it } from 'vitest';

import { samplePlan } from './seating.ts';
import {
  LONG_ROOM_NAME,
  LW,
  altOf,
  byName,
  countsLine,
  layoutOf,
  nameDefault,
  nameRefusal,
  planFrom,
  sampleLayouts,
  sizeLine,
} from './seatingLayouts.ts';

describe('the Name a layout starts with', () => {
  it('is the room and the venue, or whichever there is', () => {
    expect(nameDefault('Garden room', 'Hotel Lumière')).toBe('Garden room, Hotel Lumière');
    expect(nameDefault('', 'Hotel Lumière')).toBe('Hotel Lumière');
    expect(nameDefault('Garden room', null)).toBe('Garden room');
    expect(nameDefault('', null)).toBe('');
  });

  it('is the room alone when the two together pass 80 characters', () => {
    expect(nameDefault(LONG_ROOM_NAME, 'The Landmark')).toBe(LONG_ROOM_NAME);
  });
});

describe('a layout’s Name', () => {
  const saved = sampleLayouts();

  it('is refused blank, over 80, or taken, ignoring case, accents and repeated spaces', () => {
    expect(nameRefusal('  ', saved)).toBe(LW.nameBlank);
    expect(nameRefusal('x'.repeat(81), saved)).toBe(LW.nameLong);
    expect(nameRefusal('x'.repeat(80), saved)).toBeNull();
    expect(nameRefusal('garden room,  hotel lumiere', saved)).toBe(
      'Your organisation already has a layout called Garden room, Hotel Lumière.',
    );
  });

  it('may keep its own name on a rename', () => {
    expect(nameRefusal('Garden Room, Hotel Lumière', saved, 'lay-garden')).toBeNull();
  });
});

describe('the layouts listed', () => {
  it('are in name order, each with its size and counts', () => {
    const [ceremony, garden, hall] = byName(sampleLayouts(), 'en');

    expect([ceremony?.name, garden?.name, hall?.name]).toEqual([
      'Ceremony lawn, Ashby Manor',
      'Garden room, Hotel Lumière',
      'Main hall, The Landmark',
    ]);
    expect(sizeLine(garden!.room, 'metric')).toBe('18 m × 24 m');
    expect(countsLine(garden!)).toBe('12 tables · 104 seats');
    expect(countsLine(ceremony!)).toBe('0 tables · 96 seats');
    expect(altOf(garden!, 'metric')).toBe('Room 18 m by 24 m, 12 tables, 104 seats');
    expect(sizeLine(garden!.room, 'us')).toBe('59 ft 1 in × 78 ft 9 in');
  });

  it('are in the order of the person’s language', () => {
    const [first] = sampleLayouts();
    const saved = [
      { ...first!, id: 'z', name: 'Zinnia room' },
      { ...first!, id: 'a', name: 'Ängen' },
    ];

    expect(byName(saved, 'en').map((one) => one.name)).toEqual(['Ängen', 'Zinnia room']);
    expect(byName(saved, 'sv').map((one) => one.name)).toEqual(['Zinnia room', 'Ängen']);
  });
});

describe('a layout', () => {
  it('holds the room and never the guests', () => {
    const plan = samplePlan();
    const layout = layoutOf(plan, 'lay-x', 'Main hall, The Landmark');
    const stored = JSON.stringify(layout);
    const guests = plan.items.flatMap((item) => item.chairs.map((chair) => chair.who ?? ''));

    expect(guests.filter(Boolean).length).toBeGreaterThan(0);
    for (const who of guests.filter(Boolean)) expect(stored).not.toContain(who);
    expect(stored).not.toMatch(/"(who|party|reply|proposed|proposedParty|unnamed)"/u);
    expect(layout.items.flatMap((item) => item.chairs).every((c) => c.state !== 'taken')).toBe(
      true,
    );
    expect(layout.items).toHaveLength(plan.items.length);
    expect(layout.room).toEqual(plan.room);
  });

  it('starts a plan that is a copy, so neither changes the other', () => {
    const layout = sampleLayouts()[0]!;
    const plan = planFrom(layout);

    plan.items[0]!.chairs[0]!.state = 'unusable';
    plan.room!.name = 'Renamed';
    expect(layout.items[0]!.chairs[0]!.state).toBe('empty');
    expect(layout.room.name).toBe('Garden room');
  });
});
