import { describe, expect, it } from 'vitest';

import {
  NOW,
  addDays,
  atLine,
  auditLine,
  checkExtend,
  daysOf,
  extended,
  started,
  trialFor,
  trialSampleFor,
  trialStateOf,
} from './supportTrial.ts';

describe('One Enterprise trial, extended once (sc-147457)', () => {
  it('knows its states and nothing else', () => {
    expect(trialStateOf('trialExtend')).toBe('trialExtend');
    expect(trialStateOf('filled')).toBeNull();
  });

  it('ends 30 days from the moment it starts, on manual with no card', () => {
    const { billing, trial } = started(trialSampleFor('trialStart'), 'Sales call', NOW);

    expect(trial).toEqual({ kind: 'on', ends: '2027-01-10T10:42:00Z', extendedBy: null });
    expect(billing.plan).toBe('enterprise');
    expect(billing.source).toBe('manual');
    expect(billing.interval).toBeNull();
    expect(billing.periodEnd).toBe('2027-01-10');
    expect(billing.history[0]?.agent?.reason).toBe('Sales call');
  });

  it('moves the end by the days given, once', () => {
    const on = { kind: 'on', ends: '2026-12-31T09:30:00Z', extendedBy: null } as const;
    const { billing, trial } = extended(trialSampleFor('trialOn'), on, 14, 'Board', NOW);

    expect(trial).toEqual({ kind: 'on', ends: '2027-01-14T09:30:00Z', extendedBy: 14 });
    expect(billing.periodEnd).toBe('2027-01-14');
    expect(billing.history[0]?.from).toBe('2026-12-31');
  });

  it('takes 1 to 30 whole days only', () => {
    expect(daysOf('1')).toBe(1);
    expect(daysOf(' 30 ')).toBe(30);
    expect(daysOf('0')).toBeNull();
    expect(daysOf('31')).toBeNull();
    expect(daysOf('2.5')).toBeNull();
    expect(daysOf('-3')).toBeNull();
    expect(daysOf('1,5')).toBeNull();
    expect(daysOf('3a')).toBeNull();
  });

  it('refuses under each field: no days, days outside 1 to 30, no reason', () => {
    expect(checkExtend({ days: '', reason: '' })).toEqual({
      days: 'Enter the number of days, from 1 to 30.',
      reason: 'Enter a reason.',
    });
    expect(checkExtend({ days: '45', reason: 'x' })).toEqual({
      days: 'Enter a whole number of days from 1 to 30.',
    });
    expect(checkExtend({ days: '14', reason: '  ' })).toEqual({ reason: 'Enter a reason.' });
    expect(checkExtend({ days: '14', reason: 'Board' })).toEqual({});
  });

  it('offers a trial only on Free, never twice', () => {
    expect(trialFor('trialStart', trialSampleFor('trialStart'))).toEqual({ kind: 'never' });
    expect(trialFor('trialHad', trialSampleFor('trialHad'))).toEqual({ kind: 'had' });
    expect(trialFor('trialPaid', trialSampleFor('trialPaid'))).toEqual({ kind: 'paid' });
    expect(trialFor('trialExtendedOnce', trialSampleFor('trialExtendedOnce'))).toMatchObject({
      kind: 'on',
      extendedBy: 14,
    });
  });

  it('opens the extended-once trial with its period and History moved together', () => {
    const billing = trialSampleFor('trialExtendedOnce');
    const trial = trialFor('trialExtendedOnce', billing);

    expect(billing.periodEnd).toBe('2027-01-14');
    expect(trial).toMatchObject({ ends: '2027-01-14T09:30:00Z' });
    expect(billing.history[0]).toMatchObject({
      kind: 'period_end',
      from: '2026-12-31',
      to: '2027-01-14',
    });
  });

  it('names Soirely support in the Audit log, never the agent', () => {
    const start = auditLine('start', null, '2027-01-10T10:42:00Z', 'Sales call');
    const extend = auditLine('extend', '2026-12-31T09:30:00Z', '2027-01-14T09:30:00Z', 'Board', 14);

    expect(start).toContain('Soirely support');
    expect(start).not.toContain('Ana Lima');
    expect(extend).toBe(
      'Extended the Enterprise trial by 14 days · Soirely support · ends 31 Dec 2026 → 14 Jan 2027 · Reason: Board',
    );
  });

  it('reads a moment in UTC on the 24-hour clock', () => {
    expect(atLine(addDays(NOW, 30))).toBe('10 Jan 2027, 10:42 UTC');
  });
});
