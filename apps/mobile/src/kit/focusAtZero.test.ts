import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  cancelWent,
  focusSettled,
  forgetFocusAtZero,
  takesFocus,
  watchFocusAtZero,
} from './focusAtZero.ts';

describe('at 0, the screen reader’s focus on Cancel goes to the message (sc-147622)', () => {
  afterEach(() => forgetFocusAtZero());

  it('gives the message the focus when its Cancel had it', () => {
    cancelWent('m_1', true);

    expect(takesFocus('m_1')).toBe(true);
    expect(takesFocus('m_2')).toBe(false);
  });

  it('leaves focus where it is when the Cancel did not have it', () => {
    cancelWent('m_1', false);

    expect(takesFocus('m_1')).toBe(false);
  });

  it('tells a bubble already on the screen, once, as the Cancel goes', () => {
    const told = vi.fn();
    const stop = watchFocusAtZero(told);
    cancelWent('m_1', true);
    cancelWent('m_1', true);
    stop();
    cancelWent('m_2', true);

    expect(told).toHaveBeenCalledOnce();
  });

  it('moves it no more once the message reads as sent', () => {
    cancelWent('m_1', true);
    focusSettled('m_1');

    expect(takesFocus('m_1')).toBe(false);
  });

  it('keeps it for the message when another one settles', () => {
    cancelWent('m_1', true);
    focusSettled('m_2');
    cancelWent('m_2', false);

    expect(takesFocus('m_1')).toBe(true);
  });
});
