import { describe, expect, it } from 'vitest';

import {
  CHECK_REST,
  HOLD_STARTS,
  type HoldEvent,
  checkPageAt,
  checkScrollsWhole,
  holdAfter,
  messageFootScrollTop,
  settleTo,
  subjectTopAt,
  toHeadAt,
  writingPageAt,
} from './checkSettle.ts';

const after = (...events: HoldEvent[]) => events.reduce(holdAfter, HOLD_STARTS);
const dragged = after({ kind: 'drag', kept: true });

describe('the landscape Subject below a notice (sc-199878)', () => {
  it('opens at the composer edge as notices grow or disappear', () => {
    expect(subjectTopAt(180, 248, 168)).toBe(260);
    expect(subjectTopAt(180, 204, 168)).toBe(216);
    expect(subjectTopAt(180, 168, 168)).toBe(180);
  });

  it('uses the foot edge while composer and foot layout events are arriving', () => {
    expect(subjectTopAt(180, 0, null)).toBe(180);
    expect(subjectTopAt(180, 120, 168)).toBe(180);
  });
});

it('places the Message field above the keyboard, excluding the controls below it', () => {
  expect(messageFootScrollTop(430, 86, 69)).toBe(275);
  expect(messageFootScrollTop(120, 86, 69)).toBe(0);
});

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

describe('the iPhone follow-up check (sc-177001)', () => {
  it('reveals the heading once measured and keeps the retry buttons in view after a failure', () => {
    const held = { heldAtTop: true, measured: true };
    const failed = holdAfter(HOLD_STARTS, { kind: 'pressFailed' });
    const retry = holdAfter(failed, { kind: 'pressAgain' });
    const draggedRetry = holdAfter(retry, { kind: 'drag', kept: true });

    expect(settleTo({ ...held, measured: false, hold: HOLD_STARTS })).toBe('end');
    expect(settleTo({ ...held, hold: HOLD_STARTS })).toBe('checkTop');
    expect(settleTo({ ...held, hold: failed })).toBe('end');
    expect(settleTo({ ...held, hold: retry })).toBe('end');
    expect(settleTo({ ...held, hold: draggedRetry })).toBe('stays');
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

  it('shows the composer from its head while the Subject is typed', () => {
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
      { kind: 'settleAfresh', refusedAt: null },
    );
    expect(hold).toEqual({ dragged: false, failed: true, refusedAt: null });
  });
});

describe('Send refused beside To, the whole page scrolling (ux, #153894 on sc-31556)', () => {
  const writing = { heldAtTop: false, measured: false };
  const drag = { kind: 'drag', kept: true } as const;
  const refused = { kind: 'refused', at: 'to' } as const;

  it('moves up to To, dropping a drag made before the press, whichever field is typed', () => {
    const hold = after(drag, { kind: 'sendPressed' }, refused);

    expect(settleTo({ ...writing, hold, sideways: { footFirst: false } })).toBe('toHead');
    expect(settleTo({ ...writing, hold, sideways: { footFirst: true } })).toBe('toHead');
  });

  it('moves up again when the next press is refused too', () => {
    const hold = after(refused, drag, { kind: 'sendPressed' }, refused);

    expect(settleTo({ ...writing, hold, sideways: { footFirst: false } })).toBe('toHead');
  });

  it('leaves the page to a drag made after it, and to what the next press shows', () => {
    const sideways = { footFirst: true };

    expect(settleTo({ ...writing, hold: after(refused, drag), sideways })).toBe('stays');
    expect(settleTo({ ...writing, hold: after(refused, { kind: 'sendPressed' }), sideways })).toBe(
      'footTop',
    );
    const turned = after(refused, { kind: 'settleAfresh', refusedAt: null });
    expect(settleTo({ ...writing, hold: turned, sideways })).toBe('footTop');
  });

  it('changes nothing upright, where To sits just over the composer', () => {
    expect(settleTo({ ...writing, hold: after(refused) })).toBe('end');
  });

  it('puts To’s row at the top of the room when its line fits under it', () => {
    expect(toHeadAt({ top: 16, lineFoot: 72, content: 420, height: 150 })).toBe(16);
  });

  it('goes on until the line sits at the foot of the room when the row is taller than it', () => {
    expect(toHeadAt({ top: 16, lineFoot: 210, content: 560, height: 150 })).toBe(76);
  });

  it('never scrolls past the end of the page', () => {
    expect(toHeadAt({ top: 60, lineFoot: 72, content: 190, height: 150 })).toBe(40);
    expect(toHeadAt({ top: 16, lineFoot: 72, content: 120, height: 150 })).toBe(0);
  });
});

describe('Send refused by the composer, the whole page scrolling (lead, on #6239 for sc-31556)', () => {
  const writing = { heldAtTop: false, measured: false };
  const drag = { kind: 'drag', kept: true } as const;
  const press = { kind: 'sendPressed' } as const;
  const atHead = { kind: 'refused', at: 'head' } as const;
  const atEnd = { kind: 'refused', at: 'end' } as const;
  const inSubject = { footFirst: true };
  const inMessage = { footFirst: false };

  it('shows a Subject too long from the composer’s head, dropping the drag down to Send', () => {
    const hold = after(drag, press, atHead);

    expect(settleTo({ ...writing, hold, sideways: inSubject })).toBe('footTop');
    expect(settleTo({ ...writing, hold, sideways: inMessage })).toBe('footTop');
  });

  it('shows the same refusal line again when the next press is refused for it too', () => {
    const hold = after(atHead, drag, press, atHead);

    expect(settleTo({ ...writing, hold, sideways: inMessage })).toBe('footTop');
  });

  it('shows a Message refused alone at the page’s end, while the focus is still in the Subject', () => {
    const hold = after(drag, press, atEnd);

    expect(settleTo({ ...writing, hold, sideways: inSubject })).toBe('end');
  });

  it('follows the field typed in once the words change', () => {
    const hold = after(atHead, { kind: 'written' });

    expect(settleTo({ ...writing, hold, sideways: inSubject })).toBe('footTop');
    expect(settleTo({ ...writing, hold, sideways: inMessage })).toBe('end');
  });

  it('leaves the page to a drag made after it, the words changing or not', () => {
    const hold = after(atHead, drag, { kind: 'written' });

    expect(settleTo({ ...writing, hold, sideways: inSubject })).toBe('stays');
  });

  it('finds the line again as the phone turns or the keys come back', () => {
    const hold = after(atHead, drag, { kind: 'settleAfresh', refusedAt: 'head' });

    expect(settleTo({ ...writing, hold, sideways: inMessage })).toBe('footTop');
  });

  it('changes nothing upright', () => {
    expect(settleTo({ ...writing, hold: after(atHead) })).toBe('end');
  });
});

describe('Send refused by Soirely’s stop, the whole page scrolling (sc-199878)', () => {
  const writing = { heldAtTop: false, measured: false };
  const refused = { kind: 'refused', at: 'stop' } as const;

  it('opens at the whole refusal, dropping a drag, whichever field has the focus', () => {
    const hold = after({ kind: 'drag', kept: true }, { kind: 'sendPressed' }, refused);

    expect(settleTo({ ...writing, hold, sideways: { footFirst: false } })).toBe('refusalTop');
    expect(settleTo({ ...writing, hold, sideways: { footFirst: true } })).toBe('refusalTop');
  });

  it('leaves it to a drag, and follows the field once the words change', () => {
    const sideways = { footFirst: false };
    const drag = { kind: 'drag', kept: true } as const;

    expect(settleTo({ ...writing, hold: after(refused, drag), sideways })).toBe('stays');
    expect(settleTo({ ...writing, hold: after(refused, { kind: 'written' }), sideways })).toBe(
      'end',
    );
  });

  it('changes nothing on a tablet, where only the conversation scrolls', () => {
    expect(settleTo({ ...writing, hold: after(refused) })).toBe('end');
  });
});

describe('On a tablet on its side at larger text the check scrolls with To and the message box (sc-216731)', () => {
  const at = { content: 1400, height: 500, streamAt: 200 };

  it('scrolls as one page from 1.35, while the check is open and only on its side', () => {
    expect(checkScrollsWhole(true, true, 1.35)).toBe(true);
    expect(checkScrollsWhole(true, true, 3.12)).toBe(true);
    expect(checkScrollsWhole(true, true, 1.3)).toBe(false);
    expect(checkScrollsWhole(true, false, 2)).toBe(false);
    expect(checkScrollsWhole(false, true, 2)).toBe(false);
  });

  it('opens at the check, below To', () => {
    expect(checkPageAt({ ...at, held: { top: 14, foot: 700 }, atFoot: false })).toBe(214);
  });

  it('brings the foot of the check, where the refusal is, clear of the pane’s edge', () => {
    const y = checkPageAt({ ...at, held: { top: 14, foot: 700 }, atFoot: true });
    expect(y).toBe(200 + 700 + CHECK_REST - 500);
  });

  it('stays at the top where the check’s foot is in view already, and never scrolls past the end', () => {
    expect(checkPageAt({ ...at, held: { top: 14, foot: 200 }, atFoot: true })).toBe(0);
    expect(checkPageAt({ ...at, content: 600, held: { top: 390, foot: 390 }, atFoot: false })).toBe(
      100,
    );
  });

  it('waits until it is measured', () => {
    expect(checkPageAt({ ...at, held: null, atFoot: false })).toBeNull();
    expect(checkPageAt({ ...at, height: 0, held: { top: 0, foot: 9 }, atFoot: true })).toBeNull();
  });

  it('keeps the box written in above the keys, or its Subject when the box is taller than the view', () => {
    const page = { content: 1400, height: 400 };
    expect(writingPageAt({ ...page, footAt: 1100, subject: false })).toBe(1000);
    expect(writingPageAt({ ...page, footAt: 1100, subject: true })).toBe(1000);
    expect(writingPageAt({ ...page, footAt: 800, subject: false })).toBe(1000);
    expect(writingPageAt({ ...page, footAt: 800, subject: true })).toBe(800);
    expect(writingPageAt({ ...page, height: 0, footAt: 800, subject: true })).toBeNull();
  });
});

describe('a change to To or its channels after a refusal (sc-199878)', () => {
  const at = (...events: HoldEvent[]) =>
    settleTo({
      heldAtTop: false,
      hold: after(...events),
      measured: false,
      sideways: { footFirst: false },
    });

  it('leaves the page where the refusal opened it, until the next one', () => {
    expect(at({ kind: 'refused', at: 'stop' }, { kind: 'audienceChanged' })).toBe('stays');
    expect(
      at(
        { kind: 'refused', at: 'stop' },
        { kind: 'audienceChanged' },
        { kind: 'audienceChanged' },
        { kind: 'refused', at: 'stop' },
      ),
    ).toBe('refusalTop');
  });

  it('keeps the page at To while To is refused, and at its end with no refusal', () => {
    expect(at({ kind: 'refused', at: 'to' }, { kind: 'audienceChanged' })).toBe('toHead');
    expect(at({ kind: 'audienceChanged' })).toBe('end');
  });
});
