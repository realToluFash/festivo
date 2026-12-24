import { describe, expect, it } from 'vitest';

import {
  ADD_CHECK_STATES,
  ADD_CONFIRMED_STATES,
  afterAnswer,
  cancelAsk,
  checkStartOf,
  confirmedOf,
  holds,
  withConfirmed,
} from './AddCheck.ts';
import { ADD_STATES, GUESTS_STATES, areaStart } from './GuestsModel.ts';
import { GUESTS } from './GuestsSample.ts';

describe('Add guest when its answer was lost (sc-190497)', () => {
  it('opens each check state on Add guest, and each confirmed state on Guests', () => {
    for (const state of ADD_CHECK_STATES) {
      expect(ADD_STATES).toContain(state);
      expect(areaStart(state).overlay).toBe('add');
    }
    for (const state of ADD_CONFIRMED_STATES) {
      expect(GUESTS_STATES).toContain(state);
      expect(areaStart(state).overlay).toBeNull();
    }
  });

  it('holds the submission while nothing has answered, and gives the form back only on a refusal', () => {
    expect(holds('checking')).toBe(true);
    expect(holds('resending')).toBe(true);
    expect(holds('unconfirmed')).toBe(true);
    expect(holds('refused')).toBe(false);
    expect(holds(null)).toBe(false);
  });

  it('never reads a missing answer as not added', () => {
    expect(afterAnswer('added')).toBe('confirmed');
    expect(afterAnswer('refused')).toBe('refused');
    expect(afterAnswer('unknown')).toBe('unconfirmed');
  });

  it('offers Send again only where the same submission can be sent safely', () => {
    expect(checkStartOf('addUnconfirmed')?.resends).toBe(true);
    expect(checkStartOf('addUnconfirmedNoResend')?.resends).toBe(false);
    expect(checkStartOf('addCheckRefused')?.sent.companions).toHaveLength(2);
    expect(checkStartOf('add')).toBeNull();
  });

  it('lists the confirmed guest once, beside a guest of the same name', () => {
    const marta = confirmedOf('addConfirmedSame');
    const once = withConfirmed(withConfirmed(GUESTS, marta), marta);
    expect(once).toHaveLength(GUESTS.length + 1);
    expect(once.filter((g) => g.name === 'Marta Silva')).toHaveLength(2);
    expect(confirmedOf('addConfirmed')?.companions).toHaveLength(2);
  });

  it('never asks to discard on Cancel while the submission is held, whatever is in the fields', () => {
    for (const state of ['addChecking', 'addUnconfirmed', 'addUnconfirmedNoResend']) {
      const start = checkStartOf(state);
      expect(start).not.toBeNull();
      const held = holds(start?.check ?? null);
      expect(held).toBe(true);
      expect(cancelAsk(held, true)).toBe('leaveHeld');
      expect(cancelAsk(held, false)).toBe('leaveHeld');
    }
    expect(cancelAsk(holds(null), true)).toBe('discard');
    expect(cancelAsk(holds(null), false)).toBeNull();
  });
});
