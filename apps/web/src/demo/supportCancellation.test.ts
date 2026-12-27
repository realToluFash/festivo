import { describe, expect, it } from 'vitest';

import {
  type Cancellation,
  type Evidence,
  type Message,
  type Purchase,
  SUPPORT_CANCELLATION_STATES,
  askedAt,
  cancellationSampleFor,
  cancellationStateOf,
  caseFor,
  checkClose,
  checkCorrection,
  checkKept,
  checkMatch,
  checkNew,
  checkNotice,
  checkPurchase,
  checkReopen,
  checkSentOn,
  closeFormAt,
  closedAs,
  correctionsFor,
  dueBack,
  dueFor,
  effectiveOn,
  endedAt,
  heldIn,
  instantOf,
  isDueInFull,
  isFirstOn,
  keptWords,
  laterCharges,
  leastLastDay,
  matchable,
  matched,
  messagesOn,
  mostKept,
  movedBy,
  movesCase,
  newFormAt,
  outstanding,
  purchaseBeforeWords,
  readFor,
  readsAs,
  refundDueOn,
  reopenFormAt,
  shareAllowed,
  withCorrectedPurchase,
  withMessage,
  withReopenings,
  withSent,
} from './supportCancellation.ts';
import { AGENT, NOW } from './supportCredits.ts';
import { type Payment, answered } from './supportRefund.ts';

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

const reads = (entries: readonly Evidence[], country: Purchase['country'] = 'GB') =>
  readsAs({ ...caseIn('cancelClose').purchase, country }, entries);

const message = (
  given: Pick<Message, 'origin' | 'sent' | 'keptAt'> & Partial<Message>,
): Message => ({
  sentProof: null,
  sentBefore: [],
  received: '2026-12-11T08:30:00Z',
  handoff: given.origin === 'paddle' ? { kind: 'direct' } : { kind: 'waiting' },
  ...given,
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

  const chargeOf = (payments: readonly Payment[]) => {
    const charge = payments.find((each) => each.invoice.id === 'xr');
    if (charge == null) throw new Error('no later charge');

    return charge;
  };

  it('shows a later charge’s balance on one case, and holds the earlier case until it is refunded', () => {
    const { one, payments, purchases } = caseIn('cancelLater');
    const own: Cancellation = { ...one, id: 'k2', invoiceId: 'xr' };
    const refused: Cancellation = { ...own, closures: caseIn('cancelClosed').one.closures };
    const charge = chargeOf(payments);
    const leftOn = (cases: readonly Cancellation[], paid: readonly Payment[] = payments) =>
      outstanding(one, readFor(one, cases, paid, purchases), purchases, null, [], cases);

    expect(leftOn([one])[0]?.words).toContain('£39 is owed, and no refund for this case');
    expect(leftOn([own, one])[0]?.words).toContain(
      'The cancellation of invoice 2026-12-0207 shows the balance',
    );
    expect(leftOn([refused, one])[0]?.words).toContain('£39 is owed, and no refund for this case');
    expect(caseFor(charge, [one, own], payments, purchases)).toBe('k2');
    expect(caseFor(charge, [one, refused], payments, purchases)).toBe('k1');
    const partly = payments.map((each) =>
      each === charge ? answered(each, 'refunded', { cents: 1900, forCase: 'k2' }) : each,
    );
    expect(leftOn([own, one], partly)[0]?.words).toContain('£20 is still owed');
    const paid = payments.map((each) =>
      each === charge ? answered(each, 'refunded', { cents: 3900, forCase: 'k2' }) : each,
    );
    expect(leftOn([own, one], paid)).toEqual([]);
  });

  it('keeps the earliest refund date, and the full refund, on the case that shows the balance', () => {
    const { cases, payments, purchases } = cancellationSampleFor('cancelSeparate');
    const [own, first] = cases;
    const renewal = purchases.find((each) => each.invoiceId === 'xr');
    if (own == null || first == null || renewal == null) throw new Error('no two cases');

    expect(refundDueOn(own)).toBe('2026-12-25');
    expect(dueFor(own, cases, payments, purchases)).toEqual({ on: '2026-12-24', from: first });
    expect(dueFor(first, cases, payments, purchases)).toEqual({ on: '2026-12-24', from: null });
    expect(dueFor(own, [own], payments, purchases).on).toBe('2026-12-25');
    expect(isDueInFull(own, cases, payments, purchases)).toBe(true);
    const bought = { ...renewal, renewal: false };
    const kept = {
      ...own,
      kept: { cents: 1000, evidence: 'Ticket 4327' },
      proof: { information: 'Ticket 4326', request: 'Ticket 4326' },
      sent: { date: '2027-03-01', time: '09:00', zone: 'Europe/London' },
    };
    const charge = chargeOf(payments);
    expect(dueBack(kept, bought, charge, '2026-11-01')).toBe(38_000);
    expect(dueBack(kept, bought, charge, '2026-11-01', true)).toBe(39_000);
  });

  it('counts a refund matched to the first case once a separate case shows the balance', () => {
    const { cases, payments, purchases } = cancellationSampleFor('cancelSeparate');
    const [own] = cases;
    if (own == null) throw new Error('no separate case');
    const asked = payments.map((each) =>
      each.invoice.id === 'xr'
        ? { ...each, open: { look: 'requested' as const, cents: 39_000, forCase: 'k1' } }
        : each,
    );
    const left = outstanding(
      own,
      readFor(own, cases, asked, purchases),
      purchases,
      null,
      [],
      cases,
    );

    expect(left.find((each) => each.key === 'refund')?.words).toBe(
      'The purchase: Paddle has not confirmed the refund of £390 yet.',
    );
  });

  it('shows a charge after two cancellations on the earlier one only', () => {
    const { cases, payments, purchases } = cancellationSampleFor('cancelSeparate');
    const charge = chargeOf(payments);
    const renewal = purchases.find((each) => each.invoiceId === 'xr');
    if (renewal == null) throw new Error('no renewal');
    const later = { ...charge, invoice: { ...charge.invoice, id: 'xs' } };
    const bought = { ...renewal, invoiceId: 'xs', paidAt: '2026-12-11T10:14:00Z' };

    expect(caseFor(later, cases, [later, ...payments], [bought, ...purchases])).toBe('k1');
  });

  it('allows a separate cancellation only of a payment with its own time to cancel, on evidence', () => {
    const refusedAt = (state: 'cancelNewSeparate' | 'cancelNewSeparateRefused', given = {}) => {
      const { cases, payments, purchases } = cancellationSampleFor(state);
      const form = { ...newFormAt(state), ...given };

      return checkNew(form, cases, payments, purchases);
    };

    expect(refusedAt('cancelNewSeparate')).toEqual({});
    expect(refusedAt('cancelNewSeparate', { separate: '' })).toHaveProperty('separate');
    expect(
      refusedAt('cancelNewSeparate', { separate: 'support ticket 4316 ' })['separate'],
    ).toMatch(/^This is the message itself/u);
    expect(refusedAt('cancelNewSeparate', { belongs: 'unsure' })['belongs']).toContain('Missing:');
    expect(refusedAt('cancelNewSeparateRefused')['belongs']).toMatch(
      /^Invoice 2026-12-0207 is a monthly renewal, with no time to cancel of its own/u,
    );
    const { cases, payments, purchases } = cancellationSampleFor('cancelNewSeparate');
    const inFrance = purchases.map((each) => ({ ...each, country: 'FR' as const }));
    const form = newFormAt('cancelNewSeparate') ?? {};
    expect(askedAt(form, cases, payments, purchases)?.separate).toBe('offered');
    expect(askedAt(form, cases, payments, inFrance)?.separate).toBe('refused');
  });

  it('moves a case to an earlier purchase, and keeps its reference and history', () => {
    const before = caseIn('cancelNewEarlier');
    expect(before.left).toEqual([]);
    const { one, payments, purchases, left } = caseIn('cancelMoved');

    expect(one.id).toBe(before.one.id);
    expect(one.invoiceId).toBe('xp');
    expect(refundDueOn(one)).toBe('2026-12-23');
    expect(messagesOn(one).map((each) => each.keptAt)).toEqual([
      'Support ticket 4298',
      'Support ticket 4316',
    ]);
    expect(one.purchaseBefore[0]).toMatchObject({ invoiceId: 'xr', agent: AGENT, at: NOW });
    expect(one.ended).toBe(before.one.ended);
    expect(laterCharges(one, payments, purchases).map((each) => each.invoice.id)).toEqual(['xr']);
    expect(chargeOf(payments).answers?.[0]?.forCase).toBe(one.id);
    expect(keys(left)).toEqual(['handoff', 'acknowledged', 'refund']);
  });

  it('keeps the first valid sending time when a later message moves the case', () => {
    const { one, payments, purchases } = caseIn('cancelSentBefore');
    const at = (date: string, time: string) => ({ date, time, zone: 'Europe/London' });
    const second = message({
      origin: 'soirely',
      sent: at('2026-12-10', '09:00'),
      keptAt: 'Support ticket 4340',
    });
    const move = (held: Cancellation) => movedBy(held, second, 'xp', '2026-11-0302', 'Ticket 4330');

    expect(movesCase(one, second, 'xp', purchases)).toBe(true);
    const moved = move(one);
    expect(moved).toMatchObject({
      invoiceId: 'xp',
      sent: at('2026-12-09', '16:05'),
      sentProof: one.sentProof,
      sentBefore: one.sentBefore,
      keptAt: one.keptAt,
      handoff: one.handoff,
      repeats: [second],
    });
    expect(refundDueOn(moved)).toBe('2026-12-23');
    expect(moved.purchaseBefore[0]?.why).toBe(
      'A repeat message showed which purchase the case is for',
    );
    expect(keys(outstanding(moved, payments, purchases))).toEqual(['refund']);

    const repeat = message({
      origin: 'paddle',
      sent: at('2026-12-09', '16:05'),
      keptAt: 'Paddle email, ticket 4318',
    });
    const undated = { ...one, sent: null, sentProof: null, sentBefore: [] };
    expect(move({ ...undated, repeats: [repeat] })).toMatchObject(repeat);
    expect(move(undated)).toMatchObject(second);
    expect(messagesOn(move({ ...undated, repeats: [repeat] }))).toHaveLength(3);
  });

  it('owes in full what Paddle kept of a payment that becomes a later charge', () => {
    const { one, purchases, payments } = caseIn('cancelNewEarlier');
    const kept = { ...one, kept: { cents: 1000, evidence: 'Ticket 4327' } };
    const partly = payments.map((each) =>
      each.invoice.id === 'xr'
        ? answered({ ...each, refunded: 0, open: null, answers: [] }, 'refunded', {
            cents: 2900,
            forCase: one.id,
          })
        : each,
    );
    const first = messagesOn(caseIn('cancelMoved').one)[0];
    if (first == null) throw new Error('no first message');
    const moved = movedBy(kept, first, 'xp', '2026-11-0302', 'Ticket 4330');

    const [was] = moved.purchaseBefore;
    if (was == null) throw new Error('no purchase before');
    expect(moved.kept).toBeNull();
    expect(purchaseBeforeWords(was, moved, partly, purchases)).toContain(
      'Kept by Paddle then: £10, Ticket 4327',
    );
    expect(
      outstanding(moved, partly, purchases).find((each) => each.key === 'later-xr')?.words,
    ).toContain('£10 is owed');
  });

  it('opens a closed case again when its purchase is corrected', () => {
    const { cases, purchases } = cancellationSampleFor('cancelPurchaseCorrect');
    const [misfiled] = cases;
    if (misfiled == null) throw new Error('no case');
    const correct = (all: readonly Cancellation[]) =>
      withCorrectedPurchase(all, misfiled, 'xp', purchases, 'It names November', 'Ticket 4330');

    const [alone] = correct([misfiled]);
    expect(alone?.id).toBe('k2');
    expect(alone?.invoiceId).toBe('xp');
    expect(alone == null ? null : closedAs(alone)).toBeNull();
    expect(alone?.closures[0]?.reopened?.why).toContain('corrected to invoice 2026-11-0302');

    const [left, into] = correct(cases);
    expect(left == null ? null : closedAs(left)).toMatchObject({ what: 'moved', movedTo: 'k1' });
    expect(left?.closures[1]?.what).toBe('mistake');
    expect(into?.repeats.map((each) => each.keptAt)).toEqual(['Support ticket 4316']);
    expect(heldIn(correct(cases), { origin: 'soirely', keptAt: 'Support ticket 4316' })?.id).toBe(
      'k1',
    );
  });

  it('refuses a purchase correction without evidence, onto a closed case or a later charge', () => {
    const { cases, purchases } = cancellationSampleFor('cancelPurchaseCorrect');
    const [misfiled, first] = cases;
    if (misfiled == null || first == null) throw new Error('no two cases');
    const filled = { purchase: 'xp', why: 'It names November', proof: 'Ticket 4330' };

    expect(checkPurchase(misfiled, cases, purchases)(filled)).toEqual({});
    expect(checkPurchase(misfiled, cases, purchases)({ ...filled, proof: '' })['proof']).toContain(
      'does not change without it',
    );
    const shut = { ...first, closures: caseIn('cancelClosed').one.closures };
    expect(checkPurchase(misfiled, [misfiled, shut], purchases)(filled)['purchase']).toContain(
      'is closed. Reopen it',
    );
    expect(
      checkPurchase(first, [first], purchases)({ ...filled, purchase: 'xr' })['purchase'],
    ).toContain('it is a later charge');
  });

  it('refuses a purchase paid for after the buyer wrote, even one with a case of its own', () => {
    const { cases, purchases } = cancellationSampleFor('cancelSeparate');
    const first = cases.find((one) => one.invoiceId === 'xp');
    const renewal = cases.find((one) => one.invoiceId === 'xr');
    if (first == null || renewal == null) throw new Error('no two cases');
    const refusal = (one: Cancellation, all: readonly Cancellation[]) =>
      checkPurchase(
        one,
        all,
        purchases,
      )({
        purchase: 'xr',
        why: 'It names the renewal',
        proof: 'Ticket 4330',
      })['purchase'];
    const shut = { ...renewal, closures: caseIn('cancelClosed').one.closures };
    const undated = {
      ...first,
      sent: null,
      repeats: [message({ origin: 'soirely', sent: first.sent, keptAt: 'Support ticket 4316' })],
    };

    expect(refusal(first, cases)).toContain('it is a later charge');
    expect(refusal(first, [first, shut])).toContain('it is a later charge');
    expect(refusal(undated, [undated, renewal])).toContain('it is a later charge');
  });

  const inLondon = (date: string, time = '') => ({ date, time, zone: 'Europe/London' });
  const sentForm = (date: string, time = '') => ({
    ...newFormAt('cancelNewBefore'),
    date,
    time,
    ...(time === '' ? { origin: 'paddle' } : {}),
    gotDate: '2026-12-11',
    gotTime: '07:00',
    keptAt: 'Support ticket 4298',
  });

  it('refuses to record a message on a payment taken after it, with or without a case there', () => {
    const { cases, payments, purchases } = cancellationSampleFor('cancelNewEarlier');
    const { cases: two } = cancellationSampleFor('cancelSeparate');
    const refused = (all: readonly Cancellation[], given = {}) =>
      checkNew({ ...sentForm('2026-12-09', '16:05'), ...given }, all, payments, purchases);

    expect(refused([])['purchase']).toContain('it is a later charge');
    expect(refused(cases)['purchase']).toContain('it is a later charge');
    expect(refused([{ ...caseIn('cancelNewEarlier').one, sent: null }])).toHaveProperty('purchase');
    expect(refused(two, { belongs: 'k2' })['purchase']).toContain('it is a later charge');
    expect(refused(two, { belongs: 'k1' })).toEqual({});
    expect(refused([], { purchase: 'xp' })).toEqual({});
    expect(refused(two, { belongs: 'k1', date: '2026-11-09' })['belongs']).toContain(
      'before invoice 2026-11-0302 was paid',
    );
    expect(refused(cases, { keptAt: 'Support ticket 4316' })).toEqual({});
  });

  it('keeps a case open while its corrected sending time is before its payment', () => {
    const { one, payments, purchases, left } = caseIn('cancelSentBefore');
    const sent = one.sent;
    if (sent == null) throw new Error('no sending time');
    const form = { ...sent, proof: 'Ticket 4330', why: 'Read a day late' };

    expect(checkSentOn(caseIn('cancelNewEarlier').one, purchases)(form)).toEqual({});
    expect(keys(left)).toEqual(['purchase']);
    expect(left[0]?.words).toContain('Use Correct the purchase…');
    const [moved] = withCorrectedPurchase([one], one, 'xp', purchases, 'It names it', 'Ticket 1');
    if (moved == null) throw new Error('no case');
    expect(outstanding(moved, payments, purchases).map((each) => each.words)).toEqual([
      expect.stringMatching(/^The purchase: £39 is owed/u),
    ]);
  });

  it('refuses a corrected sending time from before every payment', () => {
    const { one, purchases } = caseIn('cancelNewEarlier');
    const form = { ...inLondon('2026-11-09', '09:00'), proof: 'Ticket 4330', why: 'Wrong month' };

    expect(checkSentOn(one, purchases)(form)['date']).toContain('No payment listed here');
  });

  it('refuses on a day with no time only when the whole day in the buyer’s zone is before', () => {
    const { cases, payments, purchases } = cancellationSampleFor('cancelNewEarlier');
    const [settled] = cases;
    if (settled == null) throw new Error('no case');
    const isRefused = (sent: Cancellation['sent'] & object) => {
      const one = { ...settled, invoiceId: 'xp', sent };
      const filled = { purchase: 'xr', why: 'It names the renewal', proof: 'Ticket 4330' };

      return [
        checkNew({ ...sentForm(sent.date), zone: sent.zone }, [], payments, purchases),
        checkPurchase(one, [one], purchases)(filled),
        Object.fromEntries(
          outstanding({ ...one, invoiceId: 'xr' }, payments, purchases).map((each) => [
            each.key,
            each.words,
          ]),
        ),
      ].map((errors) => errors['purchase'] != null);
    };

    expect(isRefused(inLondon('2026-12-10'))).toEqual([false, false, false]);
    expect(isRefused(inLondon('2026-12-09'))).toEqual([true, true, true]);
    const paidLate = purchases.map((each) =>
      each.invoiceId === 'xr' ? { ...each, paidAt: '2026-12-09T23:30:00Z' } : each,
    );
    const onDay = (zone: string) =>
      checkNew({ ...sentForm('2026-12-09'), zone }, [], payments, paidLate)['purchase'] != null;
    expect([onDay('Europe/London'), onDay('Africa/Lagos')]).toEqual([false, true]);
  });

  it('moves a case dated by its day alone when an earlier message that day came before its payment', () => {
    const { payments, purchases } = cancellationSampleFor('cancelNewEarlier');
    const dayOnly = { ...caseIn('cancelNewEarlier').one, sent: inLondon('2026-12-10') };
    const form = { ...sentForm('2026-12-10', '08:00'), purchase: 'xp', belongs: 'k1' };

    expect(checkNew(form, [dayOnly], payments, purchases)).toHaveProperty('link');
    expect(checkNew({ ...form, link: 'Ticket 4330' }, [dayOnly], payments, purchases)).toEqual({});
  });

  it('keeps the first sending time through repeats, and adds one message once', () => {
    const { one } = caseIn('cancelPending');
    const repeat = message({
      origin: 'paddle',
      sent: { date: '2026-12-11', time: '07:55', zone: 'Europe/London' },
      keptAt: 'Paddle email, ticket 4318',
    });
    const twice = withMessage(withMessage(one, repeat), repeat);

    expect(twice.sent).toEqual(one.sent);
    expect(twice.repeats).toEqual([repeat]);
    expect(withMessage(one, { ...repeat, origin: one.origin, keptAt: one.keptAt })).toBe(one);
  });

  it('moves to an earlier message, and never fills an unknown first time from a repeat', () => {
    const earlier = message({
      origin: 'paddle',
      sent: { date: '2026-12-09', time: '19:00', zone: 'Europe/London' },
      keptAt: 'Paddle email, ticket 4318',
    });

    expect(effectiveOn(withMessage(caseIn('cancelPending').one, earlier))).toBe('2026-12-09');
    expect(withMessage(caseIn('cancelPaddle').one, earlier).sent).toBeNull();
  });

  describe('with a message whose time is not known', () => {
    const paddleOn = (date: string, zone = 'Europe/London') =>
      message({
        origin: 'paddle',
        sent: { date, time: '', zone },
        keptAt: 'Paddle email, ticket 4318',
      });
    const leads = (one: Cancellation, second: Message) =>
      withMessage(one, second).keptAt === second.keptAt;

    it('leads by its day only when the whole day, in its zone, ended before the first message', () => {
      const { one } = caseIn('cancelPending');
      const early = { ...one, sent: inLondon('2026-12-10', '00:30') };

      expect(leads(one, paddleOn('2026-12-10'))).toBe(false);
      expect(leads(one, paddleOn('2026-12-09'))).toBe(true);
      expect(leads(early, paddleOn('2026-12-09'))).toBe(true);
      expect(leads(early, paddleOn('2026-12-09', 'America/New_York'))).toBe(false);
      expect(withMessage(one, paddleOn('2026-12-10')).sent).toEqual(one.sent);
    });

    it('keeps the lead against a time that day, and gives it to one from the day before', () => {
      const { one } = caseIn('cancelPending');
      const dayOnly = { ...one, sent: inLondon('2026-12-10') };
      const at = (date: string, time: string) =>
        message({ origin: 'soirely', sent: inLondon(date, time), keptAt: 'Support ticket 4340' });

      expect(leads(dayOnly, at('2026-12-10', '00:30'))).toBe(false);
      expect(leads(dayOnly, at('2026-12-09', '23:30'))).toBe(true);
    });

    it('keeps the first message when a repeat is corrected to its day alone', () => {
      const { one } = caseIn('cancelPending');
      const both = withMessage(one, {
        ...paddleOn('2026-12-11'),
        sent: inLondon('2026-12-11', '07:55'),
      });
      const corrected = (date: string) =>
        withSent(both, 1, inLondon(date), 'Ticket 4340', 'Paddle gave the day only');

      expect(corrected('2026-12-10').sent).toEqual(one.sent);
      expect(corrected('2026-12-10').repeats[0]?.sent).toEqual(inLondon('2026-12-10'));
      expect(corrected('2026-12-09').sent).toEqual(inLondon('2026-12-09'));
    });

    it('does not move a settled case on the day alone, and owes no charge from before', () => {
      const { one, payments, purchases } = caseIn('cancelNewEarlier');
      const sameDay = paddleOn('2026-12-10');

      expect(movesCase(one, sameDay, 'xp', purchases)).toBe(false);
      expect(isFirstOn(one, sameDay)).toBe(false);
      expect(outstanding(withMessage(one, sameDay), payments, purchases)).toEqual([]);
      expect(movesCase(one, paddleOn('2026-12-09'), 'xp', purchases)).toBe(true);
      expect(isFirstOn(one, paddleOn('2026-12-09'))).toBe(true);
    });

    it('calls a message the first exactly when it takes the lead', () => {
      const one = withMessage(caseIn('cancelPending').one, paddleOn('2026-12-10'));
      const first = message({
        origin: 'soirely',
        sent: inLondon('2026-12-10', '07:00'),
        keptAt: 'Support ticket 4340',
      });

      expect(leads(one, first)).toBe(true);
      expect(isFirstOn(one, first)).toBe(true);
    });
  });

  it('refuses to move a case to a payment taken after a message already on it', () => {
    const { one, payments, purchases } = caseIn('cancelNewEarlier');
    const november = purchases.find((each) => each.invoiceId === 'xp');
    if (november == null) throw new Error('no November purchase');
    const october = {
      ...november,
      invoiceId: 'xo',
      number: '2026-10-0119',
      paidAt: '2026-10-10T10:14:00Z',
    };
    const three = [...purchases, october];
    const held = { ...one, sent: inLondon('2026-11-05', '09:00') };
    const undated = {
      ...one,
      sent: null,
      repeats: [
        message({ origin: 'paddle', sent: held.sent, keptAt: 'Paddle email, ticket 4318' }),
      ],
    };
    const refusal = (each: Cancellation, purchase: string) =>
      checkNew(
        { ...sentForm('2026-12-09', '16:05'), purchase, belongs: one.id, link: 'Ticket 4330' },
        [each],
        payments,
        three,
      );
    const filled = { purchase: 'xp', why: 'It names November', proof: 'Ticket 4330' };

    expect(refusal(held, 'xp')['purchase']).toMatch(
      /^A message already on the cancellation of invoice 2026-12-0207 was sent before/u,
    );
    expect(refusal(undated, 'xp')).toHaveProperty('purchase');
    expect(checkPurchase(held, [held], three)(filled)).toHaveProperty('purchase');
    expect(refusal(held, 'xo')).toEqual({});
    expect(refusal(one, 'xp')).toEqual({});
  });

  it('moves every fact of an earlier message together, and keeps the other message’s own', () => {
    const { one, payments, purchases } = caseIn('cancelSoirely');
    const waiting: Cancellation = {
      ...one,
      handoff: { kind: 'waiting' },
      sentProof: 'Support ticket 4311',
    };
    const earlier = message({
      origin: 'paddle',
      sent: { date: '2026-12-09', time: '19:00', zone: 'Europe/London' },
      keptAt: 'Paddle email, ticket 4318',
    });
    const both = withMessage(waiting, earlier);

    expect(both).toMatchObject(earlier);
    expect(both.repeats).toEqual([
      message({
        origin: 'soirely',
        sent: one.sent,
        sentProof: 'Support ticket 4311',
        keptAt: 'Support ticket 4311',
        received: '2026-12-10T08:41:00Z',
      }),
    ]);
    expect(keys(outstanding(waiting, payments, purchases))).toContain('handoff');
    expect(keys(outstanding(both, payments, purchases))).not.toContain('handoff');
  });

  it('corrects any message’s sending time, keeps what it was, and lets the earliest lead', () => {
    const { one } = caseIn('cancelRepeat');
    const at = (date: string, time = '09:00') => ({ date, time, zone: 'Europe/London' });
    const later = withSent(one, 0, at('2026-12-11', '08:00'), 'Ticket 4340', 'Wrong day');

    expect(later.keptAt).toBe('Support ticket 4316');
    expect(later.repeats.find((each) => each.keptAt === one.keptAt)).toMatchObject({
      sent: at('2026-12-11', '08:00'),
      sentProof: 'Ticket 4340',
      sentBefore: [{ sent: one.sent, proof: null, why: 'Wrong day', at: NOW, agent: AGENT }],
    });
    const dated = withSent(one, 2, at('2026-12-09', ''), 'Ticket 4341', '');
    expect(dated).toMatchObject({ origin: 'paddle', sent: at('2026-12-09', ''), sentBefore: [] });
  });

  it('asks for the evidence and the reason of a corrected sending time', () => {
    const { one, purchases } = caseIn('cancelSentCorrect');
    const check = checkSentOn(one, purchases);
    const form = {
      date: '2026-11-20',
      time: '',
      zone: 'Europe/London',
      proof: 'Paddle email, ticket 4333',
      why: 'Typed the wrong day',
    };

    expect(check(form)).toEqual({});
    expect(Object.keys(check({ ...form, proof: '', why: '' })).sort()).toEqual(['proof', 'why']);
    expect(check({ ...form, date: '2026-12-10' })['date']).toContain('recorded now');
    expect(check({ ...form, date: '2026-12-10', time: '08:00' })).toEqual({});
    expect(check({ ...form, date: '2026-12-11' })['date']).toContain('when Soirely had it');
    expect(checkSentOn(caseIn('cancelPending').one, purchases)(form)).toHaveProperty('time');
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
    const paidLate = { ...bought, paidAt: '2026-11-03T15:00:00Z' };
    const sent = { date: '2026-11-11', time: '16:00', zone: 'Europe/London' };
    expect(mostKept(3000, paidLate, sent).cents).toBe(800);
    expect(mostKept(3000, { ...paidLate, renewal: true }, sent).cents).toBe(1000);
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
    expect(shareAllowed(one, { ...purchase, renewal: true }, bought, coverage)).toMatchObject({
      cents: 0,
      words: expect.stringContaining('is a renewal') as string,
    });
  });

  it('leaves a shortfall open, and accepts a smaller share', () => {
    const pending = caseIn('cancelKept');
    expect(dueBack(pending.one, pending.purchase, pending.bought, pending.coverage)).toBe(3900);
    expect(pending.left[0]?.words).toContain('£14.30 is still owed');

    expect(caseIn('cancelCovered').left[0]?.words).toContain('£1.70 is still owed');
    expect(caseIn('cancelCoveredLess').left).toEqual([]);
  });

  it('names the case’s own refund, the amount asked for, and what is not asked for yet', () => {
    const { one, payments, purchases, bought } = caseIn('cancelCloseUnrelated');
    const says = (payment: Payment) =>
      outstanding(one, [payment], purchases).find((each) => each.key === 'refund')?.words;
    const plain: Payment = { ...bought, refunded: 0, answers: [] };
    const its = { forCase: one.id };

    expect(payments).toEqual([bought]);
    expect(says(bought)).toBe(
      'The purchase: £29 is owed, and no refund for this case is asked for yet.',
    );
    expect(says(answered(plain, 'declined', { cents: 500 }))).toBe(
      'The purchase: £39 is owed, and no refund for this case is asked for yet.',
    );
    expect(says({ ...plain, open: { look: 'requested', cents: 1000, ...its } })).toBe(
      'The purchase: Paddle has not confirmed the refund of £10 yet. Another £29 is owed and not asked for yet.',
    );
    expect(says({ ...plain, open: { look: 'awaiting', cents: 1000, ...its } })).toBe(
      'The purchase: the refund of £10 waits for another agent’s approval. Another £29 is owed and not asked for yet.',
    );
    expect(says({ ...plain, open: { look: 'requested', cents: 500 } })).toBe(
      'The purchase: £39 is owed, and no refund for this case is asked for yet. The £5 refund under way on this payment is not matched to this case.',
    );
    expect(says(answered(plain, 'declined', { cents: 1000, ...its }))).toBe(
      'The purchase: Paddle declined the refund of £10, and £39 is still owed. £29 of it is not asked for yet. Take it back to Paddle and tell Legal.',
    );
    expect(says(answered(plain, 'refunded', { cents: 1000, ...its }))).toBe(
      'The purchase: Paddle refunded £10. Another £29 is owed and not asked for yet.',
    );
    const [item] = matchable(one, [answered(plain, 'declined', { cents: 3900 })], purchases).listed;
    if (item == null) throw new Error('no refund to match');
    expect(says(matched(answered(plain, 'declined', { cents: 3900 }), item, one.id))).toBe(
      'The purchase: Paddle declined the refund of £39, and £39 is still owed. Take it back to Paddle and tell Legal.',
    );
  });

  it('stops saying Paddle keeps money it has since returned', () => {
    const { one, bought } = caseIn('cancelKept');
    const returned = (cents: number) =>
      keptWords(one, answered(bought, 'refunded', { cents, forCase: one.id }));

    expect(keptWords(one, bought)).toBe('£14.30 · Paddle transaction report, ticket 4327');
    expect(returned(1000)).toMatch(
      /^£4\.30 now: £10 of the £14\.30 recorded has since been returned/u,
    );
    expect(returned(1430)).toMatch(/^Nothing now: the £14\.30 recorded has since been returned/u);
  });

  it('records what Paddle kept, up to what it has not refunded', () => {
    const check = checkKept(1690, '£16.90');

    expect(check({ amount: '16.90', evidence: 'Ticket 4311' })).toEqual({});
    expect(check({ amount: '16.91', evidence: 'Ticket 4311' })['amount']).toContain('£16.90');
    expect(Object.keys(check({ amount: '0', evidence: '' }))).toEqual(['amount', 'evidence']);
  });

  it('refuses a request as late only against a verified last day', () => {
    const { one, purchase, payments, entries } = caseIn('cancelClose');
    const form = {
      what: 'late',
      lastDay: '2026-11-25',
      reason: 'Sent after the last day',
      keptAt: 'Support ticket 4311',
    };
    const check = checkClose(one, purchase, payments, entries);

    expect(check(form)).toEqual({});
    expect(check({ ...form, lastDay: '' })['lastDay']).toBeDefined();
    expect(check({ ...form, lastDay: '2026-11-24' })['lastDay']).toContain('25 Nov 2026');
    expect(check({ ...form, lastDay: '2026-12-10' })['lastDay']).toContain('in time');
    expect(check({ what: 'late', lastDay: '2026-11-25' })).toHaveProperty('reason');
    expect(checkClose({ ...one, sent: null }, purchase, payments, entries)(form)['what']).toContain(
      'not known',
    );
    expect(
      checkClose(one, purchase, payments, [entry('laterReported'), ...entries])(form)['what'],
    ).toContain('not verified');
    expect(checkClose(one, purchase, payments, [])(form)).toHaveProperty('legal');
    expect(checkClose(one, { ...purchase, country: 'FR' }, payments, entries)(form)).toHaveProperty(
      'legal',
    );
  });

  it.each([
    ['GB', '24 Nov 2027'],
    ['FR', '25 Nov 2027'],
  ] as const)('gives the buyer the longest limit with no verified notice: %s', (country, last) => {
    const { one, purchase, payments, entries } = caseIn('cancelClose');
    const withdrawn: Evidence = {
      ...entry('notProven'),
      corrects: { id: entries[0]?.id ?? '', why: 'Another transaction' },
    };
    const form = {
      what: 'late',
      lastDay: '2026-11-25',
      legal: 'Legal review, ticket 4331',
      review: 'confirms',
      reason: 'Sent after the last day',
      keptAt: 'Support ticket 4311',
    };
    const lastDay = (held: readonly Evidence[], sent = one.sent) =>
      checkClose({ ...one, sent }, { ...purchase, country }, payments, held)(form)['lastDay'];

    expect(lastDay(entries)).toBeUndefined();
    expect(lastDay([withdrawn, ...entries])).toContain(`until ${last}, so it was in time`);
    expect(lastDay([])).toContain(`until ${last}, so it was in time`);
    const muchLater = { date: '2027-11-26', time: '09:00', zone: 'Europe/London' };
    expect(lastDay([], muchLater)).toContain(`Enter ${last} or later`);

    const closed = caseIn('cancelClosed');
    const [after] = withReopenings([closed.one], [{ ...purchase, country }], payments, {
      [one.invoiceId]: [withdrawn, ...entries],
    });
    expect(after?.closures[0]?.reopened).toMatchObject({
      why: `The buyer sent it on 10 Dec 2026, and the last day was ${last}`,
      keptAt: withdrawn.source,
    });
  });

  it('keeps a case open where no limit is agreed without a notice', () => {
    const { one, purchase, payments, entries } = caseIn('cancelClosed');
    const elsewhere = { ...purchase, country: 'CA' as const };
    const withdrawn: Evidence = {
      ...entry('notProven'),
      corrects: { id: entries[0]?.id ?? '', why: 'Another transaction' },
    };
    const form = {
      what: 'late',
      lastDay: '2026-11-25',
      legal: 'a',
      review: 'confirms',
      reason: 'b',
      keptAt: 'c',
    };
    const close = (held: readonly Evidence[]) => checkClose(one, elsewhere, payments, held)(form);

    expect(close(entries)).toEqual({});
    expect(close([])['what']).toContain('stays open until there is notice evidence');
    const old = { ...elsewhere, from: '2025-11-11' };
    expect(checkClose(one, old, payments, [])(form)['what']).toContain('however old');
    const [after] = withReopenings([one], [elsewhere], payments, {
      [one.invoiceId]: [withdrawn, ...entries],
    });
    expect(after?.closures[0]?.reopened).toMatchObject({
      why: 'Nothing proves the notice arrived now, so the last day is not known',
      keptAt: withdrawn.source,
    });
    const [oldAfter] = withReopenings([one], [old], payments, {
      [one.invoiceId]: [withdrawn, ...entries],
    });
    expect(oldAfter?.closures[0]?.reopened?.keptAt).toBe(withdrawn.source);
  });

  it.each(['CA', 'FR'] as const)(
    'refuses as late outside the UK and Nigeria only on a review that confirms the last day: %s',
    (country) => {
      const { one, purchase, payments, entries } = caseIn('cancelCloseReviewed');
      const form = closeFormAt('cancelCloseReviewed') ?? {};
      const check = checkClose(one, { ...purchase, country }, payments, entries);

      expect(purchase.country).toBe('CA');
      expect(entries.map(({ kind }) => kind)).toEqual(['onTime']);
      expect(check(form)).toEqual({});
      expect(Object.keys(check({ ...form, legal: '' }))).toEqual(['legal']);
      expect(Object.keys(check({ ...form, review: '' }))).toEqual(['review']);
      expect(check({ ...form, review: 'open' })).toEqual({
        review: expect.stringContaining('The case stays open'),
      });
      expect(check({ ...form, lastDay: '2026-12-10' })['lastDay']).toContain('in time');
      expect(Object.keys(check(closeFormAt('cancelCloseNoReview') ?? {}))).toEqual([
        'legal',
        'review',
      ]);
      expect(Object.keys(check(closeFormAt('cancelCloseReviewOpen') ?? {}))).toEqual(['review']);
    },
  );

  it.each(['GB', 'NG'] as const)(
    'asks for a review there only when the notice was not on time: %s',
    (country) => {
      const { one, purchase, payments, entries } = caseIn('cancelClose');
      const form = closeFormAt('cancelCloseNoReview') ?? {};
      const close = (held: readonly Evidence[]) =>
        checkClose(one, { ...purchase, country }, payments, held)(form);

      expect(close(entries)).toEqual({});
      expect(close([entry('late', '2026-11-13')])).toHaveProperty('legal');
    },
  );

  it('holds a purchase in Nigeria open while no notice is verified', () => {
    const { one, purchase, payments } = caseIn('cancelCloseReviewed');
    const form = closeFormAt('cancelCloseReviewed') ?? {};

    expect(checkClose(one, { ...purchase, country: 'NG' }, payments, [])(form)['what']).toContain(
      'stays open until there is notice evidence',
    );
  });

  it('lists missing notice evidence only where it decides whether the request was late', () => {
    const { one, purchase, payments, purchases, entries } = caseIn('cancelCloseNoNotice');
    const left = (
      country: Purchase['country'],
      held: readonly Evidence[] = [],
      sent: Cancellation['sent'] = one.sent,
    ) => keys(outstanding({ ...one, sent }, payments, [{ ...purchase, country }], null, held));

    expect(purchases).toEqual([purchase]);
    expect(left('CA')).toContain('notice');
    expect(left('CA', [], null)).toContain('notice');
    expect(left('CA', caseIn('cancelClose').entries)).not.toContain('notice');
    expect(entries).toEqual([]);
    expect(left('CA', [], { date: '2026-11-25', time: '09:00', zone: 'UTC' })).not.toContain(
      'notice',
    );
    expect(left('GB')).not.toContain('notice');
    expect(left('FR')).not.toContain('notice');

    const settled = caseIn('cancelSettled');
    const bought = [{ ...settled.purchase, country: 'CA' as const }];
    expect(outstanding(settled.one, settled.payments, bought, null, [])).toEqual([]);
  });

  it.each([
    ['a late notice', 'GB', '2027-03-01', [entry('late', '2027-05-10')], '2027-05-23'],
    [
      'a later day given',
      'GB',
      '2027-03-01',
      [entry('late', '2027-05-10'), entry('laterGiven', '2027-05-24')],
      '2027-05-24',
    ],
    ['a late notice', 'FR', '2027-03-01', [entry('late', '2027-05-10')], '2027-05-24'],
    ['a late notice', 'CA', '2027-03-01', [entry('late', '2027-05-10')], '2027-05-24'],
    ['no notice, 14th day 1 Mar', 'GB', '2027-02-15', [], '2028-02-29'],
    ['no notice, 14th day 29 Feb', 'GB', '2028-02-15', [], '2029-02-28'],
    ['no notice', 'FR', '2027-03-01', [], '2028-03-15'],
  ] as const)('counts the last day from %s: %s, bought %s', (_, country, from, held, last) => {
    const { one, purchase: sample, payments } = caseIn('cancelClose');
    const purchase = { ...sample, country, from };
    const refusal = (date: string) =>
      checkClose(
        { ...one, sent: { date, time: '09:00', zone: 'Europe/London' } },
        purchase,
        payments,
        held,
      )({
        what: 'late',
        lastDay: last,
        legal: 'Legal review, ticket 4331',
        review: 'confirms',
        reason: 'Sent after the last day',
        keptAt: 'Support ticket 4311',
      });
    const next = new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

    expect(leastLastDay(purchase, held)).toBe(last);
    expect(refusal(last)['lastDay']).toContain('so it was in time');
    expect(refusal(next)).toEqual({});
  });

  const inParis = (date: string, time: string) => ({ date, time, zone: 'Europe/Paris' });
  const inLagos = (date: string, time: string) => ({ date, time, zone: 'Africa/Lagos' });
  const inUtc = (date: string, time: string) => ({ date, time, zone: 'UTC' });

  it.each([
    ['GB', inParis('2027-05-24', '00:30'), 'which was 23 May 2027 in London time'],
    ['GB', inParis('2027-05-24', ''), 'which counts as 23 May 2027 in London time'],
    ['GB', inParis('2027-05-24', '01:30'), null],
    ['GB', inUtc('2027-05-23', '22:30'), 'The buyer sent it on 23 May 2027, and the record'],
    ['GB', inUtc('2027-05-23', '23:30'), null],
    ['FR', inUtc('2027-05-24', '21:30'), 'The buyer sent it on 24 May 2027, and the record'],
    ['FR', inUtc('2027-05-24', '22:30'), null],
    ['CA', inParis('2027-05-25', '00:30'), 'which was 24 May 2027 in Lagos time'],
    ['CA', inUtc('2027-05-24', '23:30'), null],
  ] as const)('refuses as late by the purchase’s own calendar: %s, %o', (country, sent, inTime) => {
    const { one, purchase: sample, payments } = caseIn('cancelClose');
    const purchase = { ...sample, country, from: '2027-03-01', orgZoneAtPurchase: 'Africa/Lagos' };
    const held = [entry('late', '2027-05-10')];
    const errors = checkClose(
      { ...one, sent },
      purchase,
      payments,
      held,
    )({
      what: 'late',
      lastDay: leastLastDay(purchase, held),
      legal: 'Legal review, ticket 4331',
      review: 'confirms',
      reason: 'Sent after the last day',
      keptAt: 'Support ticket 4311',
    });

    if (inTime == null) expect(errors).toEqual({});
    else expect(errors['lastDay']).toContain(inTime);
  });

  it('lists missing notice evidence by the purchase’s own calendar', () => {
    const { one, purchase: sample, payments } = caseIn('cancelSoirely');
    const purchase = { ...sample, country: 'CA' as const };
    const listed = (sent: Cancellation['sent']) =>
      outstanding({ ...one, sent }, payments, [purchase]).some(({ key }) => key === 'notice');

    expect(leastLastDay(purchase, [])).toBe('2026-12-12');
    expect(listed(inLagos('2026-12-13', '00:30'))).toBe(false);
    expect(listed(inLagos('2026-12-13', '01:30'))).toBe(true);
  });

  it('refuses to close as a mistake what Paddle has done for the case', () => {
    const form = closeFormAt('cancelCloseRefused') ?? {};
    const refused = (state: Parameters<typeof caseIn>[0], change: Partial<Cancellation> = {}) => {
      const { one, purchase, payments, entries } = caseIn(state);

      return checkClose({ ...one, ...change }, purchase, payments, entries)(form)['what'];
    };

    expect(refused('cancelSoirely')).toBeUndefined();
    expect(refused('cancelSoirely', { ended: '2026-12-11T09:02:00Z' })).toContain('has acted');
    expect(refused('cancelDeclined', { ended: null })).toContain('has acted');
    expect(refused('cancelKept', { ended: null })).toContain('has acted');
    expect(refused('cancelPending', { ended: null })).toContain('already asked for');
  });

  it('closes as a mistake beside a refund on the same payment that is not the case’s', () => {
    const { one, purchase, payments, bought } = caseIn('cancelCloseUnrelated');
    const form = closeFormAt('cancelCloseUnrelated') ?? {};
    const check = (payment: Payment) => checkClose(one, purchase, [payment], [])(form);

    expect(bought.refunded).toBe(1000);
    expect(check(bought)).toEqual({});
    expect(check({ ...bought, open: { look: 'requested', cents: 500 } })).toEqual({});
    expect(
      check({ ...bought, open: { look: 'requested', cents: 500, forCase: one.id } }),
    ).toHaveProperty('what');

    const [item] = matchable(one, payments, []).listed;
    if (item == null) throw new Error('no refund to match');
    expect(item.words).toBe('£10 refunded, 2 Dec 2026 · invoice 2026-11-0533');
    expect(check(matched(bought, item, one.id))).toHaveProperty('what');
  });

  it('opens a request refused as late again when the record shows it was in time', () => {
    const late = caseIn('cancelClosed');
    const after = (one: Cancellation, entries: readonly Evidence[]) =>
      withReopenings([one], late.purchases, late.payments, { [one.invoiceId]: entries })[0];

    expect(after(late.one, late.entries)).toBe(late.one);
    const given = entry('laterGiven', '2026-12-10');
    expect(after(late.one, [given, ...late.entries])?.closures).toEqual([
      {
        ...late.one.closures[0],
        reopened: {
          why: 'The buyer sent it on 10 Dec 2026, and the last day was 10 Dec 2026',
          keptAt: given.source,
          at: NOW,
          by: given.agent,
        },
      },
    ]);
    const earlier = withMessage(
      late.one,
      message({
        origin: 'paddle',
        sent: { date: '2026-11-25', time: '18:00', zone: 'Europe/London' },
        keptAt: 'Paddle email, ticket 4330',
      }),
    );
    expect(after(earlier, late.entries)?.closures[0]?.reopened).toMatchObject({
      why: 'The buyer sent it on 25 Nov 2026, and the last day was 25 Nov 2026',
      keptAt: 'Paddle email, ticket 4330',
      at: NOW,
      by: AGENT,
    });
  });

  it('opens a request refused as late again when its sending date is corrected', () => {
    const { one, purchases, payments, evidence } = caseIn('cancelSentCorrect');
    const dated = (date: string) => {
      const sent = { date, time: '', zone: 'Europe/London' };
      const next = withSent(one, 0, sent, 'Paddle email, ticket 4333', 'Typed the wrong day');

      return withReopenings([next], purchases, payments, evidence)[0];
    };

    expect(dated('2026-11-26')?.closures).toEqual(one.closures);

    const timed = (sent: Cancellation['sent'] & object) => {
      const next = withSent(one, 0, sent, 'Paddle email, ticket 4333', 'Typed the wrong time');

      return withReopenings([next], purchases, payments, evidence)[0];
    };

    expect(timed(inLagos('2026-11-26', '01:30'))?.closures).toEqual(one.closures);
    const again = timed(inLagos('2026-11-26', '00:30'));
    expect(again?.closures[0]?.reopened?.why).toBe(
      'The buyer sent it on 26 Nov 2026, which was 25 Nov 2026 in London time, and the last day was 25 Nov 2026',
    );
    expect(again == null ? null : [effectiveOn(again), refundDueOn(again)]).toEqual([
      '2026-11-26',
      '2026-12-10',
    ]);
    expect(dated('2026-11-20')?.closures).toEqual([
      {
        ...one.closures[0],
        reopened: {
          why: 'The buyer sent it on 20 Nov 2026, and the last day was 25 Nov 2026',
          keptAt: 'Paddle email, ticket 4333',
          at: NOW,
          by: AGENT,
        },
      },
    ]);
  });

  it('opens a mistake closure again on Paddle’s end, decline or refund for the case only', () => {
    const { one, purchases, payments, bought } = caseIn('cancelClosedMistake');
    const why = (held: Cancellation, payment: Payment = bought) =>
      withReopenings([held], purchases, [payment], {})[0]?.closures[0]?.reopened?.why;
    const its = { cents: 1000, forCase: one.id };

    expect(withReopenings([one], purchases, payments, {})).toEqual([one]);
    expect(why(one, answered(bought, 'refunded', { cents: 1000 }))).toBeUndefined();
    expect(why(one, answered(bought, 'declined', { ...its, forCase: 'k2' }))).toBeUndefined();
    expect(why(endedAt(one, '2026-12-11T09:02:00Z'))).toContain('ended the plan');
    expect(why(one, answered(bought, 'declined', its))).toContain('declined a refund of £10');
    expect(why(one, answered(bought, 'refunded', its))).toContain('refunded £10');
  });

  it('keeps a case open once it has opened again', () => {
    const { one, purchases, payments, evidence } = caseIn('cancelReopenedInTime');
    const [open] = withReopenings([one], purchases, payments, evidence);
    if (open == null) throw new Error('no case');

    expect(closedAs(one)?.what).toBe('late');
    expect(closedAs(open)).toBeNull();
    const again = withReopenings([open], purchases, payments, {});
    expect(again[0]).toBe(open);
  });

  it('asks for what the evidence shows and where it is kept before it reopens a case', () => {
    expect(Object.keys(checkReopen({}))).toEqual(['why', 'keptAt']);
    expect(Object.keys(checkReopen(reopenFormAt('cancelReopenInvalid') ?? {}))).toEqual(['keptAt']);
    expect(checkReopen({ why: 'It was in time', keptAt: 'Ticket 4331' })).toEqual({});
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
      checkSentOn(
        caseIn('cancelPaddle').one,
        caseIn('cancelPaddle').purchases,
      )({
        date: '2026-12-09',
        zone: 'Europe/London',
        proof: 'Ticket 4322',
      }),
    ).toEqual({});
    expect(checkNew({ ...filled, gotTime: '08:39' })['gotDate']).toContain('after the buyer');
    expect(checkNew({ ...filled, date: '2026-12-12' })['date']).toContain('has passed');
  });

  it('matches one Paddle adjustment to one payment, up to what is left', () => {
    const { payments } = caseIn('cancelLater');
    const check = checkMatch(payments, []);
    const form = {
      outcome: 'refunded',
      payment: 'xr',
      adjustment: 'adj_01jev3q5s7u9w2y4a6c8e1g3j5',
      amount: '39',
    };

    expect(check(form)).toEqual({});
    expect(check({ ...form, amount: '39.01' })['amount']).toContain('£39');
    expect(check({ ...form, adjustment: 'adj_1' })['adjustment']).toContain('whole ID');
    expect(
      check({ ...form, adjustment: payments[1]?.answers?.[0]?.adjustment ?? '' })['adjustment'],
    ).toContain('already matched');
  });

  it('reads notice evidence so that nothing shortens the buyer’s window', () => {
    const none = 'No verified notice, so the longest limit applies';

    expect(reads([])).toBe(none);
    expect(reads([], 'CA')).toBe('No verified notice, so the last day is not known');
    expect(reads([entry('onTime')])).toBe('Notice received on time');
    expect(reads([entry('missing'), entry('onTime')])).toBe(none);
    expect(reads([entry('lateUnknown')])).toBe(none);
    expect(reads([entry('onTime'), entry('late', '2026-11-30')])).toContain('30 Nov 2026');
    expect(reads([entry('laterReported'), entry('onTime')])).toContain('route stays up');
    expect(
      reads([entry('laterGiven', '2027-01-05'), entry('laterReported'), entry('onTime')]),
    ).toContain('route stays up');
    expect(reads([entry('laterGiven', '2026-12-20'), entry('laterGiven', '2027-01-05')])).toContain(
      '5 Jan 2027',
    );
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

    expect(reads([withdrawn, onTime])).toBe(none);
    expect(reads([again, withdrawn, onTime])).toBe('Notice received late, on 30 Nov 2026');
    expect(reads([correct(entry('laterGiven', '2027-01-05'), reported), reported, onTime])).toBe(
      'Notice received on time. Later last day given to the buyer: 5 Jan 2027',
    );
    expect(reads([correct(entry('noLater'), reported), reported, onTime])).toBe(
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
