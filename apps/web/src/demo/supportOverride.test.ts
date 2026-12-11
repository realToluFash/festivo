import { describe, expect, it } from 'vitest';

import {
  ADD_FORM,
  BLANK_OVERRIDE,
  INVALID_FORM,
  OVERRIDE_REFUSALS as R,
  SAMPLE_OVERRIDES,
  TAKEN_FORM,
  auditLine,
  checkOverride,
  endNow,
  endsWindow,
  overrideOf,
  overrideStateOf,
  planValueOf,
  valueWords,
} from './supportOverride.ts';

const TODAY = '2026-12-11';
const ACTIVE = SAMPLE_OVERRIDES.filter((one) => one.ended == null);

describe('Overrides on Billing in the support console (sc-147454)', () => {
  it('knows its states and nothing else', () => {
    expect(overrideStateOf('overrideAdd')).toBe('overrideAdd');
    expect(overrideStateOf('filled')).toBeNull();
  });

  it('takes an end date from tomorrow to 30 days from today', () => {
    expect(endsWindow(TODAY)).toEqual({ first: '2026-12-12', last: '2027-01-10' });
    const at = (ends: string) => checkOverride({ ...ADD_FORM, ends }, TODAY, []).ends;
    expect(at('2026-12-11')).toBe(R.early('2026-12-12'));
    expect(at('2026-12-01')).toBe(R.early('2026-12-12'));
    expect(at('2026-12-12')).toBeUndefined();
    expect(at('2027-01-10')).toBeUndefined();
    expect(at('2027-01-11')).toBe(R.late('2027-01-10'));
    expect(at('')).toBe(R.ends);
  });

  it('takes a whole number from 0 for a limit', () => {
    const value = (amount: string) => checkOverride({ ...ADD_FORM, amount }, TODAY, []).value;
    expect(value('0')).toBeUndefined();
    expect(value('12')).toBeUndefined();
    expect(value('')).toBe(R.amount);
    expect(value('2.5')).toBe(R.whole);
    expect(value('-1')).toBe(R.whole);
    expect(value('four')).toBe(R.whole);
  });

  it('takes On or Off for a feature', () => {
    const form = { ...ADD_FORM, target: 'feature:branding', amount: '' };
    expect(checkOverride(form, TODAY, []).value).toBe(R.switched);
    expect(checkOverride({ ...form, switched: 'on' }, TODAY, []).value).toBeUndefined();
  });

  it('refuses each missing field under it, and a second override of one thing', () => {
    expect(checkOverride(BLANK_OVERRIDE, TODAY, [])).toEqual({
      target: R.target,
      value: R.amount,
      ends: R.ends,
      reason: R.reason,
    });
    expect(checkOverride(INVALID_FORM, TODAY, ACTIVE)).toEqual({
      value: R.whole,
      ends: R.late('2027-01-10'),
      reason: R.reason,
    });
    expect(checkOverride(TAKEN_FORM, TODAY, ACTIVE)).toEqual({ target: R.taken });
    expect(checkOverride(ADD_FORM, TODAY, ACTIVE)).toEqual({});
  });

  it('reads the plan’s value from the catalogue', () => {
    expect(valueWords(planValueOf('free', { kind: 'limit', key: 'liveEvents' }))).toBe('2');
    expect(valueWords(planValueOf('enterprise', { kind: 'limit', key: 'seats' }))).toBe(
      'Unlimited',
    );
    expect(valueWords(planValueOf('free', { kind: 'feature', key: 'audit_log' }))).toBe('Off');
  });

  it('names Soirely support in the Audit log, never the agent', () => {
    const made = overrideOf(ADD_FORM, 'free', 'o5');
    expect(made?.value).toBe(4000);
    if (made == null) return;
    const added = auditLine(made);
    expect(added).toContain('Soirely support');
    expect(added).toContain('2,500 → 4,000, until 24 Dec 2026');
    expect(added).not.toContain(made.agent);
    const ended = auditLine(endNow(made, 'Sent early'));
    expect(ended).toContain('4,000 → 2,500 · Reason: Sent early');
    expect(ended).not.toContain(made.agent);
  });
});
