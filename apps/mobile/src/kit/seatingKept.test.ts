import {
  ApiError,
  ApiUnreachableError,
  type Seating,
  type SeatingNumbers,
} from '@soirely/api-client';
import { beforeEach, describe, expect, it } from 'vitest';

import { afterFailedRead, forgetKeptPlans, keepPlan, keptPlan, rekeepPlan } from './seatingKept.ts';

const read = new Date('2026-12-11T10:00:00Z');
const seating = (name: string) => ({ plan: { name } }) as unknown as Seating;
const numbers = { seated: 3 } as unknown as SeatingNumbers;

describe('the plan Seating last read, for coming back to it offline (sc-5034, qa6’s #151057)', () => {
  beforeEach(forgetKeptPlans);

  it('keeps each event’s plan with the time it was read', () => {
    keepPlan('evt-1', { seating: seating('one'), numbers }, read);

    expect(keptPlan('evt-1')).toEqual({ seating: seating('one'), numbers, at: read });
    expect(keptPlan('evt-2')).toBeNull();
  });

  it('keeps what Seating shows after a change, dated by the read it came from', () => {
    keepPlan('evt-1', { seating: seating('one'), numbers }, read);
    rekeepPlan('evt-1', { seating: seating('changed'), numbers: null });

    expect(keptPlan('evt-1')).toEqual({ seating: seating('changed'), numbers: null, at: read });
  });

  it('keeps nothing for a change to a plan never read', () => {
    rekeepPlan('evt-1', { seating: seating('changed'), numbers });

    expect(keptPlan('evt-1')).toBeNull();
  });

  it('forgets every plan on signing out or moving to another organisation', () => {
    keepPlan('evt-1', { seating: seating('one'), numbers }, read);
    forgetKeptPlans();

    expect(keptPlan('evt-1')).toBeNull();
  });
});

describe('coming back to Seating when its read fails (sc-5034, qa6’s #151057)', () => {
  beforeEach(forgetKeptPlans);

  const offline = new ApiUnreachableError(new TypeError('Network request failed'));
  const refused = new ApiError(
    { type: 'about:blank', title: 'Forbidden', status: 403 },
    new Response(null, { status: 403 }),
  );

  it('shows the plan it last read, dated by that read, when the read never reaches Soirely', () => {
    keepPlan('evt-1', { seating: seating('one'), numbers }, read);

    expect(afterFailedRead(offline, 'evt-1')).toEqual({
      seating: seating('one'),
      numbers,
      at: read,
    });
  });

  it('could not load when no plan was read yet', () => {
    expect(afterFailedRead(offline, 'evt-1')).toBeNull();
  });

  it('could not load when Soirely refuses the read, whatever was read before', () => {
    keepPlan('evt-1', { seating: seating('one'), numbers }, read);

    expect(afterFailedRead(refused, 'evt-1')).toBeNull();
  });
});
