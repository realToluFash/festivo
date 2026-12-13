import { describe, expect, it } from 'vitest';

import { asShiftsAhead } from './myNight.ts';

const shift = {
  id: 'h1',
  job: 'Bar',
  startsAt: '2027-03-06T18:00:00+01:00',
  endsAt: '2027-03-06T23:00:00+01:00',
  cantMakeIt: false,
  changeable: true,
};

const ahead = {
  event: { id: 'e1', name: 'Owambe', timeZone: 'Africa/Lagos' },
  from: '2027-03-06T06:00:00+01:00',
  organisation: 'Ìrè Events',
  longEvent: false,
  shifts: [shift],
};

describe('asShiftsAhead', () => {
  it('reads when Your night opens and the shifts still to start', () => {
    expect(asShiftsAhead(ahead)).toEqual(ahead);
  });

  it('is null for a shift it does not know', () => {
    expect(asShiftsAhead({ ...ahead, shifts: [{ ...shift, changeable: undefined }] })).toBeNull();
    expect(asShiftsAhead({ ...ahead, from: null })).toBeNull();
  });
});
