import { describe, expect, it } from 'vitest';

import { AW, NO_SWITCH, autoStateOf, entryLine, publish, rowOf, seed } from './AutomaticModel.ts';
import { COPY_CUT_BOARDS, CUT, cutDelivery, cutEntryLine, cutRow, plainOff } from './CopyCut.ts';

const PHONE_LINE = 44;

describe('Automatic messages with the copy cut (sc-190495)', () => {
  it('says the messages are on when the event goes live, never when it is published', () => {
    expect(CUT.draft).toBe('On when the event goes live.');
    expect(CUT.draft.toLowerCase()).not.toContain('publish');
  });

  it('keeps each line short enough for one line on a phone in English', () => {
    for (const line of [CUT.draft, CUT.remindersLine, CUT.beforeLine, CUT.delivery, CUT.replyBy])
      expect(line.length).toBeLessThanOrEqual(PHONE_LINE);
  });

  it('keeps every condition the rows gave in their tips', () => {
    const s = seed(autoStateOf('live'));
    const reminders = rowOf(s, 'reminders');
    const before = rowOf(s, 'before');

    expect(cutRow(reminders).tip).toEqual([AW.remindersWhen, AW.limit, reminders.time]);
    expect(cutRow(before).tip).toEqual([AW.beforeWhen, before.time]);
  });

  it('keeps the 14-day rule when there is no reply-by date', () => {
    const s = seed(autoStateOf('noReplyBy'));
    expect(cutRow(rowOf(s, 'reminders')).tip[0]).toBe(AW.remindersWhenNoDate);
  });

  it('puts the delivery rules, and without manage why the switches are fixed, in one tip', () => {
    expect(cutDelivery(AW.footer, null).tip).toEqual([AW.footer]);
    expect(cutDelivery(AW.footer, NO_SWITCH).tip).toEqual([NO_SWITCH, AW.footer]);
  });

  it('names each row’s tip for what it opens', () => {
    const s = seed(autoStateOf('live'));
    expect(cutRow(rowOf(s, 'reminders')).label).toBe('About Reminders to answer');
  });

  it('gives the Messages list row the card’s draft line, and leaves a live event’s row as it was', () => {
    expect(cutEntryLine(seed('draft'), true)).toBe(CUT.draft);
    expect(cutEntryLine(seed('draft'), false)).toBe(entryLine(seed('draft')));
    expect(cutEntryLine(seed('live'), true)).toBe(entryLine(seed('live')));
  });

  it('says Off in plain words in a draft only, and gives the switches back once it is live', () => {
    expect(plainOff(seed('draft'), true)).toBe(true);
    expect(plainOff(seed('draft'), false)).toBe(false);
    expect(plainOff(seed('live'), true)).toBe(false);
    expect(plainOff(publish(seed('draft')), true)).toBe(false);
  });

  it('lists its boards at the copy=cut route', () => {
    for (const { href } of COPY_CUT_BOARDS) expect(href).toMatch(/&copy=cut$/);
  });
});
