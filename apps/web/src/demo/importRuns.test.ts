import { describe, expect, it } from 'vitest';

import { CLOCKS, sampleEvent } from './events.ts';
import { IMPORT_PAGES } from './guestImport.ts';
import { WEDDING } from './guests.ts';
import {
  ARRIVED_RUN,
  PLAIN_RUN,
  RUNS,
  RUNS_STATES,
  RW,
  type Run,
  deadlineOf,
  leftOut,
  newestFirst,
  reverseRun,
  runState,
  runsStart,
  toRemove,
  undoReverse,
  when,
} from './importRuns.ts';

const event = sampleEvent(WEDDING);
if (event == null) throw new Error('no wedding');
const START = event.startsAt;

function run(id: string): Run {
  const found = RUNS.find((one) => one.id === id);
  if (found == null) throw new Error(id);

  return found;
}

const kinds = (now: Date) =>
  Object.fromEntries(newestFirst(RUNS).map((one) => [one.id, runState(one, now, START)]));

describe('Imports so far (sc-3783)', () => {
  it('ends at 30 days to the minute, or at the start when that comes first', () => {
    const early: Run = { ...run(PLAIN_RUN), ranAt: '2026-09-01T10:00:00Z' };

    expect(deadlineOf(early, START)).toEqual({
      at: new Date('2026-10-01T10:00:00Z'),
      why: 'days',
    });
    expect(deadlineOf(run(PLAIN_RUN), START)).toEqual({ at: new Date(START), why: 'start' });
    expect(runState(early, new Date('2026-10-01T09:59:00Z'), START).kind).toBe('reversible');
    expect(runState(early, new Date('2026-10-01T10:00:00Z'), START)).toEqual({
      kind: 'late',
      why: 'days',
    });
  });

  it('gives each sample run the state its link names', () => {
    expect(kinds(CLOCKS.rest)).toMatchObject({
      'run-6': { kind: 'reversible', why: 'start' },
      'run-5': { kind: 'reversible', why: 'start' },
      'run-4': { kind: 'nothing' },
      'run-3': { kind: 'reversed' },
      'run-2': { kind: 'reversible', why: 'start' },
      'run-1': { kind: 'late', why: 'days' },
    });
    expect(run('run-2').by).toBeNull();
    expect(kinds(new Date(START))).toMatchObject({
      'run-6': { kind: 'late', why: 'start' },
      'run-4': { kind: 'late', why: 'start' },
      'run-1': { kind: 'late', why: 'days' },
    });
  });

  it('removes what the run created, less the arrived and those removed by hand', () => {
    expect(toRemove(run(ARRIVED_RUN))).toBe(10);
    expect(toRemove(run(PLAIN_RUN))).toBe(59);
    expect(toRemove(run('run-4'))).toBe(0);
  });

  it('counts every row read once: created, updated or left out', () => {
    for (const one of RUNS) {
      expect(one.created + one.updated + leftOut(one)).toBe(one.read);
    }
  });

  it('reverses to Reversed with its counts, and Undo puts back the same deadline', () => {
    const before = run(ARRIVED_RUN);
    const reversed = reverseRun(before, CLOCKS.rest, 'Adaeze Obi');

    expect(reversed.reversed).toMatchObject({ removed: 10, kept: 2, by: 'Adaeze Obi' });
    expect(runState(undoReverse(reversed), CLOCKS.rest, START)).toEqual(
      runState(before, CLOCKS.rest, START),
    );
  });

  it('shows Updated only when a run updated anyone', () => {
    expect(RW.counts(run(ARRIVED_RUN))).toContain('3 updated');
    expect(RW.counts(run(PLAIN_RUN))).not.toContain('updated');
  });

  it('writes the moment in the event’s time zone, 24-hour, the year only when not this one', () => {
    expect(when(new Date('2026-11-02T20:15:00Z'), 'Europe/London', CLOCKS.rest)).toBe(
      '2 Nov, 20:15',
    );
    expect(when(new Date('2025-11-02T20:15:00Z'), 'Europe/London', CLOCKS.rest)).toMatch(
      /2025, 20:15$/u,
    );
  });

  it('links every state from the demo’s home', () => {
    const linked = IMPORT_PAGES.flatMap((page) => page.states.map((state) => state.to));

    for (const state of RUNS_STATES) {
      expect(linked).toContain(`/demo/guests/import?state=${state}`);
      expect(runsStart(state, CLOCKS.rest).runs.length).toBeGreaterThan(0);
    }
    expect(runsStart('file', CLOCKS.rest).runs).toEqual([]);
  });
});
