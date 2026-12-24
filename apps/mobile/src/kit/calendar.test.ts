import type { ListedEvent } from '@soirely/api-client';
import { calendarDays, shownPhase } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  agendaMonth,
  agendaOf,
  barLook,
  barWords,
  calEventOf,
  itemKey,
  kindsIn,
  landingIn,
  markWords,
  needsRowWords,
  nothingToShow,
  offRule,
  offsetsOf,
  piecesOf,
  pinnedOf,
  placeAfter,
  rowTitle,
  rowWhen,
  shownIn,
  topIndex,
  WIDE_WEEK,
  weekIndexOf,
  weeksAround,
} from './calendar.ts';
import { rowTag } from './eventsList.ts';

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  }),
);

const AT = new Date('2026-11-03T09:00:00Z');
const NOVEMBER = { year: 2026, month: 11 };

function event(name: string, rest: Partial<ListedEvent> = {}): ListedEvent {
  return {
    id: name,
    organisationId: 'org',
    name,
    type: 'wedding',
    status: 'live',
    phase: 'live',
    startsAt: '2026-11-06T19:00:00Z',
    endsAt: '2026-11-08T14:00:00Z',
    timeZone: 'Europe/London',
    dayCount: 3,
    currency: 'GBP',
    cover: null,
    venue: { name: 'The Landmark', address: null },
    arrivalNote: null,
    hosts: [],
    thankYou: null,
    madeLiveAt: '2026-10-01T00:00:00Z',
    pausedAt: null,
    concludedAt: null,
    createdAt: '2026-10-01T00:00:00Z',
    permissions: [],
    milestones: [],
    ...rest,
  };
}

const loaded = (one: ListedEvent, now = AT) => calEventOf(one, shownPhase(one, AT, now));

describe('an event on the Calendar', () => {
  it('takes the phase Events shows once its start has passed since the load', () => {
    const later = new Date('2026-11-06T20:00:00Z');
    const shown = loaded(event('Ada & Tunde'), later);

    expect(shown.phase).toBe('happening_now');
    expect(offRule(shown, i18n.t)).toBeNull();
    expect(barWords(shown, true, 3, i18n.t)).toBe('Ada & Tunde');
  });

  it('marks a finished one as Events does, and sinks it', () => {
    const after = new Date('2026-11-08T15:00:00Z');
    const shown = loaded(event('Ada & Tunde'), after);

    expect(shown.phase).toBe('finished');
    expect(offRule(shown, i18n.t)).toEqual(rowTag(shown, true, i18n.t));
    expect(barLook(shown)).toBe('sunk');
  });

  it('says Paused on a paused one, with the tag Events gives it', () => {
    const shown = loaded(
      event('Gala', { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T00:00:00Z' }),
    );

    expect(offRule(shown, i18n.t)).toEqual({ kind: 'paused', word: 'Paused' });
    expect(barLook(shown)).toBe('tint');
    expect(barWords(shown, true, 3, i18n.t)).toContain('Paused');
  });

  it('says Called off on a called-off one, and sinks it', () => {
    const shown = loaded(
      event('Offsite', {
        status: 'ended',
        phase: 'finished',
        concludedAt: '2026-11-02T10:00:00Z',
      }),
    );

    expect(shown.calledOff).toBe(true);
    expect(offRule(shown, i18n.t)).toEqual({ kind: 'ended', word: 'Called off' });
    expect(barLook(shown)).toBe('sunk');
  });

  it('leads with the word on a phone bar of two days, and keeps a one-day bar to its name', () => {
    const shown = loaded(event('Draft', { status: 'draft', phase: 'draft', madeLiveAt: null }));

    expect(barWords(shown, false, 2, i18n.t)).toMatch(/^Draft/);
    expect(barWords(shown, false, 1, i18n.t)).toBe('Draft');
  });
});

describe('the weeks', () => {
  const days = calendarDays([loaded(event('Ada & Tunde'))], 'all');
  const weeks = weeksAround(NOVEMBER, 1, days);

  it('run on one after another with no week twice, each starting on the first day', () => {
    const starts = weeks.map((week) => week.start);

    expect(new Set(starts).size).toBe(starts.length);
    expect(starts.every((start) => new Date(`${start}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
  });

  it('draw a three-day event as one bar in one lane', () => {
    const week = weeks[weekIndexOf(weeks, '2026-11-06')];
    if (week == null) throw new Error('No week holds Nov 6.');
    const bars = piecesOf(week, 3).filter((piece) => piece.kind === 'bar');

    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatchObject({ lane: 0, first: true, last: true });
  });

  it('count what a day has no room for as more', () => {
    const week = weeks[weekIndexOf(weeks, '2026-11-06')];
    const cell = week?.cells.find((each) => each.day === '2026-11-06');
    if (cell == null) throw new Error('No cell for Nov 6.');

    expect(shownIn(cell, 0).more).toBe(cell.items.length);
  });
});

describe('Agenda', () => {
  const days = calendarDays([loaded(event('Ada & Tunde'))], 'all');

  it('lists today even with nothing on it, under its month', () => {
    const entries = agendaOf(NOVEMBER, days, '2026-11-03');

    expect(entries.some((entry) => entry.kind === 'day' && entry.day === '2026-11-03')).toBe(true);
  });

  it('steps to the nearest month with days in it, and lands on the month asked for', () => {
    const entries = agendaOf(NOVEMBER, days, '2026-11-03');

    expect(agendaMonth(entries, { year: 2026, month: 9 }, 1)).toEqual(NOVEMBER);
    expect(agendaMonth(entries, NOVEMBER, 1)).toBeNull();
    expect(landingIn(entries, '2026-10-01', '2026-11-03')).toBe('month-2026-11');
  });
});

describe('‹ Calendar returns to the month it showed (sc-83008)', () => {
  const weeks = weeksAround(NOVEMBER, 1, new Map());
  const offsets = offsetsOf(weeks, WIDE_WEEK);
  const at = (day: string) => offsets[weekIndexOf(weeks, day)] ?? 0;
  const shown = at('2026-11-23');
  const monthAt = (y: number) => pinnedOf(weeks[topIndex(offsets, y)], NOVEMBER);
  const asked = { from: shown, to: shown };

  it('keeps the month when the grid jumps to its first week by itself', () => {
    const y = placeAfter(shown, { y: 0, byHand: false }, asked);

    expect(monthAt(0)).toEqual({ year: 2024, month: 11 });
    expect(monthAt(y)).toEqual(NOVEMBER);
  });

  it('keeps the month wherever else the grid lands by itself, inside the first week or months away', () => {
    const firstWeek = (offsets[1] ?? 0) / 2;
    const february = at('2027-02-10');

    expect(monthAt(firstWeek)).toEqual({ year: 2024, month: 11 });
    expect(placeAfter(shown, { y: firstWeek, byHand: false }, asked)).toBe(shown);
    expect(placeAfter(shown, { y: february, byHand: false }, null)).toBe(shown);
    expect(placeAfter(0, { y: february, byHand: false }, null)).toBe(0);
  });

  it('follows the reader’s hand anywhere, to the first week too', () => {
    expect(placeAfter(shown, { y: 0, byHand: true }, null)).toBe(0);
    expect(placeAfter(shown, { y: at('2027-02-10'), byHand: true }, asked)).toBe(at('2027-02-10'));
  });

  it('follows a glide we asked for along its way, and nothing past it', () => {
    const to = at('2026-12-01');
    const glide = { from: shown, to };

    expect(placeAfter(shown, { y: (shown + to) / 2, byHand: false }, glide)).toBe((shown + to) / 2);
    expect(placeAfter(shown, { y: to, byHand: false }, glide)).toBe(to);
    expect(placeAfter(shown, { y: 0, byHand: false }, glide)).toBe(shown);
  });

  it('takes a report within a point of the place as the place', () => {
    expect(placeAfter(shown, { y: shown + 0.5, byHand: false }, null)).toBe(shown + 0.5);
  });
});

describe('Only what needs you (sc-32803)', () => {
  const mine = (at: string) => ({
    at,
    title: 'Send numbers',
    note: null,
    owner: 'you' as const,
    area: 'guests',
    action: null,
    done: false,
  });
  const rowOf = (at: string, now: Date) => {
    const one = event('Board dinner', {
      timeZone: 'Europe/London',
      permissions: ['guests.manage'],
      milestones: [mine(at)],
    });
    const item = [...calendarDays([loaded(one, now)], 'needs', now).values()].flat()[0];

    if (item == null) throw new Error('no row');

    return item;
  };

  it('words a row ahead with no Overdue and a label that names its event', () => {
    const now = new Date('2026-11-03T09:00:00Z');
    const words = needsRowWords(
      rowOf('2026-11-05T12:00:00Z', now),
      'en',
      'Europe/London',
      now,
      i18n.t,
    );

    expect(words.late).toBe(false);
    expect(words.when).toBe('12:00');
    expect(words.label).toBe('Send numbers, Board dinner, 12:00');
  });

  it('says Overdue after the time, and in the label, once the row has passed', () => {
    const now = new Date('2026-11-03T09:00:00Z');
    const words = needsRowWords(
      rowOf('2026-11-02T12:00:00Z', now),
      'en',
      'Europe/London',
      now,
      i18n.t,
    );

    expect(words.late).toBe(true);
    expect(words.when).toBe('12:00 · Overdue');
    expect(words.label).toBe('Send numbers, Board dinner, 12:00, overdue');
  });
});

describe('the first-run card (sc-205036)', () => {
  const consultation = {
    id: 'con_1',
    enquiryId: 'enq_1',
    clientName: 'Lucía Fernández',
    startsAt: '2026-11-19T13:30:00Z',
    endsAt: '2026-11-19T14:30:00Z',
    timeZone: 'Europe/Madrid',
  };

  it('is for a reader with no events and no consultations', () => {
    expect(nothingToShow([], [])).toBe(true);
    expect(nothingToShow([], [consultation])).toBe(false);
    expect(nothingToShow([loaded(event('Ada & Tunde'))], [])).toBe(false);
  });
});

describe('a consultation on the Calendar (sc-31228)', () => {
  const consultation = {
    id: 'con_1',
    enquiryId: 'enq_1',
    clientName: 'Lucía Fernández',
    startsAt: '2026-11-19T13:30:00Z',
    endsAt: '2026-11-19T14:30:00Z',
    timeZone: 'Europe/Madrid',
  };
  const days = calendarDays([], 'all', AT, [consultation]);
  const item = days.get('2026-11-19')?.[0];

  it('is a mark on its own day, with its time and the client after "Consultation"', () => {
    if (item?.kind !== 'consultation') throw new Error('no consultation on Nov 19');

    expect(itemKey(item)).toBe('consultation-con_1');
    expect(rowTitle(item, i18n.t)).toBe('Consultation · Lucía Fernández');
    expect(markWords(item, true, 'en-GB', i18n.t)).toBe('14:30 Consultation · Lucía Fernández');
    expect(markWords(item, false, 'en-GB', i18n.t)).toBe('14:30');
    const week = weeksAround(NOVEMBER, 1, days, 0).find((one) =>
      one.cells.some((cell) => cell.day === '2026-11-19'),
    );

    expect(week == null ? [] : piecesOf(week, 3)).toEqual([
      expect.objectContaining({ kind: 'mark', item }),
    ]);
  });

  it('names its own zone where it differs from the reader', () => {
    if (item == null) throw new Error('no consultation on Nov 19');

    expect(rowWhen(item, 'en-GB', 'Europe/London', AT, i18n.t)).toBe('14:30 Europe/Madrid');
    expect(rowWhen(item, 'en-GB', 'Europe/Madrid', AT, i18n.t)).toBe('14:30');
  });

  it("is titled Erased enquiry once its enquiry's client is erased", () => {
    const erased = calendarDays([], 'all', AT, [{ ...consultation, clientName: null }])
      .get('2026-11-19')
      ?.at(0);

    if (erased?.kind !== 'consultation') throw new Error('no consultation on Nov 19');

    expect(rowTitle(erased, i18n.t)).toBe('Consultation · Erased enquiry');
  });

  it('names its kind in the key, after events and milestones and only when drawn', () => {
    const both = calendarDays([loaded(event('Ada & Tunde'))], 'all', AT, [consultation]);

    expect(kindsIn(weeksAround(NOVEMBER, 1, both, 0))).toEqual(['event', 'consultation']);
    expect(kindsIn(weeksAround(NOVEMBER, 1, calendarDays([], 'all', AT, []), 0))).toEqual([]);
  });
});
