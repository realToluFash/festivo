import type { DoorCodeCard, DoorShift } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  BLANK_FORM,
  type CodeClock,
  endsWords,
  eventEndWords,
  formFrom,
  newCode,
  shiftTag,
  withShift,
} from './doorCodes.ts';
import { clockWords, dayWords } from './staffTimes.ts';

const reordering = ((key: string, values: Record<string, string> = {}) =>
  key === 'doorCodes.dayTime'
    ? `${values.time} · ${values.day}`
    : `${key}(${values.at ?? ''})`) as unknown as TFunction;

const clock: CodeClock = {
  endsAt: '2026-12-05T23:00:00Z',
  timeZone: 'Europe/Paris',
  locale: 'fr',
  now: new Date('2026-12-01T10:00:00Z'),
};
const times = { long: false, timeZone: clock.timeZone, locale: clock.locale };
const eventEnd = Date.parse(clock.endsAt);
const reordered = `${clockWords(eventEnd, times)} · ${dayWords(eventEnd, times)}`;

describe('door code end words', () => {
  it("puts the event's end in the order the locale's dayTime gives", () => {
    expect(eventEndWords(clock, reordering)).toBe(reordered);
  });

  it('carries that order into the line for a code that ends with the event', () => {
    expect(endsWords({ kind: 'event' }, clock, reordering)).toBe(
      `doorCodes.endsEvent(${reordered})`,
    );
  });

  it('puts an earlier end in that order too', () => {
    const line = endsWords(
      { kind: 'earlier', day: '2026-12-05', time: '21:30' },
      clock,
      reordering,
    );
    const at = Date.parse('2026-12-05T20:30:00Z');

    expect(line).toBe(`doorCodes.endsEarlier(${clockWords(at, times)} · ${dayWords(at, times)})`);
  });
});

const WAITER: DoorShift = {
  id: 'waiter',
  job: 'Waiter',
  level: 'can_work_floor',
  startsAt: '2026-12-05T17:00:00Z',
  endsAt: '2026-12-06T00:00:00Z',
  places: 8,
  taken: 5,
  status: 'open',
};

const CODE: DoorCodeCard = {
  id: 'c1',
  code: 'T6PJ2VXC',
  link: 'https://soirely.test/d/T6PJ2VXC',
  qrSvg: '<svg/>',
  role: 'can_check_in',
  jobLabel: 'Waiting staff',
  useCap: 30,
  used: 5,
  status: 'working',
  expiresAt: clock.endsAt,
  stoppedAt: null,
  createdAt: '2026-12-01T09:00:00Z',
  shift: { ...WAITER, level: 'can_work_pass' },
};

describe('a door code and its shift (sc-234)', () => {
  it('picking a shift sets the level to its job’s, and No shift gives back the one before', () => {
    const picked = withShift({ ...BLANK_FORM, role: 'can_check_in' }, WAITER);

    expect([picked.shift?.id, picked.role]).toEqual(['waiter', 'can_work_floor']);
    expect(withShift(picked, null).role).toBe('can_check_in');
    expect(withShift(picked, { ...WAITER, id: 'door', level: 'can_view' }).before).toBe(
      'can_check_in',
    );
    expect(withShift(BLANK_FORM, { ...WAITER, level: 'can_run_floor' })).toBe(BLANK_FORM);
  });

  it('Make a new code keeps a shift that can still be named, at its job’s level now', () => {
    const form = formFrom(CODE, clock);

    expect([form.shift?.id, form.role, form.before]).toEqual([
      'waiter',
      'can_work_pass',
      'can_check_in',
    ]);
    expect(withShift(form, null).role).toBe('can_check_in');
  });

  it.each(['full', 'ended'] as const)('drops a %s shift and keeps the old level', (status) => {
    const form = formFrom({ ...CODE, shift: { ...WAITER, status } }, clock);

    expect([form.shift, form.role]).toEqual([null, 'can_check_in']);
  });

  it('drops a shift whose job now runs the floor', () => {
    expect(formFrom({ ...CODE, shift: { ...WAITER, level: 'can_run_floor' } }, clock).shift).toBe(
      null,
    );
  });

  it('sends the shift with the new code', () => {
    expect(newCode(withShift({ ...BLANK_FORM, cap: '30' }, WAITER), clock).shiftId).toBe('waiter');
    expect(newCode({ ...BLANK_FORM, cap: '30' }, clock).shiftId).toBeNull();
  });

  it('tags the card only while the code is live', () => {
    expect(shiftTag({ ...CODE, shift: { ...WAITER, status: 'full' } })).toBe('full');
    expect(shiftTag({ ...CODE, shift: { ...WAITER, status: 'ended' }, status: 'full' })).toBe(
      'ended',
    );
    expect(shiftTag({ ...CODE, shift: { ...WAITER, status: 'full' }, status: 'stopped' })).toBe(
      null,
    );
    expect(shiftTag(CODE)).toBe(null);
  });
});
