import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LEFT_REASON } from './runningOrder.ts';
import { TITLE_MAX } from './schedule.ts';
import {
  type Choice,
  type Line,
  type Source,
  type SourceItem,
  copiedItems,
  linesOf,
  overrunOf,
  previewDays,
  ranMinutes,
  rebased,
  sourceGroups,
  sourceOf,
} from './startSchedule.ts';
import { startWords } from './startScheduleWords.ts';

const rafael = sourceOf('rafael');
const lines = linesOf(rafael);
const line = (id: string) => lines.find((one) => one.id === id) as Line;
const choice = (used: string[] = [], unticked: string[] = []): Choice => ({
  used: new Set(used),
  unticked: new Set(unticked),
});

describe('starts, on the new event’s clock (sc-206154 AC 5)', () => {
  it('keeps the offset from the start, before it, after it and across a night', () => {
    expect(rebased('2026-10-17T20:00', '2026-10-17T17:00')).toBe('2026-11-05T21:00');
    expect(rebased('2026-10-17T15:00', '2026-10-17T17:00')).toBe('2026-11-05T16:00');
    expect(line('late').starts).toBe('2026-11-07T00:30');
  });

  it('moves a skipped 02:30 on to 03:30', () => {
    expect(
      rebased('2026-06-06T23:30', '2026-06-06T18:00', '2027-03-27T21:00', 'Europe/Madrid'),
    ).toBe('2027-03-28T03:30');
  });
});

describe('how long an item really ran (AC 7)', () => {
  const ran = (from: string, to: string | null, over: Partial<SourceItem> = {}) =>
    ranMinutes(
      { ...(rafael.items[0] as SourceItem), status: 'done', pressed: { from, to }, ...over },
      rafael,
    );

  it('takes 1 to 720 minutes, checked before rounding up', () => {
    expect(ran('2026-10-17T18:00:00', '2026-10-17T18:00:59')).toBeNull();
    expect(ran('2026-10-17T18:00:00', '2026-10-17T18:01:00')).toBe(1);
    expect(ran('2026-10-17T18:00:00', '2026-10-17T18:01:01')).toBe(2);
    expect(ran('2026-10-17T18:00:00', '2026-10-18T06:00:00')).toBe(720);
    expect(ran('2026-10-17T18:00:00', '2026-10-18T06:00:01')).toBeNull();
  });

  it('needs a start after the event’s, a Done item and a finished event', () => {
    expect(ran('2026-10-17T17:00:00', '2026-10-17T17:20')).toBeNull();
    expect(ran('2026-10-17T17:00:01', '2026-10-17T17:20')).toBe(20);
    expect(ran('2026-10-17T18:00', null)).toBeNull();
    expect(ran('2026-10-17T18:00', '2026-10-17T18:20', { status: 'skipped' })).toBeNull();
    expect(linesOf(sourceOf('summer')).every((one) => one.ran == null)).toBe(true);
  });
});

describe('an adopted length that runs past the next item (AC 8)', () => {
  it('warns against the next ticked item in the same place, and not at its exact start', () => {
    const over = (given: Choice) => overrunOf(line('speeches'), lines, given);
    expect(over(choice())).toBeNull();
    expect(over(choice(['speeches']))).toEqual({ by: 17, next: 'First dance' });
    expect(over(choice(['speeches'], ['dance']))).toEqual({ by: 2, next: 'Cake' });
    expect(over(choice(['speeches'], ['dance', 'cake']))).toBeNull();
    expect(over(choice(['speeches'], ['speeches']))).toBeNull();
    const exact = lines.map((one) => (one.id === 'speeches' ? { ...one, ran: 30 } : one));
    expect(
      overrunOf(exact.find((one) => one.id === 'speeches') as Line, exact, choice(['speeches'])),
    ).toBeNull();
  });
});

describe('what is copied (AC 6 and 9)', () => {
  it('saves the ticked lines only, with no owner, note, course or guests', () => {
    const items = copiedItems(lines, choice(['speeches'], ['cake']));
    expect(items).toHaveLength(12);
    expect(items.some((one) => one.title === 'Cake' || one.title === 'Send-off')).toBe(false);
    expect(items.find((one) => one.title === 'Speeches')).toMatchObject({
      starts: '2026-11-06T19:15',
      lasts: 47,
      place: 'Ballroom',
      role: 'MC',
      owner: null,
      note: null,
      course: null,
      guests: false,
    });
    expect(items.find((one) => one.title === 'Ceremony')?.fixed).toBe(true);
  });

  it('leaves out a start past the event’s end, and every line of a longer week', () => {
    expect(lines.filter((one) => one.left != null).map((one) => one.title)).toEqual(['Send-off']);
    expect(linesOf(sourceOf('week')).every((one) => one.left === 'outside')).toBe(true);
  });

  it('gives the reasons the assistant’s running order gives (sc-3995)', () => {
    const long: Source = {
      ...rafael,
      items: [{ ...(rafael.items[0] as SourceItem), title: 'a'.repeat(TITLE_MAX + 1) }],
    };
    expect(linesOf(long).map((one) => one.left)).toEqual(['limits']);
    const { outside, limits } = LEFT_REASON;
    expect(startWords('en-GB').reason).toEqual({ outside, limits });
  });

  it.each(['en', 'es', 'fr', 'pt'])('gives them in the API’s own words in %s', (lang) => {
    const file = `../../../../services/api/translations/messages.${lang}.json`;
    const raw = readFileSync(join(import.meta.dirname, file), 'utf8');
    const { outside, limits } = startWords(lang).reason;
    expect(raw).toContain(`"assistant.left_out.schedule.outside": "${outside}"`);
    expect(raw).toContain(`"assistant.left_out.schedule.limits": "${limits}"`);
  });

  it('groups by event day from 05:00, then place', () => {
    const days = previewDays(lines);
    expect(days.map((one) => one.day)).toEqual(['2026-11-05', '2026-11-06', '2026-11-07']);
    expect(days[1]?.tables.map((one) => one.place)).toEqual(['Main', 'Ballroom']);
    expect(days[1]?.tables[1]?.lines.at(-1)?.title).toBe('Late food');
  });
});

describe('the list (AC 2)', () => {
  it('lists the same type first, newest first in each, and one list for Other', () => {
    const names = (typeless: boolean) =>
      sourceGroups(startWords('en-GB'), typeless).map((one) => one.sources.map((of) => of.id));
    expect(names(false)).toEqual([
      ['rafael', 'ada'],
      ['chidi', 'summer', 'week'],
    ]);
    expect(names(true)).toEqual([['rafael', 'chidi', 'summer', 'ada', 'week']]);
  });
});
