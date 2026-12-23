import { ApiError, type OwnShift } from '@soirely/api-client';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { askOnArrival, opensLine, ownShiftLine, refusalOf, rosterLines } from './cantMakeIt.ts';

beforeAll(async () => {
  await init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

const shift = (id: string, startsAt: string, endsAt: string, more: Partial<OwnShift> = {}) => ({
  id,
  job: 'Bar',
  startsAt,
  endsAt,
  cantMakeIt: false,
  changeable: true,
  ...more,
});

const evening = shift('a', '2027-03-06T17:00:00+01:00', '2027-03-06T23:00:00+01:00');
const late = shift('b', '2027-03-06T23:00:00+01:00', '2027-03-07T01:00:00+01:00');
const nextDay = shift('c', '2027-03-07T12:00:00+01:00', '2027-03-07T15:00:00+01:00');

describe("where S3's Can't make it lands (sc-112423)", () => {
  it('asks at once with one shift that day still to mark', () => {
    expect(askOnArrival([evening, nextDay], '2027-03-06')).toBe('a');
    expect(askOnArrival([{ ...evening, cantMakeIt: true }, late], '2027-03-06')).toBe('b');
  });

  it('asks nothing with two, with every one marked, from the start, or from the tap', () => {
    expect(askOnArrival([evening, late], '2027-03-06')).toBeNull();
    expect(askOnArrival([{ ...evening, cantMakeIt: true }], '2027-03-06')).toBeNull();
    expect(askOnArrival([{ ...evening, changeable: false }], '2027-03-06')).toBeNull();
    expect(askOnArrival([evening], undefined)).toBeNull();
  });
});

describe("Can't make it's words in the app (sc-112423)", () => {
  it("names the shift on the event's wall clock, the end's weekday only on another day", () => {
    expect(ownShiftLine(t, evening, false, 'en-GB')).toBe('Saturday 17:00 to 23:00');
    expect(ownShiftLine(t, late, false, 'en-GB')).toBe('Saturday 23:00 to Sunday 01:00');
  });

  it('says when Your night opens', () => {
    expect(opensLine(t, '2027-03-06T05:00:00+01:00', 'en-GB')).toBe(
      'This link works from 05:00 on Saturday 6 Mar.',
    );
  });

  it('reads a refusal as over once Finished, and started otherwise', () => {
    const refused = (code: string) => {
      const problem = { type: `https://soirely.com/errors/${code}`, title: 'No.', status: 409 };

      return new ApiError(problem, new Response(JSON.stringify(problem), { status: 409 }));
    };

    expect(refusalOf(refused('event_concluded'))).toBe('over');
    expect(refusalOf(refused('staff_shift_started'))).toBe('started');
    expect(refusalOf(new Error('offline'))).toBeNull();
  });

  it("gives the roster one line per marked shift, soonest first, in the organiser's words", () => {
    expect(
      rosterLines(
        t,
        'Waiter',
        [late, { ...nextDay, cantMakeIt: true }, { ...evening, cantMakeIt: true }],
        'en-GB',
      ),
    ).toEqual([
      'Can’t make their Waiter shift, Saturday 17:00 to 23:00.',
      'Can’t make their Waiter shift, Sunday 12:00 to 15:00.',
    ]);
  });
});
