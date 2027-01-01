import { MESSAGE_MAXIMUM, visibleLength } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  ONE_LETTER,
  OTHER_EVENT,
  PUBLISHED,
  longDraft,
  readPublished,
  replyFits,
  draftOfUseAnswer,
  withAnswer,
} from './messagesUseAnswer.ts';

describe('an answer placed in a draft (sc-224271)', () => {
  it('stands alone in an empty draft and starts on the next line of a typed one', () => {
    expect(withAnswer('', 'Yes.')).toBe('Yes.');
    expect(withAnswer('Hello', 'Yes.')).toBe('Hello\nYes.');
  });

  it('uses a final line break already there and keeps every other one', () => {
    expect(withAnswer('Hello\n', 'Yes.')).toBe('Hello\nYes.');
    expect(withAnswer('Hello\n\n', 'Yes.')).toBe('Hello\n\nYes.');
  });

  it('fits a one-letter answer after 9,998 letters and refuses it after 9,999', () => {
    const over = longDraft(MESSAGE_MAXIMUM - 1);

    expect(visibleLength(over)).toBe(9999);
    expect(replyFits(over)).toBe(true);
    expect(replyFits(withAnswer(over, ONE_LETTER.answer))).toBe(false);

    for (const state of ['useAnswerFits', 'useAnswerFitsBreak'] as const) {
      const next = withAnswer(draftOfUseAnswer(state), ONE_LETTER.answer);

      expect(visibleLength(next)).toBe(MESSAGE_MAXIMUM);
      expect(replyFits(next)).toBe(true);
    }
  });

  it('leaves outer space out of the count, and counts a letter and its accent once', () => {
    expect(replyFits(`  ${'a'.repeat(MESSAGE_MAXIMUM)}\n`)).toBe(true);
    expect(replyFits('e\u0301'.repeat(MESSAGE_MAXIMUM))).toBe(true);
  });
});

describe('the event’s published answers, read again at each opening', () => {
  it('lists the pairs in guest-page order, at the sizes sc-224230 allows', () => {
    expect(readPublished(null, true, 1, 0)).toBe(PUBLISHED);
    expect(PUBLISHED.map((pair) => visibleLength(pair.question))).toContain(120);
    expect(PUBLISHED.map((pair) => visibleLength(pair.answer))).toContain(500);
  });

  it('shows an edit and a removal at the next opening, and nothing once the last is gone', () => {
    const before = readPublished('useAnswerChanged', true, 1, 0);
    const after = readPublished('useAnswerChanged', true, 2, 0);

    expect(before).toBe(PUBLISHED);
    expect(after).toHaveLength(4);
    expect(after).not.toContainEqual(PUBLISHED[1]);
    expect(readPublished('useAnswerGone', true, 0, 0)).toHaveLength(1);
    expect(readPublished('useAnswerGone', true, 1, 0)).toEqual([]);
  });

  it('loads after Try again, and lists only its own event’s', () => {
    expect(readPublished('useAnswerFailed', true, 1, 0)).toBe('failed');
    expect(readPublished('useAnswerFailed', true, 1, 1)).toBe(PUBLISHED);
    expect(readPublished(null, false, 1, 0)).toBe(OTHER_EVENT);
  });
});
