import type { DoorCodeRole } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  type ShiftOnCode,
  freePlaces,
  keptShift,
  newOpensForm,
  placesWords,
  shiftTag,
  shiftWords,
  withShift,
} from './doorShifts.ts';

interface Shift extends ShiftOnCode {
  id: string;
}

const WAITER: Shift = {
  id: 'waiter',
  level: 'can_work_floor',
  places: 8,
  taken: 5,
  status: 'open',
};

const FORM = {
  role: 'can_check_in' as DoorCodeRole,
  label: 'Door',
  shift: null as Shift | null,
  before: 'can_view' as DoorCodeRole,
};

describe('a door code and its shift (sc-234)', () => {
  it('picking a shift sets the level to its job’s, and No shift gives back the one before', () => {
    const picked = withShift(FORM, WAITER);

    expect(picked).toEqual({
      ...FORM,
      shift: WAITER,
      role: 'can_work_floor',
      before: 'can_check_in',
    });
    expect(withShift(picked, null)).toEqual({ ...picked, shift: null, role: 'can_check_in' });
  });

  it('a second pick keeps the level from before the first', () => {
    const twice = withShift(withShift(FORM, WAITER), { ...WAITER, id: 'door', level: 'can_view' });

    expect([twice.role, twice.before, withShift(twice, null).role]).toEqual([
      'can_view',
      'can_check_in',
      'can_check_in',
    ]);
  });

  it('No shift with none picked, and a shift no code may give, change nothing', () => {
    expect(withShift(FORM, null)).toBe(FORM);
    expect(withShift(FORM, { ...WAITER, level: 'can_run_floor' })).toBe(FORM);
  });

  it('Make a new code keeps an open shift at its job’s level now', () => {
    const kept = keptShift(FORM, { ...WAITER, level: 'can_work_pass' });

    expect([kept.shift?.id, kept.role, withShift(kept, null).role]).toEqual([
      'waiter',
      'can_work_pass',
      'can_check_in',
    ]);
  });

  it.each(['full', 'ended'] as const)('Make a new code drops a %s shift', (status) => {
    const shift: Shift = { ...WAITER, status };

    expect(keptShift(FORM, shift)).toBe(FORM);
  });

  it('Make a new code drops a shift whose job a code may no longer give', () => {
    expect(keptShift(FORM, { ...WAITER, level: 'can_run_floor' })).toBe(FORM);
  });

  it('the Ask opens the form only for a code that names a shift', () => {
    expect(newOpensForm({ shift: WAITER })).toBe(true);
    expect(newOpensForm({ shift: null })).toBe(false);
  });

  it('tags the card only while the code is live', () => {
    expect(shiftTag({ status: 'working', shift: { ...WAITER, status: 'full' } })).toBe('full');
    expect(shiftTag({ status: 'full', shift: { ...WAITER, status: 'ended' } })).toBe('ended');
    expect(shiftTag({ status: 'expired', shift: { ...WAITER, status: 'ended' } })).toBe(null);
    expect(shiftTag({ status: 'stopped', shift: { ...WAITER, status: 'full' } })).toBe(null);
    expect(shiftTag({ status: 'working', shift: WAITER })).toBe(null);
    expect(shiftTag({ status: 'working', shift: null })).toBe(null);
  });

  it('counts the free places, never below none', () => {
    expect(freePlaces(WAITER)).toBe(3);
    expect(freePlaces({ ...WAITER, taken: 9 })).toBe(0);
  });
});

describe('the words a shift fills (sc-234)', () => {
  const NAMED = {
    ...WAITER,
    job: 'Waiter',
    startsAt: '2026-11-07T17:00:00Z',
    endsAt: '2026-11-08T00:00:00Z',
  };

  it('gives the start’s weekday and the times on the event’s clock', () => {
    expect(shiftWords(NAMED, 'Africa/Lagos', 'en-GB')).toEqual({
      job: 'Waiter',
      day: 'Saturday',
      start: '18:00',
      end: '01:00',
    });
  });

  it('gives the places and how many are free', () => {
    expect(placesWords(WAITER)).toEqual({ count: 8, free: 3 });
  });
});
