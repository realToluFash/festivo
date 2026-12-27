import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type Currency, money } from './billing.ts';
import type { DemoLink } from './settings.ts';
import { type Invoice, LOCALE, day } from './supportBilling.ts';
import { AGENT, NOW, OTHER_AGENT } from './supportCredits.ts';

export const SUPPORT_REFUND_STATES = [
  'refund',
  'refundInvalid',
  'refundRequested',
  'refunded',
  'refundRefused',
  'refundInFlight',
  'refundDeclined',
  'refundAwaiting',
  'refundApproveRefused',
  'refundOwn',
  'refundEur',
  'refundNoBilling',
  'refundPaddleSilent',
  'refundApprovePaddleSilent',
  'refundNotMade',
  'refundSoirelySilent',
  'refundApproveSoirelySilent',
] as const;

export type SupportRefundState = (typeof SUPPORT_REFUND_STATES)[number];

export function refundStateOf(raw: string | null): SupportRefundState | null {
  return SUPPORT_REFUND_STATES.find((state) => state === raw) ?? null;
}

/** The catalogue's value (owner, 19 Oct, on bm's memo #4131): the product reads it from the catalogue. Exactly this is asked of Paddle at once. */
export const APPROVAL_ABOVE_USD = 100;

export interface EcbRates {
  day: string;
  usd: number;
  gbp: number;
}

/** Sample figures: the product reads the day's published rates. */
export const SAMPLE_ECB: EcbRates = { day: '2026-12-11', usd: 1.0842, gbp: 0.8371 };

/** An amount in cents of its currency, as US cents at the day's ECB rates (EUR through USD per euro, GBP through both). */
export function usdCents(cents: number, currency: Currency, rates: EcbRates): number {
  switch (currency) {
    case 'USD':
      return cents;
    case 'EUR':
      return cents * rates.usd;
    case 'GBP':
      return (cents / rates.gbp) * rates.usd;
  }
}

export function waitsForApproval(cents: number, currency: Currency, rates: EcbRates): boolean {
  return Math.round(usdCents(cents, currency, rates)) > APPROVAL_ABOVE_USD * 100;
}

export function atOnceUpTo(currency: Currency, rates: EcbRates): number {
  let cents = Math.floor((APPROVAL_ABOVE_USD * 100) / usdCents(1, currency, rates));
  while (waitsForApproval(cents, currency, rates)) cents -= 1;
  while (!waitsForApproval(cents + 1, currency, rates)) cents += 1;

  return cents;
}

export function cash(cents: number, currency: Currency): string {
  return money(cents / 100, currency, LOCALE);
}

const SAMPLE_ADJUSTMENTS: Readonly<Record<string, readonly string[]>> = {
  xp: ['adj_01jet9m2p4r6t8v1x3z5b7d9f2', 'adj_01jevc4e6g8j1m3p5r7t9v2x4z'],
  xr: ['adj_01jev3q5s7u9w2y4a6c8e1g3j5'],
};

export type Open = 'requested' | 'awaiting' | 'declined' | 'unmade';

/** sc-166197: a refund kept before Paddle was asked, whose answer from Paddle was lost. Soirely's settling run reads Paddle and ends it. */
export interface OpenRefund {
  look: Open;
  cents: number;
  unheard?: boolean;
  /** The sc-202823 case it was asked for. */
  forCase?: string | null;
}

/** A refund Paddle declined or made, and the sc-202823 case it is for, if any. */
export interface RefundAnswer {
  look: 'declined' | 'refunded';
  cents: number;
  adjustment: string | null;
  at: string;
  forCase: string | null;
  matchedBy: string | null;
}

/** A refund that ended unmade gives its amount back, and Refund… is offered again. */
function ended(open: OpenRefund | null): boolean {
  return open == null || open.look === 'declined' || open.look === 'unmade';
}

export interface Payment {
  invoice: Invoice;
  currency: Currency;
  taken: number;
  refunded: number;
  open: OpenRefund | null;
  answers?: readonly RefundAnswer[];
}

export function paymentOf(invoice: Invoice, currency: Currency): Payment {
  const taken = Math.round(invoice.total * 100);

  return {
    invoice,
    currency,
    taken,
    refunded: invoice.status === 'refunded' ? taken : 0,
    open: null,
  };
}

/** What is left unrefunded: a declined refund gives its amount back. */
export function leftOf(payment: Payment): number {
  const held = payment.open == null || ended(payment.open) ? 0 : payment.open.cents;

  return Math.max(0, payment.taken - payment.refunded - held);
}

/** The payment once Paddle has declined or made a refund: by default, the one that was open on it. */
export function answered(
  payment: Payment,
  look: RefundAnswer['look'],
  given: Partial<Omit<RefundAnswer, 'look'>> = {},
): Payment {
  const held = payment.answers ?? [];
  const answer: RefundAnswer = {
    look,
    cents: payment.open?.cents ?? 0,
    adjustment:
      SAMPLE_ADJUSTMENTS[payment.invoice.id]?.find((id) =>
        held.every((one) => one.adjustment !== id),
      ) ?? null,
    at: NOW,
    forCase: payment.open?.forCase ?? null,
    matchedBy: null,
    ...given,
  };

  return {
    ...payment,
    refunded: payment.refunded + (look === 'refunded' ? answer.cents : 0),
    open: look === 'refunded' ? null : { look, cents: answer.cents, forCase: answer.forCase },
    answers: [...held, answer],
  };
}

export function canRefund(payment: Payment): boolean {
  if (payment.invoice.status !== 'paid' && payment.invoice.status !== 'refunded') return false;
  if (!ended(payment.open)) return false;

  return leftOf(payment) > 0;
}

export type Look = 'paid' | 'due' | 'failed' | 'cancelled' | 'refunded' | 'partly' | Open;

export function lookOf(payment: Payment): Look {
  if (
    payment.invoice.status === 'due' ||
    payment.invoice.status === 'failed' ||
    payment.invoice.status === 'cancelled'
  )
    return payment.invoice.status;
  if (payment.open != null) return payment.open.look;
  if (payment.refunded >= payment.taken) return 'refunded';
  if (payment.refunded > 0) return 'partly';

  return 'paid';
}

const LOOK_NAMES: Readonly<Record<Exclude<Look, 'cancelled'>, string>> = {
  paid: 'Paid',
  due: 'Due',
  failed: 'Payment failed',
  refunded: 'Refunded',
  partly: 'Partly refunded',
  requested: 'Refund requested',
  awaiting: 'Awaiting approval',
  declined: 'Refund declined',
  unmade: 'Refund not made',
};

export function statusWords(payment: Payment, t: TFunction): string {
  const look = lookOf(payment);
  if (look === 'cancelled') return t('planAndBilling.taxInvoices.statuses.cancelled');
  const name = LOOK_NAMES[look];
  if (look === 'partly') return `${name} · ${cash(payment.refunded, payment.currency)}`;
  if (
    (look === 'requested' || look === 'awaiting' || look === 'declined' || look === 'unmade') &&
    payment.open != null
  )
    return `${name} · ${cash(payment.open.cents, payment.currency)}`;

  return name;
}

export function beforeLine(payment: Payment): string | null {
  if (payment.open == null || payment.refunded === 0) return null;

  return `${cash(payment.refunded, payment.currency)} refunded before`;
}

export type How = 'full' | 'part';

export interface RefundForm {
  how: How;
  /** Asked only on a payment with an open sc-202823 case. */
  what?: 'case' | 'other';
  amount: string;
  reason: string;
}

export type RefundField = 'what' | 'amount' | 'reason';
export type RefundErrors = Partial<Record<RefundField, string>>;

export const BLANK_REFUND: RefundForm = { how: 'full', amount: '', reason: '' };

const AMOUNT = /^-?(\d+(\.\d*)?|\.\d+)$/u;

export function checkRefund(
  form: RefundForm,
  left: number,
  currency: Currency,
  asksWhat = false,
): RefundErrors {
  const errors: RefundErrors = {};
  if (asksWhat && form.what == null) errors.what = 'Choose what it is for.';
  if (form.how === 'part') {
    const amount = form.amount.trim();
    if (amount === '') errors.amount = 'Enter the amount.';
    else if (!AMOUNT.test(amount)) errors.amount = 'Enter an amount like 49.50.';
    else if (Number(amount) <= 0) errors.amount = 'Enter more than 0.';
    else if ((amount.split('.')[1] ?? '').length > 2) errors.amount = 'Enter an amount like 49.50.';
    else if (Math.round(Number(amount) * 100) > left)
      errors.amount = `Enter ${cash(left, currency)} or less: that is what is left unrefunded.`;
  }
  if (form.reason.trim() === '') errors.reason = 'Enter the reason.';

  return errors;
}

export function centsOf(form: RefundForm, left: number): number {
  return form.how === 'full' ? left : Math.round(Number(form.amount.trim()) * 100);
}

export interface RefundAsked {
  id: string;
  invoiceId: string;
  number: string;
  cents: number;
  currency: Currency;
  agent: string;
  reason: string;
  at: string;
}

export function askedName(asked: Pick<RefundAsked, 'cents' | 'currency' | 'number'>): string {
  return `Refund · ${cash(asked.cents, asked.currency)} · invoice ${asked.number}`;
}

export function inUsdLine(cents: number, currency: Currency, rates: EcbRates): string | null {
  if (currency === 'USD') return null;

  const usd = numberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Math.round(usdCents(cents, currency, rates)) / 100,
  );

  return `USD ${usd} at the ECB rate of ${day(rates.day)}`;
}

export type RefundHappened = 'asked' | 'waits' | 'approved' | 'declined' | 'withdrawn';

/** How the organisation's Audit log reads each: its actor is Soirely support, never the agent. The reason is the asker's; a decline adds its own. */
export function refundAuditLine(
  happened: RefundHappened,
  asked: Pick<RefundAsked, 'cents' | 'currency' | 'number'>,
  reason: string,
  declinedBecause = '',
): string {
  const what = `a refund of ${cash(asked.cents, asked.currency)} of invoice ${asked.number}`;
  const said = reason === '' ? '' : ` · Reason: ${reason}`;
  switch (happened) {
    case 'asked':
      return `Asked Paddle for ${what} · Soirely support${said}`;
    case 'waits':
      return `Asked for ${what}, awaiting approval · Soirely support${said}`;
    case 'approved':
      return `Approved ${what}, and asked Paddle for it · Soirely support${said}`;
    case 'declined':
      return `Declined ${what} · Soirely support${said} · Declined because: ${declinedBecause}`;
    case 'withdrawn':
      return `Withdrew ${what} · Soirely support${said}`;
  }
}

/** Paddle's words when it refuses on asking, shown as Paddle sends them. A sample. */
export const PADDLE_REFUSAL =
  'This transaction has a chargeback in progress and cannot be refunded.';

/** Paddle's words when it refuses an approved refund, after one made in its dashboard left less than asked. A sample. */
export const PADDLE_APPROVE_REFUSAL =
  'The refund amount exceeds the amount available to refund on this transaction.';

const CURRENCY_WORDS: Readonly<Record<Currency, string>> = {
  USD: 'US dollars',
  EUR: 'euros',
  GBP: 'pounds sterling',
};

export const REFUND_WORDS = {
  refund: 'Refund…',
  refundName: (number: string) => `Refund invoice ${number}…`,
  title: (number: string) => `Refund invoice ${number}`,
  verb: 'Refund',
  paid: 'Paid',
  taken: 'Taken',
  refunded: 'Refunded',
  left: 'Left unrefunded',
  what: 'What it is for',
  whatCase: 'The cancellation recorded on it',
  whatCaseLine: 'Its outcome shows on the case',
  whatOther: 'Something else',
  whatOtherLine: 'The case does not count it as its own refund',
  how: 'How much',
  full: 'Full',
  fullLine: (left: string, all: boolean) =>
    all ? `${left}, the whole payment` : `${left}, all that is left unrefunded`,
  part: 'Part',
  partLine: 'An amount you enter',
  amount: (currency: Currency) => `Amount, in ${CURRENCY_WORDS[currency]}`,
  amountHelp: (left: string) => `More than 0, up to ${left}, what is left unrefunded.`,
  reason: 'Reason',
  reasonHelp:
    'Kept with your name for Soirely staff. The organisation’s Audit log shows Soirely support.',
  approvalHelp: (upTo: string, rate: string | null) =>
    rate == null
      ? `Above ${upTo}, another agent approves it before Paddle is asked.`
      : `Above ${upTo} (USD 100 ${rate}), another agent approves it before Paddle is asked.`,
  paddleHelp:
    'Paddle refunds it. The payment shows Refund requested until Paddle confirms it; nothing changes on the plan, the balance or the invoice before then.',
  refused: (reason: string) => `Paddle refused this refund: “${reason}” Nothing changed.`,
  inFlight: (number: string) =>
    `A refund of invoice ${number} is already asked for and not yet settled, so this one was not saved. Reload the page to see where it stands.`,
  approveRefused: (reason: string) =>
    `Paddle refused this refund: “${reason}” Nothing changed, and it is still awaiting approval.`,
  asked: (amount: string, number: string) =>
    `Paddle was asked to refund ${amount} of invoice ${number}. It shows as refunded once Paddle confirms it.`,
  saved: (amount: string, upTo: string) =>
    `Refund of ${amount} saved as awaiting approval: above ${upTo}, another agent approves it before Paddle is asked.`,
  approved: (amount: string, number: string) =>
    `Approved. Paddle was asked to refund ${amount} of invoice ${number}.`,
  declined: 'Declined. Nothing was asked of Paddle.',
  withdrawn: 'Withdrawn. Nothing was asked of Paddle.',
  awaiting: 'Awaiting approval',
  payments: 'Payments',
  askedBy: (agent: string, at: string, reason: string) =>
    `Asked by ${agent} · ${at} · Reason: ${reason}`,
  yours: 'Yours: another agent with the billing permission approves or declines it.',
  approve: 'Approve…',
  approveName: (what: string) => `Approve: ${what}…`,
  decline: 'Decline…',
  declineName: (what: string) => `Decline: ${what}…`,
  withdraw: 'Withdraw…',
  withdrawName: (what: string) => `Withdraw: ${what}…`,
  approveTitle: (amount: string) => `Approve a refund of ${amount}?`,
  approveLine: (number: string) => `Paddle is asked at once to refund invoice ${number}.`,
  approveGo: 'Approve it',
  keepWaiting: 'Keep it waiting',
  declineTitle: (amount: string) => `Decline a refund of ${amount}?`,
  declineLine: 'Nothing is asked of Paddle, and the request leaves Awaiting approval.',
  declineGo: 'Decline it',
  withdrawTitle: (amount: string) => `Withdraw your request to refund ${amount}?`,
  withdrawLine: 'Nothing is asked of Paddle, and nobody can approve it after this.',
  withdrawGo: 'Withdraw it',
  auditStandIn: 'Stand-in, in the demo only: the line this adds to the organisation’s Audit log.',
  emailedStandIn:
    'Every other staff member with the billing permission is emailed that it waits, with a link to this page.',
  webhookStandIn: (number: string) =>
    `Stand-in, in the demo only: Paddle’s webhook for the refund requested on invoice ${number}.`,
  webhookConfirm: 'Paddle confirms it',
  webhookDecline: 'Paddle declines it',
  paddleSilent: (amount: string, number: string) =>
    `Paddle did not answer, so Soirely cannot yet tell whether it refunded ${amount} of invoice ${number}.`,
  paddleSilentUntil: 'The payment shows Refund requested until Soirely has checked with Paddle.',
  paddleSilentThen:
    'Then it shows as refunded if Paddle made the refund, or as Refund not made if it did not.',
  paddleSilentMeanwhile: 'Do not refund this payment in Paddle’s dashboard meanwhile.',
  soirelySilent: 'Soirely did not answer, so it cannot tell whether the refund was asked.',
  soirelySilentApprove:
    'Soirely did not answer, so it cannot tell whether the refund was approved and asked of Paddle.',
  reload: 'Reload the page to see where it stands.',
  declineApproved: 'This refund was already approved, so it was not declined.',
  settleStandIn: (number: string) =>
    `Stand-in, in the demo only: Soirely’s settling run for the refund requested on invoice ${number}, 5 minutes or more after it was asked.`,
  settleMade: 'Paddle made it',
  settleNone: 'Paddle holds none',
};

/** sc-166197: the card's notice after Paddle's answer was lost, on Refund and on Approve alike. Each sentence is its own key. */
export function paddleSilentNotice(amount: string, number: string): string {
  return [
    REFUND_WORDS.paddleSilent(amount, number),
    REFUND_WORDS.paddleSilentUntil,
    REFUND_WORDS.paddleSilentThen,
    REFUND_WORDS.paddleSilentMeanwhile,
  ].join(' ');
}

/** sc-166197: the line in the dialog or the confirm when Soirely's own answer was lost. */
export function soirelySilentLine(approving: boolean): string {
  return `${approving ? REFUND_WORDS.soirelySilentApprove : REFUND_WORDS.soirelySilent} ${REFUND_WORDS.reload}`;
}

/** sc-166197: Decline refused on a request whose approval Soirely kept, though its answer was lost. */
export function declineApprovedLine(): string {
  return `${REFUND_WORDS.declineApproved} ${REFUND_WORDS.reload}`;
}

/** Where a refund can be refused: saving it (the API's 409 while another is in flight), asking Paddle at once, and asking Paddle on approval. */
export type Asking = 'saving' | 'asking' | 'approving';

export function refusalAt(
  state: SupportRefundState | null,
  at: Asking,
  number: string,
): string | null {
  if (state === 'refundInFlight' && at === 'saving') return REFUND_WORDS.inFlight(number);
  if (state === 'refundRefused' && at === 'asking') return REFUND_WORDS.refused(PADDLE_REFUSAL);
  if (state === 'refundApproveRefused' && at === 'approving')
    return REFUND_WORDS.approveRefused(PADDLE_APPROVE_REFUSAL);

  return null;
}

export const REFUND_REASONS = {
  part: 'Charged twice when the card was updated on 14 Oct, ticket 4262',
  big: 'October billed after they had asked to pause, ticket 4255',
  pack: 'Pack bought by mistake on the wrong organisation, ticket 4270',
};

export function formFor(state: SupportRefundState): RefundForm {
  switch (state) {
    case 'refund':
    case 'refundInFlight':
    case 'refundSoirelySilent':
      return { how: 'part', amount: '60', reason: REFUND_REASONS.part };
    case 'refundInvalid':
      return { how: 'part', amount: '300', reason: '' };
    case 'refundRefused':
      return { how: 'full', amount: '', reason: REFUND_REASONS.pack };
    default:
      return BLANK_REFUND;
  }
}

export const OCTOBER = 'i2';
export const PACK = 'i3';
export const LUMEN_PACK = 'fi1';

export function openingOn(state: SupportRefundState | null): string | null {
  switch (state) {
    case 'refund':
    case 'refundInvalid':
    case 'refundInFlight':
    case 'refundSoirelySilent':
      return OCTOBER;
    case 'refundRefused':
      return PACK;
    case 'refundEur':
      return LUMEN_PACK;
    default:
      return null;
  }
}

export function samplePayments(
  state: SupportRefundState | null,
  invoices: readonly Invoice[],
  currency: Currency,
): Payment[] {
  return invoices.map((invoice) => {
    const payment = paymentOf(invoice, currency);
    if (invoice.id === OCTOBER) {
      if (state === 'refundRequested')
        return { ...payment, open: { look: 'requested', cents: 6000 } };
      if (state === 'refunded') return { ...payment, refunded: 6000 };
      if (state === 'refundDeclined')
        return { ...payment, open: { look: 'declined', cents: 6000 } };
      if (
        state === 'refundAwaiting' ||
        state === 'refundApproveRefused' ||
        state === 'refundOwn' ||
        state === 'refundApproveSoirelySilent'
      )
        return { ...payment, open: { look: 'awaiting', cents: payment.taken } };
      if (state === 'refundPaddleSilent')
        return { ...payment, open: { look: 'requested', cents: 6000, unheard: true } };
      if (state === 'refundApprovePaddleSilent')
        return { ...payment, open: { look: 'requested', cents: payment.taken, unheard: true } };
      if (state === 'refundNotMade') return { ...payment, open: { look: 'unmade', cents: 6000 } };
    }
    if (invoice.id === PACK && state === 'refunded') return { ...payment, refunded: payment.taken };

    return payment;
  });
}

export function sampleRefundAsked(state: SupportRefundState | null): RefundAsked[] {
  if (
    state !== 'refundAwaiting' &&
    state !== 'refundApproveRefused' &&
    state !== 'refundOwn' &&
    state !== 'refundApproveSoirelySilent'
  )
    return [];

  return [
    {
      id: 'r1',
      invoiceId: OCTOBER,
      number: '2026-10-0291',
      cents: 24_900,
      currency: 'USD',
      agent: state === 'refundOwn' ? AGENT : OTHER_AGENT,
      reason: REFUND_REASONS.big,
      at: state === 'refundOwn' ? '2026-12-11T10:38:00Z' : '2026-12-11T09:52:00Z',
    },
  ];
}

const NAMES: Record<SupportRefundState, string> = {
  refund: 'Refund on invoice 2026-10-0291 ($249): Part, $60, with a reason',
  refundInvalid: 'Refund refused before asking: $300 is above the $249 left, no reason',
  refundRequested: 'Refund requested · $60: no Refund until Paddle’s webhook answers',
  refunded: 'Refunded (the $40 payment) and Partly refunded · $60, Refund still offered',
  refundRefused: 'Paddle refuses on asking: its reason in the dialog, nothing changed',
  refundInFlight:
    'Refund already asked for by another agent: the API’s 409 in the dialog, nothing saved',
  refundDeclined: 'Refund declined · $60 by Paddle’s webhook, Refund offered again',
  refundAwaiting: 'Awaiting approval · $249, another agent’s: Approve, Decline with a reason',
  refundApproveRefused:
    'Paddle refuses an approved refund: its reason in Approve’s confirm, still awaiting approval',
  refundOwn: 'Your own refund awaiting approval: no Approve, Withdraw',
  refundEur: 'In euros: Casa Lumen’s €20 payment; above €92.23 waits (USD 100 at the ECB rate)',
  refundNoBilling: 'Staff without the billing permission: the web’s not-found page',
  refundPaddleSilent:
    'Paddle’s answer lost on Refund: Refund requested · $60 with the notice, no Refund (sc-166197)',
  refundApprovePaddleSilent:
    'Paddle’s answer lost on Approve: off Awaiting approval, Refund requested · $249 with the notice (sc-166197)',
  refundNotMade: 'Refund not made · $60: Paddle held none, Refund offered again (sc-166197)',
  refundSoirelySilent:
    'Soirely’s own answer lost: the dialog stays open with its line; Refund again asks nothing twice (sc-166197)',
  refundApproveSoirelySilent:
    'Soirely’s own answer lost on Approve: the confirm stays open with its line (sc-166197)',
};

const UNHEARD_STATES: readonly SupportRefundState[] = [
  'refundPaddleSilent',
  'refundApprovePaddleSilent',
  'refundNotMade',
  'refundSoirelySilent',
  'refundApproveSoirelySilent',
];

export const supportRefundAt = (state: SupportRefundState) =>
  `/demo/support/billing?state=${state}`;

export const SUPPORT_REFUND_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Refunds on Billing in the support console (sc-147456)',
    states: SUPPORT_REFUND_STATES.filter((state) => !UNHEARD_STATES.includes(state)).map(
      (state) => ({ to: supportRefundAt(state), name: NAMES[state] }),
    ),
  },
  {
    name: 'A refund whose answer is lost (sc-166197)',
    states: UNHEARD_STATES.map((state) => ({ to: supportRefundAt(state), name: NAMES[state] })),
  },
];
