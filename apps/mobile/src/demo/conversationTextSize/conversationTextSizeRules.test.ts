import { describe, expect, it } from 'vitest';

import { deliveriesOf } from '../changeNoteMarks/changeNoteMarksRules.ts';
import {
  landingOffset,
  talkArrangementOf,
  talkEntries,
  talkHistoryOf,
  talkLanguageOf,
  wholeScroll,
} from './conversationTextSizeRules.ts';

describe('wholeScroll', () => {
  it('keeps the header and reply pinned on a phone at the default size', () => {
    expect(wholeScroll('auto', 1, 375)).toBe(false);
  });

  it('puts everything in one scroll on a phone at Android 150%, 200% and iOS AX5', () => {
    expect(wholeScroll('auto', 1.5, 360)).toBe(true);
    expect(wholeScroll('auto', 2, 360)).toBe(true);
    expect(wholeScroll('auto', 3.571, 375)).toBe(true);
  });

  it('keeps a tablet pinned at every size', () => {
    expect(wholeScroll('auto', 3.571, 768)).toBe(false);
  });

  it('follows the demo’s choice over the text size', () => {
    expect(wholeScroll('whole', 1, 768)).toBe(true);
    expect(wholeScroll('pinned', 2, 360)).toBe(false);
  });
});

describe('landingOffset', () => {
  it('brings the newest entry’s foot to the foot of the view', () => {
    expect(landingOffset(1200, 500, 16)).toBe(716);
  });

  it('never scrolls above the top', () => {
    expect(landingOffset(200, 500, 16)).toBe(0);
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
  });
});
