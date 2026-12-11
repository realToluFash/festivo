import { describe, expect, it } from 'vitest';

import {
  BLANK_FORM,
  DESK_NOW,
  DOOR_SHIFT,
  DOOR_SHIFTS,
  type DoorCode,
  type DoorShift,
  formFrom,
  newOpensForm,
  NIGHT_NOW,
  offeredShifts,
  shiftStatus,
  WAITER_SHIFT,
  withShift,
} from './doorCode.ts';

function find(id: string): DoorShift {
  const one = DOOR_SHIFTS.find((shift) => shift.id === id);
  if (one == null) throw new Error(`${id} is in the sample.`);

  return one;
}

const jobs = (shifts: readonly DoorShift[]) => shifts.map((one) => one.job);

const CODE: DoorCode = {
  code: 'K7QM-4RPA',
  role: 'Can check guests in',
  label: null,
  cap: 30,
  used: 4,
  ends: { kind: 'event' },
  state: 'working',
  endedAt: null,
  shift: null,
};

describe('which shifts a code can name (sc-234)', () => {
  it('offers a free place before its end at a level a code may give, by scheduled start', () => {
    expect(jobs(offeredShifts(DOOR_SHIFTS, DESK_NOW))).toEqual(['Cook', 'Door', 'Bar', 'Waiter']);
    expect(jobs(offeredShifts(DOOR_SHIFTS, NIGHT_NOW))).toEqual(['Cook', 'Bar', 'Waiter']);
  });

  it('never offers Can run the floor, a full shift or one past its end', () => {
    expect(shiftStatus(find('lead'), DESK_NOW)).toBe('open');
    expect(shiftStatus(find('runner'), DESK_NOW)).toBe('full');
    expect(shiftStatus(DOOR_SHIFT, NIGHT_NOW)).toBe('over');
    expect(jobs(offeredShifts(DOOR_SHIFTS, DESK_NOW))).not.toContain('Floor lead');
    expect(offeredShifts([], DESK_NOW)).toEqual([]);
  });
});

describe('the level a shift sets (sc-234)', () => {
  const chosen = {
    ...BLANK_FORM,
    role: 'Can check guests in' as const,
    before: 'Can check guests in' as const,
  };

  it('takes the shift job’s level while it is picked, and gives back the one chosen before on No shift', () => {
    const picked = withShift(chosen, WAITER_SHIFT);

    expect(picked).toMatchObject({
      shift: 'waiter',
      role: 'Can work the floor',
      before: 'Can check guests in',
    });
    expect(withShift(picked, null)).toMatchObject({ shift: null, role: 'Can check guests in' });
  });

  it('keeps the level chosen before across a second shift', () => {
    const twice = withShift(withShift(chosen, WAITER_SHIFT), find('bar'));

    expect(twice).toMatchObject({ shift: 'bar', role: 'Can view', before: 'Can check guests in' });
    expect(withShift(twice, null).role).toBe('Can check guests in');
  });

  it('leaves the form as it is for No shift with none picked, and for a level no code may give', () => {
    expect(withShift(chosen, null)).toBe(chosen);
    expect(withShift(chosen, find('lead'))).toBe(chosen);
  });
});

describe('a new code for one naming a shift (sc-234)', () => {
  it('keeps the shift while it still has a place, and drops it once full or over', () => {
    const waiter = { ...CODE, role: 'Can work the floor' as const, shift: 'waiter' };
    const door = { ...CODE, shift: 'door' };
    const full = { ...CODE, role: 'Can work the floor' as const, shift: 'runner' };

    expect(formFrom(waiter, DOOR_SHIFTS, DESK_NOW)).toMatchObject({
      shift: 'waiter',
      role: 'Can work the floor',
    });
    expect(formFrom(door, DOOR_SHIFTS, NIGHT_NOW)).toMatchObject({
      shift: null,
      role: 'Can check guests in',
    });
    expect(formFrom(full, DOOR_SHIFTS, DESK_NOW)).toMatchObject({
      shift: null,
      role: 'Can work the floor',
    });
  });

  it('opens the form only for a code naming a shift that is still there', () => {
    expect(newOpensForm({ ...CODE, shift: 'waiter' }, DOOR_SHIFTS)).toBe(true);
    expect(newOpensForm({ ...CODE, shift: 'gone' }, DOOR_SHIFTS)).toBe(false);
    expect(newOpensForm(CODE, DOOR_SHIFTS)).toBe(false);
  });
});
