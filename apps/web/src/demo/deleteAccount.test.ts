import { describe, expect, it } from 'vitest';

import {
  type Act,
  DRAWN,
  type DeleteState,
  type Flow,
  PUBLIC,
  RIGHT,
  type Typed,
  flowOf,
  fromAccount,
  fromNight,
  numberTrouble,
  press,
  sorted,
  viewOf,
} from './deleteAccount.ts';

const STATES = Object.keys(DRAWN) as DeleteState[];

function pressed(flow: Flow, ...presses: readonly [Act, Typed?][]): Flow {
  return presses.reduce<Flow>((now, [act, typed]) => {
    const next = press(now, act, typed);
    if (next == null) throw new Error(`${act} ended the flow`);

    return next;
  }, flow);
}

const wordsOf = (state: DeleteState): string => JSON.stringify(viewOf(flowOf(state)));

describe('deleting an account', () => {
  it('asks for the organisations first, and sends nothing while one is left', () => {
    const start = fromAccount();
    expect(start.step.at).toBe('orgs');
    expect(pressed(start, ['continue']).step).toMatchObject({ at: 'orgs', missed: 'ire' });
    expect(pressed(sorted(start, 'ire', 'Transferred'), ['continue']).step.at).toBe('prove');
  });

  it('goes from the password to two-factor, then Apple, then the last question', () => {
    const flow = {
      ...flowOf('delete-password'),
      who: { ...flowOf('delete-second').who, apple: true },
    };
    const second = pressed(flow, ['continue', { password: RIGHT.password }]);
    expect(second.step.at).toBe('second');
    const apple = pressed(second, ['continue', { code: RIGHT.second }]);
    expect(apple.step.at).toBe('apple');
    expect(pressed(apple, ['continue']).step.at).toBe('confirm');
    expect(pressed(apple, ['cantApple'], ['continue']).step.at).toBe('confirm');
  });

  it('does not ask for Apple twice', () => {
    expect(pressed(flowOf('delete-apple-only'), ['continue']).step.at).toBe('confirm');
  });

  it('takes a phone-only worker from the code to the receipt', () => {
    const code = pressed(fromNight(), ['continue']);
    expect(pressed(code, ['continue', { code: '123' }]).step).toMatchObject({ trouble: 'short' });
    const last = pressed(code, ['continue', { code: RIGHT.code }]);
    expect(viewOf(last).facts.join(' ')).not.toContain('organisation');
    expect(pressed(last, ['continue'], ['continue']).step.at).toBe('receipt');
  });

  it('ends with nothing changed on Keep my account and Cancel', () => {
    for (const state of STATES) expect(press(flowOf(state), 'keep')).toBeNull();
  });

  it.each(
    STATES.filter((state) => state.startsWith('receipt') || state.startsWith('phone-receipt')),
  )('never says a message was sent on %s', (state) => {
    expect(wordsOf(state)).not.toMatch(/emailed|we’ve sent|we sent/iu);
    expect(wordsOf(state)).toContain('Saturday, Jan 23');
  });

  it('offers "Can’t use this Apple Account" only on the Apple step', () => {
    const offering = STATES.filter((state) =>
      viewOf(flowOf(state)).quiet.some((each) => each.act === 'cantApple'),
    );
    expect(offering).toEqual(STATES.filter((state) => flowOf(state).step.at === 'apple'));
  });

  it('gives every Apple-linked receipt Apple’s steps, and no other receipt', () => {
    const apple = (state: Parameters<typeof flowOf>[0]) => viewOf(flowOf(state)).link;
    for (const state of ['receipt-apple', 'receipt-apple-blocked'] as const)
      expect(apple(state)).toEqual({
        before: 'If Soirely still appears in your Apple Account,',
        label: 'follow Apple’s steps to remove it',
        to: 'apple',
      });
    expect(apple('receipt')).toBeNull();
  });

  it('names the Terms on the last question for a phone-only account that accepted them', () => {
    const kept = (state: 'phone-confirm' | 'phone-confirm-terms') =>
      viewOf(flowOf(state)).lines.join(' ');
    expect(kept('phone-confirm')).not.toContain('Terms');
    expect(kept('phone-confirm-terms')).toContain('proof that you accepted the Terms');
    expect(kept('phone-confirm-terms')).toBe(viewOf(flowOf('delete-confirm')).lines.join(' '));
  });

  it('gives the summary no period for security records, and keeps the exceptions', () => {
    const summary = JSON.stringify(PUBLIC.summary);
    expect(summary).not.toContain('365');
    expect(summary).toContain('except on the records described below');
    expect(summary).toContain('unless the host takes you off the list sooner');
  });

  it('checks a mobile number before it sends', () => {
    expect(numberTrouble('')).toBe('blank');
    expect(numberTrouble('7700 900')).toBe('short');
    expect(numberTrouble('07700 900142')).toBeNull();
    expect(numberTrouble('7700 900142 88')).toBe('long');
  });
});
