import { type StaffTimes, rangeWords, staffTimes } from '@soirely/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Span, datedShifts } from './rosterTimes.ts';

const LAGOS = 'Africa/Lagos';
const LONDON = 'Europe/London';
const span = (startsAt: string, endsAt: string): Span => ({ startsAt, endsAt });
const rosterTimes = (event: Span, shifts: Span[], timeZone: string) =>
  staffTimes({ ...event, timeZone }, shifts, 'en-GB');
const shiftWords = (shift: Span, times: StaffTimes) =>
  rangeWords(shift.startsAt, shift.endsAt, times, (key, values) =>
    key === 'jobs.range' ? `${values.start} to ${values.end}` : `${values.day}, ${values.time}`,
  );

describe('the phone roster’s shift times (sc-197123, as sc-3908)', () => {
  it('writes clock times alone under 24 hours, an overnight shift too', () => {
    const times = rosterTimes(
      span('2026-11-06T16:00:00+01:00', '2026-11-07T03:00:00+01:00'),
      [],
      LAGOS,
    );

    expect(times.long).toBe(false);
    expect(shiftWords(span('2026-11-06T22:00:00+01:00', '2026-11-07T02:00:00+01:00'), times)).toBe(
      '22:00 to 02:00',
    );
  });

  it('names the start’s day at 24 hours or more, and the end’s only on another date', () => {
    const times = rosterTimes(
      span('2026-11-05T18:00:00+01:00', '2026-11-07T15:00:00+01:00'),
      [],
      LAGOS,
    );

    expect(times.long).toBe(true);
    expect(shiftWords(span('2026-11-06T17:00:00+01:00', '2026-11-06T23:00:00+01:00'), times)).toBe(
      'Fri 6 Nov, 17:00 to 23:00',
    );
    expect(shiftWords(span('2026-11-06T22:00:00+01:00', '2026-11-07T02:00:00+01:00'), times)).toBe(
      'Fri 6 Nov, 22:00 to Sat 7 Nov, 02:00',
    );
  });

  it('is short at 23 hours 59 minutes and long at exactly 24 hours', () => {
    const event = span('2026-10-17T14:00:00+01:00', '2026-10-18T02:00:00+01:00');

    expect(
      rosterTimes(event, [span('2026-10-18T12:00:00+01:00', '2026-10-18T13:59:00+01:00')], LONDON)
        .long,
    ).toBe(false);
    expect(
      rosterTimes(event, [span('2026-10-18T12:00:00+01:00', '2026-10-18T14:00:00+01:00')], LONDON)
        .long,
    ).toBe(true);
  });

  it('lets an unassigned shift outside short hours add dates to everyone’s row', () => {
    const event = span('2026-10-17T14:00:00+01:00', '2026-10-18T02:00:00+01:00');
    const assigned = { kelechi: [span('2026-10-17T22:00:00+01:00', '2026-10-18T02:00:00+01:00')] };

    expect(datedShifts(event, assigned, [], LONDON).kelechi?.shift).toBe('22:00 to 02:00');
    expect(
      datedShifts(
        event,
        assigned,
        [span('2026-10-18T12:00:00+01:00', '2026-10-18T14:00:00+01:00')],
        LONDON,
      ).kelechi?.shift,
    ).toBe('Sat 17 Oct, 22:00 to Sun 18 Oct, 02:00');
  });

  it('counts 10:00 to 10:00 across the spring clock change in London as 24 hours', () => {
    const times = rosterTimes(
      span('2027-03-27T10:00:00Z', '2027-03-28T10:00:00+01:00'),
      [],
      LONDON,
    );

    expect(times.long).toBe(true);
  });

  it('puts the earliest shift first and the rest for +{n} more; no shift is null', () => {
    const event = span('2026-11-05T18:00:00Z', '2026-11-07T15:00:00Z');
    const later = span('2026-11-07T10:00:00Z', '2026-11-07T15:00:00Z');
    const earlier = span('2026-11-06T17:00:00Z', '2026-11-06T23:00:00Z');

    const shifts = datedShifts(event, { tope: [later, earlier], yusuf: [] }, [], LONDON);
    expect(shifts.tope).toEqual({
      shift: 'Fri 6 Nov, 17:00 to 23:00',
      more: ['Sat 7 Nov, 10:00 to 15:00'],
      spans: [earlier, later],
    });
    expect(shifts.yusuf).toEqual({ shift: null, more: [], spans: [] });
  });
});

describe('the phone roster’s shift times on a phone in Auckland, for events in Lagos and London (sc-197123)', () => {
  const was = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'Pacific/Auckland';
  });

  afterAll(() => {
    if (was == null) delete process.env.TZ;
    else process.env.TZ = was;
  });

  it('names the day and the end’s date on the event’s clock, not the phone’s', () => {
    const times = rosterTimes(span('2026-11-05T18:00:00Z', '2026-11-07T15:00:00Z'), [], LAGOS);

    expect(shiftWords(span('2026-11-06T23:15:00Z', '2026-11-07T02:00:00Z'), times)).toBe(
      'Sat 7 Nov, 00:15 to 03:00',
    );
    expect(shiftWords(span('2026-11-06T22:30:00Z', '2026-11-07T00:30:00Z'), times)).toBe(
      'Fri 6 Nov, 23:30 to Sat 7 Nov, 01:30',
    );
  });

  it('measures the 24 hours on the event’s clock across London’s spring change', () => {
    expect(rosterTimes(span('2027-03-27T10:00:00Z', '2027-03-28T09:59:00Z'), [], LONDON).long).toBe(
      true,
    );
    expect(rosterTimes(span('2027-03-27T10:00:00Z', '2027-03-28T08:59:00Z'), [], LONDON).long).toBe(
      false,
    );
  });
});
