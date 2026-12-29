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
  masked,
  numberTrouble,
  press,
  receiptOf,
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

  it.each([
    ['delete-apple', 'receipt-apple'],
    ['delete-apple-only', 'receipt-apple'],
    ['delete-apple-cant', 'receipt-apple'],
    ['delete-password', 'receipt'],
    ['delete-sso', 'receipt-sso'],
    ['phone-send', 'phone-receipt'],
    ['phone-receipt-blocked', 'phone-receipt-blocked'],
  ] as const)('ends %s on the receipt %s', (from, receipt) => {
    expect(receiptOf(flowOf(from).who)).toBe(receipt);
    expect(viewOf(flowOf(receipt)).link != null).toBe(flowOf(from).who.apple);
  });

  it('counts the wait for a new code down, then sends one and waits again', () => {
    let flow = flowOf('phone-code');
    const again = () => viewOf(flow).quiet.find((each) => each.act === 'sendNew');
    expect(again()).toEqual({ label: 'Send a new code in 0:42', act: 'sendNew', off: true });
    expect(press(flow, 'sendNew', { code: '48' })).toBe(flow);
    for (let second = 0; second < 42; second += 1) flow = press(flow, 'tick') ?? flow;
    expect(again()).toEqual({ label: 'Send a new code', act: 'sendNew', off: false });
    flow = press(flow, 'sendNew') ?? flow;
    expect(again()).toMatchObject({ label: 'Send a new code in 1:00', off: true });
  });

  it('checks the code and the new password before it sets one, then takes that password', () => {
    const start = flowOf('delete-set-password');
    const errors = (typed: Typed) => {
      const next = press(start, 'continue', typed);

      return next == null ? [] : viewOf(next).fields.map((field) => field.error);
    };
    expect(errors({})).toEqual(['Enter the 6-digit code from the email.', 'Enter a new password.']);
    expect(errors({ code: RIGHT.code, newPassword: 'abc' })).toEqual([
      null,
      'Use at least 15 characters.',
    ]);
    const mine = 'a password of my own';
    const set = press(start, 'continue', { code: RIGHT.code, newPassword: mine });
    expect(set?.step.at).toBe('prove');
    expect(set == null ? null : press(set, 'continue', { password: mine })?.step.at).toBe(
      'confirm',
    );
  });

  it('takes a phone-only worker from the resting public page to the receipt', () => {
    const number = pressed(flowOf('start'), ['useNumber']);
    const code = pressed(number, ['continue', { contact: masked('+44', '07700 900142') }]);
    expect(viewOf(code).lines).toEqual(['We sent a code to +44 ••• ••• 0142.']);
    const last = pressed(code, ['continue', { code: RIGHT.code }]);
    expect(viewOf(last).facts.join(' ')).not.toContain('organisation');
    expect(viewOf(last).lines.join(' ')).not.toContain('Terms');
    const receipt = pressed(last, ['continue'], ['continue']);
    expect(viewOf(receipt).lines).toContain(
      'When it is gone, we’ll send one message to +44 ••• ••• 0142.',
    );
  });

  it.each(['unknown-google', 'unknown-apple', 'unknown-work', 'unknown-number'] as const)(
    'opens either way in at the first press on %s, for the right person',
    (state) => {
      const signIn = pressed(flowOf(state), ['signIn']);
      expect(signIn).toMatchObject({ step: { at: 'signIn' }, who: { way: 'password' } });
      const number = pressed(flowOf(state), ['useNumber']);
      expect(number).toMatchObject({ step: { at: 'number' }, who: { way: 'phone' } });
    },
  );

  it('keeps the proof given on the public page, and never opens a session', () => {
    const signIn = pressed(flowOf('start'), ['signIn']);
    const orgs = pressed(signIn, ['continue', { password: RIGHT.password }]);
    expect(orgs).toMatchObject({ step: { at: 'orgs' }, open: true });
    const last = pressed(sorted(orgs, 'ire', 'Deleted'), ['continue']);
    expect(last).toMatchObject({ step: { at: 'confirm' }, open: true });
  });

  it('asks for two-factor, then the organisations, then Apple on the public page', () => {
    const { who } = flowOf('delete-second');
    const flow = { ...fromAccount(), who: { ...who, apple: true }, open: true };
    const second: Flow = { ...flow, step: { at: 'second', trouble: null, key: false } };
    const orgs = pressed(second, ['continue', { code: RIGHT.second }]);
    expect(orgs.step.at).toBe('orgs');
    expect(pressed(sorted(orgs, 'ire', 'Deleted'), ['continue']).step.at).toBe('apple');
  });

  it('gives the receipt Apple’s steps after signing in with Apple on the public page', () => {
    const orgs = pressed(flowOf('sign-in'), ['apple']);
    const last = pressed(sorted(orgs, 'ire', 'Deleted'), ['continue']);
    expect(viewOf(pressed(last, ['continue'], ['continue'])).link?.to).toBe('apple');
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
    expect(numberTrouble('', 'GB')).toBe('blank');
    expect(numberTrouble('7700 90', 'GB')).toBe('short');
    expect(numberTrouble('07700 900142', 'GB')).toBeNull();
    expect(numberTrouble('7700 900142 88', 'GB')).toBe('long');
    expect(numberTrouble('06 12 34 56', 'FR')).toBe('short');
    expect(numberTrouble('06 12 34 56 78 9', 'FR')).toBe('long');
  });

  it.each([
    ['FR', '06 12 34 56 78'],
    ['ES', '612 34 56 78'],
    ['IE', '085 012 3456'],
    ['PT', '912 345 678'],
    ['GH', '023 123 4567'],
    ['DE', '01512 3456789'],
  ])('takes a number of the length %s uses', (country, number) => {
    expect(numberTrouble(number, country)).toBeNull();
  });
});
