import { describe, expect, it } from 'vitest';

import { GOOGLE_BOARDS, accountsOn, afterChosen, googleStateOf } from './googleChooser.ts';

describe('Google on Android in the demo (sc-554)', () => {
  it('takes only the states it draws', () => {
    expect(googleStateOf('none')).toBe('none');
    expect(googleStateOf('nonsense')).toBeNull();
    expect(googleStateOf(undefined)).toBeNull();
  });

  it('offers no account until one is added on a device with none', () => {
    expect(accountsOn('none')).toHaveLength(0);
    expect(accountsOn('chooser').length).toBeGreaterThan(0);
  });

  it('lands a first link on Today with the notice, and a new account in onboarding', () => {
    expect(afterChosen('linked')).toBe('/demo/today?linked=google');
    expect(afterChosen('chooser')).toBe('/demo/organisation?via=google');
    expect(afterChosen('none')).toBe('/demo/organisation?via=google');
  });

  it('keeps a refused token on welcome', () => {
    expect(afterChosen('refused')).toBeNull();
  });

  it('draws a board for every state', () => {
    const named = GOOGLE_BOARDS.map((board) =>
      new URL(board.href, 'https://demo').searchParams.get('google'),
    );
    expect(new Set(named)).toEqual(new Set(['chooser', 'none', 'noPlay', 'refused', 'linked']));
  });

  it('draws the no-Play-services notice on welcome and on sign-in', () => {
    const noPlay = GOOGLE_BOARDS.filter((board) => board.href.includes('google=noPlay'));
    expect(noPlay.map((board) => new URL(board.href, 'https://demo').pathname)).toEqual([
      '/demo/welcome',
      '/demo/sign-in',
    ]);
  });
});
