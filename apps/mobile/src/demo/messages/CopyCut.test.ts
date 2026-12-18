import { describe, expect, it } from 'vitest';

import { AW, autoStateOf, rowOf, seed } from './AutomaticModel.ts';
import { COPY_CUT_BOARDS, CUT, CUT_DRAFT, cutFooter, cutRow } from './CopyCut.ts';

const PHONE_LINE = 44;

describe('Automatic messages with the copy cut (sc-190495)', () => {
  it('says the messages turn on when the event goes live, never when it is published', () => {
    for (const words of [CUT_DRAFT.line, ...CUT_DRAFT.tip])
      expect(words.toLowerCase()).not.toContain('publish');
    expect(CUT_DRAFT.line).toContain('goes live');
  });

  it('keeps each line short enough for one line on a phone in English', () => {
    for (const line of [CUT.draft, CUT.remindersLine, CUT.beforeLine, CUT.footerLine])
      expect(line.length).toBeLessThanOrEqual(PHONE_LINE);
  });

  it('keeps every condition the paragraphs gave in the tips', () => {
    const s = seed(autoStateOf('live'));
    const reminders = cutRow(rowOf(s, 'reminders'));
    const before = cutRow(rowOf(s, 'before'));

    expect(reminders.tip).toEqual([AW.remindersWhen, AW.limit]);
    expect(before.tip).toEqual([AW.beforeWhen]);
    expect(cutFooter(AW.footer).tip).toEqual([AW.footer]);
  });

  it('names each tip for what it opens', () => {
    const s = seed(autoStateOf('live'));
    expect(cutRow(rowOf(s, 'reminders')).label).toBe('About Reminders to answer');
  });

  it('lists its boards at the copy=cut route', () => {
    for (const { href } of COPY_CUT_BOARDS) expect(href).toMatch(/&copy=cut$/);
  });
});
