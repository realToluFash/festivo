import { describe, expect, it } from 'vitest';

import {
  PICK_FOCUS_STALE_MS,
  pickFocusBackMs,
  pickFocusStillDue,
  fieldToBlur,
  focusBackMs,
  holdEnds,
  INPUT_FOCUS_TAKEN_MS,
  scrollAsked,
  stepCloseSteps,
  stepOpenSteps,
  switcherFocusBack,
  TALKBACK_FOCUS_BACK_MS,
  TALKBACK_FOCUS_TAKEN_MS,
} from './focusBack.ts';

const TALKBACK_OWN_FOCUS_SOONEST_MS = 140;

describe('focus going back to a step’s opener', () => {
  it('lands on Android before TalkBack puts its own focus back, 0.14 s at the soonest qa2 measured (sc-17281)', () => {
    expect(focusBackMs('android', 500, 'step')).toBe(TALKBACK_FOCUS_BACK_MS);
    expect(TALKBACK_FOCUS_BACK_MS).toBeLessThan(TALKBACK_OWN_FOCUS_SOONEST_MS);
  });

  it('waits on iOS for the scroll to land', () => {
    expect(focusBackMs('ios', 500, 'step')).toBe(500);
  });

  it('waits on Android for a returning page’s rows to settle, which TalkBack drops a hover on until it has them (sc-9950)', () => {
    expect(focusBackMs('android', 500, 'page')).toBe(500);
  });

  it('never waits on Android past the scroll', () => {
    expect(focusBackMs('android', 20, 'step')).toBe(20);
  });
});

describe('a step closing back to its opener', () => {
  it('on Android with TalkBack on, holds the scroll, waits for the hold to mount before the opener shows, gives input focus to a holder TalkBack does not read, so a control opener is not said once for input focus and again for the move, then brings the opener into sight and moves TalkBack’s focus to it before the keys go down and the step goes (sc-18587, sc-18588, sc-22357, sc-22995)', () => {
    expect(stepCloseSteps('android', true)).toEqual([
      { do: 'holdScroll' },
      { do: 'awaitMount' },
      { do: 'showOpener' },
      { do: 'takeInputFocus', atMs: INPUT_FOCUS_TAKEN_MS },
      { do: 'bringOpener' },
      { do: 'readOpener' },
      { do: 'putKeysDown' },
      { do: 'settleOpener', into: 'outOfSight' },
      { do: 'finish', focusBack: false, atMs: TALKBACK_FOCUS_TAKEN_MS },
    ]);
  });

  it('closes at once with no screen reader, which has no focus to lose', () => {
    expect(stepCloseSteps('android', false)).toEqual([{ do: 'finish', focusBack: true, atMs: 0 }]);
  });

  it('closes at once on iOS, where VoiceOver waits for the move it is asked for', () => {
    expect(stepCloseSteps('ios', true)).toEqual([{ do: 'finish', focusBack: true, atMs: 0 }]);
  });
});

describe('the field a closing step blurs to put the keys down', () => {
  it('is the one holding input focus', () => {
    expect(fieldToBlur('new password', 'current password', 'current password')).toBe(
      'new password',
    );
  });

  it("is one of the step's own when JS knows of no field holding input focus, so the hide reaches the keys (sc-18588)", () => {
    expect(fieldToBlur(null, 'current password', null)).toBe('current password');
    expect(fieldToBlur(null, 'current password', 'time zone')).toBe('current password');
  });

  it('is the one that raised the keys once it has given input focus up, in a step with no field of its own', () => {
    expect(fieldToBlur(null, null, 'time zone')).toBe('time zone');
  });

  it('is none when no field raised the keys', () => {
    expect(fieldToBlur(null, null, null)).toBeNull();
  });
});

describe('a scroll hold letting go', () => {
  const VIEW = 600;

  it('waits while the view’s end is past the content’s real end, where letting go would clamp the scroll (sc-18587)', () => {
    expect(holdEnds(500, VIEW, 1000)).toBe(false);
  });

  it('lets go once the view’s end is back inside the content’s real end', () => {
    expect(holdEnds(400, VIEW, 1000)).toBe(true);
  });

  it('lets go on content shorter than the view once the scroll is back at the top', () => {
    expect(holdEnds(0, VIEW, 300)).toBe(true);
    expect(holdEnds(50, VIEW, 300)).toBe(false);
  });
});

describe('a scroll a close asks for itself', () => {
  it('is the one that lands where it was asked to, which keeps the hold (sc-22357)', () => {
    expect(scrollAsked(240, 240)).toBe(true);
    expect(scrollAsked(240, 240.5)).toBe(true);
  });

  it('is not any other scroll, nor any scroll when none was asked for', () => {
    expect(scrollAsked(240, 200)).toBe(false);
    expect(scrollAsked(null, 240)).toBe(false);
  });
});

describe('a step opening from its opener', () => {
  it('on Android with TalkBack on, moves TalkBack to the field before it takes input focus, and keeps the opener until it has (sc-22392)', () => {
    expect(stepOpenSteps('android', true, 500)).toEqual([
      { do: 'keepOpener', atMs: 500 },
      { do: 'readField', atMs: 500 },
      { do: 'focusField', atMs: TALKBACK_FOCUS_TAKEN_MS },
      { do: 'finish', atMs: 500 },
    ]);
  });

  it('opens at once with TalkBack off, and on iOS', () => {
    expect(stepOpenSteps('android', false, 500)).toEqual([{ do: 'finish', atMs: 0 }]);
    expect(stepOpenSteps('ios', true, 500)).toEqual([{ do: 'finish', atMs: 0 }]);
  });
});

describe('focus as the switcher closes', () => {
  it('lands on the overdue heading after a switch into an organisation past its deadline (sc-23252)', () => {
    expect(switcherFocusBack('a', 'b')).toBe('overdueHeading');
  });

  it('goes back to the opener when nothing was switched, even on the overdue screen', () => {
    expect(switcherFocusBack('b', 'b')).toBe('opener');
  });

  it('goes back to the opener after a switch into an organisation in good standing', () => {
    expect(switcherFocusBack('a', undefined)).toBe('opener');
  });

  it('lands on the overdue heading after a switch from a screen that was not overdue, as the paused one', () => {
    expect(switcherFocusBack(undefined, 'a')).toBe('overdueHeading');
  });
});

describe('focus going back to an opener drawn anew after a pick', () => {
  it('waits for "Now working in …" to be said in full', () => {
    expect(pickFocusBackMs(5000, 1000, 300)).toBe(4000);
  });

  it('waits at least the settle once it has been said', () => {
    expect(pickFocusBackMs(1000, 5000, 300)).toBe(300);
  });
});

describe('a pick still waiting for its opener', () => {
  it('sends focus to a pill drawn while the notice is said, or just after', () => {
    expect(pickFocusStillDue(5000, 1000)).toBe(true);
    expect(pickFocusStillDue(5000, 5000 + PICK_FOCUS_STALE_MS)).toBe(true);
  });

  it('leaves focus alone for a pill drawn long after, as after a Retry', () => {
    expect(pickFocusStillDue(5000, 5001 + PICK_FOCUS_STALE_MS)).toBe(false);
  });
});
