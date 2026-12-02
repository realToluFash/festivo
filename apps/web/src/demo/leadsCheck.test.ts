import { describe, expect, it } from 'vitest';

import { type CheckStep, type LeadsCheck, nextCheck } from './leadsCheck.ts';

const after = (start: LeadsCheck, ...steps: CheckStep[]) => steps.reduce(nextCheck, start);

describe('the list of what the person leads, before the Ask (sc-120407)', () => {
  it('checks on the first tap, and a second tap while it checks changes nothing', () => {
    expect(after('idle', 'tap')).toBe('checking');
    expect(after('idle', 'tap', 'tap')).toBe('checking');
  });

  it('opens the Ask whole once the list is in, or failed when it does not come', () => {
    expect(after('idle', 'tap', 'in')).toBe('in');
    expect(after('idle', 'tap', 'failed')).toBe('notLoaded');
  });

  it('opens nothing from an answer that comes while it is not checking', () => {
    expect(after('idle', 'in')).toBe('idle');
    expect(after('idle', 'failed')).toBe('idle');
    expect(after('idle', 'tap', 'left', 'in')).toBe('idle');
  });

  it('checks again from the failed Ask, as at the first tap', () => {
    expect(after('notLoaded', 'tryAgain')).toBe('checking');
    expect(after('notLoaded', 'tryAgain', 'in')).toBe('in');
    expect(after('in', 'tryAgain')).toBe('in');
  });

  it('closes from anywhere', () => {
    for (const start of ['checking', 'in', 'notLoaded'] as const)
      expect(after(start, 'close')).toBe('idle');
  });
});
