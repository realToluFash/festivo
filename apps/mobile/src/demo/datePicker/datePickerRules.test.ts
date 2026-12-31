import { formatEventDate } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  type Screen,
  type Tall,
  answering,
  bandsOf,
  breakable,
  calendarExpected,
  columnsOf,
  fadesOver,
  layOut,
  longestDay,
  movedBy,
  overCalendar,
  roomIn,
  weeksIn,
} from './datePickerRules.ts';

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const PHONE: Screen = { width: 375, height: 667, tablet: false, insets: { ...NONE, top: 20 } };
const TURNED: Screen = { width: 667, height: 375, tablet: false, insets: NONE };
const PAD: Screen = { width: 834, height: 1194, tablet: true, insets: { ...NONE, top: 24 } };
const LARGEST = 3.571;
const LINE = 47.25;
const AT_343 = { width: 343, height: 454 };
const AT_399 = { width: 399, height: 454 };

const words = (lines: number, days = 1, breaks = false): Tall => ({
  title: lines * 48,
  day: days * 38,
  button: 51,
  breaks,
});
const upright = (lines: number) => layOut(PHONE, AT_343, [words(lines)], LINE, 0);
const turned = (...columns: Tall[]) => layOut(TURNED, AT_399, columns, LINE, 96);

describe('the card’s width', () => {
  it('is 8 from each side of a phone, with 343 for the calendar', () => {
    expect(upright(1)).toMatchObject({ width: 359, calendarMost: 343 });
    expect(columnsOf(PHONE, LARGEST, calendarExpected(PHONE, LARGEST).width)).toEqual([327]);
  });

  it('is what the calendar needs and 16 each side where the screen has it', () => {
    expect(layOut(PAD, AT_399, [words(1)], LINE, 0)).toMatchObject({
      width: 431,
      calendarMost: 399,
    });
    expect(columnsOf(PAD, LARGEST, calendarExpected(PAD, LARGEST).width)).toEqual([399]);
    const wide = { ...PHONE, width: 402 };
    expect(layOut(wide, { width: 330, height: 324 }, [words(1)], LINE, 0).width).toBe(362);
  });

  it('stays 380 on a tablet at the ordinary size', () => {
    expect(layOut(PAD, { width: 330, height: 324 }, [words(1)], LINE, 0).width).toBe(380);
  });
});

describe('before the calendar has laid itself out', () => {
  const before = (screen: Screen, fontScale: number, tall = words(1)) =>
    layOut(screen, calendarExpected(screen, fontScale), [tall], LINE, 0);

  it('is the card’s width already', () => {
    expect([before(PHONE, LARGEST).width, before(PHONE, 1).width]).toEqual([359, 359]);
    expect([before(PAD, LARGEST).width, before(PAD, 1).width]).toEqual([431, 380]);
  });

  it('has room for a calendar of any height, which can be scrolled', () => {
    expect(before(TURNED, LARGEST)).toMatchObject({ shows: 327, scrolls: true });
    expect(before(PHONE, LARGEST)).toMatchObject({ shows: 514, scrolls: true });
  });
});

describe('a phone held upright', () => {
  it('has 8 under the status bar and at the foot', () => {
    expect(roomIn(PHONE)).toEqual({ width: 359, height: 631 });
  });

  it('keeps the card’s own space under a title of one line', () => {
    expect(upright(1)).toMatchObject({ pad: 16, gap: 12, scrolls: false, shows: null });
  });

  it('halves it under a title of two, before anything scrolls', () => {
    expect(upright(2)).toMatchObject({ pad: 8, gap: 6, scrolls: false, writesDay: false });
  });

  it('scrolls under a title of three, with the day written over the button', () => {
    expect(upright(3)).toMatchObject({ pad: 8, gap: 6, scrolls: true, writesDay: true });
    expect(upright(3).shows).toBe(631 - 2 * 8 - 2 * 6 - 38 - 51);
  });
});

describe('a phone on its side', () => {
  it('keeps a title that scrolls over it 12 clear of the bar at its side', () => {
    expect(overCalendar(LARGEST)).toBe(AT_343.width - 12);
  });

  it('has the words in 208 beside a calendar as wide as it is, or in 264 beside one of 343', () => {
    expect(columnsOf(TURNED, LARGEST, 0)).toEqual([208, 264]);
    expect(columnsOf(TURNED, 1, 0)).toEqual([277]);
  });

  it('scrolls the calendar in 327, and always writes the day', () => {
    expect(turned(words(1, 2), words(1))).toMatchObject({
      beside: true,
      width: 651,
      calendarMost: 399,
      column: 0,
      shows: 327,
      scrolls: true,
      writesDay: true,
    });
  });

  it('scrolls nothing where the calendar fits, at the ordinary size', () => {
    const usual = layOut(TURNED, { width: 330, height: 324 }, [words(1)], LINE, 0);
    expect(usual).toMatchObject({ shows: 324, scrolls: false, writesDay: true });
  });

  it('gives the title room only where it does not fit over the day and the button', () => {
    expect(turned(words(3, 2), words(2, 2))).toMatchObject({ calendarMost: 399, column: 0 });
    expect(turned(words(4, 2), words(3, 2))).toMatchObject({ calendarMost: 343, column: 1 });
    expect(turned(words(3, 2, true), words(3, 2))).toMatchObject({ calendarMost: 343, column: 1 });
  });

  it('shows whole lines of a title that fits neither', () => {
    expect(turned(words(6, 2), words(5, 2)).titleMost).toBe(3 * 48);
    expect(turned(words(4, 2), words(3, 2)).titleMost).toBe(3 * 48);
    expect(turned(words(4, 2), words(3, 2)).titleScrolls).toBe(false);
  });
});

describe('the words at their full size', () => {
  const AX5_LINE = 80;
  const full = (lines: number, days: number, breaks = false): Tall => ({
    title: lines * AX5_LINE,
    day: days * 64,
    button: 72,
    breaks,
  });
  const beside = (...columns: Tall[]) => layOut(TURNED, AT_399, columns, AX5_LINE, 160);

  it('gives the button its own height where an upright card scrolls', () => {
    const card = layOut(PHONE, AT_343, [full(3, 2)], AX5_LINE, 0);
    expect(card).toMatchObject({ scrolls: true, titleScrolls: true });
    expect((card.shows ?? 0) + 2 * 8 + 2 * 6 + 2 * 64 + 72).toBe(roomIn(PHONE).height);
  });

  it('moves a title over the calendar where the column leaves it one line', () => {
    expect(beside(full(3, 2), full(2, 2))).toMatchObject({
      titleScrolls: true,
      titleMost: null,
      calendarMost: 343,
      column: 1,
      shows: 327,
      scrolls: true,
    });
  });

  it('keeps a title beside the calendar that is whole there, or shows two of its lines', () => {
    expect(beside(full(1, 2), full(1, 2)).titleScrolls).toBe(false);
    expect(beside(full(3, 1), full(3, 1))).toMatchObject({ titleScrolls: false, titleMost: 160 });
  });

  it('moves a title that would push the day or the button off the card', () => {
    const day = full(1, 3);
    expect(beside(day, day).titleScrolls).toBe(true);
    expect(day.day + 10 + day.button).toBeLessThanOrEqual(327);
  });

  it('moves a title with a word wider than either column', () => {
    expect(beside(full(1, 1, true), full(1, 1, true)).titleScrolls).toBe(true);
  });

  it('scrolls a calendar that fits alone, but not under its title', () => {
    const usual = { width: 330, height: 324 };
    const card = layOut(TURNED, usual, [full(2, 2)], AX5_LINE, 160);
    expect(card).toMatchObject({ titleScrolls: true, scrolls: true, shows: 327 });
  });
});

describe('a date by the button', () => {
  it('may break after a separator, and never inside its day, month or year', () => {
    expect(breakable('dom., 15/11/2026').split('\u200B')).toEqual(['dom., 15/', '11/', '2026']);
    expect(breakable('Sun, 15 Nov 2026')).toBe('Sun, 15 Nov 2026');
  });

  it('is reckoned on the longest of its year', () => {
    const write = (locale: string) => (day: string) =>
      formatEventDate(`${day}T12:00:00Z`, 'UTC', locale);
    const lengths = (locale: string) =>
      Array.from({ length: 365 }, (_, at) =>
        write(locale)(new Date(Date.UTC(2026, 0, 1 + at)).toISOString().slice(0, 10)),
      ).map((one) => one.length);
    for (const locale of ['en-GB', 'es-ES', 'fr-FR', 'pt-PT'])
      expect(longestDay(2026, write(locale))).toHaveLength(Math.max(...lengths(locale)));
  });
});

describe('what is whole', () => {
  const five = bandsOf({ title: 0, gap: 12, line: LINE, calendar: 454, weeks: 5 });
  const six = bandsOf({ title: 0, gap: 12, line: LINE, calendar: 454, weeks: 6 });
  const room = 327;

  it('has every month’s weeks in the same room, as iOS lays them', () => {
    const middles = (bands: typeof five) => bands.slice(2).map(({ y, high }) => y + high / 2);
    expect(middles(five).map(Math.round)).toEqual([145, 212, 278, 345, 411]);
    expect(middles(six).map(Math.round)).toEqual([140, 195, 251, 306, 361, 417]);
  });

  it('has a month of four weeks in the rows of five, the last one blank', () => {
    const four = bandsOf({ title: 0, gap: 12, line: LINE, calendar: 454, weeks: 4 });
    expect(weeksIn({ year: 2027, month: 2 }, 'en-GB')).toBe(4);
    expect(four).toEqual(five.slice(0, -1));
    expect(answering(four, 0, room)).toBe('111110');
  });

  it('is three weeks as the calendar opens, the fade over all that shows of the fourth', () => {
    expect(answering(five, 0, room)).toBe('1111100');
    expect(fadesOver(five, 0, room).above).toBe(0);
    expect(fadesOver(five, 0, room).below).toBeCloseTo(327 - 311.6, 1);
    expect(answering(six, 0, room)).toBe('11111000');
    expect(fadesOver(six, 0, room).below).toBeCloseTo(327 - 278.3, 1);
  });

  it('is four at the end, the first under the fade', () => {
    expect(answering(five, 127, room)).toBe('0001111');
    expect(fadesOver(five, 127, room).above).toBeCloseTo(178.5 - 127, 1);
    expect(fadesOver(five, 127, room).below).toBe(0);
  });

  it('counts a title’s lines where they scroll with the calendar', () => {
    const under = bandsOf({ title: 144, gap: 6, line: LINE, calendar: 454, weeks: 6 });
    expect(answering(under, 20, 514)).toBe('01111111100');
    expect(fadesOver(under, 20, 514).above).toBeCloseTo(28, 1);
  });

  it('starts Portugal’s week on a Monday, as iOS does', () => {
    const november = { year: 2026, month: 11 };
    expect(['en-GB', 'es-ES', 'fr-FR', 'pt-PT'].map((one) => weeksIn(november, one))).toEqual([
      6, 6, 6, 6,
    ]);
    expect(weeksIn(november, 'en-US')).toBe(5);
  });
});

describe('the month a touch turned to', () => {
  const size = AT_343;
  const tap = (x: number, y: number) => movedBy({ x, y }, { x: x + 2, y }, 80, size);
  const swipe = (x: number, y: number, ms = 200) =>
    movedBy({ x: 170, y: 250 }, { x: 170 + x, y: 250 + y }, ms, size);

  it('is the next or the last by its arrow, and the wheels by its heading', () => {
    expect(tap(325, 43)).toBe(1);
    expect(tap(270, 43)).toBe(-1);
    expect(tap(90, 43)).toBe('wheels');
    expect(tap(325, 146)).toBe(0);
  });

  it('is the next by a swipe to the left, and the same by a short one or by a scroll', () => {
    expect(swipe(-180, 10)).toBe(1);
    expect(swipe(180, 10)).toBe(-1);
    expect(swipe(-90, 4, 150)).toBe(1);
    expect(swipe(-60, 4, 900)).toBe(0);
    expect(swipe(-20, 200)).toBe(0);
  });
});
