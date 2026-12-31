import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { answered, checkFrom, left, tapped, triedAgain } from './leadsCheck.ts';

describe('Leave and Remove check what the person leads before their Ask (sc-120407)', () => {
  it('checks on the first tap and ignores a second while it checks', () => {
    expect(tapped('idle')).toBe('checking');
    expect(tapped('checking')).toBe('checking');
    expect(tapped('notLoaded')).toBe('notLoaded');
  });

  it('opens the Ask whole only once the list is in', () => {
    expect(answered('checking', true)).toEqual({ check: 'idle', opens: true });
    expect(answered('checking', false)).toEqual({ check: 'notLoaded', opens: false });
  });

  it('opens nothing for a check that no longer runs', () => {
    expect(answered('idle', true)).toEqual({ check: 'idle', opens: false });
    expect(answered(left('checking'), true)).toEqual({ check: 'idle', opens: false });
  });

  it('makes Try again the first tap again, never the Ask growing in place', () => {
    expect(triedAgain('notLoaded')).toBe('checking');
    expect(triedAgain('idle')).toBe('idle');
  });

  it('leaves a failed Ask open when the person goes nowhere', () => {
    expect(left('notLoaded')).toBe('notLoaded');
    expect(checkFrom(null)).toBe('idle');
    expect(checkFrom('checking')).toBe('checking');
  });

  it('keeps the demo Remove opener wrapped while it checks', () => {
    const person = readFileSync(new URL('./MembersPerson.tsx', import.meta.url), 'utf8');
    const remove = person
      .match(/<TextAction\b[\s\S]*?\/>/gu)
      ?.find((action) => action.includes('testID="members.remove"'));

    expect(remove).toMatch(/^\s+wraps\s*$/mu);
  });
});
