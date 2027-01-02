import { describe, expect, it } from 'vitest';

import { planFor } from '../budget/BudgetModel.ts';
import {
  type Act,
  type Book,
  REMINDERS,
  STATES,
  dueNext,
  isSettled,
  mayMark,
  next,
  nextToPay,
  owedIds,
  startOf,
  stateKeyOf,
  waitsToRead,
} from './budgetPageRules.ts';

const run = (book: Book, ...acts: Act[]) => acts.reduce(next, book);
const sent = { amount: 50000, on: '2026-11-02' };
const opened = run(startOf('inUse'), { act: 'open', id: 'bloom-balance' });
const saving = run(opened, { act: 'save' });

describe('marking a payment paid', () => {
  it('records the amount and the day typed, once its save is answered', () => {
    const saved = run(saving, { act: 'answer', attempt: 1, sent });

    expect(saving.ledger).toBe(opened.ledger);
    expect(saved.ledger.paid['bloom-balance']).toMatchObject({ amount: 50000, on: '2026-11-02' });
    expect(saved.form).toBeNull();
    expect(saved.marked).toEqual(['bloom-balance']);
  });

  it('keeps one record when an answer comes twice, late or for another save', () => {
    const saved = run(saving, { act: 'answer', attempt: 1, sent });
    const again = { act: 'answer', attempt: 1, sent: { amount: 1, on: '2026-11-03' } } as const;

    expect(run(saved, again)).toBe(saved);
    expect(run(saving, { ...again, attempt: 9 })).toBe(saving);
    expect(planFor(saved).paidCount).toBe(4);
  });

  it('comes back as it was when a save fails, and the next one records a single payment', () => {
    const failing = run(startOf('markFails'), { act: 'save' }, { act: 'answer', attempt: 1, sent });
    expect(failing.form).toMatchObject({ phase: 'form', failed: true });
    expect(failing.ledger.paid['bloom-balance']).toBeUndefined();

    const retried = run(failing, { act: 'save' }, { act: 'answer', attempt: 1, sent });
    expect(retried.form?.phase).toBe('saving');
    const saved = run(retried, { act: 'answer', attempt: 2, sent });
    expect(planFor(saved).paidCount).toBe(4);
  });

  it('changes nothing when a colleague has marked it first, and gives it no Undo', () => {
    const refused = run(startOf('markTaken'), { act: 'save' }, { act: 'answer', attempt: 1, sent });

    expect(refused.form?.phase).toBe('refused');
    expect(refused.ledger.paid['bloom-balance']).toMatchObject({
      by: 'Julien Moreau',
      amount: 84000,
    });
    expect(refused.marked).toEqual([]);
    expect(nextToPay(refused)).toBe('savour-deposit');
  });

  it('holds everything else while it saves', () => {
    for (const act of [
      { act: 'closeForm' },
      { act: 'openDue' },
      { act: 'open', id: 'savour-deposit' },
      { act: 'page', page: 'payers' },
      { act: 'save' },
    ] as const)
      expect(run(saving, act)).toBe(saving);
  });

  it('takes its mark back with Undo', () => {
    const undone = run(
      saving,
      { act: 'answer', attempt: 1, sent },
      { act: 'undo', id: 'bloom-balance' },
    );

    expect(owedIds(undone.ledger)).toEqual(owedIds(opened.ledger));
    expect(undone.marked).toEqual([]);
  });
});

describe('Due now', () => {
  it('shares its payments with Budget and keeps its Undo to itself', () => {
    const paid = run(
      startOf('inUse'),
      { act: 'openDue' },
      { act: 'paid', id: 'bloom-balance' },
      { act: 'paid', id: 'bloom-balance' },
    );
    expect(paid.due?.marked).toEqual(['bloom-balance']);
    expect(paid.due?.ids).toHaveLength(5);

    const closed = run(paid, { act: 'closeDue' });
    expect(closed.marked).toEqual([]);
    expect(nextToPay(closed)).toBe('savour-deposit');
    expect(run(paid, { act: 'undoDue', id: 'bloom-balance' }).ledger.paid).toEqual(
      startOf('inUse').ledger.paid,
    );
  });

  it('marks a different amount there, back on the list', () => {
    const saved = run(
      startOf('dueReminder'),
      { act: 'different', id: 'savour-deposit' },
      { act: 'save' },
      { act: 'answer', attempt: 1, sent },
    );

    expect(saved.due?.marked).toEqual(['savour-deposit']);
    expect(saved.marked).toEqual([]);
    expect(saved.ledger.paid['savour-deposit']?.amount).toBe(50000);
  });

  it('is settled once a colleague has paid all of it, with nothing to undo', () => {
    const book = startOf('dueDone');

    expect(isSettled(book, book.due as NonNullable<Book['due']>)).toBe(true);
    expect(run(book, { act: 'undoDue', id: 'bloom-balance' })).toBe(book);
  });

  it('keeps a reminder’s payments in the order it was sent in', () => {
    expect(startOf('dueTwoEvents').due?.ids).toEqual(REMINDERS.two);
    expect(REMINDERS.two).toEqual(['bloom-balance', 'gala-flowers', 'savour-deposit']);
  });

  it('never counts the other event’s payment in this budget', () => {
    const paid = run(startOf('dueTwoEvents'), { act: 'paid', id: 'gala-flowers' });

    expect(planFor(paid)).toEqual(planFor(startOf('inUse')));
  });
});

describe('Due next', () => {
  it('shows three on a phone and two on an iPad, with what was just marked in its place', () => {
    const marked = startOf('marked');

    expect(dueNext(startOf('inUse'), 3)).toEqual([
      'bloom-balance',
      'savour-deposit',
      'landmark-balance',
    ]);
    expect(dueNext(marked, 3)).toEqual(['bloom-balance', 'savour-deposit', 'landmark-balance']);
    expect(dueNext(marked, 2)).toEqual(['bloom-balance', 'savour-deposit']);
  });

  it('always shows one still owed', () => {
    const both = { ...startOf('marked'), marked: ['bloom-balance', 'landmark-deposit'] };

    expect(dueNext(both, 2)).toContain('savour-deposit');
  });
});

it.each(['offline', 'notUpdated', 'reconnecting', 'planLost', 'loading', 'markSaving'] as const)(
  'marks nothing in %s',
  (state) => {
    const book = startOf(state);

    expect(mayMark(book)).toBe(false);
    expect(run(book, { act: 'open', id: 'savour-deposit' })).toBe(book);
  },
);

it('reads again after a refresh that failed, and marks once it has', () => {
  const retrying = run(startOf('notUpdated'), { act: 'retry' });

  expect(waitsToRead(retrying)).toBe(true);
  expect(mayMark(retrying)).toBe(false);
  expect(mayMark(run(retrying, { act: 'read' }))).toBe(true);
});

it('still opens Everything due to read while offline', () => {
  const due = run(startOf('offline'), { act: 'openDue' });

  expect(due.due?.ids).toHaveLength(5);
  expect(run(due, { act: 'paid', id: 'bloom-balance' })).toBe(due);
});

it('sends a payer’s link once, and not while offline', () => {
  const sending = run(startOf('payerNotSent'), { act: 'send', payer: 'couple' });

  expect(run(sending, { act: 'sent', payer: 'couple' }).links['couple']).toBe('sent');
  const offline = startOf('payerOffline');
  expect(run(offline, { act: 'send', payer: 'couple' })).toBe(offline);
});

it('opens every state it names, and the page in use for one it does not', () => {
  expect(STATES.map((state) => startOf(state).links['obi'])).toEqual(STATES.map(() => 'opened'));
  expect(stateKeyOf('nope')).toBe('inUse');
});
