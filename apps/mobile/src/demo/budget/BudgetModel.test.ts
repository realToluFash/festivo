import { describe, expect, it } from 'vitest';

import { SAMPLE_GUESTS } from '../events/GuestCounts.ts';
import { TO_FIGURES } from '../messages/MessagesSample.ts';
import { sampleOnEvent } from '../people/PeopleSample.ts';
import { type PayerKey } from './BudgetSample.ts';
import { BUDGET_BOARDS } from './BudgetBoards.ts';
import {
  AS_OF,
  BUDGET_DEMO_STATES,
  BUDGET_STATES,
  DUE_NOW_STATES,
  PAYERS_STATES,
  START_LEDGER,
  amountOf,
  budgetStateOf,
  canMark,
  cardThing,
  categoriesIn,
  categoryState,
  ceilingRowOf,
  ceilingState,
  canMarkDue,
  dueNowLocked,
  ceilingsAfter,
  checkAmount,
  coverAmount,
  dateTooLate,
  days,
  dueItemOf,
  dueNowSettled,
  eventsOf,
  figureLine,
  ledgerFor,
  linkWords,
  money,
  notPricedFor,
  nextPayment,
  openedAt,
  owed,
  payerOf,
  payerPaid,
  payersOf,
  perHeadOf,
  headsOf,
  upperLiveOf,
  upperWords,
  ALL_REPLIED,
  planOf,
  reduce,
  referenceTooLong,
  reminderRows,
  reminderSheet,
  roomSharedWords,
  shareOf,
  startOf,
  stillToCome,
  totalsOf,
  washes,
  whole,
  wholeState,
  LIVE_CHANGE,
  coveredLines,
  planFor,
  onlyErased,
  staffPayErased,
} from './BudgetModel.ts';
import {
  CEILINGS,
  EVENT_NAME,
  GUESTS,
  HEADS_IF_ALL_COME,
  LEAD,
  LINES,
  LONG_NAME,
  PAYERS,
  PAYMENTS,
  REMOVED_PAYER,
  RENAMED,
  STILL_TO_ANSWER,
  VENDORS,
} from './BudgetSample.ts';
import { W, say } from './BudgetWords.ts';

const READER = 'Folake Adeyemi';

describe('the sample is the wedding Guests A and Messaging B count', () => {
  it('has 142 invited and 96 coming, as Messages’ To and Events’ counts say', () => {
    const invited = GUESTS.coming + GUESTS.notComing + STILL_TO_ANSWER;

    expect(invited).toBe(GUESTS.invited);
    expect(GUESTS.invited).toBe(TO_FIGURES.all.count);
    expect(GUESTS.coming).toBe(TO_FIGURES.coming.count);
    expect(SAMPLE_GUESTS['evt-wed-4']).toMatchObject({ invited: 142, coming: 96 });
  });

  it('has 37 still to answer, so 133 heads if all come', () => {
    expect(STILL_TO_ANSWER).toBe(37);
    expect(HEADS_IF_ALL_COME).toBe(133);
  });
});

describe('the costs add up exactly to the total', () => {
  it('the cost rows, in pence, sum to the range the card rounds', () => {
    const rows = LINES.map(amountOf).flatMap((amount) =>
      amount.kind === 'priced' ? [amount] : [],
    );
    const settled = rows.reduce((sum, row) => sum + row.settled, 0);
    const ifAll = rows.reduce((sum, row) => sum + row.ifAll, 0);

    expect(settled).toBe(1973000);
    expect(ifAll).toBe(2306000);
    expect(totalsOf()).toEqual({ settled, ifAll, notPriced: 2 });
    expect(settled % 1).toBe(0);
  });

  it('shows each row at the minor unit and only the card whole', () => {
    expect(money(652800)).toBe('£6,528.00');
    expect(money(84000)).toBe('£840.00');
    expect(whole(1973000)).toBe('£19,730');
    expect(whole(2306000)).toBe('£23,060');
  });

  it('reads the ceiling row in whole units, as the product does', () => {
    expect(ceilingRowOf(1_900_000)).toBe('Whole event · £19,000');
    expect(ceilingRowOf(2_500_050)).toBe('Whole event · £25,001');
  });

  it('keeps Not priced and Nothing yet apart and out of the total', () => {
    const kinds = Object.fromEntries(LINES.map((line) => [line.key, amountOf(line).kind]));

    expect(kinds).toMatchObject({ arch: 'notPriced', shuttle: 'notPriced', centre: 'nothingYet' });
  });

  it('works per head to the penny, the card whole', () => {
    const head = perHeadOf();

    expect(money(head.settled)).toBe('£205.52');
    expect(money(head.ifAll)).toBe('£173.38');
    expect(whole(head.settled)).toBe('£206');
    expect(whole(head.ifAll)).toBe('£173');
  });
});

describe('one figure, with no Per head cost (sc-149071)', () => {
  it('prints settled and if everybody comes as the same amount', () => {
    const totals = totalsOf(startOf('one_figure', REMOVED_PAYER).lines);

    expect(whole(totals.settled)).toBe(whole(totals.ifAll));
    expect(say.range(whole(totals.settled), whole(totals.ifAll))).toBe(whole(totals.settled));
    expect(whole(totalsOf().settled)).not.toBe(whole(totalsOf().ifAll));
  });

  it('says replies do not change one figure, and which is which of two', () => {
    const one = totalsOf(startOf('one_figure', REMOVED_PAYER).lines);
    const two = totalsOf();

    expect(figureLine(whole(one.settled), whole(one.ifAll))).toBe(W.fixedShare);
    expect(figureLine(whole(two.settled), whole(two.ifAll))).toBe(W.rangeLine);
  });
});

describe('a live change that moves only the upper figure (sc-160227)', () => {
  const up = upperLiveOf('live_upper', 'en-US');
  const down = upperLiveOf('live_upper_down', 'en-US');

  it('opens on one figure, and a guest invited with no reply makes it a range', () => {
    const before = totalsOf(startOf('live_upper', REMOVED_PAYER).lines);
    const after = totalsOf(up?.lines);

    expect(figureLine(whole(before.settled), whole(before.ifAll))).toBe(W.fixedShare);
    expect(after.settled).toBe(before.settled);
    expect(figureLine(whole(after.settled), whole(after.ifAll))).toBe(W.rangeLine);
  });

  it('names the upper figure and the printed difference, up and down', () => {
    expect(up?.words).toBe(
      'The guest counts changed, so the settled total is the same and the upper figure went up by £90.',
    );
    expect(down?.words).toBe(
      'The guest counts changed, so the settled total is the same and the upper figure went down by £90.',
    );
    expect(totalsOf(down?.lines).ifAll).toBe(totalsOf(ALL_REPLIED).ifAll);
  });

  it('says the total is the same when the printed upper figure did not move, never by £0', () => {
    expect(upperWords('Dinner was added', 230000, 230040, 'en-US')).toBe(
      'Dinner was added, so the total is the same.',
    );
  });

  it('puts the words on the live line and washes per head, not the cost rows', () => {
    if (up == null) throw new Error('live_upper arrives with a change');
    const changed = reduce(startOf('live_upper', REMOVED_PAYER), {
      type: 'headsChange',
      ...up,
    });

    expect(changed).toMatchObject({ wash: 'heads', liveLine: true, liveSays: up.words });
    expect([washes(changed, 'perHead'), washes(changed, 'totals')]).toEqual([true, false]);
    expect(perHeadOf(totalsOf(changed.lines), headsOf(changed.lines)).settled).toBe(
      perHeadOf(totalsOf(ALL_REPLIED), headsOf(ALL_REPLIED)).settled,
    );
    expect(upperLiveOf('live_update', 'en-US')).toBeNull();
  });
});

describe('a live change: Dinner from £68.00 to £70.00 a head (sc-93, 7 Nov)', () => {
  const changed = reduce(startOf('live_update', REMOVED_PAYER), { type: 'liveChange', words: 'x' });

  it('arrives after the page opens, and washes what it moved', () => {
    expect(startOf('live_update', REMOVED_PAYER).lines).toBe(LINES);
    expect(changed.lines.find((line) => line.key === LIVE_CHANGE.line)?.rate).toBe(7000);
    expect(changed).toMatchObject({ wash: 'rate', liveLine: true, showLive: true });
    expect([
      washes(changed, 'totals'),
      washes(changed, 'ceiling'),
      washes(changed, 'payer'),
    ]).toEqual([true, true, false]);
    expect(reduce(changed, { type: 'washed' }).wash).toBeNull();
  });

  it('moves the range, per head and the rows, which still add up exactly', () => {
    const rows = changed.lines.map(amountOf).flatMap((a) => (a.kind === 'priced' ? [a] : []));
    const totals = totalsOf(changed.lines);
    const head = perHeadOf(totals);

    expect(rows.reduce((sum, row) => sum + row.settled, 0)).toBe(totals.settled);
    expect(rows.reduce((sum, row) => sum + row.ifAll, 0)).toBe(totals.ifAll);
    expect([whole(totals.settled), whole(totals.ifAll)]).toEqual(['£19,922', '£23,326']);
    expect([money(head.settled), money(head.ifAll)]).toEqual(['£207.52', '£175.38']);
    expect(money(totals.settled - totalsOf().settled)).toBe('£192.00');
    expect(say.rateChanged(LEAD, 'Dinner', '£70.00 a head', '£192.00', true)).toBe(
      'Priya Shah changed Dinner to £70.00 a head, so the settled total went up by £192.00.',
    );
    expect(sampleOnEvent().find((one) => one.role === 'Lead')?.name).toBe(LEAD);
    expect(categoryState('Catering', changed.lines)).toBe('close');
    const payers = payersOf(changed.lines);
    expect(payers.has.settled + payers.noPayer).toBe(totals.settled);
    expect(payers.has.ifAll + payers.noPayer).toBe(totals.ifAll);
  });
});

describe('the ceiling reads the first match: Over, Over if all come, Close, Within', () => {
  it('reads the sample’s three', () => {
    const totals = totalsOf();

    expect(ceilingState(CEILINGS.whole, totals.settled, totals.ifAll)).toBe('overIf');
    expect(categoryState('Catering')).toBe('close');
    expect(categoryState('Flowers')).toBe('within');
    expect(categoryState('Venue')).toBeNull();
  });

  it('follows sc-90’s worked example at £20,000', () => {
    expect(ceilingState(2000000, 1000000, 1799999)).toBe('within');
    expect(ceilingState(2000000, 1000000, 1800000)).toBe('close');
    expect(ceilingState(2000000, 1900000, 2000001)).toBe('overIf');
    expect(ceilingState(2000000, 2000001, 2100000)).toBe('over');
    expect(ceilingState(0, 0, 0)).toBe('close');
  });

  it('names each state in a word', () => {
    expect(['within', 'close', 'overIf', 'over'].map((state) => say.state(state as never))).toEqual(
      ['Within', 'Close', 'Over if all come', 'Over'],
    );
  });
});

describe('payments: Due next, Against plan and the card’s one step', () => {
  it('has the four figures the boards draw', () => {
    expect(planOf(START_LEDGER)).toEqual({
      planned: 1973000,
      committed: 1890000,
      paid: 431000,
      paidCount: 3,
      stillToPay: 1309000,
      scheduledCount: 5,
      notScheduled: 150000,
    });
  });

  it('says under Still to pay how much of the quotes is not scheduled yet', () => {
    expect(planOf(ledgerFor('populated')).notScheduled).toBe(150000);
    expect(planOf(ledgerFor('nothing_due')).notScheduled).toBe(150000);
    expect(planOf(ledgerFor('early_on')).notScheduled).toBe(1890000);
    expect(planOf({ ...START_LEDGER, cancelled: ['savour-deposit'] }).notScheduled).toBe(600000);
    expect(say.notScheduled(money(150000, 'en-GB'))).toBe(
      '£1,500.00 of the quotes is not scheduled yet',
    );
  });

  it('schedules each quote in full but Savour Kitchen’s £1,500', () => {
    const scheduled = (vendor: keyof typeof VENDORS) =>
      PAYMENTS.filter((payment) => payment.vendor === vendor).reduce((sum, p) => sum + p.amount, 0);

    expect(VENDORS.savour.quote - scheduled('savour')).toBe(150000);
    expect(scheduled('landmark')).toBe(VENDORS.landmark.quote);
    expect(scheduled('lens')).toBe(VENDORS.lens.quote);
    expect(scheduled('bloom')).toBe(VENDORS.bloom.quote);
  });

  it('says one thing on the card: a payment; early on, what is not priced; else the ceiling', () => {
    const totals = totalsOf();

    expect(cardThing(START_LEDGER, totals)).toMatchObject({ kind: 'payment' });
    expect(cardThing(ledgerFor('early_on'), totals)).toEqual({ kind: 'notPriced', count: 2 });
    expect(cardThing(ledgerFor('nothing_due'), totals)).toEqual({
      kind: 'ceiling',
      state: 'overIf',
    });
    expect(planOf(ledgerFor('early_on'))).toMatchObject({
      paid: 0,
      stillToPay: 0,
      scheduledCount: 0,
    });
    expect(owed(ledgerFor('early_on'))).toEqual([]);
    expect(say.notPricedLine(2)).toBe('2 costs not priced yet.');
  });

  it('steps on the overdue balance first, then the soonest due', () => {
    expect(nextPayment(START_LEDGER)?.id).toBe('bloom-balance');
    expect(nextPayment(ledgerFor('marked_paid'))?.id).toBe('bloom-balance');
    const marked = startOf('marked_paid', REMOVED_PAYER);
    expect(nextPayment(marked.ledger)?.id).toBe('savour-deposit');
    expect(nextPayment(ledgerFor('nothing_due'))).toBeNull();
  });

  it('dates rows in the reader’s locale, en-US as the boards show', () => {
    expect(days.short('2026-10-30')).toBe('Fri, Oct 30');
    expect(days.long('2026-11-03')).toBe('Tuesday, November 3');
    expect(days.field('2026-11-03')).toBe('Tue, Nov 3, 2026');
    expect(openedAt('2026-11-02T21:14:00Z')).toEqual({ day: 'Monday, Nov 2', time: '21:14' });
    expect(say.asOf(AS_OF.time, AS_OF.minutes)).toBe(
      'No connection. Figures as of 09:32, 9 minutes ago.',
    );
  });
});

describe('Mark paid (sc-88): the form, sending, marked with Undo, refused', () => {
  const marked = (m: ReturnType<typeof startOf>) =>
    reduce(reduce(m, { type: 'sendMark', amount: 84000, on: '2026-11-03' }), {
      type: 'marked',
      amount: 84000,
      reader: READER,
      words: say.markedPaid('£840.00', 'Tuesday, November 3'),
    });

  it('marks the card’s payment and keeps its row with Undo', () => {
    const open = startOf('mark_paid_open', REMOVED_PAYER);
    const done = marked(open);

    expect(open.form).toMatchObject({ id: 'bloom-balance', phase: 'open' });
    expect(done.form).toBeNull();
    expect(done.marked).toEqual(['bloom-balance']);
    expect(planOf(done.ledger)).toMatchObject({ paid: 515000, stillToPay: 1225000 });
    expect(done.told?.words).toBe('Marked paid: £840.00 on Tuesday, November 3.');
  });

  it('puts it back as due, overdue again, on Undo', () => {
    const back = reduce(marked(startOf('mark_paid_open', REMOVED_PAYER)), {
      type: 'undo',
      id: 'bloom-balance',
      words: say.unmarked('Bloom & Co'),
    });

    expect(back.marked).toEqual([]);
    expect(nextPayment(back.ledger)?.id).toBe('bloom-balance');
    expect(planOf(back.ledger)).toEqual(planOf(START_LEDGER));
  });

  it('lets the row go once the tab is left', () => {
    const left = reduce(startOf('marked_paid', REMOVED_PAYER), { type: 'leave' });

    expect(left.marked).toEqual([]);
    expect(owed(left.ledger).map((p) => p.id)).not.toContain('bloom-balance');
  });

  it('shows the list as it now stands behind a refusal', () => {
    const paid = startOf('refused_paid', REMOVED_PAYER);
    const cancelled = startOf('refused_cancelled', REMOVED_PAYER);

    expect(paid.form).toMatchObject({ phase: 'refused', refusal: 'paid' });
    expect(owed(paid.ledger).map((p) => p.id)).not.toContain('bloom-balance');
    expect(planOf(paid.ledger).paid).toBe(515000);
    expect(cancelled.form?.refusal).toBe('cancelled');
    expect(planOf(cancelled.ledger)).toMatchObject({ paid: 431000, stillToPay: 1225000 });
  });

  it('dates the payment today, or an earlier day from the calendar, never later', () => {
    const earlier = startOf('mark_paid_earlier', REMOVED_PAYER);
    const done = reduce(reduce(earlier, { type: 'sendMark', amount: 84000, on: '2026-11-02' }), {
      type: 'marked',
      amount: 84000,
      reader: READER,
      words: 'x',
    });

    expect(startOf('mark_paid_open', REMOVED_PAYER).form?.on).toBe('2026-11-03');
    expect(earlier.form?.on).toBe('2026-11-02');
    expect(done.ledger.paid['bloom-balance']).toMatchObject({ on: '2026-11-02', amount: 84000 });
    expect(['2026-11-02', '2026-11-03', '2026-11-04'].map(dateTooLate)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('checks the amount and the reference before sending', () => {
    expect(checkAmount('840.00')).toEqual({ ok: true, pence: 84000 });
    expect(checkAmount('1,250.5')).toEqual({ ok: true, pence: 125050 });
    for (const wrong of ['', '0', '0.00', '-5', 'abc', '840.005'])
      expect(checkAmount(wrong).ok).toBe(false);
    expect(referenceTooLong('x'.repeat(100))).toBe(false);
    expect(referenceTooLong(` ${'x'.repeat(100)} `)).toBe(false);
    expect(referenceTooLong('x'.repeat(101))).toBe(true);
  });

  it('hides Mark paid offline, while reconnecting and after losing vendors', () => {
    expect(canMark(startOf('populated', REMOVED_PAYER))).toBe(true);
    for (const state of ['not_live', 'reconnecting', 'never_loaded', 'read_only'] as const)
      expect(canMark(startOf(state, REMOVED_PAYER))).toBe(false);
    expect(reduce(startOf('reconnecting', REMOVED_PAYER), { type: 'reconnected' }).link).toBe(
      'live',
    );
  });

  it('keeps the figures after a server error, and Try again gets them before Mark paid returns', () => {
    const failed = startOf('not_updated', REMOVED_PAYER);
    expect(failed).toMatchObject({ figures: 'shown', link: 'failed' });
    expect(canMark(failed)).toBe(false);
    expect(say.notUpdated('09:32', 4)).toBe(
      'The budget did not update. Figures as of 09:32, 4 minutes ago.',
    );

    const retrying = reduce(failed, { type: 'retry' });
    expect(retrying.link).toBe('retrying');
    expect(canMark(retrying)).toBe(false);
    expect(reduce(startOf('not_live', REMOVED_PAYER), { type: 'retry' }).link).toBe('offline');

    const back = reduce(retrying, { type: 'reconnected' });
    expect(back.link).toBe('live');
    expect(canMark(back)).toBe(true);
  });

  it('locks Due now after a server error until its payments are current', () => {
    const due = startOf('due_not_updated', REMOVED_PAYER);
    expect(due.link).toBe('failed');
    expect(due.dueNow != null && dueNowLocked(due.dueNow, due.link)).toBe(true);
    const back = reduce(reduce(due, { type: 'retry' }), { type: 'reconnected' });
    expect(back.dueNow != null && dueNowLocked(back.dueNow, back.link)).toBe(false);
  });
});

describe('Due now (sc-1331): one tap each, no total', () => {
  it('marks a row with sc-88’s defaults and takes it back on Undo', () => {
    const open = startOf('due_now', REMOVED_PAYER);
    const paid = reduce(open, {
      type: 'duePaid',
      id: 'savour-deposit',
      reader: READER,
      words: 'x',
    });

    expect(paid.dueNow?.marked).toEqual(['savour-deposit']);
    expect(paid.ledger.paid['savour-deposit']).toMatchObject({ amount: 450000, on: '2026-11-03' });
    const undone = reduce(paid, { type: 'dueUndo', id: 'savour-deposit', words: 'y' });
    expect(undone.dueNow?.marked).toEqual([]);
    expect(undone.ledger).toEqual(open.ledger);
  });

  it('opens Paid a different amount in the same sheet and returns to it', () => {
    const form = reduce(startOf('due_now', REMOVED_PAYER), {
      type: 'openMark',
      id: 'bloom-balance',
      from: 'dueNow',
    });
    const done = reduce(reduce(form, { type: 'sendMark', amount: 90000, on: '2026-11-03' }), {
      type: 'marked',
      amount: 90000,
      reader: READER,
      words: 'z',
    });

    expect(done.dueNow?.marked).toEqual(['bloom-balance']);
    expect(done.marked).toEqual([]);
    expect(done.ledger.paid['bloom-balance']?.amount).toBe(90000);
  });

  it('opens from Everything due on what is still owed, with no reminder line', () => {
    const m = startOf('populated', REMOVED_PAYER);
    const sheet = reduce(m, { type: 'openDueNow', ids: owed(m.ledger).map((p) => p.id) }).dueNow;

    expect(sheet?.ids).toEqual([
      'bloom-balance',
      'savour-deposit',
      'landmark-balance',
      'savour-second',
      'lens-balance',
    ]);
    expect(sheet?.fromReminder).toBe(false);
  });

  it('heads a sheet whose every row changed with Nothing left to pay, the rows kept', () => {
    const changed = startOf('due_changed', REMOVED_PAYER);
    const open = startOf('due_now', REMOVED_PAYER);

    expect(changed.dueNow != null && dueNowSettled(changed.dueNow, changed.ledger)).toBe(true);
    expect(changed.dueNow?.ids).toEqual(['bloom-balance', 'savour-deposit', 'lens-album']);
    expect(open.dueNow != null && dueNowSettled(open.dueNow, open.ledger)).toBe(false);
    const done = startOf('due_done', REMOVED_PAYER);
    expect(done.dueNow != null && dueNowSettled(done.dueNow, done.ledger)).toBe(true);
    expect(done.dueNow?.ids).toEqual(['bloom-balance', 'savour-deposit']);
    expect(W.nothingLeftHead).toBe('Nothing left to pay from this reminder');
  });

  it('reads the payments as they are now', () => {
    expect(ledgerFor('due_changed').paid['bloom-balance']?.by).toBe('Julien Moreau');
    expect(ledgerFor('due_changed').cancelled).toEqual(['savour-deposit']);
    expect(owed(ledgerFor('due_done')).map((p) => p.id)).not.toContain('savour-deposit');
    expect(startOf('due_refused', REMOVED_PAYER).dueNow?.refused).toEqual({
      'savour-deposit': 'cancelled',
    });
    const readOnly = startOf('due_read_only', REMOVED_PAYER);
    expect(readOnly.dueNow?.readOnly).toBe(true);
    expect(readOnly.dueNow != null && dueNowLocked(readOnly.dueNow, readOnly.link)).toBe(true);
  });

  it('names a reminder across two events, each row in its event’s currency, and no total', () => {
    const several = startOf('due_several', REMOVED_PAYER);
    const ids = several.dueNow?.ids ?? [];

    expect(ids).toEqual(['bloom-balance', 'savour-deposit', 'gala-flowers']);
    expect(eventsOf(ids)).toEqual(['Adaeze & Tunde’s wedding', 'Gala Fundación Lucía']);
    expect(say.fromReminder('Nov 1', ids.length, eventsOf(ids).length)).toBe(
      'From the reminder sent Nov 1 · 3 payments across 2 events',
    );
    expect(say.fromReminder('Nov 1', 2, 1)).toBe('From the reminder sent Nov 1 · 2 payments');
    expect(say.fromReminder('Nov 1', 1)).toBe('From the reminder sent Nov 1 · 1 payment');
    const gala = dueItemOf('gala-flowers');
    expect(money(gala.amount, 'en-US', gala.currency)).toBe('€1,200.00');
  });

  it('keeps the gala’s payment out of the wedding’s figures when it is paid', () => {
    const several = startOf('due_several', REMOVED_PAYER);
    const paid = reduce(several, { type: 'duePaid', id: 'gala-flowers', reader: 'x', words: 'y' });

    expect(paid.ledger.paid['gala-flowers']?.amount).toBe(120000);
    expect(planOf(paid.ledger).paid).toBe(planOf(several.ledger).paid);
  });

  it('says a removed payment is no longer on the schedule, and counts it as settled', () => {
    expect(dueItemOf('lens-album').gone).toBe(true);
    expect(W.noLongerOnSchedule).toBe('No longer on the schedule');
  });

  it('shows a refusal in sc-88’s words under its row, with the row as it is now', () => {
    const paid = startOf('due_refused_paid', REMOVED_PAYER);
    expect(paid.dueNow?.refused).toEqual({ 'bloom-balance': 'paid' });
    expect(paid.ledger.paid['bloom-balance']?.by).toBe('Julien Moreau');
    expect(W.alreadyPaid('Julien Moreau')).toBe(
      'Julien Moreau has already marked this paid, so nothing has changed.',
    );
    const plan = startOf('due_refused_plan', REMOVED_PAYER);
    expect(plan.dueNow?.refused).toEqual({ 'savour-deposit': 'plan' });
    expect(plan.dueNow?.readOnly).toBe(true);
    expect(canMark(plan)).toBe(false);
  });

  it('counts a row marked here as settled, with a link for each event and Undo kept', () => {
    for (const state of ['due_now', 'due_several'] as const) {
      let m = startOf(state, REMOVED_PAYER);
      for (const id of m.dueNow?.ids ?? [])
        m = reduce(m, { type: 'duePaid', id, reader: 'x', words: 'y' });

      expect(m.dueNow != null && dueNowSettled(m.dueNow, m.ledger)).toBe(true);
      expect(m.dueNow?.marked).toEqual(m.dueNow?.ids);
      expect(m.dueNow?.readOnly).toBe(false);
    }
    const several = startOf('due_several', REMOVED_PAYER);
    expect(eventsOf(several.dueNow?.ids ?? [])).toHaveLength(2);
  });

  it('loads with no rows and no subline, and a failed read comes back through Try again (sc-102309)', () => {
    const loading = startOf('due_loading', REMOVED_PAYER);
    expect(loading.dueNow?.load).toBe('loading');
    expect(canMarkDue(loading)).toBe(false);
    expect(reduce(loading, { type: 'duePaid', id: 'bloom-balance', reader: 'x', words: 'y' })).toBe(
      loading,
    );
    const failed = startOf('due_failed', REMOVED_PAYER);
    expect(failed.dueNow?.load).toBe('failed');
    const retried = reduce(failed, { type: 'dueRetry' });
    expect(retried.dueNow?.load).toBe('loading');
    const loaded = reduce(retried, { type: 'dueLoaded' });
    expect(loaded.dueNow?.load).toBeUndefined();
    expect(loaded.dueNow?.ids).toEqual(failed.dueNow?.ids);
    expect(canMarkDue(loaded)).toBe(true);
    expect(W.paymentsNotLoaded).toBe(
      'These payments did not load. Check your connection and try again.',
    );
  });

  it('offers no Paid, no Paid a different amount and no Undo without a connection, and queues nothing', () => {
    const offline = startOf('due_offline', REMOVED_PAYER);
    expect(offline.link).toBe('offline');
    expect(offline.dueNow?.marked).toEqual(['bloom-balance']);
    expect(canMarkDue(offline)).toBe(false);
    expect(
      reduce(offline, { type: 'duePaid', id: 'savour-deposit', reader: 'x', words: 'y' }),
    ).toBe(offline);
    expect(reduce(offline, { type: 'dueUndo', id: 'bloom-balance', words: 'y' })).toBe(offline);
    expect(reduce(offline, { type: 'openMark', id: 'savour-deposit', from: 'dueNow' })).toBe(
      offline,
    );
    expect(offline.dueNow != null && dueNowLocked(offline.dueNow, offline.link)).toBe(true);
    const reconnecting = startOf('due_reconnecting', REMOVED_PAYER);
    expect(
      reconnecting.dueNow != null && dueNowLocked(reconnecting.dueNow, reconnecting.link),
    ).toBe(true);
    const back = reduce(reconnecting, { type: 'reconnected' });
    expect(back.dueNow != null && dueNowLocked(back.dueNow, back.link)).toBe(false);
    expect(canMarkDue(back)).toBe(true);
    expect(back.dueNow?.marked).toEqual(['bloom-balance']);
  });

  it('settles a reminder across two events with a link for each, and answers not found alone', () => {
    const done = startOf('due_done_several', REMOVED_PAYER);
    expect(done.dueNow != null && dueNowSettled(done.dueNow, done.ledger)).toBe(true);
    expect(eventsOf(done.dueNow?.ids ?? [])).toHaveLength(2);
    expect(planOf(done.ledger).paid).toBe(planOf(ledgerFor('due_done')).paid);
    const gone = startOf('due_not_found', REMOVED_PAYER);
    expect(gone.dueNow).toMatchObject({ ids: [], notFound: true });
    expect(gone.dueNow != null && dueNowSettled(gone.dueNow, gone.ledger)).toBe(false);
    expect(DUE_NOW_STATES).toContain('due_not_found');
  });
});

describe('Who is paying (sc-30200): every share adds up', () => {
  it('hears Has a payer once, and Their share as two sentences', () => {
    expect(say.outOfNoPayer('£19,730 to £23,060', '£900', 4)).toBe(
      'Out of £19,730 to £23,060. £900 across 4 costs has no payer yet.',
    );
    expect([say.notPricedLine(1), W.rangeLine].join(' ')).toMatch(
      /^1 cost not priced yet\. The lower/,
    );
  });

  it('splits the range between the payers and no payer yet', () => {
    const totals = totalsOf();
    const payers = payersOf();

    expect(payers.has).toEqual({ settled: 1883000, ifAll: 2216000 });
    expect(payers.noPayer).toBe(90000);
    expect(payers.noPayerCosts).toBe(4);
    expect(payers.has.settled + payers.noPayer).toBe(totals.settled);
    expect(payers.has.ifAll + payers.noPayer).toBe(totals.ifAll);
  });

  it('gives each payer the boards’ share, paid and still to come', () => {
    const rows = PAYERS.map((payer) => {
      const share = shareOf(payer);
      const paid = payerPaid(START_LEDGER, payer.key);
      return [payer.key, share.settled, share.ifAll, paid, stillToCome(share, paid).settled];
    });

    expect(rows).toEqual([
      ['couple', 325000, 325000, 116000, 209000],
      ['obi', 1062000, 1228500, 315000, 747000],
      ['bakare', 432000, 598500, 0, 432000],
      ['funmi', 64000, 64000, 0, 64000],
    ]);
    expect(coverAmount('dinner', 0.5)).toEqual({ settled: 326400, ifAll: 452200 });
  });

  it('starts each payer on its own link state, and the long name on Obi’s share, never sent', () => {
    const start = startOf('payers', REMOVED_PAYER);
    const long = startOf('long_name', REMOVED_PAYER);
    const obi = PAYERS.find((payer) => payer.key === 'obi');

    expect(start.links).toEqual(Object.fromEntries(PAYERS.map((payer) => [payer.key, payer.link])));
    expect(long.view).toEqual({ page: 'payer', key: 'obi' });
    expect(long.links.obi).toBe('notSent');
    const share = obi == null ? { settled: 0, ifAll: 0 } : shareOf(obi);
    expect(
      LONG_NAME.range(money(share.settled, LONG_NAME.locale), money(share.ifAll, LONG_NAME.locale)),
    ).toBe(`${money(1062000, LONG_NAME.locale)} a ${money(1228500, LONG_NAME.locale)}`);
    expect(money(1062000, LONG_NAME.locale)).toMatch(/^10\s620,00\s£$/u);
  });

  it('sends: busy, then a link, and never sends offline', () => {
    const page = startOf('payer_never_sent', REMOVED_PAYER);
    const busy = reduce(page, { type: 'send', key: 'couple' });
    const sent = reduce(busy, { type: 'linkMade', key: 'couple' });

    expect(busy.sending).toBe('couple');
    expect(sent.links.couple).toBe('sent');
    expect(startOf('offline', REMOVED_PAYER).link).toBe('offline');
    expect(startOf('send_failed', REMOVED_PAYER).failed).toBe('couple');
    expect(startOf('payer_removed', REMOVED_PAYER).removed).toBe(REMOVED_PAYER);
  });
});

describe('the gaps of 8 Nov: refusals, ceilings and the reminder on the Budget tab', () => {
  it('refuses Mark paid in en’s words for another currency and the plan', () => {
    const currency = new Intl.DisplayNames(['en'], { type: 'currency' }).of('GBP');

    expect(startOf('refused_currency', REMOVED_PAYER).form).toMatchObject({
      phase: 'refused',
      refusal: 'currency',
    });
    expect(startOf('refused_plan', REMOVED_PAYER).form?.refusal).toBe('plan');
    expect(W.wrongCurrency).toBe(`Enter the amount in ${currency}, the currency this event uses.`);
    expect(W.planRefused).toBe(
      'Payments cannot be marked paid on this organisation’s plan, so nothing has changed.',
    );
  });

  it('keeps the category states with no whole-event ceiling, and the card says no ceiling', () => {
    const m = startOf('ceiling_categories_only', REMOVED_PAYER);
    const totals = totalsOf(m.lines);

    expect(wholeState(m.ceilings, totals)).toBeNull();
    expect(categoryState('Catering', m.lines, m.ceilings)).toBe('close');
    expect(categoryState('Flowers', m.lines, m.ceilings)).toBe('within');
    expect(cardThing(ledgerFor('nothing_due'), totals, m.ceilings)).toEqual({ kind: 'nothing' });
  });

  it('shows each category state once beside headings with none (sc-210908)', () => {
    const m = startOf('ceiling_every_state', REMOVED_PAYER);

    expect(
      categoriesIn(m.lines).map((category) => [
        category,
        categoryState(category, m.lines, m.ceilings),
      ]),
    ).toEqual([
      ['Catering', 'overIf'],
      ['Venue', null],
      ['Flowers', 'within'],
      ['Photography', 'close'],
      ['Music', 'over'],
      ['Transport', null],
    ]);
  });

  it('takes a ceiling set elsewhere as it arrives, washing what it moved with no sentence', () => {
    const totals = totalsOf();
    const set = startOf('ceiling_live_set', REMOVED_PAYER);
    const changed = reduce(startOf('ceiling_live_changed', REMOVED_PAYER), {
      type: 'ceilingChanged',
    });
    const cleared = ceilingsAfter('cleared');

    expect(set.ceilings.whole).toBeNull();
    expect(wholeState(ceilingsAfter('set'), totals)).toBe('overIf');
    expect(changed).toMatchObject({
      wash: 'ceiling',
      news: null,
      told: null,
      ceilingLive: null,
      showLive: true,
    });
    // only the Ceiling row washes: per head, Planned, Dinner and the category heads did not move
    expect([
      washes(changed, 'totals'),
      washes(changed, 'ceiling'),
      washes(changed, 'payer'),
    ]).toEqual([false, true, false]);
    expect(wholeState(changed.ceilings, totals)).toBe('close');
    expect(wholeState(cleared, totals)).toBeNull();
    expect(categoryState('Catering', LINES, cleared)).toBeNull();
  });

  it('says the reminder overdue first, marked as the last about it, and opens Due now', () => {
    const mixed = reminderSheet('mixed');
    const opened = reduce(startOf('reminder_mixed', REMOVED_PAYER), { type: 'openReminder' });

    expect(mixed.ids).toEqual(['bloom-balance', 'savour-deposit', 'landmark-balance']);
    expect(mixed.lastAbout).toEqual(['bloom-balance']);
    expect(reminderSheet('overdue').ids).toEqual(['bloom-balance']);
    expect(reminderSheet('due')).toMatchObject({
      ids: ['savour-deposit', 'landmark-balance'],
      lastAbout: [],
    });
    expect(say.reminderDue(2, 3, 'Adaeze & Tunde’s wedding')).toBe(
      '2 payments due in the next 3 days on Adaeze & Tunde’s wedding',
    );
    expect(say.reminderMixed(1, 2, 3)).toBe('1 payment overdue, 2 due in the next 3 days');
    expect(say.reminderMixed(1, 2, 1)).toBe('1 payment overdue, 2 due by tomorrow');
    expect(say.reminderDue(2, 1, 'Adaeze & Tunde’s wedding')).toBe(
      '2 payments due by tomorrow on Adaeze & Tunde’s wedding',
    );
    expect(say.reminderOverdue(1, 'Adaeze & Tunde’s wedding')).toBe(
      '1 payment overdue on Adaeze & Tunde’s wedding',
    );
    expect(say.lastAbout('Balance', 'Bloom & Co')).toBe(
      'This is the last reminder about Bloom & Co: Balance.',
    );
    expect(opened.reminder).toBeNull();
    expect(opened.dueNow).toMatchObject({ fromReminder: true, lastAbout: ['bloom-balance'] });
  });
});

describe('the reminder’s rows (sc-95, #76776, #83486)', () => {
  it('names the event on every row of the mixed reminder', () => {
    const rows = reminderRows('mixed', 'en-GB');

    expect(rows.map((row) => row.id)).toEqual([
      'bloom-balance',
      'savour-deposit',
      'landmark-balance',
    ]);
    for (const row of rows) expect(row.words).toContain(` · ${EVENT_NAME} · `);
    expect(rows[0]).toMatchObject({ late: true });
    expect(rows[0]?.words).toMatch(/^Bloom & Co · /);
  });

  it('names the event on every row of a one-event push too, since iOS cuts its title before it', () => {
    for (const kind of ['overdue', 'due'] as const) {
      const rows = reminderRows(kind, 'en-GB');

      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.words).toContain(` · ${EVENT_NAME} · `);
    }
  });
});

describe('the gaps of 8 Nov on Who is paying (sc-30200, sc-1300)', () => {
  it('re-splits Room hire from the web and washes the two shares it moved', () => {
    const live = reduce(startOf('payers_live', REMOVED_PAYER), {
      type: 'payersChanged',
      words: roomSharedWords('en-GB'),
    });
    const share = (key: 'obi' | 'bakare') =>
      shareOf(payerOf(key, live.payerList), live.lines, live.payerList);

    expect(live.washed).toEqual(['obi', 'bakare']);
    expect([washes(live, 'totals'), washes(live, 'ceiling'), washes(live, 'payer')]).toEqual([
      false,
      false,
      true,
    ]);
    expect(live.news).toBe('Mr and Mrs Obi’s share went down by £3,150.00.');
    expect(share('obi')).toEqual({ settled: 747000, ifAll: 913500 });
    expect(share('bakare')).toEqual({ settled: 747000, ifAll: 913500 });
    expect(payersOf(live.lines, live.payerList).has).toEqual(payersOf().has);
    expect(payerPaid(live.ledger, 'obi', live.vendorPayers)).toBe(157500);
  });

  it('flags a fixed split: Aunt Funmi keeps £400.00, the rest is £0.00, and the range still adds up', () => {
    const m = startOf('payer_needs_amounts', REMOVED_PAYER);
    const totals = totalsOf(m.lines);
    const payers = payersOf(m.lines, m.payerList);

    expect(m.flagged).toEqual(['cars']);
    expect(shareOf(payerOf('funmi', m.payerList), m.lines, m.payerList)).toEqual({
      settled: 40000,
      ifAll: 40000,
    });
    expect(shareOf(payerOf('obi', m.payerList), m.lines, m.payerList)).toEqual(
      shareOf(payerOf('obi')),
    );
    expect(payers.has.settled + payers.noPayer).toBe(totals.settled);
    expect(payers.has.ifAll + payers.noPayer).toBe(totals.ifAll);
  });

  it('counts a cost with no price on a share, paid past it as nothing still to come, and the rename', () => {
    const unpriced = startOf('payer_not_priced', REMOVED_PAYER);
    const past = startOf('payer_paid_past', REMOVED_PAYER);
    const obi = shareOf(payerOf('obi'));
    const paid = payerPaid(past.ledger, 'obi', past.vendorPayers);

    expect(notPricedFor(payerOf('couple', unpriced.payerList), unpriced.lines)).toBe(1);
    expect(notPricedFor(payerOf('couple'))).toBe(0);
    expect(paid).toBe(1230000);
    expect(stillToCome(obi, paid)).toEqual({ settled: 0, ifAll: 0 });
    expect(payerOf('obi', startOf('payer_renamed', REMOVED_PAYER).payerList).name).toBe(RENAMED);
  });

  it('says a passphrase on the link’s state, none once every link is revoked, and sends anew', () => {
    const asks = startOf('payer_passphrase', REMOVED_PAYER);
    const revoked = startOf('payer_all_revoked', REMOVED_PAYER);
    const sent = reduce(reduce(revoked, { type: 'send', key: 'bakare' }), {
      type: 'linkMade',
      key: 'bakare',
    });

    expect(asks.passphrase).toEqual(['obi']);
    expect(linkWords('opened', 'en-US', true)).toBe(
      'Opened 3 times. Last on Monday, Nov 2 at 21:14. Asks for a passphrase.',
    );
    expect(revoked.links.bakare).toBe('revoked');
    expect(linkWords('revoked', 'en-US')).toBeNull();
    expect(sent.links.bakare).toBe('sent');
  });

  it('opens loading, never loaded, reconnecting and neither on the payers', () => {
    expect(startOf('payers_loading', REMOVED_PAYER)).toMatchObject({
      view: { page: 'payers' },
      figures: 'loading',
    });
    expect(startOf('payers_never_loaded', REMOVED_PAYER)).toMatchObject({ figures: 'never' });
    expect(startOf('payers_reconnecting', REMOVED_PAYER).link).toBe('reconnecting');
    expect(startOf('payers_neither', REMOVED_PAYER)).toMatchObject({
      payers: 'none',
      costs: false,
    });
  });
});

/** budget-a-spec.md §9's app names, written out, with the two sc-93 added on 7 Nov (mark_paid_earlier, early_on). */
const SPEC_STATES = [
  'populated',
  'scrolled',
  'loading',
  'live_update',
  'live_upper',
  'live_upper_down',
  'not_live',
  'reconnecting',
  'never_loaded',
  'no_lines',
  'nothing_due',
  'mark_paid_open',
  'marked_paid',
  'refused_paid',
  'refused_cancelled',
  'read_only',
  'no_budget',
  'payers',
  'payer_never_sent',
  'payer_opened',
  'no_payers',
  'no_costs',
  'payer_removed',
  'offline',
  'send_failed',
  'long_name',
  'due_now',
  'due_marked',
  'due_changed',
  'due_refused',
  'due_done',
  'due_read_only',
  'due_several',
  'due_refused_paid',
  'due_refused_plan',
  'due_done_several',
  'due_not_found',
  'mark_paid_earlier',
  'early_on',
  // The gaps of 8 Nov 2026: sc-88, sc-90 and sc-95 on the Budget tab; sc-30200 and sc-1300 on Who is paying.
  'refused_currency',
  'refused_plan',
  'ceiling_categories_only',
  'ceiling_every_state',
  'ceiling_live_set',
  'ceiling_live_changed',
  'ceiling_live_cleared',
  'reminder_overdue',
  'reminder_mixed',
  'reminder_due',
  'payers_loading',
  'payers_live',
  'payers_reconnecting',
  'payers_never_loaded',
  'payers_neither',
  'payer_renamed',
  'payer_needs_amounts',
  'payer_not_priced',
  'payer_paid_past',
  'payer_passphrase',
  'payer_all_revoked',
  // sc-102309, 28 Nov: Due now loading, not loaded, and without a connection.
  'due_loading',
  'due_failed',
  'due_offline',
  'due_reconnecting',
  // sc-93 #136134, 7 Dec: figures on screen, and Soirely answers a refresh with an error.
  'not_updated',
  'due_not_updated',
  // sc-149071, 11 Dec: the two figures are one amount, so the card prints one.
  'one_figure',
  // sc-168874, 14 Dec: a payer after a server error, Send held for current figures.
  'payer_not_updated',
  // sc-206777, 24 Dec: the event's staffing erased, its Staff line counting nothing.
  'staff_erased',
  'staff_erased_range',
  'staff_erased_only',
  'payers_staff_erased',
  'payers_staff_erased_only',
  'payer_erased_fixed',
  'payer_erased_only',
  'payer_erased_zero',
  'payer_erased_none',
] as const;

describe('Who is paying once staff pay is erased (sc-206777)', () => {
  const m = startOf('payers_staff_erased', '');
  const share = (key: PayerKey) => shareOf(payerOf(key, m.payerList), m.lines, m.payerList);

  it('leaves a fixed staff amount out of the share and keeps the other costs', () => {
    expect(share('obi')).toEqual(shareOf(payerOf('obi')));
    expect(share('bakare')).toEqual(shareOf(payerOf('bakare')));
  });

  it('counts nothing for the payer who covered only staff', () => {
    expect(share('ifeoma')).toEqual({ settled: 0, ifAll: 0 });
    expect(onlyErased(coveredLines(payerOf('ifeoma', m.payerList), m.lines))).toBe(true);
  });

  it('tells a true £0 apart: the candles are priced, and still counted', () => {
    const bisi = coveredLines(payerOf('bisi', m.payerList), m.lines);

    expect(share('bisi')).toEqual({ settled: 0, ifAll: 0 });
    expect(onlyErased(bisi)).toBe(false);
    expect(staffPayErased(bisi)).toBe(true);
  });

  it('adds up without staff pay', () => {
    const { has, noPayer } = payersOf(m.lines, m.payerList);

    expect(has.settled + noPayer).toBe(totalsOf(m.lines).settled);
  });
});

describe('every state the spec names has a link on the demo home', () => {
  it('lists the app’s states, and only those', () => {
    expect(BUDGET_BOARDS.map((board) => board.state).sort()).toEqual([...SPEC_STATES].sort());
    expect(BUDGET_DEMO_STATES).toHaveLength(
      BUDGET_STATES.length + PAYERS_STATES.length + DUE_NOW_STATES.length,
    );
    for (const name of SPEC_STATES) expect(budgetStateOf(name)).toBe(name);
    expect(budgetStateOf('populated ')).toBeNull();
  });

  it('links each one into the wedding’s Budget, with the spec’s viewer and language', () => {
    for (const board of BUDGET_BOARDS) {
      const [path, query = ''] = board.href.split('?');
      const params = new URLSearchParams(query);

      expect(path).toBe('/demo/events/evt-wed-4');
      expect(params.get('area')).toBe('budget');
      expect(params.get('state')).toBe(board.state);
    }
    const query = (state: string) =>
      new URLSearchParams(BUDGET_BOARDS.find((board) => board.state === state)?.href.split('?')[1]);
    expect(query('no_budget').get('as')).toBe('kemi');
    expect(query('long_name').get('lang')).toBe('pt');
  });

  it('writes no time on a 12-hour clock and no em dash', () => {
    const words = [
      ...Object.values(W).flatMap((word) => (typeof word === 'string' ? [word] : [])),
      ...BUDGET_BOARDS.flatMap((board) => [board.title, board.what]),
    ];

    for (const word of words) {
      expect(word).not.toMatch(/\b(AM|PM)\b|—/u);
    }
  });

  it('has no quotes or payments where Staff was the only cost', () => {
    expect(planFor(startOf('staff_erased_only', ''))).toMatchObject({ committed: 0, paid: 0 });
    expect(planFor(startOf('staff_erased', '')).committed).toBe(1890000);
  });
});
