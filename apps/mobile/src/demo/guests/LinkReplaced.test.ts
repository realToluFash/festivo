import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { type GuestsState, areaStart, guestOf, roleOf } from './GuestsModel.ts';
import { TODAY } from './GuestsSample.ts';
import {
  type Replacements,
  reopened,
  replacedNow,
  replacementShown,
  sendPressed,
} from './LinkReplaced.ts';

const SENT_BEFORE: Replacements = {
  kwame: { day: '2026-10-19', notice: 'sent' },
  emeka: { day: '2026-10-20', notice: 'unsent' },
};

describe('the Link replaced row (sc-203099)', () => {
  it('opens on one of five notices, each in its own words', () => {
    const states = [
      'replaced',
      'replacedPending',
      'replacedSent',
      'replacedNotSent',
      'replacedUnknown',
    ] as const satisfies readonly GuestsState[];
    const notices = states.map((state) => areaStart(state).replaced?.notice);

    expect(notices).toEqual(['unsent', 'pending', 'sent', 'notSent', 'unknown']);
    expect(new Set(Object.values(en.guestList.linkReplacementNotice)).size).toBe(5);
    expect(states.map((state) => guestOf(state))).toEqual(states.map(() => 'kwame'));
  });

  it('is absent for a guest whose link was never replaced, and for a member who can only view', () => {
    const { replaced } = areaStart('replacedViewer');

    expect(areaStart('guest').replaced).toBeNull();
    expect(replacementShown(undefined, true)).toBeNull();
    expect(roleOf('replacedViewer')).toBe('viewer');
    expect(replaced).not.toBeNull();
    expect(replacementShown(replaced ?? undefined, false)).toBeNull();
  });

  it('starts again at not sent when the link is replaced after a sent one, and leaves other guests alone', () => {
    const all = replacedNow(SENT_BEFORE, 'kwame', TODAY);

    expect(all.kwame).toEqual({ day: TODAY, notice: 'unsent' });
    expect(all.emeka).toEqual(SENT_BEFORE.emeka);
  });

  it('waits after Send, and has gone by the time the details open again', () => {
    const waiting = sendPressed(replacedNow({}, 'kwame', TODAY), 'kwame');

    expect(waiting.kwame?.notice).toBe('pending');
    expect(reopened(waiting, 'kwame').kwame).toEqual({ day: TODAY, notice: 'sent' });
  });

  it('keeps an unsent notice unsent however often the details open again', () => {
    const all = replacedNow({}, 'kwame', TODAY);

    expect(reopened(reopened(all, 'kwame'), 'kwame')).toBe(all);
    expect(sendPressed(all, 'emeka')).toBe(all);
  });
});
