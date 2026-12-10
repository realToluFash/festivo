import { describe, expect, it } from 'vitest';

import { planHeard } from './seatingLive.ts';

describe('a message on the plan’s seating topic', () => {
  it('carries a colleague’s plan to show', () => {
    const heard = planHeard(JSON.stringify({ measurementSystem: 'metric', plan: null }));

    expect(heard).toEqual({
      kind: 'seating',
      seating: { measurementSystem: 'metric', plan: null },
    });
  });

  it('carries the room’s numbers', () => {
    const breakdown = {
      tables: 1,
      rows: 0,
      singleSeats: 0,
      seats: 8,
      taken: 2,
      heldForCompanion: 0,
      unusable: 0,
      free: 6,
    };
    const heard = planHeard(
      JSON.stringify({
        reason: null,
        plan: breakdown,
        noSection: breakdown,
        sections: [],
        people: { coming: 10, comingAndSeated: 2, withoutSeat: 8 },
      }),
    );

    expect(heard.kind).toBe('numbers');
  });

  it('reads the plan again for anything it cannot read', () => {
    expect(planHeard('{"changed":true}')).toEqual({ kind: 'reread' });
    expect(planHeard('not json')).toEqual({ kind: 'reread' });
    expect(planHeard(null)).toEqual({ kind: 'reread' });
  });
});
