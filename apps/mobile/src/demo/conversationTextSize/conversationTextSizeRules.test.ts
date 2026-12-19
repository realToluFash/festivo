import { describe, expect, it } from 'vitest';

import { classifyLayout } from '../../layout/classify.ts';
import { deliveriesOf } from '../changeNoteMarks/changeNoteMarksRules.ts';
import {
  answerCap,
  composerInView,
  LONG_DRAFT,
  talkArrangementOf,
  talkDraftOf,
  talkEntries,
  talkHistoryOf,
  talkLanguageOf,
  wholeScroll,
} from './conversationTextSizeRules.ts';

describe('wholeScroll', () => {
  it('keeps the header and reply pinned on a phone at the default size', () => {
    expect(wholeScroll('auto', 1, 'phone')).toBe(false);
  });

  it('starts sharing the scroll at 1.35× on a phone', () => {
    expect(wholeScroll('auto', 1.349, 'phone')).toBe(false);
    expect(wholeScroll('auto', 1.35, 'phone')).toBe(true);
  });

  it('puts everything in one scroll on a phone at Android 150%, 200% and iOS AX5', () => {
    expect(wholeScroll('auto', 1.5, 'phone')).toBe(true);
    expect(wholeScroll('auto', 2, 'phone')).toBe(true);
    expect(wholeScroll('auto', 3.571, 'phone')).toBe(true);
  });

  it('keeps a tablet pinned at every size', () => {
    expect(wholeScroll('auto', 3.571, 'tabletPortrait')).toBe(false);
  });

  it('scrolls whole in a tablet window the app lays out as a phone, such as half a 12.9-inch iPad on its side', () => {
    expect(wholeScroll('auto', 3.571, classifyLayout({ width: 678, height: 1024 }))).toBe(true);
  });

  it('follows the demo’s choice over the text size', () => {
    expect(wholeScroll('whole', 1, 'tabletLandscape')).toBe(true);
    expect(wholeScroll('pinned', 2, 'phone')).toBe(false);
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

describe('composerInView', () => {
  it('brings a composer that has grown past the keys back to the foot of what is shown', () => {
    expect(composerInView({ y: 900, height: 200 }, 300, 760)).toBe(810);
  });

  it('leaves the scroll where it is while the composer is in view', () => {
    expect(composerInView({ y: 900, height: 100 }, 300, 760)).toBeNull();
  });

  it('brings it back after scrolling up to the header with the keys still up', () => {
    expect(composerInView({ y: 900, height: 100 }, 300, 0)).toBe(710);
  });
});

describe('answerCap', () => {
  it('keeps the pinned field at its own cap', () => {
    expect(answerCap(false, true, 300, 44)).toBe(140);
  });

  it('lets the field grow with its draft in the one scroll while the keys are down', () => {
    expect(answerCap(true, false, 300, 44)).toBeUndefined();
  });

  it('caps the field to the room above the keys while typing in the one scroll', () => {
    expect(answerCap(true, true, 300, 44)).toBe(252);
    expect(answerCap(true, true, 60, 44)).toBe(44);
  });
});

describe('LONG_DRAFT', () => {
  it('has several paragraphs in both languages, so an earlier line can be edited', () => {
    expect(LONG_DRAFT.en.split('\n\n')).toHaveLength(4);
    expect(LONG_DRAFT.fr.split('\n\n')).toHaveLength(4);
  });
});
