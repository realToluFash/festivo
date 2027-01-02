import type { StateKey } from './budgetPageRules.ts';

export interface BudgetPageBoard {
  title: string;
  what: string;
  href: string;
}

const BOARDS: readonly (readonly [string, string, string])[] = [
  [
    'inUse',
    'In use',
    'The range, Due next with Mark paid on the first overdue, Against plan, Who is paying and each cost; two columns on an iPad (Budget 1 to 4, 18, 19, 33 and 34). Mark one paid here to save it, then Undo it',
  ],
  ['oneFigure', 'One figure', 'Replies do not change it (Budget 5, 20 and 35)'],
  ['ceilings', 'Each ceiling state', 'Each a shape with its word (Budget 6, 21, 36, 51 and 52)'],
  ['loading', 'Loading for the first time', 'It stays here to be looked at (Budget 7, 22 and 37)'],
  ['noCosts', 'No costs yet', 'Costs are added on a computer (Budget 8, 23 and 38)'],
  ['nothingDue', 'Nothing due', 'Every payment is paid (Budget 9, 24 and 39)'],
  [
    'offline',
    'Offline with saved figures',
    'Nothing is marked or sent, and Everything due still opens to read (Budget 10, 25 and 40; Due now 52, 57 and 62)',
  ],
  ['firstOffline', 'First use, offline', 'Nothing saved to show (Budget 11, 26 and 41)'],
  [
    'notUpdated',
    'A refresh failed',
    'Try again brings the figures up to date, and Mark paid back (Budget 12, 27 and 42)',
  ],
  ['reconnecting', 'Reconnecting', 'It stays here to be looked at (Budget 13, 28 and 43)'],
  ['planLost', 'Plan lost', 'Quotes and payments are read-only (Budget 14, 29 and 44)'],
  ['marked', 'Marked paid, with Undo', 'The next to pay has Mark paid (Budget 15, 30 and 45)'],
  ['failed', 'Did not load', 'Try again loads it (Budget 16, 31 and 46)'],
  [
    'noAccess',
    'No access to Budget',
    'It is in none of the event’s navigation (Budget 17, 32, 47)',
  ],
  [
    'payers',
    'Who is paying',
    'A phone opens each payer; an iPad has all four (Payers 1, 7 and 12)',
  ],
  ['payer', 'One payer', 'A phone: their share, the link opened 3 times, Covers (Payers 2)'],
  ['payerNotSent', 'One payer, link not sent', 'Send it here (Payers 3, 8 and 13)'],
  ['noPayers', 'No payers', 'Payers are added on a computer (Payers 4, 9 and 14)'],
  ['payersNoCosts', 'Payers and no costs', 'Names without a figure (Payers 5, 10 and 15)'],
  ['payerOffline', 'A payer, offline', 'A link waits for a connection (Payers 6, 11 and 16)'],
  [
    'markOpen',
    'Mark paid',
    'Type 0 to have it refused, choose an earlier day, and save (Mark paid 1 to 4, 10, 11, 17 and 18)',
  ],
  [
    'markSaving',
    'Mark paid, saving',
    'Nothing closes it. It stays here to be looked at (Mark paid 5, 12 and 19)',
  ],
  [
    'markFails',
    'Mark paid, a save that fails',
    'The first save fails and keeps what was typed; the second records one payment',
  ],
  [
    'markTaken',
    'Mark paid, a colleague first',
    'Save it to find that Julien Moreau already has; Close goes to Due next (Mark paid 9, 16, 23 and 26 to 28)',
  ],
  ['markRefused', 'Mark paid, refused', 'As it is once refused (Mark paid 9, 16 and 23)'],
  [
    'inUse&words=fr&region=US',
    'In French, United States region',
    '1.000 is refused and 1000.50 is saved, then Annuler takes it back; Mark paid starts below the fade (Budget 53; Mark paid 6 to 8, 13 to 15 and 20 to 22)',
  ],
  ['inUse&words=es', 'In Spanish', 'The same page'],
  ['inUse&words=pt', 'In Portuguese', 'The same page'],
  [
    'dueAll',
    'Due now, from Everything due',
    'Each is paid in one press or for another amount (Due now 1, 2, 6, 17, 18 and 33)',
  ],
  ['dueMarked', 'Due now, one marked', 'Its Undo is here alone (Due now 53, 54, 58, 59, 63, 64)'],
  ['dueAllDone', 'Due now, all marked', 'Close goes to Due next (Due now 8, 24, 39 and 51)'],
  ['dueAllOffline', 'Due now, offline', 'To read alone (Due now 12, 28 and 43)'],
  ['dueEqual', 'Two equal amounts, one vendor', 'Each Undo says which it is (Due now 65)'],
  [
    'reminder',
    'A reminder in Notifications',
    'Opens Due now, and Close comes back to it (Due now 16, 32 and 47)',
  ],
  [
    'reminderTwo',
    'A reminder across two events',
    'In the order it was sent in (Due now 4, 20, 35, 50, 55 and 60)',
  ],
  ['dueReminder', 'Due now, from a reminder', 'Overdue · last reminder (Due now 3, 19 and 34)'],
  ['dueTwoEvents', 'Due now, two events', 'Three payments (Due now 4, 20 and 35)'],
  ['dueReminderMarked', 'Due now, marked', 'With Undo (Due now 5, 21 and 36)'],
  ['dueDone', 'Due now, settled', 'A colleague paid both (Due now 7, 23 and 38)'],
  ['dueLoading', 'Due now, loading', 'It stays here to be looked at (Due now 9, 25 and 40)'],
  ['dueFailed', 'Due now, did not load', 'Try again loads it (Due now 10, 26 and 41)'],
  ['dueOffline', 'Due now, a reminder offline', 'To read alone (Due now 11, 27 and 42)'],
  ['dueNotUpdated', 'Due now, a refresh failed', 'Try again (Due now 13, 29 and 44)'],
  ['dueNotFound', 'Due now, not found', 'Go to your events (Due now 14, 30 and 45)'],
];

const stateOf = (query: string) => query.split('&')[0] as StateKey;

export const BUDGET_PAGE_BOARDS: readonly BudgetPageBoard[] = BOARDS.map(
  ([query, title, what]) => ({
    title,
    what,
    href: `/demo/budget?state=${query}`,
  }),
);

export const BOARD_STATES: readonly StateKey[] = BOARDS.map(([query]) => stateOf(query));
