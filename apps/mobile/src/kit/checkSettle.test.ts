import { describe, expect, it } from 'vitest';

import { HOLD_STARTS, type HoldEvent, holdAfter, settleTo } from './checkSettle.ts';

const after = (...events: HoldEvent[]) => events.reduce(holdAfter, HOLD_STARTS);
const dragged = { dragged: true, failed: false };

describe('settleTo (sc-126757, sc-137714)', () => {
  it('keeps the end of the conversation in view while no check is held', () => {
    expect(settleTo({ heldAtTop: false, hold: HOLD_STARTS, measured: true })).toBe('end');
    expect(settleTo({ heldAtTop: false, hold: dragged, measured: true })).toBe('end');
  });

  it('opens a held check at its top once it is measured', () => {
    expect(settleTo({ heldAtTop: true, hold: HOLD_STARTS, measured: true })).toBe('checkTop');
    expect(settleTo({ heldAtTop: true, hold: HOLD_STARTS, measured: false })).toBe('end');
  });

  it('leaves a held check where it was dragged', () => {
    expect(settleTo({ heldAtTop: true, hold: dragged, measured: true })).toBe('stays');
  });
});

describe('a press on the held check failing and pressed again (sc-134695)', () => {
  it('takes the check to its end when the press fails, where the line under its buttons is, even after a drag', () => {
    const failed = after({ kind: 'drag', kept: true }, { kind: 'pressFailed' });

    expect(settleTo({ heldAtTop: true, hold: failed, measured: true })).toBe('end');
  });

  it('keeps the check at its end while a retry waits, rather than jumping to its top', () => {
    const retry = after({ kind: 'pressFailed' }, { kind: 'pressAgain' });

    expect(settleTo({ heldAtTop: true, hold: retry, measured: true })).toBe('end');
  });

  it('keeps a drag made after the failure through the retry', () => {
    const retry = after(
      { kind: 'pressFailed' },
      { kind: 'drag', kept: true },
      { kind: 'pressAgain' },
    );

    expect(settleTo({ heldAtTop: true, hold: retry, measured: true })).toBe('stays');
  });

  it('takes the check back to its end when the retry fails too, dropping that drag', () => {
    const again = after(
      { kind: 'pressFailed' },
      { kind: 'drag', kept: true },
      { kind: 'pressAgain' },
      { kind: 'pressFailed' },
    );

    expect(settleTo({ heldAtTop: true, hold: again, measured: true })).toBe('end');
  });

  it('opens the next check at its top once the hold ends', () => {
    const next = after({ kind: 'pressFailed' }, { kind: 'holdChanged' }, { kind: 'holdChanged' });

    expect(settleTo({ heldAtTop: true, hold: next, measured: true })).toBe('checkTop');
  });
});

describe('holdAfter, the drag (sc-137714)', () => {
  it('counts a drag made while the check is held', () => {
    expect(after({ kind: 'drag', kept: true }).dragged).toBe(true);
  });

  it('does not count a drag made while writing, so Send still opens the check at its top', () => {
    const hold = after({ kind: 'drag', kept: false });

    expect(settleTo({ heldAtTop: true, hold, measured: true })).toBe('checkTop');
  });

  it('starts afresh as a hold starts or ends', () => {
    expect(after({ kind: 'drag', kept: true }, { kind: 'holdChanged' })).toEqual(HOLD_STARTS);
  });
});

describe('the whole page scrolling, a phone on its side with the keys up (sc-31556)', () => {
  const writing = { heldAtTop: false, measured: false };

  it('opens at Send, the end of the page, while the Message is typed', () => {
    const sideways = { footFirst: false };
    expect(settleTo({ ...writing, hold: HOLD_STARTS, sideways })).toBe('end');
  });

  it('shows the composer from its head for its refusal or the Subject', () => {
    const sideways = { footFirst: true };
    expect(settleTo({ ...writing, hold: HOLD_STARTS, sideways })).toBe('footTop');
  });

  it('stays at To once the host scrolls up to it, whatever lands meanwhile', () => {
    const hold = after({ kind: 'drag', kept: true });
    expect(settleTo({ ...writing, hold, sideways: { footFirst: false } })).toBe('stays');
    expect(settleTo({ ...writing, hold, sideways: { footFirst: true } })).toBe('stays');
  });

  it('still opens the check at its top after that scroll', () => {
    const hold = after({ kind: 'drag', kept: true }, { kind: 'holdChanged' });
    const check = { heldAtTop: true, measured: true, sideways: { footFirst: false } };
    expect(settleTo({ ...check, hold })).toBe('checkTop');
  });

  it('drops the scroll as the phone turns, the keys go or Send is refused, but not a failed press', () => {
    const hold = after(
      { kind: 'pressFailed' },
      { kind: 'drag', kept: true },
      { kind: 'settleAfresh' },
    );
    expect(hold).toEqual({ dragged: false, failed: true });
  });
});
