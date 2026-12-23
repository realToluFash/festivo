import { describe, expect, it } from 'vitest';

import {
  type Cancellation,
  type Evidence,
  SUPPORT_CANCELLATION_STATES,
  cancellationSampleFor,
  cancellationStateOf,
  checkKept,
  checkMatch,
  checkNew,
  checkNotice,
  effectiveOn,
  endedAt,
  instantOf,
  laterCharges,
  mostKept,
  newFormAt,
  outstanding,
  readsAs,
  refundDueOn,
  withMessage,
} from './supportCancellation.ts';

function caseIn(state: Parameters<typeof cancellationSampleFor>[0]) {
  const sample = cancellationSampleFor(state);
  const one = sample.cases[0];
  if (one == null) throw new Error(`no case in ${state}`);

  return { ...sample, one, left: outstanding(one, sample.payments, sample.purchases) };
}

const keys = (left: readonly { key: string }[]) => left.map((each) => each.key);

const entry = (kind: Evidence['kind'], on: string | null = null): Evidence => ({
  id: `${kind}-${on ?? ''}`,
  kind,
  on,
  source: 'Paddle email, ticket 4288',
  dated: '2026-12-01',
  at: '2026-12-01T09:12:00Z',
  agent: 'Ana Lima',
});

describe('An immediate cancellation in the support console (sc-202823)', () => {
  it('knows only its own states', () => {
    expect(cancellationStateOf('cancelPaddle')).toBe('cancelPaddle');
    expect(cancellationStateOf('refund')).toBeNull();
    expect(SUPPORT_CANCELLATION_STATES.map((state) => cancellationSampleFor(state))).toHaveLength(
      SUPPORT_CANCELLATION_STATES.length,
    );
  });

  it('takes the effective date from the buyer’s sending date, never from Paddle’s end', () => {
    const { one } = caseIn('cancelLater');

    expect(one.ended?.slice(0, 10)).toBe('2026-12-11');
    expect(effectiveOn(one)).toBe('2026-12-10');
    expect(refundDueOn(one)).toBe('2026-12-24');
  });

  it('reads the sending time in the buyer’s zone', () => {
    const at = (zone: string, date = '2026-12-10') =>
      new Date(instantOf({ date, time: '08:40', zone })).toISOString();

    expect(at('Europe/London')).toBe('2026-12-10T08:40:00.000Z');
    expect(at('Europe/Paris')).toBe('2026-12-10T07:40:00.000Z');
    expect(at('Europe/London', '2026-07-10')).toBe('2026-07-10T07:40:00.000Z');
  });

  it('stays open on a sending date nobody knows, and settles once it is known', () => {
    const { one, left, payments, purchases } = caseIn('cancelPaddle');

    expect(keys(left)).toEqual(['sent']);
    expect(refundDueOn(one)).toBeNull();
    const known: Cancellation = {
      ...one,
      sent: { date: '2026-12-09', time: '14:30', zone: 'Europe/London' },
    };
    expect(outstanding(known, payments, purchases)).toEqual([]);
  });

  it('flags an acknowledgement that states another date', () => {
    const { one, payments, purchases } = caseIn('cancelPaddle');
    const known: Cancellation = {
      ...one,
      sent: { date: '2026-12-08', time: '14:30', zone: 'Europe/London' },
    };

    expect(keys(outstanding(known, payments, purchases))).toEqual(['acknowledged']);
  });

  it('stays open while Paddle’s outcome is pending, waits for approval or is a refusal', () => {
    expect(keys(caseIn('cancelSoirely').left)).toEqual(['acknowledged', 'ended', 'refund']);
    expect(keys(caseIn('cancelPending').left)).toEqual(['refund']);
    expect(keys(caseIn('cancelAwaiting').left)).toEqual(['refund']);
    expect(keys(caseIn('cancelDeclined').left)).toEqual(['refund']);
    expect(keys(caseIn('cancelHandoffFailed').left)).toContain('handoff');
    expect(refundDueOn(caseIn('cancelAwaiting').one)).toBe('2026-12-24');
    expect(caseIn('cancelSettled').left).toEqual([]);
  });

  it('owes back in full a charge taken after the effective date', () => {
    const { one, left, payments, purchases } = caseIn('cancelLater');

    expect(laterCharges(one, payments, purchases).map((each) => each.invoice.id)).toEqual(['xr']);
    expect(keys(left)).toEqual(['later-xr']);
  });

  it('keeps the first sending time through repeats, and adds one message once', () => {
    const { one } = caseIn('cancelPending');
    const repeat = {
      origin: 'paddle' as const,
      sent: { date: '2026-12-11', time: '07:55', zone: 'Europe/London' },
      keptAt: 'Paddle email, ticket 4318',
    };
    const twice = withMessage(withMessage(one, repeat), repeat);

    expect(twice.sent).toEqual(one.sent);
    expect(twice.repeats).toEqual([repeat]);
    expect(withMessage(one, { ...repeat, origin: one.origin, keptAt: one.keptAt })).toBe(one);
  });

  it('moves to an earlier message, and never fills an unknown first time from a repeat', () => {
    const earlier = {
      origin: 'paddle' as const,
      sent: { date: '2026-12-09', time: '19:00', zone: 'Europe/London' },
      keptAt: 'Paddle email, ticket 4318',
    };

    expect(effectiveOn(withMessage(caseIn('cancelPending').one, earlier))).toBe('2026-12-09');
    expect(withMessage(caseIn('cancelPaddle').one, earlier).sent).toBeNull();
  });

  it('keeps Paddle’s first end time when its webhook comes again', () => {
    const { one } = caseIn('cancelSoirely');
    const ended = endedAt(one, '2026-12-11T09:02:00Z');

    expect(endedAt(ended, '2026-12-11T10:00:00Z').ended).toBe('2026-12-11T09:02:00Z');
  });

  it('caps an amount kept at the share through the effective date', () => {
    const { purchases, payments } = caseIn('cancelPending');
    const [purchase] = purchases;
    const [payment] = payments;
    if (purchase == null || payment == null) throw new Error('no purchase');
    const most = mostKept(payment.taken, purchase, '2026-12-10');

    expect(most).toBe(1690);
    const check = checkKept(most, '£16.90');
    expect(check({ amount: '16.90', evidence: 'Ticket 4311' })).toEqual({});
    expect(check({ amount: '16.91', evidence: 'Ticket 4311' })['amount']).toContain('£16.90');
    expect(Object.keys(check({ amount: '0', evidence: '' }))).toEqual(['amount', 'evidence']);
  });

  it('checks a new record before it is sent', () => {
    const filled = newFormAt('cancelSaveFailed') ?? {};

    expect(checkNew(filled)).toEqual({});
    expect(Object.keys(checkNew(newFormAt('cancelInvalid') ?? {})).toSorted()).toEqual([
      'date',
      'gotTime',
      'keptAt',
    ]);
    expect(checkNew(newFormAt('cancelNewPaddle') ?? {})).toEqual({});
    expect(checkNew({ ...filled, known: 'no' })).toEqual({});
    expect(checkNew(newFormAt('cancelUnmatched') ?? {})['purchase']).toContain(
      'not on this organisation',
    );
    expect(checkNew({ ...filled, gotTime: '08:39' })['gotDate']).toContain('after the buyer');
    expect(checkNew({ ...filled, date: '2026-12-12' })['date']).toContain('has passed');
  });

  it('matches one Paddle adjustment to one payment, up to what is left', () => {
    const { payments } = caseIn('cancelLater');
    const check = checkMatch(payments);
    const form = { payment: 'xr', adjustment: 'adj_01jev3q5s7u9w2y4a6c8e1g3j5', amount: '39' };

    expect(check(form)).toEqual({});
    expect(check({ ...form, amount: '39.01' })['amount']).toContain('£39');
    expect(check({ ...form, adjustment: 'adj_1' })['adjustment']).toContain('whole ID');
    expect(
      check({ ...form, adjustment: payments[1]?.adjustments?.[0] ?? '' })['adjustment'],
    ).toContain('already matched');
  });

  it('reads notice evidence so that nothing shortens the buyer’s window', () => {
    const none = 'No verified notice, so the longest limit applies';

    expect(readsAs([])).toBe(none);
    expect(readsAs([entry('onTime')])).toBe('Notice received on time');
    expect(readsAs([entry('missing'), entry('onTime')])).toBe(none);
    expect(readsAs([entry('lateUnknown')])).toBe(none);
    expect(readsAs([entry('onTime'), entry('late', '2026-11-30')])).toContain('30 Nov 2026');
    expect(readsAs([entry('laterReported'), entry('onTime')])).toContain('route stays up');
    expect(
      readsAs([entry('laterGiven', '2027-01-05'), entry('laterReported'), entry('onTime')]),
    ).toBe('Notice received on time. Later last day given to the buyer: 5 Jan 2027');
    expect(
      readsAs([entry('laterGiven', '2026-12-20'), entry('laterGiven', '2027-01-05')]),
    ).toContain('5 Jan 2027');
  });

  it('asks for the day a late notice was received', () => {
    const form = { kind: 'late', source: 'Ticket 4288', dated: '2026-12-01' };

    expect(Object.keys(checkNotice(form))).toEqual(['on']);
    expect(checkNotice({ ...form, on: '2026-11-30' })).toEqual({});
    expect(checkNotice({ ...form, kind: 'lateUnknown' })).toEqual({});
    expect(checkNotice({ ...form, kind: 'laterGiven', on: '2027-01-05' })).toEqual({});
  });
});
