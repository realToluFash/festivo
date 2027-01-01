import { ApiError, type CheckIn, type CheckInGuest } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  isCheckInCode,
  passesLater,
  refusedForGood,
  rescanned,
  scanned,
  sendWaiting,
  unwait,
  waitFor,
  withWaiting,
  type WaitingArrival,
  zonedStamp,
} from './doorScan.ts';

const CODE_DIGEST = 'a'.repeat(64);

function refusal(status: number, code: string): ApiError {
  const problem = { type: `https://soirely.com/errors/${code}`, title: 'No.', status };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status }));
}

function guest(id: string, more: Partial<CheckInGuest> = {}): CheckInGuest {
  return {
    id,
    fullName: id,
    reply: 'coming',
    repliedAt: '2030-11-01T10:00:00+01:00',
    code: null,
    walkIn: false,
    arrival: null,
    seat: null,
    companions: [],
    ...more,
  };
}

const ADAEZE = guest('adaeze', {
  code: CODE_DIGEST,
  companions: [
    { id: 'obi', fullName: 'Obi', state: 'coming', arrival: null, seat: null },
    { id: 'held', fullName: null, state: 'held', arrival: null, seat: null },
  ],
});

const LIST: CheckIn = {
  state: 'open',
  opensAt: '2030-11-14T14:00:00+01:00',
  timeZone: 'Africa/Lagos',
  seated: false,
  count: { attended: 0, expected: 3 },
  guests: [ADAEZE, guest('musa', { code: 'b'.repeat(64) })],
};

const ON_SEVEN: WaitingArrival = { guestId: 'adaeze', at: '2030-11-14T19:00:00+01:00', by: 'Ana' };

describe("the door's scan (sc-1301)", () => {
  it('takes 43 base64url characters as a code and nothing else a camera reads', () => {
    expect(isCheckInCode('q2k9tD0tX3vYb1mLw7pZc4sRf8hJn6aE5uGi0oKy2Vx')).toBe(true);
    expect(isCheckInCode('https://soirely.com/d/ABCD-1234')).toBe(false);
    expect(isCheckInCode('q2k9tD0tX3vYb1mLw7pZc4sRf8hJn6aE5uGi0oKy2V')).toBe(false);
  });

  it('brings up the guest and their companions by the digest, held ones held', () => {
    const read = scanned(LIST, CODE_DIGEST);

    expect(read.kind).toBe('guest');
    if (read.kind !== 'guest') return;
    expect(read.guest.id).toBe('adaeze');
    expect(read.companions.map((one) => one.state)).toEqual(['coming', 'held']);
    expect([read.arrived, read.notComingSince]).toEqual([null, null]);
  });

  it('says when, and who, for a guest already in', () => {
    const arrival = { at: '2030-11-14T18:12:00+01:00', by: 'Ana Souza' };
    const list = { ...LIST, guests: [{ ...ADAEZE, arrival }] };

    expect(scanned(list, CODE_DIGEST)).toMatchObject({ kind: 'guest', arrived: arrival });
  });

  it('names the date of a reply now Not coming', () => {
    const list = { ...LIST, guests: [{ ...ADAEZE, reply: 'notComing' as const }] };

    expect(scanned(list, CODE_DIGEST)).toMatchObject({
      notComingSince: '2030-11-01T10:00:00+01:00',
    });
  });

  it('gives one answer for a code the list does not hold, a walk-in with no code included', () => {
    const list = { ...LIST, guests: [...LIST.guests, guest('walk', { walkIn: true })] };

    expect(scanned(list, 'c'.repeat(64))).toEqual({ kind: 'notOnList' });
    expect(scanned(list, '')).toEqual({ kind: 'notOnList' });
  });
});

describe('arrivals waiting to sync (sc-1301)', () => {
  it('shows a waiting arrival as arrived and counts it once', () => {
    const shown = withWaiting(LIST, [ON_SEVEN, { ...ON_SEVEN, guestId: 'obi' }]);

    expect(shown.guests[0]?.arrival).toEqual({ at: ON_SEVEN.at, by: 'Ana' });
    expect(shown.guests[0]?.companions[0]?.arrival).not.toBeNull();
    expect(shown.count.attended).toBe(2);
  });

  it('keeps an arrival the list already has, adding nothing to the count', () => {
    const arrival = { at: '2030-11-14T18:50:00+01:00', by: 'Bo' };
    const list = { ...LIST, guests: [{ ...ADAEZE, arrival }], count: { attended: 1, expected: 3 } };

    const shown = withWaiting(list, [ON_SEVEN]);

    expect(shown.guests[0]?.arrival).toEqual(arrival);
    expect(shown.count.attended).toBe(1);
  });

  it('records one arrival a person, the first, and undo takes it back', () => {
    const later = { ...ON_SEVEN, at: '2030-11-14T19:10:00+01:00' };

    expect(waitFor(waitFor([], ON_SEVEN), later)).toEqual([ON_SEVEN]);
    expect(unwait([ON_SEVEN], 'adaeze')).toEqual([]);
  });

  it('sends in order, drops one refused for good, and stops on any other failure keeping the rest', async () => {
    const obi = { ...ON_SEVEN, guestId: 'obi' };
    const musa = { ...ON_SEVEN, guestId: 'musa' };
    const sent: string[] = [];
    const answered: string[] = [];

    const send = async (arrival: WaitingArrival) => {
      sent.push(arrival.guestId);
      if (arrival.guestId === 'adaeze') throw refusal(404, 'not_found');
      if (arrival.guestId === 'musa') throw refusal(503, 'server_error');

      return LIST;
    };
    const result = await sendWaiting([ON_SEVEN, obi, musa], send, (one) => {
      answered.push(one.guestId);
    });

    expect(sent).toEqual(['adaeze', 'obi', 'musa']);
    expect(answered).toEqual(['adaeze', 'obi']);
    expect(result).toEqual({ left: [musa], checkIn: LIST });
  });

  it('drops an arrival only when the guest is gone or the door was shut at that time', () => {
    expect(refusedForGood(refusal(404, 'not_found'))).toBe(true);
    expect(refusedForGood(refusal(409, 'check_in_closed'))).toBe(true);
    expect(refusedForGood(refusal(409, 'guest_erased'))).toBe(true);
    expect(refusedForGood(refusal(503, 'server_error'))).toBe(false);
    expect(refusedForGood(refusal(429, 'too_many_requests'))).toBe(false);
    expect(refusedForGood(refusal(401, 'unauthorized'))).toBe(false);
    expect(refusedForGood(refusal(408, 'request_timeout'))).toBe(false);
    expect(refusedForGood(new TypeError('Network request failed'))).toBe(false);
  });

  it('keeps an online Arrived for later only when it can pass then', () => {
    expect(passesLater(new TypeError('Network request failed'))).toBe(true);
    expect(passesLater(refusal(503, 'server_error'))).toBe(true);
    expect(passesLater(refusal(408, 'request_timeout'))).toBe(true);
    expect(passesLater(refusal(429, 'too_many_requests'))).toBe(true);
    expect(passesLater(refusal(403, 'permission_required'))).toBe(false);
    expect(passesLater(refusal(403, 'organisation_two_factor_required'))).toBe(false);
    expect(passesLater(refusal(404, 'not_found'))).toBe(false);
    expect(passesLater(refusal(409, 'check_in_closed'))).toBe(false);
  });

  it("writes an arrival kept offline at the door's wall clock, in the zone's offset", () => {
    const at = new Date('2030-11-14T18:31:05Z');

    expect(zonedStamp(at, 'Africa/Lagos')).toBe('2030-11-14T19:31:05+01:00');
    expect(zonedStamp(at, 'America/Sao_Paulo')).toBe('2030-11-14T15:31:05-03:00');
    expect(zonedStamp(at, 'UTC')).toBe('2030-11-14T18:31:05+00:00');
  });

  it('shows a scanned guest as the list now holds them, and one since removed as not on it', () => {
    const arrival = { at: '2030-11-14T19:00:00+01:00', by: 'Ana' };
    const list = { ...LIST, guests: [{ ...ADAEZE, arrival }] };

    expect(rescanned(list, 'adaeze')).toMatchObject({ kind: 'guest', arrived: arrival });
    expect(rescanned({ ...LIST, guests: [] }, 'adaeze')).toEqual({ kind: 'notOnList' });
  });

  it('keeps an open result on a guest since erased, with only the arrival the server has (sc-213108)', () => {
    const erased = { ...ADAEZE, fullName: 'Erased guest', erased: true };
    const list = { ...LIST, guests: [{ ...erased, code: null }] };
    const shown = withWaiting(list, [ON_SEVEN, { ...ON_SEVEN, guestId: 'obi' }]);

    expect(rescanned(shown, 'adaeze')).toMatchObject({
      kind: 'guest',
      arrived: null,
      guest: { fullName: 'Erased guest', companions: [{ arrival: { by: 'Ana' } }, {}] },
    });
    expect(shown.count.attended).toBe(1);
    expect(scanned({ ...LIST, guests: [erased] }, CODE_DIGEST)).toEqual({ kind: 'notOnList' });
  });

  it('says which refusals were for an erased guest, and sends the rest (sc-213108)', async () => {
    const obi = { ...ON_SEVEN, guestId: 'obi' };
    const answered: [string, boolean][] = [];
    const send = async (arrival: WaitingArrival) => {
      if (arrival.guestId === 'adaeze') throw refusal(409, 'guest_erased');
      return LIST;
    };

    await sendWaiting([ON_SEVEN, obi], send, (one, erased) => {
      answered.push([one.guestId, erased]);
    });
    expect(answered).toEqual([
      ['adaeze', true],
      ['obi', false],
    ]);
  });
});
