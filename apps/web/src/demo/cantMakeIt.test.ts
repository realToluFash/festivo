import { describe, expect, it } from 'vitest';

import {
  CM,
  bisiShifts,
  cantStart,
  graceShifts,
  lineOf,
  offered,
  pressOutcome,
  setMark,
  shiftLine,
  soonestFirst,
} from './cantMakeIt.ts';
import { coverageOf, markCant, samplePlan, unassign } from './shifts.ts';

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

describe('Can’t make it’s rules (sc-112434)', () => {
  it('writes sc-4333’s shift line: the end’s weekday only on another day', () => {
    expect(shiftLine(h(16, 30), h(21))).toBe('Saturday 16:30 to 21:00');
    expect(shiftLine(h(23), h(26))).toBe('Saturday 23:00 to Sunday 02:00');
    expect(shiftLine(h(17), h(24))).toBe('Saturday 17:00 to Sunday 00:00');
  });

  it('adds the date on an event over seven days', () => {
    expect(shiftLine(h(24 * 8 + 9), h(24 * 8 + 17), true)).toBe('Sunday 15 Nov 09:00 to 17:00');
  });

  it('asks the question in the settled English', () => {
    const [door] = bisiShifts();
    expect(CM.question('Lumen Feiras', 'Door', lineOf(door!))).toBe(
      'Tell Lumen Feiras you can’t make your Door shift, Saturday 16:30 to 21:00?',
    );
  });

  it('lists the shifts soonest first and marks each on its own', () => {
    const shifts = soonestFirst([...bisiShifts()].reverse());
    expect(shifts.map((one) => one.id)).toEqual(['door1', 'door2']);
    const marked = setMark(shifts, 'door2', true);
    expect(marked.map((one) => one.marked)).toEqual([false, true]);
  });

  it('offers nothing after the start or once Finished, and refuses a press with the right words', () => {
    const [shift] = graceShifts();
    expect(offered(shift!, false)).toBe(true);
    expect(offered({ ...shift!, started: true }, false)).toBe(false);
    expect(offered(shift!, true)).toBe(false);
    expect(pressOutcome(shift!, { startedNow: true, overNow: false })).toEqual({
      kind: 'refused',
      words: CM.started,
    });
    expect(pressOutcome(shift!, { startedNow: false, overNow: true })).toEqual({
      kind: 'refused',
      words: CM.over,
    });
    expect(pressOutcome(shift!, { startedNow: false, overNow: false })).toEqual({ kind: 'saved' });
  });

  it('falls back to the closed page for an unknown state', () => {
    expect(cantStart('nope').where).toBe('closed');
    expect(cantStart('openTwo').shifts).toHaveLength(2);
    expect(cantStart('openThree').shifts).toHaveLength(3);
    expect(cantStart('closedSignedOutMarked')).toMatchObject({ signedIn: false });
    expect(cantStart('closedSignedOutMarked').shifts.map((one) => one.marked)).toEqual([
      true,
      false,
    ]);
  });
});

describe('Coverage with a place marked Can’t make it (sc-112434)', () => {
  const door = (plan: ReturnType<typeof samplePlan>) =>
    coverageOf(plan).find((one) => one.job.id === 'door')!;

  it('counts the shift one short, keeps the person on it, and puts it back on unmark', () => {
    const plan = samplePlan();
    expect(door(plan).gaps).toEqual([]);
    const marked = markCant(plan, 'door1', 'tolu', true);
    expect(door(marked).gaps).toEqual([{ start: h(16, 30), end: h(21), short: 1 }]);
    expect(marked.shifts.find((one) => one.id === 'door1')!.people).toContain('tolu');
    expect(door(markCant(marked, 'door1', 'tolu', false)).gaps).toEqual([]);
  });

  it('clears the mark with the assignment on unassign', () => {
    const marked = markCant(samplePlan(), 'door1', 'tolu', true);
    expect(unassign(marked, 'door1', 'tolu').cant).toEqual([]);
  });
});
