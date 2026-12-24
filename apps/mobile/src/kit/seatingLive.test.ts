import type { Seating } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { planHeard, withHeard } from './seatingLive.ts';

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

describe('a colleague’s change on a plan that is open (sc-5034)', () => {
  const seating = { measurementSystem: 'metric', plan: null } as const;
  const theirs = { measurementSystem: 'us', plan: null } as const;

  it('replaces the plan and keeps everything else the screen holds', () => {
    const was = { kind: 'loaded', seating, numbers: null, picked: 'g1', open: 't1' };

    expect(withHeard(was, { kind: 'seating', seating: theirs })).toEqual({
      ...was,
      seating: theirs,
    });
  });

  it('keeps what a guest already on screen wrote, which the plan heard leaves out (sc-202198)', () => {
    const plan = (guests: unknown[]) =>
      ({ measurementSystem: 'metric', plan: { guests } }) as unknown as Seating;
    const was = {
      kind: 'loaded',
      seating: plan([{ id: 'g1', accessRequest: 'Room for my guide dog.' }]),
    };

    const now = withHeard(was, { kind: 'seating', seating: plan([{ id: 'g1' }]) });
    expect(now.seating).toEqual(was.seating);
  });

  it('replaces the room’s numbers and keeps the plan', () => {
    const was = { kind: 'loaded', seating, numbers: null };
    const numbers = { reason: null } as never;

    expect(withHeard(was, { kind: 'numbers', numbers })).toEqual({ ...was, numbers });
  });

  it('leaves a plan not yet read as it is', () => {
    const was = { kind: 'loading' };

    expect(withHeard(was, { kind: 'seating', seating: theirs })).toBe(was);
  });
});
