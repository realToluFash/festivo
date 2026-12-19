import { describe, expect, it } from 'vitest';

import { classifyLayout } from '../../layout/classify.ts';
import { deliveriesOf } from '../changeNoteMarks/changeNoteMarksRules.ts';
import {
  LONG_DRAFT,
  pinnedAnswerCap,
  talkArrangementOf,
  talkDraftOf,
  talkEntries,
  talkHistoryOf,
  talkLanguageOf,
  transcriptLineRoom,
  wholeScroll,
} from './conversationTextSizeRules.ts';

const TALL = { width: 360, height: 760 };

describe('wholeScroll', () => {
  it('keeps the header and reply pinned on a phone at the default size', () => {
    expect(wholeScroll('auto', 1, 'phone', TALL)).toBe(false);
  });

  it('starts sharing the scroll at 1.35× on a phone', () => {
    expect(wholeScroll('auto', 1.349, 'phone', TALL)).toBe(false);
    expect(wholeScroll('auto', 1.35, 'phone', TALL)).toBe(true);
  });

  it('puts everything in one scroll on a phone at Android 150%, 200% and iOS AX5', () => {
    expect(wholeScroll('auto', 1.5, 'phone', TALL)).toBe(true);
    expect(wholeScroll('auto', 2, 'phone', TALL)).toBe(true);
    expect(wholeScroll('auto', 3.571, 'phone', TALL)).toBe(true);
  });

  it('keeps a tablet pinned at every size', () => {
    expect(wholeScroll('auto', 3.571, 'tabletPortrait', TALL)).toBe(false);
  });

  it('scrolls whole in a tablet window the app lays out as a phone, such as half a 12.9-inch iPad on its side', () => {
    expect(
      wholeScroll('auto', 3.571, classifyLayout({ width: 678, height: 1024 }), {
        width: 678,
        height: 1024,
      }),
    ).toBe(true);
  });

  it('follows the demo’s choice over the text size', () => {
    expect(wholeScroll('whole', 1, 'tabletLandscape', TALL)).toBe(true);
    expect(wholeScroll('pinned', 2, 'phone', TALL)).toBe(false);
  });
});

describe('wholeScroll on a short phone (sc-193359)', () => {
  it('shares the scroll at the default size on a 360 × 640 phone in portrait', () => {
    expect(wholeScroll('auto', 1, 'phone', { width: 360, height: 640 })).toBe(true);
  });

  it('stays pinned at the default size from 660 tall, so the 667 iPhone SE keeps its pinned reply', () => {
    expect(wholeScroll('auto', 1, 'phone', { width: 360, height: 660 })).toBe(false);
    expect(wholeScroll('auto', 1, 'phone', { width: 375, height: 667 })).toBe(false);
    expect(wholeScroll('auto', 1, 'phone', { width: 360, height: 659 })).toBe(true);
  });

  it('leaves a phone on its side to the text size', () => {
    expect(wholeScroll('auto', 1, 'phone', { width: 640, height: 360 })).toBe(false);
  });

  it('keeps a short tablet window pinned', () => {
    expect(wholeScroll('auto', 1, 'tabletPortrait', { width: 600, height: 640 })).toBe(false);
  });
});

describe('pinnedAnswerCap', () => {
  it('is 140 with the keys down', () => {
    expect(pinnedAnswerCap(false, 60, 'ios', 1)).toBe(140);
  });

  it('is 140 with the keys up when the room above them allows it', () => {
    expect(pinnedAnswerCap(true, 400, 'ios', 1)).toBe(140);
  });

  it('leaves a full transcript line, 43, above the field with the keys up', () => {
    expect(pinnedAnswerCap(true, 150, 'ios', 1)).toBe(107);
    expect(pinnedAnswerCap(true, 150, 'android', 1)).toBe(107);
  });

  it('never goes under one line, so Send keeps its 44', () => {
    expect(pinnedAnswerCap(true, 62, 'ios', 1)).toBe(44);
  });

  it('keeps 140 until the room is measured', () => {
    expect(pinnedAnswerCap(true, 0, 'ios', 1)).toBe(140);
  });
});

describe('transcriptLineRoom', () => {
  it('is a 23 line and 10 above and below it at the default size', () => {
    expect(transcriptLineRoom('ios', 1)).toBe(43);
    expect(transcriptLineRoom('android', 1)).toBe(43);
  });

  it('grows with the line Text draws at a larger size', () => {
    expect(transcriptLineRoom('ios', 1.35)).toBe(51);
    expect(transcriptLineRoom('android', 1.5)).toBeLessThan(transcriptLineRoom('ios', 1.5));
  });
});

describe('talkEntries', () => {
  it('ends with the change note and the guest’s question after it', () => {
    const entries = talkEntries('en', 'short', deliveriesOf('both'));

    expect(entries.map((entry) => entry.kind)).toEqual(['day', 'change', 'theirs']);
  });

  it('puts an earlier day of questions and answers first in a long history', () => {
    const entries = talkEntries('fr', 'long', deliveriesOf('both'));

    expect(entries[0]).toMatchObject({ kind: 'day', words: 'lundi 14 décembre' });
    expect(entries.filter((entry) => entry.kind === 'answer')).toHaveLength(3);
  });
});

describe('route values', () => {
  it('falls back to English, the short history and the phone’s own size', () => {
    expect(talkLanguageOf('de')).toBe('en');
    expect(talkHistoryOf(undefined)).toBe('short');
    expect(talkArrangementOf('sideways')).toBe('auto');
    expect(talkDraftOf('short')).toBe('none');
  });
});

describe('LONG_DRAFT', () => {
  it('has several paragraphs in both languages, so an earlier line can be edited', () => {
    expect(LONG_DRAFT.en.split('\n\n')).toHaveLength(4);
    expect(LONG_DRAFT.fr.split('\n\n')).toHaveLength(4);
  });
});
