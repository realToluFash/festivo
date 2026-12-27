import { describe, expect, it } from 'vitest';

import { type CheckStep, type LeadsCheck, nextCheck } from './leadsCheck.ts';

const after = (start: LeadsCheck, ...steps: CheckStep[]) => steps.reduce(nextCheck, start);

describe('the list of what the person leads, before the Ask (sc-120407)', () => {
  it('checks on the first tap, and a second tap while it checks changes nothing', () => {
    expect(after('idle', 'tap')).toBe('checking');
    expect(after('idle', 'tap', 'tap')).toBe('checking');
  });

  it('rests once the list is in, ready to check again', () => {
    expect(after('idle', 'tap', 'in')).toBe('idle');
    expect(after('idle', 'tap', 'in', 'tap')).toBe('checking');
  });

  it('opens nothing from an answer that comes while it is not checking', () => {
    expect(after('idle', 'in')).toBe('idle');
    expect(after('idle', 'tap', 'left')).toBe('idle');
    expect(after('idle', 'tap', 'left', 'in')).toBe('idle');
  });
});
