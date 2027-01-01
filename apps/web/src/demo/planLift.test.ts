import { describe, expect, it } from 'vitest';

import { featureLifterOf, liftLine, lifterOf, planButtonLabel, planButtonOf } from './planLift.ts';

describe('the lowest plan that lifts a wall (sc-181860)', () => {
  it('takes the lowest plan above whose amount lets the action through', () => {
    expect(lifterOf('live', 'free', 3)).toBe('Solo');
    expect(lifterOf('live', 'free', 11)).toBe('Agency');
    expect(lifterOf('live', 'free', 31)).toBe('Enterprise');
    expect(lifterOf('live', 'solo', 11)).toBe('Agency');
    expect(lifterOf('live', 'agency', 31)).toBe('Enterprise');
    expect(lifterOf('people', 'free', 101)).toBe('Solo');
    expect(lifterOf('people', 'free', 5_000)).toBe('Solo');
    expect(lifterOf('seats', 'free', 4)).toBe('Agency');
    expect(lifterOf('seats', 'solo', 4)).toBe('Agency');
    expect(lifterOf('seats', 'free', 11)).toBe('Enterprise');
    expect(lifterOf('seats', 'agency', 11)).toBe('Enterprise');
  });

  it('writes the AC’s lines', () => {
    expect(liftLine('live', 'Solo')).toBe('Solo allows 10 live events at once.');
    expect(liftLine('live', 'Agency')).toBe('Agency allows 30 live events at once.');
    expect(liftLine('live', 'Enterprise')).toBe('Enterprise has no limit on live events.');
    expect(liftLine('people', 'Solo')).toBe('Solo allows 10,000 people per event.');
    expect(liftLine('people', 'Enterprise')).toBe('Enterprise allows 10,000 people per event.');
    expect(liftLine('seats', 'Agency')).toBe('Agency allows 10 team seats.');
    expect(liftLine('seats', 'Enterprise')).toBe('Enterprise has no limit on team seats.');
  });

  it('names the lowest plan with a feature, and no lock where the plan has it', () => {
    expect(featureLifterOf('margin', 'free')).toBe('Solo');
    expect(featureLifterOf('enquiries', 'free')).toBe('Solo');
    expect(featureLifterOf('margin', 'solo')).toBeNull();
    expect(featureLifterOf('branding', 'free')).toBe('Agency');
    expect(featureLifterOf('branding', 'solo')).toBe('Agency');
    expect(featureLifterOf('branding', 'agency')).toBeNull();
    expect(featureLifterOf('audit_log', 'agency')).toBe('Enterprise');
  });

  it('buys from Free, moves up from Solo, keeps Change plan for Enterprise, Talk to us where not sold', () => {
    expect(planButtonLabel(planButtonOf('Solo', 'free', true))).toBe('Buy Solo');
    expect(planButtonLabel(planButtonOf('Agency', 'free', true))).toBe('Buy Agency');
    expect(planButtonLabel(planButtonOf('Agency', 'solo', true))).toBe('Move to Agency…');
    expect(planButtonLabel(planButtonOf('Enterprise', 'agency', true))).toBe('Change plan');
    expect(planButtonLabel(planButtonOf('Solo', 'free', false))).toBe('Talk to us');
    expect(planButtonLabel(planButtonOf('Agency', 'solo', false))).toBe('Talk to us');
    expect(planButtonLabel(planButtonOf('Enterprise', 'free', false))).toBe('Change plan');
    expect(planButtonLabel(planButtonOf(null, 'free', true))).toBe('Change plan');
  });
});
