import {
  AS_OF_TIME,
  CATEGORIES,
  CEILINGS,
  CEILING_CHANGE,
  CHANGED_SINCE,
  COLLEAGUE,
  CURRENCY,
  type Category,
  type Cover,
  ERASED_CEILINGS,
  ERASED_LINES,
  ERASED_ONLY_LINES,
  ERASED_ONLY_PAYERS,
  ERASED_PAYERS,
  ERASED_PAYERS_LINES,
  EVENT_NAME,
  GALA,
  GALA_PAYMENTS,
  GONE_PAYMENTS,
  GUESTS,
  HEADS_IF_ALL_COME,
  LINES,
  type Line,
  EVERY_STATE_CEILINGS,
  type LinkState,
  NOW_TIME,
  OPENED,
  PAID_BEFORE,
  PAYERS,
  PAYMENTS,
  type Payer,
  type PayerKey,
  type Payment,
  REMINDER,
  REMINDERS,
  REMINDER_CHANGED,
  REMINDER_SEVERAL,
  RENAMED,
  TODAY,
  VENDORS,
  VENDOR_PAYERS,
  type VendorKey,
  ZONE,
} from './BudgetSample.ts';
import { writtenTime } from '../clock.ts';
import { W, say } from './BudgetWords.ts';

export const BUDGET_STATES = [
  'populated',
  'early_on',
  'scrolled',
  'loading',
  'live_update',
  'live_upper',
  'live_upper_down',
  'not_live',
  'reconnecting',
  'never_loaded',
  'not_updated',
  'no_lines',
  'nothing_due',
  'one_figure',
  'mark_paid_open',
  'mark_paid_earlier',
  'marked_paid',
  'refused_paid',
  'refused_cancelled',
  'read_only',
  'no_budget',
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
  'staff_erased',
  'staff_erased_range',
  'staff_erased_only',
] as const;

export const PAYERS_STATES = [
  'payers',
  'payer_never_sent',
  'payer_opened',
  'no_payers',
  'no_costs',
  'payer_removed',
  'offline',
  'payer_not_updated',
  'send_failed',
  'long_name',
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
  'payers_staff_erased',
  'payers_staff_erased_only',
  'payer_erased_fixed',
  'payer_erased_only',
  'payer_erased_zero',
  'payer_erased_none',
] as const;

export const DUE_NOW_STATES = [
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
  'due_loading',
  'due_failed',
  'due_offline',
  'due_reconnecting',
  'due_not_updated',
] as const;

export const BUDGET_DEMO_STATES = [...BUDGET_STATES, ...PAYERS_STATES, ...DUE_NOW_STATES] as const;
export type BudgetState = (typeof BUDGET_DEMO_STATES)[number];

/** The event ended long before its staff pay goes, so its page never reads as still to come. */
export const isStaffPayErased = (state: BudgetState | null) => state?.includes('erased') === true;

export function budgetStateOf(value: string | undefined): BudgetState | null {
  return BUDGET_DEMO_STATES.find((state) => state === value) ?? null;
}

export function isIn<T extends string>(states: readonly T[], state: string | null): state is T {
  return state != null && (states as readonly string[]).includes(state);
}

export function money(pence: number, locale = 'en-US', currency: string = CURRENCY): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(pence / 100);
}

export function currencySymbol(locale = 'en-US', currency: string = CURRENCY): string {
  const parts = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')?.value ?? currency;
}

export function whole(pence: number, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: CURRENCY,
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(pence / 100);
}

/** Under the card's figure: one printed figure says replies do not change it, two say which is which (sc-149071). */
export function figureLine(low: string, high: string): string {
  return low === high ? W.fixedShare : W.rangeLine;
}

export function ceilingRowOf(limit: number, locale = 'en-US'): string {
  return say.ceilingRow(whole(limit, locale));
}

function at(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

function dated(day: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { timeZone: ZONE, ...options }).format(at(day));
}

export const days = {
  short: (day: string, locale = 'en-US') =>
    dated(day, locale, { weekday: 'short', month: 'short', day: 'numeric' }),
  long: (day: string, locale = 'en-US') =>
    dated(day, locale, { weekday: 'long', month: 'long', day: 'numeric' }),
  field: (day: string, locale = 'en-US') =>
    dated(day, locale, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
  month: (day: string, locale = 'en-US') => dated(day, locale, { month: 'short', day: 'numeric' }),
};

export function openedAt(iso: string, locale = 'en-US'): { day: string; time: string } {
  const when = new Date(iso);
  return {
    day: new Intl.DateTimeFormat(locale, {
      timeZone: ZONE,
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    }).format(when),
    time: writtenTime(when, locale, ZONE),
  };
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export const AS_OF = { time: AS_OF_TIME, minutes: minutesOf(NOW_TIME) - minutesOf(AS_OF_TIME) };

export type LineAmount =
  | { kind: 'priced'; settled: number; ifAll: number }
  | { kind: 'notPriced' }
  | { kind: 'nothingYet' };

export function amountOf(line: Line): LineAmount {
  if (line.erased) return { kind: 'nothingYet' };
  if (line.rate == null) return { kind: 'notPriced' };
  if (line.settled === 0 && line.ifAll === 0) return { kind: 'nothingYet' };
  return { kind: 'priced', settled: line.rate * line.settled, ifAll: line.rate * line.ifAll };
}

export interface Totals {
  settled: number;
  ifAll: number;
  notPriced: number;
}

export function totalsOf(lines: readonly Line[] = LINES): Totals {
  return lines.reduce<Totals>(
    (sum, line) => {
      const amount = amountOf(line);
      if (amount.kind === 'notPriced') return { ...sum, notPriced: sum.notPriced + 1 };
      if (amount.kind === 'nothingYet') return sum;
      return {
        ...sum,
        settled: sum.settled + amount.settled,
        ifAll: sum.ifAll + amount.ifAll,
      };
    },
    { settled: 0, ifAll: 0, notPriced: 0 },
  );
}

export function perHeadOf(
  totals: Totals = totalsOf(),
  heads: { settled: number; ifAll: number } = headsOf(LINES),
): { settled: number; ifAll: number } {
  return {
    settled: Math.round(totals.settled / heads.settled),
    ifAll: Math.round(totals.ifAll / heads.ifAll),
  };
}

/** The guests a Per head cost counts, said yes and if all come, as the lines carry them. */
export function headsOf(lines: readonly Line[]): { settled: number; ifAll: number } {
  const head = lines.find((line) => line.basis === 'perHead');
  return head == null
    ? { settled: GUESTS.coming, ifAll: HEADS_IF_ALL_COME }
    : { settled: head.settled, ifAll: head.ifAll };
}

export function categoriesIn(lines: readonly Line[] = LINES): Category[] {
  return CATEGORIES.filter((category) => lines.some((line) => line.category === category));
}

export const staffPayErased = (lines: readonly Line[]) => lines.some((line) => line.erased);

/** Nothing is left to count once the only cost is erased staff pay. */
export const onlyErased = (lines: readonly Line[]) =>
  lines.length > 0 && lines.every((line) => line.erased);

export const coveredLines = (payer: Payer, lines: readonly Line[]) =>
  lines.filter((line) => payer.covers.some((cover) => cover.line === line.key));

export type CeilingState = 'within' | 'close' | 'overIf' | 'over';

export function ceilingState(limit: number, settled: number, ifAll: number): CeilingState {
  if (settled > limit) return 'over';
  if (ifAll > limit) return 'overIf';
  if (ifAll * 10 >= limit * 9) return 'close';
  return 'within';
}

export function categoryTotals(category: Category, lines: readonly Line[] = LINES): Totals {
  return totalsOf(lines.filter((line) => line.category === category));
}

export interface Ceilings {
  whole: number | null;
  categories: Partial<Record<Category, number>>;
}

/** A ceiling is not compared once the staff pay it covered is erased: what is left could read as under it (sc-206777). */
export function comparedCeilings(ceilings: Ceilings, lines: readonly Line[]): Ceilings {
  return staffPayErased(lines) ? { ...ceilings, whole: null } : ceilings;
}

export function wholeState(ceilings: Ceilings, totals: Totals): CeilingState | null {
  return ceilings.whole == null ? null : ceilingState(ceilings.whole, totals.settled, totals.ifAll);
}

export function categoryState(
  category: Category,
  lines: readonly Line[] = LINES,
  ceilings: Ceilings = CEILINGS,
): CeilingState | null {
  const limit = ceilings.categories[category];
  if (limit == null || staffPayErased(lines.filter((line) => line.category === category)))
    return null;
  const totals = categoryTotals(category, lines);
  return ceilingState(limit, totals.settled, totals.ifAll);
}

export interface Paid {
  amount: number;
  on: string;
  by: string;
}

export interface Ledger {
  paid: Readonly<Record<string, Paid>>;
  cancelled: readonly string[];
  /** Early on, quoted but not yet on any schedule: owed by nobody yet. */
  unscheduled: readonly string[];
}

export const START_LEDGER: Ledger = {
  paid: Object.fromEntries(
    Object.entries(PAID_BEFORE).map(([id, { on, by }]) => [id, { amount: amountDue(id), on, by }]),
  ),
  cancelled: [],
  unscheduled: [],
};

function amountDue(id: string): number {
  return paymentOf(id).amount;
}

export function paymentOf(id: string): Payment {
  const found = PAYMENTS.find((payment) => payment.id === id);
  if (found == null) throw new Error(`No payment ${id} in the sample.`);
  return found;
}

/** A row Due now can name: a wedding payment, the gala's, or one since removed from the schedule (sc-1331). */
export interface DueItem {
  id: string;
  vendor: string;
  what: string;
  amount: number;
  due: string;
  event: string;
  currency: string;
  gone: boolean;
}

export function dueItemOf(id: string): DueItem {
  const gala = GALA_PAYMENTS.find((one) => one.id === id);
  if (gala != null) return { ...gala, event: GALA.name, currency: GALA.currency, gone: false };
  const gone = GONE_PAYMENTS.find((one) => one.id === id);
  if (gone != null) return { ...gone, event: EVENT_NAME, currency: CURRENCY, gone: true };
  const payment = paymentOf(id);
  return {
    id,
    vendor: VENDORS[payment.vendor].name,
    what: payment.what,
    amount: payment.amount,
    due: payment.due,
    event: EVENT_NAME,
    currency: CURRENCY,
    gone: false,
  };
}

/** The events a sheet's rows are on, in the order the reminder first names them. */
export function eventsOf(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => dueItemOf(id).event))];
}

export function isOwed(ledger: Ledger, id: string): boolean {
  return (
    ledger.paid[id] == null && !ledger.cancelled.includes(id) && !ledger.unscheduled.includes(id)
  );
}

export function owed(ledger: Ledger): Payment[] {
  return PAYMENTS.filter((payment) => isOwed(ledger, payment.id));
}

export function isOverdue(payment: Payment): boolean {
  return payment.due < TODAY;
}

/** The card's one step: the first payment overdue, else the soonest due (budget-a-spec.md §5). */
export function nextPayment(ledger: Ledger): Payment | null {
  const due = owed(ledger);
  return due.find(isOverdue) ?? due[0] ?? null;
}

export type CardThing =
  | { kind: 'payment'; payment: Payment }
  | { kind: 'notPriced'; count: number }
  | { kind: 'ceiling'; state: CeilingState }
  | { kind: 'nothing' };

/** The card's one thing (sc-93's pick): a payment due; early on, with nothing scheduled, what is not priced; else the ceiling. */
export function cardThing(
  ledger: Ledger,
  totals: Totals,
  ceilings: Ceilings = CEILINGS,
): CardThing {
  const next = nextPayment(ledger);
  if (next != null) return { kind: 'payment', payment: next };
  const early = PAYMENTS.every((payment) => ledger.unscheduled.includes(payment.id));
  if (early && totals.notPriced > 0) return { kind: 'notPriced', count: totals.notPriced };
  const state = wholeState(ceilings, totals);
  return state == null ? { kind: 'nothing' } : { kind: 'ceiling', state };
}

export function nextDay(day: string): string {
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export interface Plan {
  planned: number;
  committed: number;
  paid: number;
  paidCount: number;
  stillToPay: number;
  scheduledCount: number;
  notScheduled: number;
}

/** sc-87's difference, each quote less what is scheduled against it; a schedule over its quote counts as 0. */
export function notScheduledOf(ledger: Ledger): number {
  const onSchedule = PAYMENTS.filter(
    (payment) => !ledger.cancelled.includes(payment.id) && !ledger.unscheduled.includes(payment.id),
  );
  return (Object.keys(VENDORS) as VendorKey[]).reduce((sum, vendor) => {
    const scheduled = onSchedule
      .filter((payment) => payment.vendor === vendor)
      .reduce((total, payment) => total + payment.amount, 0);
    return sum + Math.max(0, VENDORS[vendor].quote - scheduled);
  }, 0);
}

export function planOf(ledger: Ledger, totals: Totals = totalsOf()): Plan {
  const paid = PAYMENTS.flatMap((payment) => ledger.paid[payment.id] ?? []);
  const due = owed(ledger);
  return {
    planned: totals.settled,
    committed: Object.values(VENDORS).reduce((sum, vendor) => sum + vendor.quote, 0),
    paid: paid.reduce((sum, one) => sum + one.amount, 0),
    paidCount: paid.length,
    stillToPay: due.reduce((sum, one) => sum + one.amount, 0),
    scheduledCount: due.length,
    notScheduled: notScheduledOf(ledger),
  };
}

const NO_QUOTES: Omit<Plan, 'planned'> = {
  committed: 0,
  paid: 0,
  paidCount: 0,
  stillToPay: 0,
  scheduledCount: 0,
  notScheduled: 0,
};

export function planFor(m: Pick<BudgetModel, 'ledger' | 'lines'>): Plan {
  const plan = planOf(m.ledger, totalsOf(m.lines));
  return onlyErased(m.lines) ? { ...plan, ...NO_QUOTES } : plan;
}

export function ledgerFor(state: BudgetState | null): Ledger {
  if (state === 'early_on')
    return { paid: {}, cancelled: [], unscheduled: PAYMENTS.map((payment) => payment.id) };
  if (state === 'nothing_due' || isStaffPayErased(state))
    return {
      ...START_LEDGER,
      paid: Object.fromEntries(
        PAYMENTS.map((payment) => [
          payment.id,
          START_LEDGER.paid[payment.id] ?? { amount: payment.amount, on: TODAY, by: COLLEAGUE },
        ]),
      ),
    };
  if (state === 'refused_paid')
    return paidBy(START_LEDGER, 'bloom-balance', COLLEAGUE, TODAY, amountDue('bloom-balance'));
  if (state === 'refused_cancelled') return { ...START_LEDGER, cancelled: ['bloom-balance'] };
  if (state === 'due_changed')
    return {
      ...paidBy(
        START_LEDGER,
        'bloom-balance',
        COLLEAGUE,
        CHANGED_SINCE.paidOn,
        amountDue('bloom-balance'),
      ),
      cancelled: ['savour-deposit'],
    };
  if (state === 'due_refused') return { ...START_LEDGER, cancelled: ['savour-deposit'] };
  if (state === 'due_refused_paid')
    return paidBy(START_LEDGER, 'bloom-balance', COLLEAGUE, TODAY, amountDue('bloom-balance'));
  if (state === 'due_done' || state === 'due_done_several')
    return (state === 'due_done' ? REMINDER : REMINDER_SEVERAL).payments.reduce(
      (ledger, id) => paidBy(ledger, id, COLLEAGUE, TODAY, dueItemOf(id).amount),
      START_LEDGER,
    );
  return START_LEDGER;
}

export function paidBy(ledger: Ledger, id: string, by: string, on: string, amount: number): Ledger {
  return { ...ledger, paid: { ...ledger.paid, [id]: { amount, on, by } } };
}

export function unpaid(ledger: Ledger, id: string): Ledger {
  const rest = { ...ledger.paid };
  delete rest[id];
  return { ...ledger, paid: rest };
}

export type AmountCheck = { ok: true; pence: number } | { ok: false };

/** Above 0, at GBP's two decimal places, typed in en's number format; no upper limit. */
export function checkAmount(typed: string): AmountCheck {
  const plain = typed.trim().replace(/,/gu, '');
  if (!/^\d+(\.\d{1,2})?$/u.test(plain)) return { ok: false };
  const [units = '0', pence = ''] = plain.split('.');
  const value = Number(units) * 100 + Number(pence.padEnd(2, '0'));
  return value > 0 ? { ok: true, pence: value } : { ok: false };
}

export const REFERENCE_MAXIMUM = 100;

export function dateTooLate(day: string): boolean {
  return day > TODAY;
}

export const EARLIER_DAY = '2026-11-02';

export function referenceTooLong(typed: string): boolean {
  return typed.trim().length > REFERENCE_MAXIMUM;
}

export function typedAmount(pence: number): string {
  return (pence / 100).toFixed(2);
}

export interface Share {
  settled: number;
  ifAll: number;
}

function lineOf(key: string, lines: readonly Line[]): Line {
  const found = lines.find((line) => line.key === key);
  if (found == null) throw new Error(`No line ${key} in the sample.`);
  return found;
}

export function coverAmount(lineKey: string, share: number, lines: readonly Line[] = LINES): Share {
  const amount = amountOf(lineOf(lineKey, lines));
  if (amount.kind !== 'priced') return { settled: 0, ifAll: 0 };
  return { settled: amount.settled * share, ifAll: amount.ifAll * share };
}

/** A payer's part of one cost: a fraction, a fixed amount kept as agreed, or what is left after the fixed ones, never below 0. */
export function coverPart(
  cover: Cover,
  lines: readonly Line[] = LINES,
  payers: readonly Payer[] = PAYERS,
): Share {
  if (lines.some((line) => line.key === cover.line && line.erased)) return { settled: 0, ifAll: 0 };
  if (cover.fixed != null) return { settled: cover.fixed, ifAll: cover.fixed };
  if (cover.rest !== true) return coverAmount(cover.line, cover.share, lines);
  const amount = amountOf(lineOf(cover.line, lines));
  if (amount.kind !== 'priced') return { settled: 0, ifAll: 0 };
  const fixed = payers
    .flatMap((payer) => payer.covers)
    .reduce((sum, one) => (one.line === cover.line ? sum + (one.fixed ?? 0) : sum), 0);
  return {
    settled: Math.max(0, amount.settled - fixed),
    ifAll: Math.max(0, amount.ifAll - fixed),
  };
}

export function shareOf(
  payer: Payer,
  lines: readonly Line[] = LINES,
  payers: readonly Payer[] = PAYERS,
): Share {
  return payer.covers.reduce<Share>(
    (sum, cover) => {
      const part = coverPart(cover, lines, payers);
      return { settled: sum.settled + part.settled, ifAll: sum.ifAll + part.ifAll };
    },
    { settled: 0, ifAll: 0 },
  );
}

export function notPricedFor(payer: Payer, lines: readonly Line[] = LINES): number {
  return payer.covers.filter((cover) => amountOf(lineOf(cover.line, lines)).kind === 'notPriced')
    .length;
}

export type VendorPayers = Record<VendorKey, Partial<Record<PayerKey, number>>>;

export function payerPaid(
  ledger: Ledger,
  key: PayerKey,
  vendorPayers: VendorPayers = VENDOR_PAYERS,
): number {
  return PAYMENTS.reduce((sum, payment) => {
    const done = ledger.paid[payment.id];
    const part = vendorPayers[payment.vendor][key] ?? 0;
    return done == null ? sum : sum + Math.round(done.amount * part);
  }, 0);
}

export function stillToCome(share: Share, paid: number): Share {
  return { settled: Math.max(0, share.settled - paid), ifAll: Math.max(0, share.ifAll - paid) };
}

export interface Payers {
  has: Share;
  noPayer: number;
  noPayerCosts: number;
}

/** Has a payer counts each cost with a payer at its own amount, so with No payer yet it is the range exactly, a flagged split included. */
export function payersOf(
  lines: readonly Line[] = LINES,
  payers: readonly Payer[] = PAYERS,
): Payers {
  const covered = new Set(payers.flatMap((payer) => payer.covers.map((cover) => cover.line)));
  const left = lines.filter((line) => !covered.has(line.key));
  const totals = totalsOf(lines.filter((line) => covered.has(line.key)));
  return {
    has: { settled: totals.settled, ifAll: totals.ifAll },
    noPayer: totalsOf(left).settled,
    noPayerCosts: left.length,
  };
}

/** sc-93's live change (pm and ux, 7 Nov): a colleague's new rate for Dinner arriving from the web. */
export const LIVE_CHANGE = { line: 'dinner', from: 6800, to: 7000 };
export const LIVE_WASHED = ['perHead', 'dinner', 'planned', 'ceiling'] as const;

/** sc-160227: every guest has replied, then an invited guest with no reply is added, then recorded Not coming. */
export function withHeads(lines: readonly Line[], ifAll: number): Line[] {
  return lines.map((line) => (line.basis === 'perHead' ? { ...line, ifAll } : line));
}

export const ALL_REPLIED = withHeads(LINES, GUESTS.coming);
export const ONE_INVITED = withHeads(LINES, GUESTS.coming + 1);

/** The settled total stayed, so the line says how the printed upper figure moved, or that the total is the same. */
export function upperWords(opening: string, before: number, after: number, locale: string): string {
  const moved = Math.round(after / 100) - Math.round(before / 100);
  if (moved === 0) return say.totalSame(opening);
  return say.upperMoved(opening, whole(Math.abs(moved) * 100, locale), moved > 0);
}

/** What arrives in sc-160227's two states: the guest counts change and only the upper figure moves. */
export function upperLiveOf(
  state: BudgetState | null,
  locale: string,
): { lines: readonly Line[]; words: string } | null {
  const arrive = (from: readonly Line[], to: readonly Line[]) => ({
    lines: to,
    words: upperWords(W.guestCountsChanged, totalsOf(from).ifAll, totalsOf(to).ifAll, locale),
  });
  if (state === 'live_upper') return arrive(ALL_REPLIED, ONE_INVITED);
  if (state === 'live_upper_down') return arrive(ONE_INVITED, ALL_REPLIED);
  return null;
}

export function withRate(lines: readonly Line[], key: string, rate: number): Line[] {
  return lines.map((line) => (line.key === key ? { ...line, rate } : line));
}

export function payerOf(key: PayerKey, payers: readonly Payer[] = PAYERS): Payer {
  const found = payers.find((payer) => payer.key === key);
  if (found == null) throw new Error(`No payer ${key} in the sample.`);
  return found;
}

/** The link's state in words; none once every link the payer had is revoked or ended (sc-1300). */
export function linkWords(link: LinkState, locale: string, passphrase = false): string | null {
  if (link === 'revoked') return null;
  if (link === 'notSent') return say.notSent;
  const ask = passphrase ? ` ${W.asksPassphrase}` : '';
  if (link === 'sent') return `${say.sent}${ask}`;
  const at = openedAt(OPENED.last, locale);
  return `${say.opened(OPENED.times, at.day, at.time)}${ask}`;
}

export type View = { page: 'home' } | { page: 'payers' } | { page: 'payer'; key: PayerKey };
export type Refusal = 'paid' | 'cancelled' | 'currency' | 'plan';
export type CeilingLive = 'set' | 'changed' | 'cleared';
export type Washing = 'rate' | 'heads' | 'ceiling' | 'payers';
export type ReminderKind = keyof typeof REMINDERS;

export interface MarkForm {
  id: string;
  from: 'card' | 'dueNow';
  phase: 'open' | 'sending' | 'refused';
  refusal: Refusal | null;
  amount: number | null;
  on: string;
}

export interface DueNowSheet {
  /** The reminder's payments, or everything still owed when Everything due opens it. */
  ids: readonly string[];
  fromReminder: boolean;
  sent: string;
  lastAbout: readonly string[];
  marked: readonly string[];
  /** Each refused tap and sc-88's case for it, shown under its row. */
  refused: Readonly<Partial<Record<string, Refusal>>>;
  readOnly: boolean;
  /** Not the reader's to see, or not there: the same answer either way. */
  notFound?: boolean;
  /** Still reading the payments, or the read failed: no rows, no subline. */
  load?: 'loading' | 'failed' | undefined;
}

export interface BudgetModel {
  figures: 'loading' | 'shown' | 'never';
  link: 'live' | 'offline' | 'reconnecting' | 'failed' | 'retrying';
  wash: Washing | null;
  showLive: boolean;
  lines: readonly Line[];
  liveLine: boolean;
  /** The live line's words when they are not the rate change's (sc-160227). */
  liveSays: string | null;
  costs: boolean;
  vendors: 'on' | 'readOnly';
  ledger: Ledger;
  marked: readonly string[];
  form: MarkForm | null;
  dueNow: DueNowSheet | null;
  view: View;
  payers: 'shown' | 'none' | 'noCosts';
  removed: string | null;
  links: Record<PayerKey, LinkState>;
  sending: PayerKey | null;
  failed: PayerKey | null;
  longName: boolean;
  scrolled: boolean;
  told: { words: string; at: number } | null;
  ceilings: Ceilings;
  ceilingLive: CeilingLive | null;
  payerList: readonly Payer[];
  vendorPayers: VendorPayers;
  /** Costs whose fixed split no longer adds up on the web (sc-91's Needs new amounts). */
  flagged: readonly string[];
  passphrase: readonly PayerKey[];
  news: string | null;
  washed: readonly PayerKey[];
  reminder: ReminderKind | null;
}

const linksOf = (payers: readonly Payer[]) =>
  Object.fromEntries(payers.map((payer) => [payer.key, payer.link])) as Record<PayerKey, LinkState>;

const LINKS = linksOf(PAYERS);

/** sc-91's flag, as the web board draws it: Cars falls to £350.00 under Aunt Funmi's £400.00 fixed, Mr and Mrs Obi covering the rest. */
export const FLAG = { line: 'cars', now: 35000, fixed: 40000 } as const;

export function flaggedPayers(): Payer[] {
  return PAYERS.map((one) => {
    if (one.key === 'funmi')
      return { ...one, covers: [{ line: FLAG.line, share: 1, fixed: FLAG.fixed }] };
    if (one.key === 'obi')
      return { ...one, covers: [...one.covers, { line: FLAG.line, share: 1, rest: true }] };
    return one;
  });
}

/** Mr and Mrs Obi paid past their share: both venue payments, and Savour Kitchen's second instalment paid at £7,500.00. */
export const PAID_PAST: readonly (readonly [string, number])[] = [
  ['landmark-balance', 315000],
  ['savour-deposit', 450000],
  ['savour-second', 750000],
];

export function roomShared(): { payers: Payer[]; vendorPayers: VendorPayers } {
  return {
    payers: PAYERS.map((one) => {
      if (one.key === 'obi')
        return {
          ...one,
          covers: one.covers.map((cover) =>
            cover.line === 'room' ? { ...cover, share: 0.5 } : cover,
          ),
        };
      if (one.key === 'bakare')
        return { ...one, covers: [{ line: 'room', share: 0.5 }, ...one.covers] };
      return one;
    }),
    vendorPayers: { ...VENDOR_PAYERS, landmark: { obi: 0.5, bakare: 0.5 } },
  };
}

/** sc-91's live line: the payers' read names no colleague, so it says whose share moved and by how much. */
export function roomSharedWords(locale: string): string {
  const after = roomShared().payers;
  const was = shareOf(payerOf('obi', PAYERS), LINES, PAYERS).settled;
  const now = shareOf(payerOf('obi', after), LINES, after).settled;
  const obi = payerOf('obi', PAYERS).name;
  return say.shareMoved(obi, money(Math.abs(now - was), locale), now > was);
}

/** Only what an arriving change moved washes Tint (sc-85, sc-93); a rate also moves the ceiling's sentence. */
export function washes(m: BudgetModel, part: 'totals' | 'perHead' | 'ceiling' | 'payer'): boolean {
  if (part === 'totals') return m.wash === 'rate';
  if (part === 'perHead') return m.wash === 'rate' || m.wash === 'heads';
  if (part === 'ceiling') return m.wash === 'ceiling' || m.wash === 'rate';
  return m.wash === 'payers';
}

export function ceilingsAfter(live: CeilingLive): Ceilings {
  if (live === 'set') return { ...CEILINGS, whole: CEILING_CHANGE.set };
  if (live === 'changed') return { ...CEILINGS, whole: CEILING_CHANGE.changed };
  return { whole: null, categories: {} };
}

/** A reminder's Due now: its payments, overdue first, each overdue one marked as the last about it (sc-95). */
export function reminderSheet(kind: ReminderKind): DueNowSheet {
  const ids = [...REMINDERS[kind].payments].sort(
    (a, b) => Number(isOverdue(paymentOf(b))) - Number(isOverdue(paymentOf(a))),
  );
  return {
    ids,
    fromReminder: true,
    sent: REMINDERS[kind].sent,
    lastAbout: ids.filter((id) => isOverdue(paymentOf(id))),
    marked: [],
    refused: {},
    readOnly: false,
  };
}

export interface ReminderRow {
  id: string;
  late: boolean;
  words: string;
}

/** A push's rows always name their event, one event or several, since iOS cuts the title before it (sc-95, #83486). */
export function reminderRows(kind: ReminderKind, locale: string): ReminderRow[] {
  const sheet = reminderSheet(kind);
  return sheet.ids.map((id) => {
    const payment = paymentOf(id);
    const date = days.short(payment.due, locale);
    const late = sheet.lastAbout.includes(id);
    const amount = money(payment.amount, locale);
    const when = late ? say.wasDue(date) : say.dueWhen(date);
    const vendor = VENDORS[payment.vendor].name;
    return {
      id,
      late,
      words: say.reminderRowOn(vendor, EVENT_NAME, amount, when),
    };
  });
}

export function startOf(state: BudgetState | null, removed: string): BudgetModel {
  const base: BudgetModel = {
    figures: 'shown',
    link: 'live',
    wash: null,
    showLive: false,
    lines: LINES,
    liveLine: false,
    liveSays: null,
    costs: true,
    vendors: 'on',
    ledger: ledgerFor(state),
    marked: [],
    form: null,
    dueNow: null,
    view: { page: 'home' },
    payers: 'shown',
    removed: null,
    links: LINKS,
    sending: null,
    failed: null,
    longName: false,
    scrolled: false,
    told: null,
    ceilings: CEILINGS,
    ceilingLive: null,
    payerList: PAYERS,
    vendorPayers: VENDOR_PAYERS,
    flagged: [],
    passphrase: [],
    news: null,
    washed: [],
    reminder: null,
  };
  const bloom = 'bloom-balance';
  const refused = (refusal: Refusal): BudgetModel => ({
    ...base,
    form: { id: bloom, from: 'card', phase: 'refused', refusal, amount: null, on: TODAY },
  });
  const sheet = (ids: readonly string[], more: Partial<DueNowSheet> = {}): DueNowSheet => ({
    ids,
    fromReminder: true,
    sent: REMINDER.sent,
    lastAbout: [],
    marked: [],
    refused: {},
    readOnly: false,
    ...more,
  });
  const payer = (key: PayerKey): BudgetModel['view'] => ({ page: 'payer', key });
  const erasedPayers = {
    lines: ERASED_PAYERS_LINES,
    payerList: ERASED_PAYERS,
    links: linksOf(ERASED_PAYERS),
  };
  const erasedOnly = {
    lines: ERASED_ONLY_LINES,
    payerList: ERASED_ONLY_PAYERS,
    links: linksOf(ERASED_ONLY_PAYERS),
  };

  switch (state) {
    case 'scrolled':
      return { ...base, scrolled: true };
    case 'staff_erased':
      return {
        ...base,
        ...erasedPayers,
        lines: withHeads(ERASED_LINES, GUESTS.coming),
        ceilings: ERASED_CEILINGS,
      };
    case 'staff_erased_range':
      return { ...base, ...erasedPayers, lines: ERASED_LINES, ceilings: ERASED_CEILINGS };
    case 'staff_erased_only':
      return {
        ...base,
        ...erasedOnly,
        ceilings: { ...ERASED_CEILINGS, categories: { Staffing: 160000 } },
      };
    case 'payers_staff_erased':
      return { ...base, ...erasedPayers, view: { page: 'payers' } };
    case 'payers_staff_erased_only':
      return { ...base, ...erasedOnly, view: { page: 'payers' } };
    case 'payer_erased_fixed':
      return { ...base, ...erasedPayers, view: payer('obi') };
    case 'payer_erased_only':
      return { ...base, ...erasedPayers, view: payer('ifeoma') };
    case 'payer_erased_zero':
      return { ...base, ...erasedPayers, view: payer('bisi') };
    case 'payer_erased_none':
      return { ...base, ...erasedPayers, view: payer('bakare') };
    case 'one_figure':
      return { ...base, lines: LINES.filter((line) => line.basis !== 'perHead') };
    case 'loading':
      return { ...base, figures: 'loading' };
    case 'live_update':
      return { ...base, showLive: true };
    case 'live_upper':
      return { ...base, lines: ALL_REPLIED, showLive: true };
    case 'live_upper_down':
      return { ...base, lines: ONE_INVITED, showLive: true };
    case 'not_live':
      return { ...base, link: 'offline' };
    case 'reconnecting':
      return { ...base, link: 'reconnecting' };
    case 'never_loaded':
      return { ...base, figures: 'never', link: 'offline' };
    case 'not_updated':
      return { ...base, link: 'failed' };
    case 'no_lines':
      return { ...base, costs: false, payers: 'none' };
    case 'mark_paid_open':
      return {
        ...base,
        form: { id: bloom, from: 'card', phase: 'open', refusal: null, amount: null, on: TODAY },
      };
    case 'mark_paid_earlier':
      return {
        ...base,
        form: {
          id: bloom,
          from: 'card',
          phase: 'open',
          refusal: null,
          amount: null,
          on: EARLIER_DAY,
        },
      };
    case 'marked_paid':
      return {
        ...base,
        ledger: paidBy(base.ledger, bloom, 'Folake Adeyemi', TODAY, amountDue(bloom)),
        marked: [bloom],
      };
    case 'refused_paid':
      return {
        ...base,
        form: {
          id: bloom,
          from: 'card',
          phase: 'refused',
          refusal: 'paid',
          amount: null,
          on: TODAY,
        },
      };
    case 'refused_cancelled':
      return {
        ...base,
        form: {
          id: bloom,
          from: 'card',
          phase: 'refused',
          refusal: 'cancelled',
          amount: null,
          on: TODAY,
        },
      };
    case 'read_only':
      return { ...base, vendors: 'readOnly' };
    case 'payers':
      return { ...base, view: { page: 'payers' } };
    case 'payer_never_sent':
      return { ...base, view: { page: 'payer', key: 'couple' } };
    case 'long_name':
      return {
        ...base,
        view: { page: 'payer', key: 'obi' },
        longName: true,
        links: { ...LINKS, obi: 'notSent' },
      };
    case 'payer_opened':
      return { ...base, view: { page: 'payer', key: 'obi' } };
    case 'no_payers':
      return { ...base, view: { page: 'payers' }, payers: 'none' };
    case 'no_costs':
      return { ...base, view: { page: 'payers' }, payers: 'noCosts', costs: false };
    case 'payer_removed':
      return { ...base, view: { page: 'payers' }, removed };
    case 'offline':
      return { ...base, view: { page: 'payer', key: 'couple' }, link: 'offline' };
    case 'payer_not_updated':
      return { ...base, view: { page: 'payer', key: 'couple' }, link: 'failed' };
    case 'send_failed':
      return { ...base, view: { page: 'payer', key: 'couple' }, failed: 'couple' };
    case 'due_now':
    case 'due_done':
      return {
        ...base,
        dueNow: sheet(REMINDER.payments),
      };
    case 'due_changed':
      return { ...base, dueNow: sheet(REMINDER_CHANGED.payments) };
    case 'due_several':
    case 'due_done_several':
      return { ...base, dueNow: sheet(REMINDER_SEVERAL.payments) };
    case 'due_refused_paid':
      return { ...base, dueNow: sheet(REMINDER.payments, { refused: { [bloom]: 'paid' } }) };
    case 'due_refused_plan':
      return {
        ...base,
        vendors: 'readOnly',
        dueNow: sheet(REMINDER.payments, { refused: { 'savour-deposit': 'plan' }, readOnly: true }),
      };
    case 'due_not_found':
      return { ...base, dueNow: sheet([], { notFound: true }) };
    case 'due_loading':
      return { ...base, dueNow: sheet(REMINDER.payments, { load: 'loading' }) };
    case 'due_failed':
      return { ...base, dueNow: sheet(REMINDER.payments, { load: 'failed' }) };
    case 'due_offline':
    case 'due_reconnecting':
    case 'due_not_updated':
      return {
        ...base,
        link:
          state === 'due_offline'
            ? 'offline'
            : state === 'due_reconnecting'
              ? 'reconnecting'
              : 'failed',
        ledger: paidBy(base.ledger, bloom, 'Folake Adeyemi', TODAY, amountDue(bloom)),
        dueNow: sheet(REMINDER.payments, { marked: [bloom] }),
      };
    case 'due_marked':
      return {
        ...base,
        ledger: paidBy(base.ledger, bloom, 'Folake Adeyemi', TODAY, amountDue(bloom)),
        dueNow: sheet(REMINDER.payments, { marked: [bloom] }),
      };
    case 'due_refused':
      return {
        ...base,
        dueNow: sheet(REMINDER.payments, { refused: { 'savour-deposit': 'cancelled' } }),
      };
    case 'due_read_only':
      return {
        ...base,
        vendors: 'readOnly',
        dueNow: sheet(REMINDER.payments, { readOnly: true }),
      };
    case 'refused_currency':
      return refused('currency');
    case 'refused_plan':
      return refused('plan');
    case 'ceiling_categories_only':
      return { ...base, ceilings: { ...CEILINGS, whole: null } };
    case 'ceiling_every_state':
      return { ...base, ceilings: EVERY_STATE_CEILINGS };
    case 'ceiling_live_set':
      return { ...base, ceilings: { ...CEILINGS, whole: null }, ceilingLive: 'set' };
    case 'ceiling_live_changed':
      return { ...base, ceilingLive: 'changed' };
    case 'ceiling_live_cleared':
      return { ...base, ceilingLive: 'cleared' };
    case 'reminder_overdue':
      return { ...base, reminder: 'overdue' };
    case 'reminder_mixed':
      return { ...base, reminder: 'mixed' };
    case 'reminder_due':
      return { ...base, reminder: 'due' };
    case 'payers_loading':
      return { ...base, view: { page: 'payers' }, figures: 'loading' };
    case 'payers_live':
      return { ...base, view: { page: 'payers' }, showLive: true };
    case 'payers_reconnecting':
      return { ...base, view: { page: 'payers' }, link: 'reconnecting' };
    case 'payers_never_loaded':
      return { ...base, view: { page: 'payers' }, figures: 'never', link: 'offline' };
    case 'payers_neither':
      return { ...base, view: { page: 'payers' }, payers: 'none', costs: false };
    case 'payer_renamed':
      return {
        ...base,
        view: payer('obi'),
        payerList: PAYERS.map((one) => (one.key === 'obi' ? { ...one, name: RENAMED } : one)),
      };
    case 'payer_needs_amounts':
      return {
        ...base,
        view: payer('funmi'),
        lines: withRate(LINES, FLAG.line, FLAG.now),
        payerList: flaggedPayers(),
        flagged: [FLAG.line],
      };
    case 'payer_not_priced':
      return {
        ...base,
        view: payer('couple'),
        payerList: PAYERS.map((one) =>
          one.key === 'couple'
            ? { ...one, covers: [...one.covers, { line: 'arch', share: 1 }] }
            : one,
        ),
      };
    case 'payer_paid_past':
      return {
        ...base,
        view: payer('obi'),
        ledger: PAID_PAST.reduce(
          (ledger, [id, amount]) => paidBy(ledger, id, COLLEAGUE, TODAY, amount),
          base.ledger,
        ),
      };
    case 'payer_passphrase':
      return { ...base, view: payer('obi'), passphrase: ['obi'] };
    case 'payer_all_revoked':
      return { ...base, view: payer('bakare'), links: { ...LINKS, bakare: 'revoked' } };
    default:
      return base;
  }
}

export type BudgetAction =
  | { type: 'openMark'; id: string; from: 'card' | 'dueNow' }
  | { type: 'sendMark'; amount: number; on: string }
  | { type: 'marked'; amount: number; reader: string; words: string }
  | { type: 'closeForm' }
  | { type: 'undo'; id: string; words: string }
  | { type: 'leave' }
  | { type: 'openDueNow'; ids: readonly string[] }
  | { type: 'liveChange'; words: string }
  | { type: 'headsChange'; lines: readonly Line[]; words: string }
  | { type: 'closeDueNow' }
  | { type: 'duePaid'; id: string; reader: string; words: string }
  | { type: 'dueUndo'; id: string; words: string }
  | { type: 'reconnected' }
  | { type: 'retry' }
  | { type: 'dueLoaded' }
  | { type: 'dueRetry' }
  | { type: 'washed' }
  | { type: 'view'; view: View }
  | { type: 'send'; key: PayerKey }
  | { type: 'linkMade'; key: PayerKey }
  | { type: 'told'; words: string | null }
  | { type: 'ceilingChanged' }
  | { type: 'payersChanged'; words: string }
  | { type: 'openReminder' };

export function dueNowSettled(sheet: DueNowSheet, ledger: Ledger): boolean {
  return (
    sheet.notFound !== true && sheet.ids.every((id) => dueItemOf(id).gone || !isOwed(ledger, id))
  );
}

/** Due now's Paid, Paid a different amount and Undo: only with a connection and the rows current, as sc-93's Mark paid. */
export function dueNowLocked(sheet: DueNowSheet, link: BudgetModel['link']): boolean {
  return link !== 'live' || sheet.load != null || sheet.readOnly;
}

export function canMarkDue(m: BudgetModel): boolean {
  return m.dueNow != null && !dueNowLocked(m.dueNow, m.link);
}

export interface Stale {
  words: string;
  tryAgain: boolean;
  working: string | null;
}

/** What every view with figures says while they are not live: never a figure without its age (sc-93). */
export function staleOf(link: BudgetModel['link'], of: 'figures' | 'payments'): Stale | null {
  if (link === 'live') return null;
  const failed = link === 'failed' || link === 'retrying';
  const words =
    of === 'figures'
      ? (failed ? say.notUpdated : say.asOf)(AS_OF.time, AS_OF.minutes)
      : (failed ? say.paymentsNotUpdated : say.paymentsAsOf)(AS_OF.time, AS_OF.minutes);
  const working =
    link === 'reconnecting' || link === 'retrying'
      ? of === 'figures'
        ? W.reconnecting
        : W.reconnectingPayments
      : null;
  return { words, tryAgain: link === 'failed', working };
}

/** Send comes back only once the view is current again, as the product's: never a link it could not check is still live (sc-1300). */
export function canSend(m: BudgetModel): boolean {
  return m.link === 'live';
}

/** The line in place of Send names the strip's cause: a server error waits for the figures, no connection for one (sc-168874). */
export function heldSend(m: BudgetModel): string | null {
  if (canSend(m)) return null;
  return m.link === 'failed' || m.link === 'retrying' ? W.sendWhenCurrent : W.sendNeedsConnection;
}

/** Where Back goes: one back from Who is paying is the Budget tab at every layout, and only the phone has a payer's own page to come back from (sc-30200). */
export function backOf(view: View, phone: boolean): 'home' | 'payers' | null {
  if (view.page === 'home') return null;
  return phone && view.page === 'payer' ? 'payers' : 'home';
}

/** Mark paid shows only with a connection, the figures current and `vendors` on (sc-93). */
export function canMark(m: BudgetModel): boolean {
  return m.link === 'live' && m.vendors === 'on' && m.figures === 'shown';
}

export function reduce(m: BudgetModel, action: BudgetAction): BudgetModel {
  switch (action.type) {
    case 'openMark':
      if (action.from === 'dueNow' && !canMarkDue(m)) return m;
      return {
        ...m,
        form: {
          id: action.id,
          from: action.from,
          phase: 'open',
          refusal: null,
          amount: null,
          on: TODAY,
        },
      };
    case 'sendMark':
      return m.form == null
        ? m
        : { ...m, form: { ...m.form, phase: 'sending', amount: action.amount, on: action.on } };
    case 'marked': {
      if (m.form == null) return m;
      const { id, from, on } = m.form;
      const ledger = paidBy(m.ledger, id, action.reader, on, action.amount);
      const words = action.words;
      if (from === 'dueNow' && m.dueNow != null)
        return {
          ...m,
          ledger,
          form: null,
          dueNow: { ...m.dueNow, marked: [...m.dueNow.marked, id] },
          told: told(words),
        };
      return { ...m, ledger, form: null, marked: [...m.marked, id], told: told(words) };
    }
    case 'closeForm':
      return { ...m, form: null };
    case 'undo':
      return {
        ...m,
        ledger: unpaid(m.ledger, action.id),
        marked: m.marked.filter((id) => id !== action.id),
        told: told(action.words),
      };
    case 'leave':
      return { ...m, marked: [] };
    case 'openDueNow':
      return {
        ...m,
        dueNow: {
          ids: action.ids,
          fromReminder: false,
          sent: REMINDER.sent,
          lastAbout: [],
          marked: [],
          refused: {},
          readOnly: m.vendors === 'readOnly',
        },
      };
    case 'closeDueNow':
      return { ...m, dueNow: null, form: m.form?.from === 'dueNow' ? null : m.form };
    case 'duePaid': {
      if (m.dueNow == null || !canMarkDue(m)) return m;
      return {
        ...m,
        ledger: paidBy(m.ledger, action.id, action.reader, TODAY, dueItemOf(action.id).amount),
        dueNow: { ...m.dueNow, marked: [...m.dueNow.marked, action.id] },
        told: told(action.words),
      };
    }
    case 'dueUndo':
      return m.dueNow == null || !canMarkDue(m)
        ? m
        : {
            ...m,
            ledger: unpaid(m.ledger, action.id),
            dueNow: { ...m.dueNow, marked: m.dueNow.marked.filter((id) => id !== action.id) },
            told: told(action.words),
          };
    case 'reconnected':
      return { ...m, link: 'live', showLive: true };
    case 'retry':
      return m.link === 'failed' ? { ...m, link: 'retrying' } : m;
    case 'dueLoaded':
      return m.dueNow == null ? m : { ...m, dueNow: { ...m.dueNow, load: undefined } };
    case 'dueRetry':
      return m.dueNow?.load === 'failed' ? { ...m, dueNow: { ...m.dueNow, load: 'loading' } } : m;
    case 'washed':
      return { ...m, wash: null, washed: [] };
    case 'liveChange':
      return {
        ...m,
        lines: withRate(m.lines, LIVE_CHANGE.line, LIVE_CHANGE.to),
        wash: 'rate',
        liveLine: true,
        told: told(action.words),
      };
    case 'headsChange':
      return {
        ...m,
        lines: action.lines,
        wash: 'heads',
        liveLine: true,
        liveSays: action.words,
        told: told(action.words),
      };
    case 'view':
      return { ...m, view: action.view, removed: null, failed: null, scrolled: false };
    case 'send':
      return { ...m, sending: action.key, failed: null };
    case 'linkMade':
      return {
        ...m,
        sending: null,
        links: {
          ...m.links,
          [action.key]:
            m.links[action.key] === 'notSent' || m.links[action.key] === 'revoked'
              ? 'sent'
              : m.links[action.key],
        },
      };
    case 'told':
      return { ...m, told: action.words == null ? null : told(action.words) };
    case 'ceilingChanged':
      return m.ceilingLive == null
        ? m
        : {
            ...m,
            ceilings: ceilingsAfter(m.ceilingLive),
            ceilingLive: null,
            wash: 'ceiling',
            showLive: true,
          };
    case 'payersChanged': {
      const shared = roomShared();
      return {
        ...m,
        payerList: shared.payers,
        vendorPayers: shared.vendorPayers,
        wash: 'payers',
        washed: ['obi', 'bakare'],
        news: action.words,
        told: told(action.words),
      };
    }
    case 'openReminder':
      return m.reminder == null ? m : { ...m, reminder: null, dueNow: reminderSheet(m.reminder) };
  }
}

let toldCount = 0;

function told(words: string): { words: string; at: number } {
  toldCount += 1;
  return { words, at: toldCount };
}

export const EVENT = EVENT_NAME;
