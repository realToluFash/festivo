import { describe, expect, it } from 'vitest';

import {
  type ConsultationDraft,
  consultationProblems,
  nextConsultationWords,
} from './consultations.ts';

const NOW = new Date('2026-11-18T10:00:00Z');

const DRAFT: ConsultationDraft = {
  date: '2026-11-19',
  time: '14:30',
  timeZone: 'Europe/London',
  minutes: 60,
  how: 'video_call',
  where: '',
  link: 'https://meet.example.com/x',
  ledBy: 'm1',
};

describe('consultationProblems', () => {
  it('names each problem by its key', () => {
    expect(
      consultationProblems(
        { ...DRAFT, date: '2026-11-17', link: 'meet.example.com', ledBy: null },
        true,
        NOW,
        true,
      ),
    ).toEqual({ time: 'passed', link: 'linkNotHttps', ledBy: 'ledByMissing' });
  });

  it('counts the place in code points, past two hundred', () => {
    const where = '🎉'.repeat(201);

    expect(consultationProblems({ ...DRAFT, how: 'in_person', where }, false, NOW, false)).toEqual({
      where: 'whereTooLong',
    });
  });
});

describe('nextConsultationWords', () => {
  it('turns to a short date a week out', () => {
    expect(nextConsultationWords('2026-11-26T08:00:00Z', NOW, 'Europe/London', 'en')).toEqual({
      key: 'openDate',
      date: 'Thu, Nov 26',
      time: '08:00',
    });
  });

  it('gives a time in the one o’clock hour its own context', () => {
    expect(nextConsultationWords('2026-11-19T01:30:00Z', NOW, 'Europe/London', 'en')).toEqual({
      key: 'openTomorrow',
      time: '01:30',
      context: 'hour1',
    });
  });
});
