import { describe, expect, it } from 'vitest';

import {
  type Cancellation,
  type Evidence,
  SUPPORT_CANCELLATION_STATES,
  cancellationSampleFor,
  cancellationStateOf,
  checkClose,
  checkCorrection,
  checkKept,
  checkMatch,
  checkNew,
  checkNotice,
  checkReopen,
  checkSentForm,
  closeFormAt,
  closedAs,
  correctionsFor,
  dueBack,
  effectiveOn,
  endedAt,
  instantOf,
  laterCharges,
  mostKept,
  newFormAt,
  outstanding,
  readsAs,
  refundDueOn,
  reopenFormAt,
  reopenedBecause,
  shareAllowed,
  withMessage,
} from './supportCancellation.ts';

function caseIn(state: Parameters<typeof cancellationSampleFor>[0]) {
  const sample = cancellationSampleFor(state);
  const one = sample.cases[0];
  if (one == null) throw new Error(`no case in ${state}`);

  const purchase = sample.purchases.find((each) => each.invoiceId === one.invoiceId);
  const bought = sample.payments.find((each) => each.invoice.id === one.invoiceId);
  if (purchase == null || bought == null) throw new Error(`no purchase in ${state}`);

  return {
    ...sample,
    one,
    purchase,
    bought,
    entries: sample.evidence[one.invoiceId] ?? [],
    left: outstanding(one, sample.payments, sample.purchases, sample.coverage),
  };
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

  it('settles with the sending date unknown once acknowledged, ended and refunded in full', () => {
    const { one, left } = caseIn('cancelPaddleSettled');

    expect(left).toEqual([]);
    expect(effectiveOn(one)).toBeNull();
    expect(refundDueOn(one)).toBeNull();
    expect(keys(caseIn('cancelPaddle').left)).toEqual(['acknowledged']);
  });

  it('with the sending date unknown, holds the case for any charge since the purchase', () => {
    const { left } = caseIn('cancelPaddleCharge');

    expect(keys(left)).toEqual(['later-xr']);
    expect(left[0]?.words).toContain('record when it was sent');
  });

  it('opens a settled case again when a new charge is found', () => {
    const { one, payments, purchases } = caseIn('cancelSettled');
    const later = caseIn('cancelLater');
    const charge = later.payments.filter((each) => each.invoice.id === 'xr');
    const bought = later.purchases.filter((each) => each.invoiceId === 'xr');

    expect(outstanding(one, payments, purchases)).toEqual([]);
    expect(keys(outstanding(one, [...payments, ...charge], [...purchases, ...bought]))).toEqual([
      'later-xr',
    ]);
  });

  it('flags an acknowledgement that states another date', () => {
    const { one, payments, purchases } = caseIn('cancelPaddleSettled');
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

  it('owes back in full a charge taken later on the day the buyer wrote', () => {
    const { one, left, payments, purchases } = caseIn('cancelLater');

    expect(laterCharges(one, payments, purchases).map((each) => each.invoice.id)).toEqual(['xr']);
    expect(keys(left)).toEqual(['later-xr']);
    const sentAt = (time: string): Cancellation => ({
      ...one,
      sent: { date: '2026-12-10', time, zone: 'Europe/London' },
    });
    expect(laterCharges(sentAt('10:15'), payments, purchases)).toEqual([]);
    expect(laterCharges(sentAt(''), payments, purchases)).toHaveLength(1);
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

  it('counts whole 24-hour periods for the most that can be kept', () => {
    const { purchase } = caseIn('cancelPending');
    const bought = {
      ...purchase,
      from: '2026-11-01',
      to: '2026-12-01',
      startsAt: '2026-11-01T14:59:00Z',
      paidAt: '2026-11-01T15:00:00Z',
    };
    const kept = (date: string, time: string) =>
      mostKept(3000, bought, { date, time, zone: 'Europe/London' }).cents;

    expect(kept('2026-11-01', '21:00')).toBe(0);
    expect(kept('2026-11-02', '14:59')).toBe(0);
    expect(kept('2026-11-02', '15:00')).toBe(100);
    expect(kept('2026-11-11', '16:00')).toBe(1000);
    expect(kept('2026-11-11', '')).toBe(900);
    expect(kept('2027-02-01', '09:00')).toBe(3000);
  });

  it('owes the refund in full until coverage, sending date, proof and plan all allow a share', () => {
    const { one, purchase, bought, coverage } = caseIn('cancelCovered');
    const allowed = (
      change: Partial<Cancellation> = {},
      planChanged = false,
      from: string | null = coverage,
    ) => shareAllowed({ ...one, ...change }, { ...purchase, planChanged }, bought, from).cents;

    expect(allowed()).toBe(1430);
    expect(allowed({}, false, null)).toBe(0);
    expect(allowed({}, false, '2026-11-29')).toBe(0);
    expect(allowed({ sent: null })).toBe(0);
    expect(allowed({ proof: null })).toBe(0);
    expect(allowed({}, true)).toBe(0);
  });

  it('leaves a shortfall open, and accepts a smaller share', () => {
    const pending = caseIn('cancelKept');
    expect(dueBack(pending.one, pending.purchase, pending.bought, pending.coverage)).toBe(3900);
    expect(pending.left[0]?.words).toContain('£14.30 is still owed');

    expect(caseIn('cancelCovered').left[0]?.words).toContain('£1.70 is still owed');
    expect(caseIn('cancelCoveredLess').left).toEqual([]);
  });

  it('records what Paddle kept, up to what it has not refunded', () => {
    const check = checkKept(1690, '£16.90');

    expect(check({ amount: '16.90', evidence: 'Ticket 4311' })).toEqual({});
    expect(check({ amount: '16.91', evidence: 'Ticket 4311' })['amount']).toContain('£16.90');
    expect(Object.keys(check({ amount: '0', evidence: '' }))).toEqual(['amount', 'evidence']);
  });

  it('refuses a request as late only against a verified last day', () => {
    const { one, purchase, bought, entries } = caseIn('cancelClose');
    const form = {
      what: 'late',
      lastDay: '2026-11-25',
      reason: 'Sent after the last day',
      keptAt: 'Support ticket 4311',
    };
    const check = checkClose(one, purchase, bought, entries);

    expect(check(form)).toEqual({});
    expect(check({ ...form, lastDay: '' })['lastDay']).toBeDefined();
    expect(check({ ...form, lastDay: '2026-11-24' })['lastDay']).toContain('25 Nov 2026');
    expect(check({ ...form, lastDay: '2026-12-10' })['lastDay']).toContain('in time');
    expect(check({ what: 'late', lastDay: '2026-11-25' })).toHaveProperty('reason');
    expect(checkClose({ ...one, sent: null }, purchase, bought, entries)(form)['what']).toContain(
      'not known',
    );
    expect(
      checkClose(one, purchase, bought, [entry('laterReported'), ...entries])(form)['what'],
    ).toContain('not verified');
    expect(checkClose(one, purchase, bought, [])(form)).toHaveProperty('legal');
    expect(checkClose(one, { ...purchase, inEea: true }, bought, entries)(form)).toHaveProperty(
      'legal',
    );
  });

  it('refuses to close as a mistake what Paddle has acted on', () => {
    const { one, purchase, bought, entries } = caseIn('cancelCloseRefused');
    const form = closeFormAt('cancelCloseRefused') ?? {};

    expect(checkClose(one, purchase, bought, entries)(form)['what']).toContain('Paddle has acted');
    const fresh = caseIn('cancelSoirely');
    expect(checkClose(fresh.one, fresh.purchase, fresh.bought, [])(form)).toEqual({});
    const pending = caseIn('cancelPending');
    expect(checkClose(pending.one, pending.purchase, pending.bought, [])(form)['what']).toContain(
      'already asked for',
    );
  });

  it('opens a closed case again when the record no longer supports closing it', () => {
    const late = caseIn('cancelClosed');
    expect(closedAs(late.one, late.purchase, late.bought, late.entries)?.what).toBe('late');
    expect(
      closedAs(late.one, late.purchase, late.bought, [
        entry('laterGiven', '2026-12-10'),
        ...late.entries,
      ]),
    ).toBeNull();
    const earlier = withMessage(late.one, {
      origin: 'paddle',
      sent: { date: '2026-11-25', time: '18:00', zone: 'Europe/London' },
      keptAt: 'Paddle email, ticket 4330',
      added: { at: '2026-12-11T10:42:00Z', agent: 'Ana Lima' },
    });
    expect(reopenedBecause(earlier, late.purchase, late.bought, late.entries)).toBe(
      'The buyer sent it on 25 Nov 2026, and the last day was 25 Nov 2026 · Paddle email, ticket 4330 · Ana Lima, 11 Dec 2026, 10:42 UTC',
    );

    const mistake = caseIn('cancelClosedMistake');
    expect(closedAs(mistake.one, mistake.purchase, mistake.bought, [])?.what).toBe('mistake');
    expect(
      closedAs(endedAt(mistake.one, '2026-12-11T09:02:00Z'), mistake.purchase, mistake.bought, []),
    ).toBeNull();
  });

  it('says why and when a closed case opened again, with its evidence', () => {
    const why = (state: Parameters<typeof cancellationSampleFor>[0]) => {
      const { one, purchase, bought, entries, left } = caseIn(state);
      expect(closedAs(one, purchase, bought, entries)).toBeNull();
      expect(one.closures).toHaveLength(1);
      expect(left.length).toBeGreaterThan(0);

      return reopenedBecause(one, purchase, bought, entries);
    };

    expect(why('cancelReopened')).toContain('Paddle email, ticket 4331 · Ada Okafor, 11 Dec 2026');
    expect(why('cancelReopenedInTime')).toContain(
      'the last day was 12 Dec 2026 · Paddle email, ticket 4331 · Ada Okafor, 11 Dec 2026',
    );
    expect(why('cancelReopenedEnded')).toContain(
      'Paddle ended the plan on this request · Paddle, ',
    );
    expect(why('cancelReopenedDeclined')).toContain('declined a refund of £39 for this case');
    expect(why('cancelReopenedRefunded')).toContain('refunded £20 for this case · adj_');
  });

  it('takes no refund made before the case as the case’s own', () => {
    const { one, purchase, bought } = caseIn('cancelCloseUnrelated');
    const form = closeFormAt('cancelCloseUnrelated') ?? {};

    expect(bought.refunded).toBe(1000);
    expect(checkClose(one, purchase, bought, [])(form)).toEqual({});
    const more = { ...bought, refunded: 1500 };
    expect(checkClose(one, purchase, more, [])(form)['what']).toContain('Paddle has acted');
    const declined = { look: 'declined' as const, cents: 2900 };
    const asked = { ...bought, open: declined };
    expect(checkClose(one, purchase, asked, [])(form)['what']).toContain('Paddle has acted');
    const older = { ...one, before: { refunded: 1000, open: declined } };
    expect(checkClose(older, purchase, asked, [])(form)).toEqual({});
  });

  it('reopens by hand only with what the evidence shows and where it is kept', () => {
    const form = reopenFormAt('cancelReopenInvalid') ?? {};

    expect(Object.keys(checkReopen(form))).toEqual(['keptAt']);
    expect(Object.keys(checkReopen({}))).toEqual(['why', 'keptAt']);
    expect(checkReopen({ ...form, keptAt: 'Paddle email, ticket 4331' })).toEqual({});
  });

  it('checks a new record before it is sent', () => {
    const filled = newFormAt('cancelSaveFailed') ?? {};

    expect(checkNew(filled)).toEqual({});
    expect(Object.keys(checkNew(newFormAt('cancelInvalid') ?? {})).sort()).toEqual([
      'date',
      'gotTime',
      'keptAt',
    ]);
    expect(checkNew(newFormAt('cancelNewPaddle') ?? {})).toEqual({});
    expect(checkNew({ ...filled, known: 'no' })).toEqual({});
    expect(checkNew(newFormAt('cancelUnmatched') ?? {})['purchase']).toContain(
      'not on this organisation',
    );
    expect(checkNew({ ...filled, time: '' })).toHaveProperty('time');
    const paddle = { ...filled, origin: 'paddle' };
    expect(checkNew({ ...paddle, time: '' })).toEqual({});
    expect(
      checkSentForm({ date: '2026-12-09', zone: 'Europe/London', proof: 'Ticket 4322' }),
    ).toEqual({});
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
    ).toContain('route stays up');
    expect(
      readsAs([entry('laterGiven', '2026-12-20'), entry('laterGiven', '2027-01-05')]),
    ).toContain('5 Jan 2027');
  });

  it('reads a corrected entry in place of the one it supersedes', () => {
    const none = 'No verified notice, so the longest limit applies';
    const correct = (one: Evidence, wrong: Evidence): Evidence => ({
      ...one,
      id: `${one.id}-correction`,
      corrects: { id: wrong.id, why: 'Another transaction' },
    });
    const onTime = entry('onTime');
    const withdrawn = correct(entry('notProven'), onTime);
    const again = correct(entry('late', '2026-11-30'), withdrawn);
    const reported = entry('laterReported');

    expect(readsAs([withdrawn, onTime])).toBe(none);
    expect(readsAs([again, withdrawn, onTime])).toBe('Notice received late, on 30 Nov 2026');
    expect(readsAs([correct(entry('laterGiven', '2027-01-05'), reported), reported, onTime])).toBe(
      'Notice received on time. Later last day given to the buyer: 5 Jan 2027',
    );
    expect(readsAs([correct(entry('noLater'), reported), reported, onTime])).toBe(
      'Notice received on time',
    );
  });

  it('never corrects a later day into a notice, and asks why the entry is wrong', () => {
    const kinds = (one: Evidence) => correctionsFor(one).map(([kind]) => kind);

    expect(kinds(entry('laterGiven', '2027-01-05'))).toEqual([
      'laterGiven',
      'laterReported',
      'noLater',
    ]);
    expect(kinds(entry('onTime'))).toEqual([
      'onTime',
      'late',
      'lateUnknown',
      'missing',
      'notProven',
    ]);
    const form = { kind: 'notProven', source: 'Ticket 4325', dated: '2026-12-11' };
    expect(Object.keys(checkCorrection(form))).toEqual(['wrong']);
    expect(checkCorrection({ ...form, wrong: 'Another transaction' })).toEqual({});
  });

  it('asks for the day a late notice was received', () => {
    const form = { kind: 'late', source: 'Ticket 4288', dated: '2026-12-01' };

    expect(Object.keys(checkNotice(form))).toEqual(['on']);
    expect(checkNotice({ ...form, on: '2026-11-30' })).toEqual({});
    expect(checkNotice({ ...form, kind: 'lateUnknown' })).toEqual({});
    expect(checkNotice({ ...form, kind: 'laterGiven', on: '2027-01-05' })).toEqual({});
  });
});
