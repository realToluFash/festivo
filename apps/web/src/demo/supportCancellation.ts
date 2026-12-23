import type { DemoLink } from './settings.ts';
import { type Invoice, PLAN_NAMES, type SupportBilling, day, sampleFor } from './supportBilling.ts';
import { AGENT, NOW, OTHER_AGENT, atLine } from './supportCredits.ts';
import {
  type Payment,
  type RefundAsked,
  cash,
  confirmed,
  leftOf,
  lookOf,
  paymentOf,
} from './supportRefund.ts';

export const SUPPORT_CANCELLATION_STATES = [
  'cancelEmpty',
  'cancelSoirely',
  'cancelPaddle',
  'cancelPending',
  'cancelAwaiting',
  'cancelHandoffFailed',
  'cancelDeclined',
  'cancelLater',
  'cancelRepeat',
  'cancelSettled',
  'cancelNew',
  'cancelNewPaddle',
  'cancelInvalid',
  'cancelUnmatched',
  'cancelSaveFailed',
  'cancelNotice',
  'cancelNoticeInvalid',
  'cancelNoticeLater',
  'cancelSectionFailed',
  'cancelNoBilling',
] as const;

export type SupportCancellationState = (typeof SUPPORT_CANCELLATION_STATES)[number];

export function cancellationStateOf(raw: string | null): SupportCancellationState | null {
  return SUPPORT_CANCELLATION_STATES.find((state) => state === raw) ?? null;
}

export const REFUND_DAYS = 14;
const DAY_MS = 86_400_000;

export const ZONES: readonly (readonly [string, string])[] = [
  ['Europe/London', 'London time'],
  ['Europe/Paris', 'Paris time'],
  ['Europe/Madrid', 'Madrid time'],
  ['Africa/Lagos', 'Lagos time'],
  ['UTC', 'UTC'],
];

export type Origin = 'soirely' | 'paddle';

/** A moment as the buyer's message shows it: its date is the effective date, in the buyer's own zone. */
export interface Sent {
  date: string;
  time: string;
  zone: string;
}

export type Handoff =
  | { kind: 'waiting' }
  | { kind: 'passed'; at: string }
  | { kind: 'failed'; at: string; why: string }
  | { kind: 'direct' };

export interface Acknowledged {
  by: Origin;
  at: string;
  channel: Channel;
  states: string;
}

export interface Message {
  origin: Origin;
  sent: Sent | null;
  keptAt: string;
}

export interface FollowUp {
  at: string;
  agent: string;
  did: Did;
  keptAt: string;
}

export interface Cancellation {
  id: string;
  invoiceId: string;
  origin: Origin;
  sent: Sent | null;
  keptAt: string;
  received: string;
  handoff: Handoff;
  acknowledged: Acknowledged | null;
  ended: string | null;
  kept: { cents: number; evidence: string } | null;
  repeats: readonly Message[];
  followUps: readonly FollowUp[];
}

export interface Purchase {
  invoiceId: string;
  number: string;
  transaction: string;
  plan: 'solo' | 'agency';
  interval: 'month' | 'year';
  from: string;
  to: string;
}

export const CHANNELS = [
  ['email', 'Email'],
  ['page', 'On Paddle’s page'],
  ['letter', 'Letter'],
] as const;
export type Channel = (typeof CHANNELS)[number][0];

export const DIDS = [
  ['paddle', 'Asked Paddle again'],
  ['legal', 'Told Legal'],
  ['buyer', 'Wrote to the buyer'],
] as const;
export type Did = (typeof DIDS)[number][0];

export function nameIn(pairs: readonly (readonly [string, string])[], key: string): string {
  return pairs.find(([one]) => one === key)?.[1] ?? key;
}

function wallShift(at: number, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(at));
  const of = (type: string) => parts.find((part) => part.type === type)?.value ?? '';

  return (
    Date.parse(`${of('year')}-${of('month')}-${of('day')}T${of('hour')}:${of('minute')}:00Z`) - at
  );
}

export function instantOf(sent: Sent): number {
  const wall = Date.parse(`${sent.date}T${sent.time}:00Z`);
  const near = wall - wallShift(wall, sent.zone);

  return wall - wallShift(near, sent.zone);
}

export function sentWords(sent: Sent | null): string {
  if (sent == null) return 'Not known';

  return `${day(sent.date)}, ${sent.time} ${nameIn(ZONES, sent.zone)}`;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Never Paddle's end time: the day the buyer sent the first message, or not known. */
export function effectiveOn(one: Cancellation): string | null {
  return one.sent?.date ?? null;
}

export function refundDueOn(one: Cancellation): string | null {
  const effective = effectiveOn(one);

  return effective == null ? null : addDays(effective, REFUND_DAYS);
}

/** The most that can be kept: the days from the purchase through the effective date, both counted. */
export function mostKept(taken: number, purchase: Purchase, effective: string): number {
  const days = (from: string, to: string) =>
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
  const used = Math.min(days(purchase.from, effective) + 1, days(purchase.from, purchase.to));

  return Math.floor((taken * Math.max(0, used)) / days(purchase.from, purchase.to));
}

export function laterCharges(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Payment[] {
  const effective = effectiveOn(one);
  if (effective == null) return [];

  return payments.filter(
    (payment) =>
      payment.invoice.id !== one.invoiceId &&
      purchases.some((purchase) => purchase.invoiceId === payment.invoice.id) &&
      (payment.invoice.status === 'paid' || payment.invoice.status === 'refunded') &&
      payment.invoice.issued > effective,
  );
}

export interface Left {
  key: string;
  words: string;
}

function refundLeft(payment: Payment, owed: number, subject: string): string | null {
  const still = owed - payment.refunded;
  if (still <= 0) return null;
  const amount = cash(still, payment.currency);
  switch (lookOf(payment)) {
    case 'requested':
      return `${subject}: Paddle has not confirmed the refund of ${amount} yet.`;
    case 'awaiting':
      return `${subject}: the refund of ${amount} waits for another agent’s approval.`;
    case 'declined':
      return `${subject}: Paddle declined the refund, and ${amount} is still owed. Take it back to Paddle and tell Legal.`;
    case 'unmade':
      return `${subject}: Paddle holds no refund, and ${amount} is still owed.`;
    default:
      return `${subject}: ${amount} is owed, and no refund is asked for yet.`;
  }
}

export function outstanding(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Left[] {
  const left: Left[] = [];
  const add = (key: string, words: string | null) => {
    if (words != null) left.push({ key, words });
  };
  const effective = effectiveOn(one);
  if (effective == null)
    add(
      'sent',
      'The buyer’s sending date is not known, so there is no effective date or refund due date yet.',
    );
  if (one.handoff.kind === 'waiting')
    add('handoff', 'Not passed to Paddle yet. Pass it on the day it arrives.');
  if (one.handoff.kind === 'failed')
    add('handoff', 'The handoff to Paddle failed. Pass it on again.');
  if (one.acknowledged == null) add('acknowledged', 'No acknowledgement to the buyer is recorded.');
  else if (effective != null && one.acknowledged.states !== effective)
    add(
      'acknowledged',
      `The acknowledgement states ${day(one.acknowledged.states)}, not the effective date, ${day(effective)}.`,
    );
  if (one.ended == null) add('ended', 'Paddle has not confirmed that the plan has ended.');
  const bought = payments.find((payment) => payment.invoice.id === one.invoiceId);
  if (bought != null)
    add('refund', refundLeft(bought, bought.taken - (one.kept?.cents ?? 0), 'The purchase'));
  for (const charge of laterCharges(one, payments, purchases))
    add(
      `later-${charge.invoice.id}`,
      refundLeft(charge, charge.taken, `The later charge of ${day(charge.invoice.issued)}`),
    );

  return left;
}

function sameMessage(one: Message, other: Message): boolean {
  return one.origin === other.origin && one.keptAt === other.keptAt;
}

/** One case for each purchase. A repeat joins it, and the earliest known sending time stays; a repeat never stands in for a first message whose time is not known. */
export function withMessage(one: Cancellation, message: Message): Cancellation {
  const first: Message = { origin: one.origin, sent: one.sent, keptAt: one.keptAt };
  if ([first, ...one.repeats].some((held) => sameMessage(held, message))) return one;
  const earlier =
    first.sent != null && message.sent != null && instantOf(message.sent) < instantOf(first.sent);

  return earlier
    ? { ...one, ...message, repeats: [...one.repeats, first] }
    : { ...one, repeats: [...one.repeats, message] };
}

/** Paddle's webhook, however many times it arrives: the first end time stays. */
export function endedAt(one: Cancellation, at: string): Cancellation {
  return { ...one, ended: one.ended ?? at };
}

export const NOTICES = [
  ['onTime', 'Notice received on time'],
  ['late', 'Notice received late'],
  ['lateUnknown', 'Notice sent late, date received not known'],
  ['missing', 'Notice reported failed or missing'],
  ['laterGiven', 'The buyer was given a later last day'],
  ['laterReported', 'A later last day is reported, not verified'],
] as const;
export type NoticeKind = (typeof NOTICES)[number][0];

export interface Evidence {
  id: string;
  kind: NoticeKind;
  on: string | null;
  source: string;
  dated: string;
  at: string;
  agent: string;
}

export function needsDay(kind: string): kind is 'late' | 'laterGiven' {
  return kind === 'late' || kind === 'laterGiven';
}

/** What Billing uses for this transaction, from entries newest first. Nothing here shortens the buyer's window. */
export function readsAs(entries: readonly Evidence[]): string {
  const latest = (kind: NoticeKind) =>
    entries
      .filter((one) => one.kind === kind && one.on != null)
      .map((one) => one.on ?? '')
      .toSorted()
      .at(-1);
  const has = (kind: NoticeKind) => entries.some((one) => one.kind === kind);
  const unresolved = entries.find(
    (one) => one.kind === 'laterReported' || one.kind === 'laterGiven',
  );
  if (unresolved?.kind === 'laterReported')
    return 'A later last day is reported and not verified, so the buyer’s route stays up';
  const late = latest('late');
  const given = latest('laterGiven');
  const base =
    late != null
      ? `Notice received late, on ${day(late)}`
      : has('missing') || has('lateUnknown') || !has('onTime')
        ? 'No verified notice, so the longest limit applies'
        : 'Notice received on time';

  return given == null ? base : `${base}. Later last day given to the buyer: ${day(given)}`;
}

export type Form = Readonly<Record<string, string>>;
export type Errors = Readonly<Record<string, string>>;

type Check = (form: Form) => Errors;

const TODAY = NOW.slice(0, 10);

function missing(form: Form, words: Errors): Record<string, string> {
  return Object.fromEntries(
    Object.entries(words).filter(([key]) => (form[key] ?? '').trim() === ''),
  );
}

export function utc(date: string, time: string): string {
  return `${date}T${time}:00Z`;
}

function pastUtc(form: Form, date: string, time: string, errors: Record<string, string>): void {
  if (errors[date] != null || errors[time] != null) return;
  if (Date.parse(utc(form[date] ?? '', form[time] ?? '')) > Date.parse(NOW))
    errors[date] = 'Enter a date and time that has passed.';
}

export function sentFrom(form: Form): Sent | null {
  if (form['known'] === 'no') return null;

  return { date: form['date'] ?? '', time: form['time'] ?? '', zone: form['zone'] ?? '' };
}

const SENT_WORDS = {
  date: 'Enter the date it was sent.',
  time: 'Enter the time it was sent.',
  zone: 'Choose the time zone.',
};

function checkSent(form: Form): Record<string, string> {
  const errors = missing(form, SENT_WORDS);
  if (Object.keys(errors).length > 0) return errors;
  const sent = sentFrom(form);
  if (sent != null && instantOf(sent) > Date.parse(NOW))
    errors['date'] = 'Enter a date and time that has passed.';

  return errors;
}

export const NOT_LISTED = 'not-listed';

export const checkNew: Check = (form) => {
  const errors: Record<string, string> = {
    ...missing(form, {
      origin: 'Choose where the buyer sent it.',
      purchase: 'Choose the purchase.',
    }),
    ...(form['known'] === 'no' && form['origin'] === 'paddle' ? {} : checkSent(form)),
    ...missing(form, {
      gotDate: 'Enter the date.',
      gotTime: 'Enter the time.',
      keptAt: 'Enter where the message is kept.',
    }),
  };
  if (form['purchase'] === NOT_LISTED) errors['purchase'] = CANCELLATION_WORDS.unmatched;
  pastUtc(form, 'gotDate', 'gotTime', errors);
  const sent = sentFrom(form);
  if (
    sent != null &&
    ['date', 'time', 'zone', 'gotDate', 'gotTime'].every((key) => errors[key] == null) &&
    instantOf(sent) > Date.parse(utc(form['gotDate'] ?? '', form['gotTime'] ?? ''))
  )
    errors['gotDate'] = 'Enter a time after the buyer sent it.';

  return errors;
};

export const checkSentForm: Check = (form) => ({
  ...checkSent(form),
  ...missing(form, { proof: 'Enter where the evidence is kept.' }),
});

export const checkHandoff: Check = (form) => {
  const errors = missing(form, {
    how: 'Choose what happened.',
    date: 'Enter the date.',
    time: 'Enter the time.',
    ...(form['how'] === 'failed' ? { why: 'Enter what went wrong.' } : {}),
  });
  pastUtc(form, 'date', 'time', errors);

  return errors;
};

export const checkAcknowledged: Check = (form) => {
  const errors = missing(form, {
    by: 'Choose who acknowledged it.',
    date: 'Enter the date.',
    time: 'Enter the time.',
    channel: 'Choose how it was sent.',
    states: 'Enter the cancellation date it states.',
  });
  pastUtc(form, 'date', 'time', errors);

  return errors;
};

const AMOUNT = /^\d+(\.\d{1,2})?$/u;

export function centsIn(raw: string): number {
  return Math.round(Number(raw.trim()) * 100);
}

function checkAmount(raw: string, most: string, atMost: number, why: string): string | null {
  if (raw.trim() === '') return 'Enter the amount.';
  if (!AMOUNT.test(raw.trim())) return 'Enter an amount like 12.50.';
  if (centsIn(raw) === 0) return 'Enter more than 0.';

  return centsIn(raw) > atMost ? `Enter ${most} or less: ${why}` : null;
}

export function checkKept(atMost: number, most: string): Check {
  return (form) => {
    const amount = checkAmount(
      form['amount'] ?? '',
      most,
      atMost,
      'that is the share through the effective date.',
    );

    return {
      ...(amount == null ? {} : { amount }),
      ...missing(form, { evidence: 'Enter where the evidence is kept.' }),
    };
  };
}

const ADJUSTMENT = /^adj_[0-9a-z]{26}$/u;

export function checkMatch(payments: readonly Payment[]): Check {
  return (form) => {
    const payment = payments.find((one) => one.invoice.id === form['payment']);
    const errors = missing(form, { payment: 'Choose the payment.' });
    const id = (form['adjustment'] ?? '').trim();
    if (id === '') errors['adjustment'] = 'Enter Paddle’s adjustment ID.';
    else if (!ADJUSTMENT.test(id))
      errors['adjustment'] = 'Enter the whole ID: adj_ and 26 letters and digits.';
    else if (payments.some((one) => one.adjustments?.includes(id)))
      errors['adjustment'] = 'This adjustment is already matched to a payment here.';
    const most = payment == null ? 0 : leftOf(payment);
    const amount =
      payment == null
        ? (form['amount'] ?? '').trim() === ''
          ? 'Enter the amount.'
          : null
        : checkAmount(
            form['amount'] ?? '',
            cash(most, payment.currency),
            most,
            'that is what is left unrefunded.',
          );
    if (amount != null) errors['amount'] = amount;

    return errors;
  };
}

export const checkFollowUp: Check = (form) =>
  missing(form, {
    did: 'Choose what you did.',
    keptAt: 'Enter where it is kept.',
  });

export const checkNotice: Check = (form) => {
  const kind = form['kind'] ?? '';
  const errors = missing(form, {
    kind: 'Choose what the evidence shows.',
    ...(needsDay(kind)
      ? {
          on:
            kind === 'late'
              ? 'Enter the date the buyer received it.'
              : 'Enter the last day the buyer was given.',
        }
      : {}),
    source: 'Enter who it is from and where it is kept.',
    dated: 'Enter the date of the evidence.',
  });
  if (kind === 'late' && errors['on'] == null && (form['on'] ?? '') > TODAY)
    errors['on'] = 'Enter a date that has passed.';
  if (errors['dated'] == null && (form['dated'] ?? '') > TODAY)
    errors['dated'] = 'Enter a date that has passed.';

  return errors;
};

export function purchaseWords(purchase: Purchase, payment: Payment | undefined): string {
  const paid = payment == null ? '' : ` · ${cash(payment.taken, payment.currency)}`;

  return `${planWords(purchase)} · ${day(purchase.from)}${paid} · ${purchase.number}`;
}

export function planWords(purchase: Purchase): string {
  return `${PLAN_NAMES[purchase.plan]}, ${purchase.interval === 'month' ? 'monthly' : 'yearly'}`;
}

export const ORIGIN_NAMES: Readonly<Record<Origin, string>> = {
  soirely: 'Soirely Support',
  paddle: 'Paddle',
};

export const CANCELLATION_WORDS = {
  title: 'Cancellations',
  none: 'No cancellations recorded.',
  record: 'Record a cancellation…',
  recordTitle: 'Record a cancellation',
  recordGo: 'Record',
  open: 'Open',
  settled: 'Settled',
  stillOpen: 'Still open because',
  settledLine: 'Paddle has ended the plan and confirmed every refund owed.',
  origin: 'Sent to',
  originHelp: 'Where did the buyer send it?',
  originSoirelyLine: 'Support passes it to Paddle the day it arrives',
  originPaddleLine: 'Paddle already has it',
  purchase: 'Purchase',
  purchaseHelp: 'Solo and Agency payments on this organisation, each its own Paddle transaction.',
  notListed: 'Not listed here',
  unmatched:
    'This purchase is not on this organisation, so nothing is saved here. Find the Paddle transaction ID in the buyer’s message and open the organisation it belongs to.',
  pick: 'Choose one',
  known: 'When it was sent',
  knownYes: 'The date and time are known',
  knownNo: 'Not known yet',
  knownNoLine: 'The case stays open until Paddle or the buyer shows when',
  sentDate: 'Date sent',
  sentTime: 'Time sent',
  zone: 'Time zone',
  sentHelp: 'As the buyer’s message shows it. The date sent is the effective date.',
  gotDate: (origin: string) =>
    origin === 'paddle' ? 'Date Paddle told Soirely' : 'Date Soirely received it',
  gotTime: 'Time, in UTC',
  keptAt: 'Where the message is kept',
  keptHelp: 'A ticket or email reference. Never paste the message or a guest’s details.',
  saveFailed:
    'Soirely did not answer, so this may not be saved. Press Record again: the same message is never recorded twice.',
  recorded: 'Cancellation recorded. It stays open until Paddle has ended the plan and refunded it.',
  added: (sent: string) =>
    `Added to the cancellation already recorded for this purchase. The first sending time is ${sent}.`,
  already: 'This message is already on the case, so nothing changed.',
  firstSent: 'First sent',
  effective: 'Effective date',
  effectiveUnknown: 'Not known until the sending date is',
  due: 'Refund due',
  dueLine: 'Approval and Paddle’s review do not move it',
  overdue: 'Overdue',
  subscription: 'Paddle subscription',
  transaction: 'Paddle transaction',
  message: 'Message kept at',
  notice: 'Notice evidence',
  got: { soirely: 'Received by Soirely', paddle: 'Told by Paddle' },
  handoff: 'Passed to Paddle',
  handoffDirect: 'Not needed, Paddle has it',
  handoffWaiting: 'Not yet',
  handoffFailed: 'Failed',
  acknowledged: 'Acknowledged to the buyer',
  acknowledgedNot: 'Not recorded',
  acknowledgedHelp:
    'An acknowledgement says the cancellation arrived. It does not say the plan has ended or money is back.',
  ended: 'Plan ended at Paddle',
  endedNot: 'Not confirmed',
  refund: 'Refund',
  keptBack: 'Kept',
  keptNone: 'Nothing',
  later: 'Charges after the effective date',
  laterNone: 'None',
  repeats: 'Repeat messages',
  followUps: 'Follow-ups',
  adjustment: 'Paddle adjustment',
  sentAct: 'Record when it was sent…',
  sentTitle: 'Record when it was sent',
  proof: 'Where the evidence is kept',
  proofHelp: 'Paddle’s answer or the buyer’s message, by reference. Never Paddle’s own end time.',
  handoffAct: 'Record the handoff…',
  handoffTitle: 'Record the handoff to Paddle',
  handoffHow: 'What happened',
  handoffPassed: 'Paddle has it',
  handoffPassedLine: 'Passed on, and Paddle took it',
  handoffNo: 'It did not go through',
  handoffNoLine: 'The case stays open',
  why: 'What went wrong',
  acknowledgedAct: 'Record the acknowledgement…',
  acknowledgedTitle: 'Record the acknowledgement',
  by: 'Who sent it',
  channel: 'How it was sent',
  states: 'Cancellation date it states',
  keptAct: 'Record an amount kept…',
  keptTitle: 'Record an amount kept',
  keptAmount: 'Amount kept',
  keptAmountHelp: (from: string, to: string, most: string) =>
    `For ${from} through ${to}, the effective date, and no later: ${most} at most.`,
  matchAct: 'Match a Paddle refund…',
  matchTitle: 'Match a Paddle refund',
  matchLine: 'For a refund Paddle made itself. This asks Paddle for nothing.',
  payment: 'Payment',
  adjustmentHelp: 'On the refund in Paddle’s dashboard.',
  amount: 'Amount refunded',
  followAct: 'Record a follow-up…',
  followTitle: 'Record a follow-up',
  did: 'What you did',
  followKept: 'Where it is kept',
  save: 'Save',
  payments: 'Go to Payments and invoices',
  noticeAct: 'Notice evidence…',
  noticeName: (number: string) => `Notice evidence for invoice ${number}…`,
  noticeTitle: (number: string) => `Notice evidence for invoice ${number}`,
  noticeKind: 'What it shows',
  noticeReceived: 'Date the buyer received it',
  noticeLater: 'Last day the buyer was given',
  noticeLaterHelp:
    'Enter it the same day it is given. An earlier date never shortens the buyer’s window.',
  noticeSource: 'Who it is from, and where it is kept',
  noticeDated: 'Date of the evidence',
  noticeSaved: (number: string) => `Notice evidence saved for invoice ${number}.`,
  noticeReads: 'Billing reads',
  auditStandIn: 'Stand-in, in the demo only: the line this adds to the organisation’s Audit log.',
  endStandIn: 'Stand-in, in the demo only: Paddle’s webhook for the end of this plan.',
  endGo: 'Paddle ends the plan',
};

export function handoffWords(handoff: Handoff): string {
  switch (handoff.kind) {
    case 'direct':
      return CANCELLATION_WORDS.handoffDirect;
    case 'waiting':
      return CANCELLATION_WORDS.handoffWaiting;
    case 'passed':
      return atLine(handoff.at);
    case 'failed':
      return `${CANCELLATION_WORDS.handoffFailed} · ${atLine(handoff.at)} · ${handoff.why}`;
  }
}

export function acknowledgedWords(one: Acknowledged): string {
  return `${atLine(one.at)} · by ${ORIGIN_NAMES[one.by]} · ${nameIn(CHANNELS, one.channel)} · states ${day(one.states)}`;
}

export function evidenceWords(one: Evidence): string {
  const on = one.on == null ? '' : `: ${day(one.on)}`;

  return `${nameIn(NOTICES, one.kind)}${on} · ${one.source}, dated ${day(one.dated)} · entered by ${one.agent}, ${atLine(one.at)}`;
}

export function caseAudit(what: string, number: string): string {
  return `${what} on the cancellation of invoice ${number} · Soirely support`;
}

const PURCHASE = 'xp';
const RENEWAL = 'xr';

const SOLO_PURCHASE: Purchase = {
  invoiceId: PURCHASE,
  number: '2026-11-0533',
  transaction: 'txn_01jdt6x4b8n2q5s7v9y1c3f6h8',
  plan: 'solo',
  interval: 'month',
  from: '2026-11-28',
  to: '2026-12-28',
};

const paidInvoice = (purchase: Purchase, total: number): Invoice => ({
  id: purchase.invoiceId,
  number: purchase.number,
  issued: purchase.from,
  total,
  status: 'paid',
});

const BASE: Cancellation = {
  id: 'k1',
  invoiceId: PURCHASE,
  origin: 'soirely',
  sent: { date: '2026-12-10', time: '08:40', zone: 'Europe/London' },
  keptAt: 'Support ticket 4311',
  received: '2026-12-10T08:41:00Z',
  handoff: { kind: 'passed', at: '2026-12-10T09:05:00Z' },
  acknowledged: {
    by: 'paddle',
    at: '2026-12-10T11:20:00Z',
    channel: 'email',
    states: '2026-12-10',
  },
  ended: '2026-12-11T09:02:00Z',
  kept: null,
  repeats: [],
  followUps: [],
};

const FROM_PADDLE: Cancellation = {
  ...BASE,
  origin: 'paddle',
  sent: null,
  keptAt: 'Paddle email, ticket 4309',
  received: '2026-12-09T15:10:00Z',
  handoff: { kind: 'direct' },
  acknowledged: {
    by: 'paddle',
    at: '2026-12-09T14:55:00Z',
    channel: 'email',
    states: '2026-12-09',
  },
  ended: '2026-12-09T14:52:00Z',
};

export interface Sample {
  billing: SupportBilling;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  asked: readonly RefundAsked[];
  cases: readonly Cancellation[];
  evidence: Readonly<Record<string, readonly Evidence[]>>;
}

function soloBilling(purchases: readonly Purchase[], total: number): SupportBilling {
  const free = sampleFor('free', null);
  if (free == null) throw new Error('no Free sample');
  const latest = purchases[0] ?? SOLO_PURCHASE;
  const first = purchases.at(-1) ?? latest;

  return {
    ...free,
    organisation: { id: 'org-tunde', name: 'Tunde Bakare Events' },
    organisations: [{ id: 'org-tunde', name: 'Tunde Bakare Events' }],
    contact: 'accounts@tundebakare.events',
    plan: 'solo',
    currency: 'GBP',
    source: 'paddle',
    interval: latest.interval,
    periodStart: latest.from,
    periodEnd: latest.to,
    lastPeriodStart: addDays(first.from, -30),
    customerRef: 'ctm_01jdt6w9a3d5f7h1k4m6p8r2t5',
    subscriptionRef: 'sub_01jdt6x1c4e6g8j2m5p7r9t3v6',
    history: [
      {
        id: 'x1',
        at: `${first.from}T10:14:00Z`,
        kind: 'plan',
        from: 'free',
        to: 'solo',
        agent: null,
      },
    ],
    invoices: purchases.map((purchase) => paidInvoice(purchase, total)),
  };
}

export function movedToFree(billing: SupportBilling, at: string): SupportBilling {
  if (billing.plan === 'free') return billing;

  return {
    ...billing,
    plan: 'free',
    source: 'manual',
    interval: null,
    periodStart: at.slice(0, 10),
    periodEnd: null,
    history: [
      { id: 'x-end', at, kind: 'plan', from: billing.plan, to: 'free', agent: null },
      ...billing.history,
    ],
  };
}

const LATE_ENTRY: Evidence = {
  id: 'e1',
  kind: 'late',
  on: '2026-11-30',
  source: 'Paddle email, ticket 4288',
  dated: '2026-12-01',
  at: '2026-12-01T09:12:00Z',
  agent: OTHER_AGENT,
};

export function cancellationSampleFor(state: SupportCancellationState): Sample {
  const yearly: Purchase = { ...SOLO_PURCHASE, interval: 'year', to: '2027-11-28' };
  const renewed: readonly Purchase[] = [
    {
      ...SOLO_PURCHASE,
      invoiceId: RENEWAL,
      number: '2026-12-0207',
      transaction: 'txn_01jev1k3n5q7s9u2w4y6a8c1e3',
      from: '2026-12-11',
      to: '2027-01-11',
    },
    { ...SOLO_PURCHASE, number: '2026-11-0302', from: '2026-11-11', to: '2026-12-11' },
  ];
  const purchases =
    state === 'cancelAwaiting' ? [yearly] : state === 'cancelLater' ? renewed : [SOLO_PURCHASE];
  const total = state === 'cancelAwaiting' ? 390 : 39;
  const cases = casesFor(state);
  const solo = soloBilling(purchases, total);
  const ended = cases[0]?.ended;
  const billing = ended == null ? solo : movedToFree(solo, ended);

  return {
    billing,
    purchases,
    payments: billing.invoices.map((invoice) =>
      paymentAt(state, paymentOf(invoice, billing.currency)),
    ),
    asked:
      state === 'cancelAwaiting'
        ? [
            {
              id: 'r1',
              invoiceId: PURCHASE,
              number: yearly.number,
              cents: 39_000,
              currency: 'GBP',
              agent: OTHER_AGENT,
              reason: 'Immediate cancellation sent 10 Dec, ticket 4311',
              at: '2026-12-11T09:20:00Z',
            },
          ]
        : [],
    cases,
    evidence: evidenceFor(state),
  };
}

function casesFor(state: SupportCancellationState): readonly Cancellation[] {
  switch (state) {
    case 'cancelSoirely':
      return [{ ...BASE, acknowledged: null, ended: null }];
    case 'cancelPaddle':
      return [FROM_PADDLE];
    case 'cancelPending':
    case 'cancelAwaiting':
    case 'cancelSettled':
      return [BASE];
    case 'cancelHandoffFailed':
      return [
        {
          ...BASE,
          handoff: {
            kind: 'failed',
            at: '2026-12-10T09:05:00Z',
            why: 'Paddle’s seller support returned it',
          },
          acknowledged: null,
          ended: null,
        },
      ];
    case 'cancelDeclined':
      return [
        {
          ...BASE,
          followUps: [
            {
              at: '2026-12-11T10:15:00Z',
              agent: AGENT,
              did: 'legal',
              keptAt: 'Support ticket 4311',
            },
          ],
        },
      ];
    case 'cancelLater':
      return [
        {
          ...BASE,
          sent: { date: '2026-12-10', time: '23:20', zone: 'Europe/London' },
          received: '2026-12-10T23:20:00Z',
          handoff: { kind: 'passed', at: '2026-12-10T23:45:00Z' },
          acknowledged: {
            by: 'paddle',
            at: '2026-12-11T08:30:00Z',
            channel: 'email',
            states: '2026-12-10',
          },
          ended: '2026-12-11T09:15:00Z',
        },
      ];
    case 'cancelRepeat':
      return [
        {
          ...BASE,
          repeats: [
            {
              origin: 'soirely',
              sent: { date: '2026-12-11', time: '07:55', zone: 'Europe/London' },
              keptAt: 'Support ticket 4316',
            },
            { origin: 'paddle', sent: null, keptAt: 'Paddle email, ticket 4318' },
          ],
        },
      ];
    default:
      return [];
  }
}

function paymentAt(state: SupportCancellationState, payment: Payment): Payment {
  if (payment.invoice.id !== PURCHASE) return payment;
  const refunded = { ...payment, ...confirmed(payment, payment.taken) };
  switch (state) {
    case 'cancelPaddle':
    case 'cancelSettled':
    case 'cancelLater':
      return refunded;
    case 'cancelPending':
    case 'cancelRepeat':
      return { ...payment, open: { look: 'requested', cents: payment.taken } };
    case 'cancelAwaiting':
      return { ...payment, open: { look: 'awaiting', cents: payment.taken } };
    case 'cancelDeclined':
      return { ...payment, open: { look: 'declined', cents: payment.taken } };
    default:
      return payment;
  }
}

function evidenceFor(state: SupportCancellationState): Sample['evidence'] {
  if (state === 'cancelLater') return { [PURCHASE]: [LATE_ENTRY] };
  if (state === 'cancelNoticeLater')
    return {
      [PURCHASE]: [
        {
          ...LATE_ENTRY,
          id: 'e2',
          kind: 'laterReported',
          on: null,
          source: 'Buyer’s email, ticket 4320',
          dated: '2026-12-10',
          at: '2026-12-10T16:04:00Z',
        },
        { ...LATE_ENTRY, on: '2026-12-02', dated: '2026-12-03', at: '2026-12-03T09:12:00Z' },
      ],
    };
  if (state === 'cancelSettled')
    return {
      [PURCHASE]: [
        {
          ...LATE_ENTRY,
          kind: 'onTime',
          on: null,
          dated: '2026-11-28',
          at: '2026-12-10T09:01:00Z',
        },
      ],
    };

  return {};
}

export type Asking = 'new' | 'sent' | 'handoff' | 'acknowledged' | 'kept' | 'match' | 'follow';

const FILLED_NEW: Form = {
  origin: 'soirely',
  purchase: PURCHASE,
  known: 'yes',
  date: '2026-12-10',
  time: '08:40',
  zone: 'Europe/London',
  gotDate: '2026-12-10',
  gotTime: '08:41',
  keptAt: 'Support ticket 4311',
};

export const BLANK_NEW: Form = { known: 'yes' };

export function newFormAt(state: SupportCancellationState | null): Form | null {
  switch (state) {
    case 'cancelNew':
      return BLANK_NEW;
    case 'cancelNewPaddle':
      return {
        origin: 'paddle',
        purchase: PURCHASE,
        known: 'no',
        gotDate: '2026-12-09',
        gotTime: '15:10',
        keptAt: 'Paddle email, ticket 4309',
      };
    case 'cancelInvalid':
      return { ...FILLED_NEW, date: '', gotTime: '', keptAt: '' };
    case 'cancelUnmatched':
      return { ...FILLED_NEW, purchase: NOT_LISTED };
    case 'cancelSaveFailed':
      return FILLED_NEW;
    default:
      return null;
  }
}

export function noticeFormAt(state: SupportCancellationState | null): Form | null {
  if (state === 'cancelNotice') return {};
  if (state === 'cancelNoticeInvalid')
    return { kind: 'late', on: '', source: 'Paddle email, ticket 4288', dated: '2026-12-01' };

  return null;
}

const NAMES: Record<SupportCancellationState, string> = {
  cancelEmpty: 'No cancellation recorded, on a Solo plan',
  cancelSoirely: 'Sent to Soirely Support: passed to Paddle, Paddle’s answer still to come',
  cancelPaddle:
    'Sent to Paddle: ended and refunded there, open because the sending date is not known and there is no notice evidence',
  cancelPending: 'Open while Paddle has not confirmed the refund: the due date stays',
  cancelAwaiting: 'Open while a £390 refund waits for another agent: the due date stays',
  cancelHandoffFailed: 'The handoff to Paddle failed: open, with what to do next',
  cancelDeclined: 'Paddle declined a refund still owed: open, with Legal told',
  cancelLater: 'Ended a day after it was sent, with a renewal charged in between',
  cancelRepeat: 'Two repeat messages on one case: the first sending time stays, one refund',
  cancelSettled: 'Settled: ended, acknowledged and refunded',
  cancelNew: 'Record a cancellation, blank',
  cancelNewPaddle: 'Record one sent to Paddle, with the sending date not known yet',
  cancelInvalid: 'Record refused before sending: three answers missing',
  cancelUnmatched: 'The purchase is not on this organisation: nothing saved, with the reason',
  cancelSaveFailed: 'Soirely did not answer Record: press it again, and there is still one case',
  cancelNotice: 'Notice evidence against one payment, blank, with no cancellation',
  cancelNoticeInvalid: 'Notice evidence refused: a late notice needs the date it was received',
  cancelNoticeLater: 'Notice evidence with an unverified later last day: the route stays up',
  cancelSectionFailed: 'Cancellations did not load, with Try again; the rest show',
  cancelNoBilling: 'Staff without the billing permission: the web’s not-found page',
};

export const supportCancellationAt = (state: SupportCancellationState) =>
  `/demo/support/billing?state=${state}`;

export const SUPPORT_CANCELLATION_PAGES: readonly {
  name: string;
  states: readonly DemoLink[];
}[] = [
  {
    name: 'Immediate cancellations on Billing in the support console (sc-202823)',
    states: SUPPORT_CANCELLATION_STATES.map((state) => ({
      to: supportCancellationAt(state),
      name: NAMES[state],
    })),
  },
];
