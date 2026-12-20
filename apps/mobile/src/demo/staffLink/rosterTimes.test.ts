import { describe, expect, it } from 'vitest';

import { datedShifts, personShifts, rosterTimes, shiftWords } from './rosterTimes.ts';

const LAGOS = 'Africa/Lagos';
const LONDON = 'Europe/London';
const span = (startsAt: string, endsAt: string) => ({ startsAt, endsAt });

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

  it('reads the event’s clock with the phone in another zone', () => {
    const times = rosterTimes(span('2026-11-05T18:00:00Z', '2026-11-07T15:00:00Z'), [], LONDON);

    expect(shiftWords(span('2026-11-06T23:30:00Z', '2026-11-07T01:00:00Z'), times)).toBe(
      'Fri 6 Nov, 23:30 to Sat 7 Nov, 01:00',
    );
  });

  it('puts the earliest shift first and the rest for +{n} more; no shift is null', () => {
    const times = rosterTimes(span('2026-11-05T18:00:00Z', '2026-11-07T15:00:00Z'), [], LONDON);
    const later = span('2026-11-07T10:00:00Z', '2026-11-07T15:00:00Z');
    const earlier = span('2026-11-06T17:00:00Z', '2026-11-06T23:00:00Z');

    expect(personShifts([later, earlier], times)).toEqual({
      shift: 'Fri 6 Nov, 17:00 to 23:00',
      more: ['Sat 7 Nov, 10:00 to 15:00'],
    });
    expect(personShifts([], times)).toEqual({ shift: null, more: [] });
  });
});
