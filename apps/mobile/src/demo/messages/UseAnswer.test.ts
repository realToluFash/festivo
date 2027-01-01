import { MESSAGE_MAXIMUM, visibleLength } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { reduce, startOf } from './MessagesModel.ts';
import {
  FIELD_MOST,
  ONE_LETTER,
  PUBLISHED,
  TYPED_DRAFT,
  USE_ANSWER_STATES,
  draftOfUseAnswer,
  fieldMostWithNote,
  longDraft,
  menuCeiling,
  readPublished,
  replyFits,
  withAnswer,
} from './UseAnswer.ts';
import { answerWordsIn } from './UseAnswerWords.ts';

describe('an answer placed in a draft (sc-224271)', () => {
  it('stands alone in an empty draft and uses a final line break already there', () => {
    expect(withAnswer('', 'Yes.')).toBe('Yes.');
    expect(withAnswer('Hello', 'Yes.')).toBe('Hello\nYes.');
    expect(withAnswer('Hello\n', 'Yes.')).toBe('Hello\nYes.');
  });

  it('fits a one-letter answer after 9,998 letters and refuses it after 9,999', () => {
    expect(replyFits(withAnswer(longDraft(MESSAGE_MAXIMUM - 1), ONE_LETTER.answer))).toBe(false);

    for (const state of ['useAnswerFits', 'useAnswerFitsBreak'] as const) {
      const next = withAnswer(draftOfUseAnswer(state), ONE_LETTER.answer);

      expect(visibleLength(next)).toBe(MESSAGE_MAXIMUM);
      expect(replyFits(next)).toBe(true);
    }
  });
});

describe('the published answers, read again at each opening', () => {
  it('shows an edit and a removal at the next opening, and nothing once the last is gone', () => {
    const after = readPublished('useAnswerChanged', 2, 0);

    expect(readPublished('useAnswerChanged', 1, 0)).toBe(PUBLISHED);
    expect(after).toHaveLength(4);
    expect(after).not.toContainEqual(PUBLISHED[1]);
    expect(readPublished('useAnswerGone', 0, 0)).toHaveLength(1);
    expect(readPublished('useAnswerGone', 1, 0)).toEqual([]);
  });

  it('loads after Try again', () => {
    expect(readPublished('useAnswerFailed', 1, 0)).toBe('failed');
    expect(readPublished('useAnswerFailed', 1, 1)).toBe(PUBLISHED);
  });
});

describe('the reply box while the limit’s line shows', () => {
  const at = { layout: 'phone', lang: 'en', around: 115 } as const;

  it('is as tall as drawn where there is room, and its usual height with the keys down', () => {
    expect(fieldMostWithNote({ ...at, room: 296 })).toBe(128);
    expect(fieldMostWithNote({ ...at, layout: 'landscape', lang: 'fr', room: 400 })).toBe(112);
    expect(fieldMostWithNote({ ...at, room: null })).toBe(FIELD_MOST);
  });

  it('gives up what a short phone’s keys take, and never goes under a touch target', () => {
    expect(fieldMostWithNote({ ...at, room: 219 })).toBe(104);
    expect(fieldMostWithNote({ ...at, room: 90 })).toBe(44);
  });
});

describe('the menu on the iPad', () => {
  const at = { top: 336, y: 380 };

  it('stops under the guest’s name, or goes over it where too little would be left', () => {
    expect(menuCeiling({ at, under: 273, top: 24 })).toBe(115);
    expect(menuCeiling({ at, under: 120, top: 24 })).toBe(176);
    expect(menuCeiling({ at, under: null, top: 24 })).toBe(24);
  });
});

describe('the states', () => {
  it.each(USE_ANSWER_STATES)('%s opens Lucía’s conversation with its draft', (state) => {
    const m = startOf(state, false);

    expect(m.open).toEqual({ kind: 'guest', key: 'lucia' });
    expect(m.typed.lucia).toBe(draftOfUseAnswer(state));
    expect(m.useAnswer).toBe(state);
  });

  it('sends the edited draft to that guest alone, and leaves the answers as published', () => {
    const before = structuredClone(PUBLISHED);
    const text = `${withAnswer(TYPED_DRAFT, PUBLISHED[0]!.answer)} Ask for Bola.`;
    const m = reduce(startOf('useAnswerDraft', false), { type: 'answer', key: 'lucia', text });

    expect(m.answers.lucia?.text).toBe(text);
    expect(m.answers.ines).toBeUndefined();
    expect(PUBLISHED).toEqual(before);
  });

  it('writes the limit in each language’s own figures', () => {
    expect(answerWordsIn('en').over).toContain('10,000-character');
    expect(answerWordsIn('es').over).toContain('10.000');
    expect(answerWordsIn('fr').over).toMatch(/10\s000/u);
    expect(answerWordsIn('pt').over).toMatch(/10\s000/u);
  });
});
