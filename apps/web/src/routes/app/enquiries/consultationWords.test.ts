import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  type ConsultationDraft,
  cancelledByLost,
  inputOf,
  nextLine,
  problemsOf,
  timesWords,
} from './consultationWords.ts';

const t = ((key: string, values?: Record<string, unknown>) =>
  values == null ? key : `${key} ${JSON.stringify(values)}`) as unknown as TFunction;

const NOW = new Date('2026-11-18T10:00:00Z');

const DRAFT: ConsultationDraft = {
  date: '2026-11-19',
  time: '14:30',
  timeZone: 'Europe/London',
  minutes: 60,
  how: 'in_person',
  where: 'Studio 4',
  link: 'https://meet.example.com/x',
  ledBy: 'm1',
};

describe('the Open row line', () => {
  const at = (startsAt: string) => ({ startsAt, timeZone: 'Europe/London' });

  it('says today, tomorrow, a weekday within the week, then a short date', () => {
    expect(nextLine(at('2026-11-18T15:00:00Z'), NOW, 'Europe/London', 'en', t)).toContain(
      'openToday',
    );
    expect(nextLine(at('2026-11-19T14:30:00Z'), NOW, 'Europe/London', 'en', t)).toBe(
      'enquiries.consultations.openTomorrow {"time":"14:30"}',
    );
    expect(nextLine(at('2026-11-24T11:00:00Z'), NOW, 'Europe/London', 'en', t)).toContain(
      '"day":"Tuesday"',
    );
    expect(nextLine(at('2026-11-26T08:00:00Z'), NOW, 'Europe/London', 'en', t)).toContain(
      'openDate',
    );
  });
});

describe('a row’s times', () => {
  it('reads in the consultation’s own zone and names it when it is not the reader’s', () => {
    const one = {
      startsAt: '2026-11-26T07:00:00Z',
      endsAt: '2026-11-26T08:00:00Z',
      timeZone: 'Europe/Madrid',
    };

    expect(timesWords(one, 'Europe/Madrid', 'en')).toBe('08:00–09:00');
    expect(timesWords(one, 'Europe/London', 'en')).toBe('08:00–09:00 Europe/Madrid');
  });
});

describe('the panel’s problems', () => {
  it('asks for the date and the time', () => {
    const found = problemsOf({ ...DRAFT, date: '', time: '' }, false, NOW, true, t);

    expect(Object.keys(found)).toEqual(['date', 'time']);
  });

  it('refuses a start that has passed only once the start was touched', () => {
    const past = { ...DRAFT, date: '2026-11-17' };

    expect(problemsOf(past, false, NOW, true, t).time).toBeUndefined();
    expect(problemsOf(past, true, NOW, true, t).time).toContain('enquiries.consultations.passed');
  });

  it('checks the link only for a video call, and the leader only when one is chosen', () => {
    expect(
      problemsOf({ ...DRAFT, link: 'http://x.com' }, false, NOW, true, t).link,
    ).toBeUndefined();
    expect(
      problemsOf({ ...DRAFT, how: 'video_call', link: 'http://x.com' }, false, NOW, true, t).link,
    ).toContain('enquiries.consultations.linkNotHttps');
    expect(problemsOf({ ...DRAFT, ledBy: null }, false, NOW, false, t).ledBy).toBeUndefined();
    expect(problemsOf({ ...DRAFT, ledBy: null }, false, NOW, true, t).ledBy).toBeDefined();
  });
});

describe('what is sent', () => {
  it('sends only the chosen How’s place or link, and the leader only when it is chosen', () => {
    expect(inputOf(DRAFT, false)).toEqual({
      date: '2026-11-19',
      time: '14:30',
      timeZone: 'Europe/London',
      minutes: 60,
      how: 'in_person',
      where: 'Studio 4',
      link: null,
    });
    expect(inputOf({ ...DRAFT, how: 'phone_call' }, true)).toMatchObject({
      where: null,
      link: null,
      ledBy: 'm1',
    });
  });
});

it('counts what closing as Lost cancels', () => {
  expect(
    cancelledByLost([
      { status: 'next' },
      { status: 'booked' },
      { status: 'held' },
      { status: 'cancelled' },
    ]),
  ).toBe(2);
});
