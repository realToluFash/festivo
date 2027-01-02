import {
  CEILINGS,
  COLLEAGUE,
  EVERY_STATE_CEILINGS,
  LINES,
  type Line,
  type LinkState,
  PAYERS,
  type PayerKey,
  REMINDER,
  TODAY,
} from '../budget/BudgetSample.ts';
import {
  type Ceilings,
  type Ledger,
  START_LEDGER,
  dueItemOf,
  isOwed,
  owed,
  paidBy,
  unpaid,
} from './budgetPageSums.ts';

export const READER = 'Folake Adeyemi';
export const ANSWER_MS = 1200;

export const STATES = [
  'inUse',
  'oneFigure',
  'ceilings',
  'loading',
  'noCosts',
  'nothingDue',
  'offline',
  'firstOffline',
  'notUpdated',
  'reconnecting',
  'planLost',
  'marked',
  'failed',
  'noAccess',
  'payers',
  'payer',
  'payerNotSent',
  'noPayers',
  'payersNoCosts',
  'payerOffline',
  'markOpen',
  'markSaving',
  'markFails',
  'markTaken',
  'markRefused',
  'dueAll',
  'dueMarked',
  'dueAllDone',
  'dueAllOffline',
  'dueEqual',
  'reminder',
  'reminderTwo',
  'dueReminder',
  'dueTwoEvents',
  'dueReminderMarked',
  'dueDone',
  'dueLoading',
  'dueFailed',
  'dueOffline',
  'dueNotUpdated',
  'dueNotFound',
] as const;

export type StateKey = (typeof STATES)[number];

export function stateKeyOf(state: string | undefined): StateKey {
  return STATES.find((one) => one === state) ?? 'inUse';
}

export type Link = 'live' | 'offline' | 'reconnecting' | 'notUpdated' | 'retrying';
export type Figures = 'shown' | 'loading' | 'never' | 'failed';
export type Reminder = 'one' | 'two';

export const REMINDERS: Readonly<Record<Reminder, readonly string[]>> = {
  one: REMINDER.payments,
  two: ['bloom-balance', 'gala-flowers', 'savour-deposit'],
};
export const REMINDER_SENT = REMINDER.sent;

export interface Form {
  id: string;
  from: 'budget' | 'due';
  phase: 'form' | 'saving' | 'refused';
  failed: boolean;
  attempt: number;
}

export interface Due {
  ids: readonly string[];
  reminder: Reminder | null;
  load: 'shown' | 'loading' | 'failed' | 'notFound';
  marked: readonly string[];
}

export type Page = null | 'payers' | PayerKey;

export interface Book {
  place: 'budget' | 'notifications' | 'overview';
  reads: boolean;
  card: Reminder;
  link: Link;
  figures: Figures;
  entitled: boolean;
  lines: readonly Line[];
  ceilings: Ceilings;
  hasPayers: boolean;
  page: Page;
  ledger: Ledger;
  marked: readonly string[];
  form: Form | null;
  due: Due | null;
  attempts: number;
  /** How many saves do not go through before one does. */
  fails: number;
  /** The payment a colleague marks while this form is open. */
  taken: string | null;
  links: Readonly<Record<string, LinkState>>;
  sending: PayerKey | null;
  /** A state to look at: nothing it waits for arrives. */
  held: boolean;
}

export interface Sent {
  amount: number;
  on: string;
}

export type Act =
  | { act: 'open'; id: string }
  | { act: 'different'; id: string }
  | { act: 'save' }
  | { act: 'answer'; attempt: number; sent: Sent }
  | { act: 'closeForm' }
  | { act: 'undo'; id: string }
  | { act: 'openDue' }
  | { act: 'openReminder' }
  | { act: 'paid'; id: string }
  | { act: 'undoDue'; id: string }
  | { act: 'closeDue' }
  | { act: 'retryDue' }
  | { act: 'retry' }
  | { act: 'read' }
  | { act: 'page'; page: Page }
  | { act: 'send'; payer: PayerKey }
  | { act: 'sent'; payer: PayerKey }
  | { act: 'toBudget' };

const PAID_TODAY = (ledger: Ledger, id: string, by: string): Ledger =>
  paidBy(ledger, id, by, TODAY, dueItemOf(id).amount);

const payAll = (ids: readonly string[], by: string): Ledger =>
  ids.reduce((ledger, id) => PAID_TODAY(ledger, id, by), START_LEDGER);

export const owedIds = (ledger: Ledger): string[] => owed(ledger).map(({ id }) => id);

function listOf(ledger: Ledger, change: Partial<Due> = {}): Due {
  return { ids: owedIds(ledger), reminder: null, load: 'shown', marked: [], ...change };
}

const form = (change: Partial<Form> = {}): Form => ({
  id: 'bloom-balance',
  from: 'budget',
  phase: 'form',
  failed: false,
  attempt: 0,
  ...change,
});

const ALL_OWED = owedIds(START_LEDGER);
const TWO_EQUAL = ['savour-second', 'savour-third'];

export const BEGIN: Book = {
  place: 'budget',
  reads: true,
  card: 'one',
  link: 'live',
  figures: 'shown',
  entitled: true,
  lines: LINES,
  ceilings: CEILINGS,
  hasPayers: true,
  page: null,
  ledger: START_LEDGER,
  marked: [],
  form: null,
  due: null,
  attempts: 0,
  fails: 0,
  taken: null,
  links: Object.fromEntries(PAYERS.map(({ key, link }) => [key, link])),
  sending: null,
  held: false,
};

const reminder = (card: Reminder, due: Partial<Due> | null, more: Partial<Book> = {}) =>
  ({
    place: 'notifications',
    card,
    due:
      due == null
        ? null
        : { ids: REMINDERS[card], reminder: card, load: 'shown', marked: [], ...due },
    ...more,
  }) satisfies Partial<Book>;

const START: Readonly<Record<StateKey, Partial<Book>>> = {
  inUse: {},
  oneFigure: { lines: LINES.filter((line) => line.basis !== 'perHead') },
  ceilings: { ceilings: EVERY_STATE_CEILINGS },
  loading: { figures: 'loading', held: true },
  noCosts: { lines: [], hasPayers: false },
  nothingDue: { ledger: payAll(ALL_OWED, READER) },
  offline: { link: 'offline' },
  firstOffline: { figures: 'never', link: 'offline' },
  notUpdated: { link: 'notUpdated' },
  reconnecting: { link: 'reconnecting', held: true },
  planLost: { entitled: false },
  marked: { ledger: payAll(['bloom-balance'], READER), marked: ['bloom-balance'] },
  failed: { figures: 'failed' },
  noAccess: { reads: false, place: 'overview' },
  payers: { page: 'payers' },
  payer: { page: 'obi' },
  payerNotSent: { page: 'couple' },
  noPayers: { page: 'payers', hasPayers: false },
  payersNoCosts: { page: 'payers', lines: [] },
  payerOffline: { page: 'couple', link: 'offline' },
  markOpen: { form: form() },
  markSaving: { form: form({ phase: 'saving', attempt: 1 }), attempts: 1, held: true },
  markFails: { form: form(), fails: 1 },
  markTaken: { form: form(), taken: 'bloom-balance' },
  markRefused: {
    form: form({ phase: 'refused', attempt: 1 }),
    attempts: 1,
    ledger: payAll(['bloom-balance'], COLLEAGUE),
  },
  dueAll: { due: listOf(START_LEDGER) },
  dueMarked: {
    ledger: payAll(['bloom-balance'], READER),
    due: listOf(START_LEDGER, { marked: ['bloom-balance'] }),
  },
  dueAllDone: {
    ledger: payAll(ALL_OWED, READER),
    due: listOf(START_LEDGER, { marked: ALL_OWED }),
  },
  dueAllOffline: { link: 'offline', due: listOf(START_LEDGER) },
  dueEqual: {
    ledger: payAll(TWO_EQUAL, READER),
    due: listOf(START_LEDGER, {
      ids: ['bloom-balance', 'savour-deposit', 'landmark-balance', ...TWO_EQUAL],
      marked: TWO_EQUAL,
    }),
  },
  reminder: reminder('one', null),
  reminderTwo: reminder('two', null),
  dueReminder: reminder('one', {}),
  dueTwoEvents: reminder('two', {}),
  dueReminderMarked: reminder(
    'one',
    { marked: ['bloom-balance'] },
    { ledger: payAll(['bloom-balance'], READER) },
  ),
  dueDone: reminder('one', {}, { ledger: payAll(REMINDERS.one, COLLEAGUE) }),
  dueLoading: reminder('one', { load: 'loading' }, { held: true }),
  dueFailed: reminder('one', { load: 'failed' }),
  dueOffline: reminder('one', {}, { link: 'offline' }),
  dueNotUpdated: reminder('one', {}, { link: 'notUpdated' }),
  dueNotFound: reminder('one', { load: 'notFound' }, { reads: false }),
};

export function startOf(state: StateKey): Book {
  return { ...BEGIN, ...START[state] };
}

export const isSaving = (book: Book): boolean => book.form?.phase === 'saving';
export const isCurrent = ({ link }: Book): boolean => link === 'live';

/** Marking, its Undo and sending a link need the figures as they are now, and wait for a save on its way. */
export const mayMark = (book: Book): boolean =>
  isCurrent(book) && book.entitled && book.figures === 'shown' && !isSaving(book);

export const isOwedNow = (book: Book, id: string): boolean => isOwed(book.ledger, id);

const without = (ids: readonly string[], id: string) => ids.filter((one) => one !== id);
const adding = (ids: readonly string[], id: string) => [...without(ids, id), id];

function opened(book: Book, id: string, from: Form['from']): Book {
  return mayMark(book) && isOwedNow(book, id) ? { ...book, form: form({ id, from }) } : book;
}

function answered(book: Book, attempt: number, sent: Sent): Book {
  const { form: open } = book;
  if (open?.phase !== 'saving' || open.attempt !== attempt) return book;
  const refused = { ...open, phase: 'refused' as const, failed: false };
  if (book.taken === open.id)
    return {
      ...book,
      taken: null,
      ledger: PAID_TODAY(book.ledger, open.id, COLLEAGUE),
      form: refused,
    };
  if (!isOwedNow(book, open.id)) return { ...book, form: refused };
  if (book.fails > 0)
    return { ...book, fails: book.fails - 1, form: { ...open, phase: 'form', failed: true } };
  const saved = {
    ...book,
    ledger: paidBy(book.ledger, open.id, READER, sent.on, sent.amount),
    form: null,
  };
  if (open.from === 'due' && book.due != null)
    return { ...saved, due: { ...book.due, marked: adding(book.due.marked, open.id) } };

  return { ...saved, marked: adding(book.marked, open.id) };
}

/** An answer counts only for the save that is waiting for it, so a payment is never recorded twice. */
export function next(book: Book, act: Act): Book {
  switch (act.act) {
    case 'open':
      return opened(book, act.id, 'budget');
    case 'different':
      return opened(book, act.id, 'due');
    case 'save':
      if (book.form?.phase !== 'form') return book;
      return {
        ...book,
        attempts: book.attempts + 1,
        form: { ...book.form, phase: 'saving', failed: false, attempt: book.attempts + 1 },
      };
    case 'answer':
      return answered(book, act.attempt, act.sent);
    case 'closeForm':
      return isSaving(book) ? book : { ...book, form: null };
    case 'undo':
      if (!mayMark(book) || !book.marked.includes(act.id)) return book;
      return {
        ...book,
        ledger: unpaid(book.ledger, act.id),
        marked: without(book.marked, act.id),
      };
    case 'openDue':
      return isSaving(book) || !book.entitled ? book : { ...book, due: listOf(book.ledger) };
    case 'openReminder':
      return {
        ...book,
        due: {
          ids: REMINDERS[book.card],
          reminder: book.card,
          load: book.reads ? 'shown' : 'notFound',
          marked: [],
        },
      };
    case 'paid':
      if (book.due == null || !mayMark(book) || !isOwedNow(book, act.id)) return book;
      return {
        ...book,
        ledger: PAID_TODAY(book.ledger, act.id, READER),
        due: { ...book.due, marked: adding(book.due.marked, act.id) },
      };
    case 'undoDue':
      if (book.due?.marked.includes(act.id) !== true || !mayMark(book)) return book;
      return {
        ...book,
        ledger: unpaid(book.ledger, act.id),
        marked: without(book.marked, act.id),
        due: { ...book.due, marked: without(book.due.marked, act.id) },
      };
    case 'closeDue':
      return isSaving(book) ? book : { ...book, due: null };
    case 'retryDue':
      return book.due?.load === 'failed'
        ? { ...book, due: { ...book.due, load: 'loading' } }
        : book;
    case 'retry':
      if (book.figures === 'failed') return { ...book, figures: 'loading' };
      return book.link === 'notUpdated' ? { ...book, link: 'retrying' } : book;
    case 'read':
      return {
        ...book,
        link: 'live',
        figures: 'shown',
        due: book.due?.load === 'loading' ? { ...book.due, load: 'shown' } : book.due,
      };
    case 'page':
      return isSaving(book) ? book : { ...book, page: act.page };
    case 'send':
      return isCurrent(book) && book.sending == null ? { ...book, sending: act.payer } : book;
    case 'sent':
      if (book.sending !== act.payer) return book;
      return { ...book, sending: null, links: { ...book.links, [act.payer]: 'sent' } };
    case 'toBudget':
      return { ...book, place: 'budget', page: null, due: null };
  }
}

export const waitsToRead = (book: Book): boolean =>
  !book.held &&
  (book.link === 'retrying' || book.figures === 'loading' || book.due?.load === 'loading');

/** Payments marked here stay in their place beside what is still owed, and one that is owed always shows. */
export function dueNext(book: Book, most: number): string[] {
  const owes = owedIds(book.ledger);
  const marked = book.marked.filter((id) => !owes.includes(id));
  const room = Math.max(owes.length > 0 ? 1 : 0, most - marked.length);

  return inDueOrder([...marked, ...owes.slice(0, room)]);
}

const inDueOrder = (ids: readonly string[]): string[] =>
  [...ids].sort((one, other) => dueItemOf(one).due.localeCompare(dueItemOf(other).due));

export const nextToPay = (book: Book): string | null => owedIds(book.ledger)[0] ?? null;

export const isSettled = (book: Book, due: Due): boolean =>
  due.ids.every((id) => !isOwedNow(book, id));
