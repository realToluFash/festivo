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
  liftable,
  overrideOf,
  overrideStateOf,
  planValueOf,
  targetId,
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
    const at = (ends: string) =>
      checkOverride({ ...ADD_FORM, ends }, 'free', TODAY, [], false).ends;
    expect(at('2026-12-11')).toBe(R.early('2026-12-12'));
    expect(at('2026-12-01')).toBe(R.early('2026-12-12'));
    expect(at('2026-12-12')).toBeUndefined();
    expect(at('2027-01-10')).toBeUndefined();
    expect(at('2027-01-11')).toBe(R.late('2027-01-10'));
    expect(at('')).toBe(R.ends);
  });

  it('takes only a whole number more than the plan’s value for a limit', () => {
    const value = (amount: string) =>
      checkOverride({ ...ADD_FORM, amount }, 'free', TODAY, [], false).value;
    expect(value('2501')).toBeUndefined();
    expect(value('4000')).toBeUndefined();
    expect(value('2500')).toBe(R.more('2,500'));
    expect(value('1')).toBe(R.more('2,500'));
    expect(value('0')).toBe(R.more('2,500'));
    expect(value('')).toBe(R.amount);
    expect(value('2.5')).toBe(R.whole);
    expect(value('-1')).toBe(R.whole);
    expect(value('four')).toBe(R.whole);
    expect(value('4,000')).toBeUndefined();
    expect(value('4 000')).toBeUndefined();
    expect(value('2,500')).toBe(R.more('2,500'));
    expect(value('4.000')).toBe(R.whole);
    expect(value('40,00')).toBe(R.whole);
    expect(value('4k')).toBe(R.whole);
  });

  it('offers only what the plan caps or has Off', () => {
    const free = liftable('free', false);
    expect(free.limits.map(targetId)).toContain('limit:liveEvents');
    expect(free.limits.map(targetId)).not.toContain('limit:credits');
    expect(free.features.map(targetId)).toContain('feature:audit_log');
    const enterprise = liftable('enterprise', false);
    expect(enterprise.limits.map(targetId)).toEqual([
      'limit:emails',
      'limit:assistant',
      'limit:storageGb',
    ]);
    expect(enterprise.features).toEqual([]);
    for (const plan of ['free', 'enterprise'] as const) {
      for (const one of [...liftable(plan, false).limits, ...liftable(plan, false).features]) {
        expect([true, 'unlimited']).not.toContain(planValueOf(plan, one));
      }
    }
  });

  it('leaves Guest data deletion out for an organisation never on Enterprise (sc-150569)', () => {
    const features = (neverEnterprise: boolean) =>
      liftable('free', neverEnterprise).features.map(targetId);
    expect(features(true)).toEqual([
      'feature:email_domains',
      'feature:audit_log',
      'feature:margin',
      'feature:branding',
      'feature:api',
      'feature:enquiries',
    ]);
    expect(features(false)).toContain('feature:guest_data_deletion');
    const deletion = { ...ADD_FORM, target: 'feature:guest_data_deletion', amount: '' };
    expect(checkOverride(deletion, 'free', TODAY, [], true).target).toBe(R.target);
    expect(overrideOf(deletion, 'free', 'o5', true)).toBeNull();
    expect(checkOverride(deletion, 'free', TODAY, [], false).target).toBeUndefined();
  });

  it('refuses a limit the plan leaves unlimited and a feature it has On', () => {
    const seats = { ...ADD_FORM, target: 'limit:seats', amount: '5' };
    expect(checkOverride(seats, 'enterprise', TODAY, [], false).target).toBe(R.target);
    expect(overrideOf(seats, 'enterprise', 'o5', false)).toBeNull();
    const branding = { ...ADD_FORM, target: 'feature:branding', amount: '' };
    expect(checkOverride(branding, 'enterprise', TODAY, [], false).target).toBe(R.target);
  });

  it('refuses an override of Credits each month and saves nothing', () => {
    const credits = { ...ADD_FORM, target: 'limit:credits', amount: '500' };
    expect(checkOverride(credits, 'free', TODAY, [], false).target).toBe(R.target);
    expect(overrideOf(credits, 'free', 'o5', false)).toBeNull();
  });

  it('turns a feature On with nothing to choose', () => {
    const form = { ...ADD_FORM, target: 'feature:branding', amount: '' };
    expect(checkOverride(form, 'free', TODAY, [], false)).toEqual({});
    expect(overrideOf(form, 'free', 'o5', false)?.value).toBe(true);
  });

  it('refuses each missing field under it, and a second override of one thing', () => {
    expect(checkOverride(BLANK_OVERRIDE, 'free', TODAY, [], false)).toEqual({
      target: R.target,
      value: R.amount,
      ends: R.ends,
      reason: R.reason,
    });
    expect(checkOverride(INVALID_FORM, 'free', TODAY, ACTIVE, false)).toEqual({
      value: R.more('2,500'),
      ends: R.late('2027-01-10'),
      reason: R.reason,
    });
    expect(checkOverride(TAKEN_FORM, 'free', TODAY, ACTIVE, false)).toEqual({ target: R.taken });
    expect(checkOverride(ADD_FORM, 'free', TODAY, ACTIVE, false)).toEqual({});
  });

  it('reads the plan’s value from the catalogue', () => {
    expect(valueWords(planValueOf('free', { kind: 'limit', key: 'liveEvents' }))).toBe('2');
    expect(valueWords(planValueOf('enterprise', { kind: 'limit', key: 'seats' }))).toBe(
      'Unlimited',
    );
    expect(valueWords(planValueOf('free', { kind: 'feature', key: 'audit_log' }))).toBe('Off');
  });

  it('names Soirely support in the Audit log, never the agent', () => {
    const made = overrideOf(ADD_FORM, 'free', 'o5', false);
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
