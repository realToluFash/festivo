import { describe, expect, it } from 'vitest';

import {
  type Act,
  DELETE_BOARDS,
  type Flow,
  RIGHT,
  deleteFromNight,
  deleteStart,
  fromAccount,
  fromNight,
  press,
  sorted,
  statesAt,
  flowOf,
  viewOf,
} from './deleteAccountModel.ts';

const after = (flow: Flow | null, act: Act, typed = {}): Flow | null =>
  flow == null ? null : press(flow, act, typed);

describe('Delete your account in the app', () => {
  it('goes from the only owner’s organisation to the receipt', () => {
    let flow = press(fromAccount(), 'continue');
    expect(flow?.step).toMatchObject({ at: 'orgs', missed: 'ire' });
    if (flow != null) flow = press(sorted(flow, 'ire', 'Transferred'), 'continue');
    expect(flow?.step.at).toBe('prove');
    flow = after(flow, 'continue', { password: RIGHT.password });
    expect(flow?.step.at).toBe('confirm');
    flow = after(after(flow, 'continue'), 'continue');
    expect(flow?.step.at).toBe('receipt');
  });

  it('goes from My night by a code to the masked number, with no field for another', () => {
    const first = fromNight();
    expect(viewOf(first).fields).toEqual([]);
    const code = press(first, 'continue');
    expect(after(code, 'continue', { code: '111111' })?.step).toMatchObject({ trouble: 'wrong' });
    expect(after(code, 'continue', { code: RIGHT.code })?.step.at).toBe('confirm');
  });

  it('ends with nothing changed when it is cancelled at any step', () => {
    for (const place of ['account', 'staff'] as const)
      for (const { state } of statesAt(place)) expect(press(flowOf(state), 'keep')).toBeNull();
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

  it('opens each state only on the page that holds it', () => {
    expect(deleteStart('delete-confirm')?.step.at).toBe('confirm');
    expect(deleteStart('phone-confirm')).toBeNull();
    expect(deleteFromNight('phone-confirm')?.step.at).toBe('confirm');
    expect(deleteFromNight('delete-confirm')).toBeNull();
    expect(new Set(DELETE_BOARDS.map((board) => board.href)).size).toBe(DELETE_BOARDS.length);
  });

  it('never promises an email for the receipt, nor a period for the security record', () => {
    for (const place of ['account', 'staff'] as const)
      for (const { state } of statesAt(place)) {
        const words = JSON.stringify(viewOf(flowOf(state)));
        expect(words).not.toMatch(/we’ve emailed|365|Apple access has been removed/iu);
      }
  });
});
