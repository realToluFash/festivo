import { describe, expect, it } from 'vitest';

import { type LeadsCheck, answered, rested, tapped, triedAgain } from './leadsCheck.ts';

type Answer = 'in' | 'failed';
const idle: LeadsCheck<Answer> = { state: 'idle' };

describe('the list of what the person leads, before the Ask (sc-120407)', () => {
  it('checks on the first tap, and a second tap while it checks changes nothing', () => {
    expect(tapped(idle)).toEqual({ state: 'checking' });
    expect(tapped(tapped(idle))).toEqual({ state: 'checking' });
  });

  it('opens the Ask once the answer is in, and a tap then opens no second one', () => {
    const open = answered(tapped(idle), 'in');

    expect(open).toEqual({ state: 'answered', answer: 'in' });
    expect(tapped(open)).toBe(open);
  });

  it('opens nothing from an answer that comes after the check was left', () => {
    expect(answered(idle, 'in')).toEqual(idle);
    expect(answered(rested<Answer>(), 'failed')).toEqual(idle);
  });

  it('checks on the row again from Try again, closing the failed Ask', () => {
    expect(triedAgain(answered(tapped(idle), 'failed'))).toEqual({ state: 'checking' });
    expect(triedAgain(idle)).toEqual(idle);
  });
});
