import { describe, expect, it } from 'vitest';

import {
  type Block,
  agendaOf,
  blockAt,
  firstBlock,
  landingOn,
  monthOfBlock,
} from './agendaRules.ts';
import { type Diary, NOTHING_LATE, USUAL } from './calendarSample.ts';
import { rowTitle, speechIn } from './calendarSpeech.ts';
import { type Show, daysOf } from './dayRules.ts';

const { t } = speechIn('en');
const TODAY = '2026-10-24';
const NOW = new Date('2026-10-24T08:41:00Z');
const OCTOBER = { year: 2026, month: 10 };
const NOVEMBER = { year: 2026, month: 11 };
const DECEMBER = { year: 2026, month: 12 };

const daysIn = (diary: Diary = USUAL, show: Show = 'all') =>
  daysOf(diary, show, (row) => rowTitle(row, t), 'en-GB');
const keys = (blocks: readonly Block[]) => blocks.map(({ key }) => key);

describe('the list of days', () => {
  it('runs through every month that has a day, and names each but the first', () => {
    const blocks = agendaOf(daysIn(), TODAY, null);

    expect(keys(blocks).filter((key) => key.startsWith('month'))).toEqual([
      'month-2026-11',
      'month-2027-01',
    ]);
    expect(keys(blocks)[0]).toBe('2026-10-22');
  });

  it('lists today though it holds nothing', () => {
    const blocks = agendaOf(daysIn(NOTHING_LATE, 'needs'), TODAY, null);

    expect(blocks[0]).toMatchObject({ key: TODAY, rows: [], opens: true, closes: true });
  });

  it('says a month the reader has gone to is empty, and leaves one passed by out', () => {
    expect(keys(agendaOf(daysIn(), TODAY, DECEMBER))).toContain('empty-2026-12');
    expect(keys(agendaOf(daysIn(), TODAY, null))).not.toContain('empty-2026-12');
  });

  it('opens and closes a month’s card at its first and last day', () => {
    const days = agendaOf(daysIn(), TODAY, null).filter((block) => block.kind === 'day');
    const november = days.filter(({ day }) => day.startsWith('2026-11'));

    expect(november.map(({ opens }) => opens).indexOf(true)).toBe(0);
    expect(november.map(({ closes }) => closes).indexOf(true)).toBe(november.length - 1);
  });
});

describe('where it opens', () => {
  it('is today, with what is late above it', () => {
    expect(landingOn(OCTOBER, daysIn(), 'all', TODAY, NOW)).toBe(TODAY);
  });

  it('is the first thing late where only what needs the reader is shown', () => {
    expect(landingOn(OCTOBER, daysIn(USUAL, 'needs'), 'needs', TODAY, NOW)).toBe('2026-10-22');
  });

  it('is today again with nothing late', () => {
    expect(landingOn(OCTOBER, daysIn(NOTHING_LATE, 'needs'), 'needs', TODAY, NOW)).toBe(TODAY);
  });

  it('is another month’s first day, or the line that says it has none', () => {
    expect(landingOn(NOVEMBER, daysIn(), 'all', TODAY, NOW)).toBe('2026-11-02');
    expect(landingOn(DECEMBER, daysIn(), 'all', TODAY, NOW)).toBe('empty-2026-12');
    expect(firstBlock(OCTOBER, daysIn(), TODAY)).toBe('2026-10-22');
  });
});

describe('the month at the top', () => {
  it('is that of the last block that starts by there', () => {
    const blocks = agendaOf(daysIn(), TODAY, null);
    const places = new Map(blocks.map(({ key }, index) => [key, index * 100]));
    const at = (y: number) => monthOfBlock(blockAt(blocks, places, y) as Block);

    expect(at(0)).toEqual(OCTOBER);
    expect(at(keys(blocks).indexOf('month-2026-11') * 100)).toEqual(NOVEMBER);
    expect(at(keys(blocks).indexOf('month-2026-11') * 100 - 2)).toEqual(OCTOBER);
  });
});
