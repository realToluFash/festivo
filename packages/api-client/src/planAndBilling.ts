import type { SubscriptionStatus } from './client.ts';
import { PLANS, isPlan, type Plan } from './planChange.ts';

export type ImmediateCancellation =
  { kind: 'dated'; day: string; zone: string } | { kind: 'undated' };

/** Your plan's card (sc-3934): `price` only for an interval a provider bills; `invoiced` when paid by invoice (sc-613). */
export interface BillingPlan {
  plan: Plan;
  status: SubscriptionStatus;
  invoiced: boolean;
  interval: 'month' | 'year' | null;
  /** In the currency's minor unit, excluding tax. */
  price: { amount: number; currency: string } | null;
  periodEnd: string | null;
  /** The organisation's, in which the renewal and the contract's end name their day. */
  timeZone: string;
  /** Changed only by talking to Soirely: invoiced, or put by hand on a plan sold by contract (sc-3935). */
  onContract: boolean;
  /** A staff-given Enterprise trial, ending at `periodEnd` (sc-147457); it also reads as `onContract`. */
  trial: boolean;
  /** On Enterprise under a contract set up during a trial, until the contract's first day (sc-147457): paid by invoice, with no end date shown. */
  awaitsTerm: boolean;
  /** A paid plan the provider bills and the catalogue sells through its checkout. */
  selfServe: boolean;
  /** False where the provider cannot sell plans (sc-3940): Free there reads so, with Talk to us in place of Change plan. */
  sold: boolean;
  /** The downgrade or cancellation waiting for the period to end. */
  scheduled: { plan: Plan; at: string } | null;
  immediateCancellation?: ImmediateCancellation | null;
  movedFromAgency?: boolean;
}

/** A hard limit's count against what the plan allows; `allowed` is null when unlimited. */
export interface BillingCount {
  used: number;
  allowed: number | null;
}

/** A metered kind in the period: `included` is null when unlimited, `fromCredits` what the meter took from credits. */
export interface BillingMetered {
  used: number;
  included: number | null;
  fromCredits: number;
}

/** What a paid message was for (sc-134121), in the order Usage this period lists them. */
export const USAGE_LINES = [
  'guests',
  'reminders',
  'cues',
  'staff_link',
  'briefing',
  'other',
] as const;

export type UsageLine = (typeof USAGE_LINES)[number];

/** SMS or WhatsApp: `sent` counts the parts or messages sent beyond the plan, never credits, and `lines` splits it by what they were for, every line present, adding up to it. */
export interface BillingPaid {
  used: number;
  included: number | null;
  sent: number;
  lines: { line: UsageLine; sent: number }[];
}

/** Usage this period's card (sc-3934); `periodEnd` is the instant the next period starts. */
export interface BillingUsage {
  periodStart: string;
  periodEnd: string;
  timeZone: string;
  liveEvents: BillingCount;
  teamSeats: BillingCount;
  /** `plan` is false when the plan sets no allowance and `allowed` is the event ceiling (sc-3930). */
  peoplePerEvent: {
    largest: { name: string; people: number } | null;
    allowed: number;
    plan: boolean;
  };
  email: BillingMetered;
  sms: BillingPaid;
  whatsapp: BillingPaid;
  assistantDrafts: BillingMetered;
  storageBytes: BillingMetered;
}

export type RisingUnit =
  'email' | 'assistant_draft' | 'assistant_question' | 'assistant_floor_plan' | 'sms' | 'whatsapp';

export interface CreditRise {
  unit: RisingUnit;
  country: string | null;
  category: string | null;
  from: number;
  to: number;
}

/** A credit pack as sold to the account, its price in the account's currency's minor unit (sc-3932). */
export interface CreditPack {
  credits: number;
  price: number;
}

/** Where the buyer's tab stands with a pack: waiting until the provider's word (sc-3932). */
export type CreditPackStatus = 'waiting' | 'bought' | 'failed';

/** A channel a day's use line names (sc-99054); email and storage never take credits, so never make one. */
export type CreditChannel = 'whatsapp' | 'sms' | 'ai_request' | 'floor_plan';

/** One line of the credits list (sc-99054): an entry, or a day's use of one channel summed. A refund adds to the balance when support credits back use, and takes away when a pack's payment is refunded; a move adds on the account the credits arrive at and takes away on the one they leave. */
export type CreditLine = { key: string; at: string; credits: number } & (
  | {
      kind:
        | 'bought'
        | 'included'
        | 'lapsed'
        | 'refunded'
        | 'granted'
        | 'moved'
        | 'reversed'
        | 'restored';
    }
  | { kind: 'used'; channel: CreditChannel; units: number }
);

/** A page of All credit entries (sc-99054): `next` names where the following page starts, null on the last. */
export interface CreditLinePage {
  timeZone: string;
  lines: CreditLine[];
  next: string | null;
}

/** Credits' card (sc-3934): the balance, what each period includes, and a rise announced and not yet in force. The packs are none where they are not sold (sc-3932). */
export interface BillingCredits {
  balance: number;
  currency: string;
  packs: CreditPack[];
  includedEachPeriod: number;
  rise: { effectiveFrom: string; units: CreditRise[] } | null;
  /** How many organisations the billing account pays for now (sc-3944). */
  organisations: number;
  /** The organisation's, which dates each line (sc-99054). */
  timeZone: string;
  /** The last 10, read with the balance so the two always agree (sc-99054). */
  lines: CreditLine[];
  more: boolean;
  /** The earliest day a loaded WhatsApp rate card raises a rate a send would be charged (sc-149077). */
  whatsAppRise: string | null;
}

export type MessageRateKey = 'sms' | 'utility' | 'marketing';

/** One rate in Message rates (sc-149077): `credits` null where the rule prices it; each coming change, earliest first. */
export interface MessageRate {
  credits: number | null;
  changes: { from: string; credits: number | null }[];
}

/** Message rates (sc-149077): every country's three rates, opening on the organisation's country. */
export interface MessageRates {
  country: string;
  timeZone: string;
  providerMicroDollarsPerCredit: number;
  rates: Record<string, Record<MessageRateKey, MessageRate>>;
  whatsAppRise: string | null;
}

export type PaymentMethodKind = 'card' | 'paypal' | 'apple_pay' | 'google_pay' | string;

/** The billing account (sc-3927, sc-3933): a card's brand is null when the provider names none. */
export interface BillingAccount {
  currency: string;
  countryCode: string;
  creditBalance: number;
  paymentMethod: {
    type: PaymentMethodKind;
    brand: string | null;
    last4: string | null;
    expiryMonth: number | null;
    expiryYear: number | null;
  } | null;
  /** How many organisations it pays for now (sc-3944). */
  organisations: number;
}

const record = (value: unknown): Record<string, unknown> =>
  value != null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const whole = (value: unknown): number => (typeof value === 'number' ? value : 0);
const wholeOrNull = (value: unknown): number | null => (typeof value === 'number' ? value : null);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function shapeError(path: string, controller: string): Error {
  return new Error(
    `The API answered ${path} in a shape this client does not know. Check ${controller} in services/api.`,
  );
}

export function asBillingPlan(raw: unknown): BillingPlan {
  const body = record(raw);
  const plan = body.plan;
  const status = body.status;
  if (!isPlan(plan) || typeof status !== 'string')
    throw shapeError('/api/orgs/{id}/billing/plan', 'PlanAndBillingController');
  const price = record(body.price);
  const interval = body.interval === 'month' || body.interval === 'year' ? body.interval : null;

  return {
    plan,
    status: status as SubscriptionStatus,
    invoiced: body.invoiced === true,
    interval,
    price:
      typeof price.amount === 'number' && typeof price.currency === 'string'
        ? { amount: price.amount, currency: price.currency }
        : null,
    periodEnd: textOrNull(body.periodEnd),
    timeZone: textOrNull(body.timeZone) ?? 'UTC',
    onContract: body.onContract === true,
    trial: body.trial === true,
    awaitsTerm: body.awaitsTerm === true,
    selfServe: body.selfServe === true,
    sold: body.sold !== false,
    scheduled: asScheduled(body.scheduled),
    immediateCancellation: asImmediateCancellation(body.immediateCancellation),
    ...(body.movedFromAgency === true ? { movedFromAgency: true } : {}),
  };
}

function asImmediateCancellation(raw: unknown): ImmediateCancellation | null {
  const { kind, day, zone } = record(raw);
  if (kind === 'undated') return { kind };
  if (kind === 'dated' && typeof day === 'string' && typeof zone === 'string') {
    return { kind, day, zone };
  }

  return null;
}

function asScheduled(raw: unknown): BillingPlan['scheduled'] {
  const body = record(raw);
  const plan = body.plan;

  return isPlan(plan) && typeof body.at === 'string' ? { plan, at: body.at } : null;
}

const asCount = (raw: unknown): BillingCount => {
  const body = record(raw);

  return { used: whole(body.used), allowed: wholeOrNull(body.allowed) };
};

const asMetered = (raw: unknown): BillingMetered => {
  const body = record(raw);

  return {
    used: whole(body.used),
    included: wholeOrNull(body.included),
    fromCredits: whole(body.fromCredits),
  };
};

const asPaid = (raw: unknown): BillingPaid => {
  const body = record(raw);
  const lines = Array.isArray(body.lines) ? body.lines.map(record) : [];

  return {
    used: whole(body.used),
    included: wholeOrNull(body.included),
    sent: whole(body.sent),
    lines: USAGE_LINES.map((line) => ({
      line,
      sent: whole(lines.find((one) => one.line === line)?.sent),
    })),
  };
};

export function asBillingUsage(raw: unknown): BillingUsage {
  const body = record(raw);
  if (typeof body.periodStart !== 'string' || typeof body.periodEnd !== 'string')
    throw shapeError('/api/orgs/{id}/billing/usage', 'PlanAndBillingController');
  const people = record(body.peoplePerEvent);
  const largest = record(people.largest);

  return {
    periodStart: body.periodStart,
    periodEnd: body.periodEnd,
    timeZone: textOrNull(body.timeZone) ?? 'UTC',
    liveEvents: asCount(body.liveEvents),
    teamSeats: asCount(body.teamSeats),
    peoplePerEvent: {
      largest:
        typeof largest.name === 'string'
          ? { name: largest.name, people: whole(largest.people) }
          : null,
      allowed: whole(people.allowed),
      plan: people.plan === true,
    },
    email: asMetered(body.email),
    sms: asPaid(body.sms),
    whatsapp: asPaid(body.whatsapp),
    assistantDrafts: asMetered(body.assistantDrafts),
    storageBytes: asMetered(body.storageBytes),
  };
}

const UNITS: readonly RisingUnit[] = [
  'email',
  'assistant_draft',
  'assistant_question',
  'assistant_floor_plan',
  'sms',
  'whatsapp',
];

export function asBillingCredits(raw: unknown): BillingCredits {
  const body = record(raw);
  if (typeof body.balance !== 'number')
    throw shapeError('/api/orgs/{id}/billing/credits', 'PlanAndBillingController');
  const rise = record(body.rise);
  const units = Array.isArray(rise.units) ? rise.units.map(record) : [];

  const packs = Array.isArray(body.packs) ? body.packs.map(record) : [];

  return {
    balance: body.balance,
    currency: typeof body.currency === 'string' ? body.currency : 'USD',
    packs: packs.flatMap((pack) =>
      typeof pack.credits === 'number' && typeof pack.price === 'number'
        ? [{ credits: pack.credits, price: pack.price }]
        : [],
    ),
    includedEachPeriod: whole(body.includedEachPeriod),
    organisations: typeof body.organisations === 'number' ? body.organisations : 1,
    timeZone: typeof body.timeZone === 'string' ? body.timeZone : 'UTC',
    lines: creditLinesOf(body.lines),
    more: body.more === true,
    whatsAppRise: textOrNull(body.whatsAppRise),
    rise:
      typeof rise.effectiveFrom === 'string'
        ? {
            effectiveFrom: rise.effectiveFrom,
            units: units.flatMap((unit) => {
              const kind = UNITS.find((one) => one === unit.unit);

              return kind == null
                ? []
                : [
                    {
                      unit: kind,
                      country: textOrNull(unit.country),
                      category: textOrNull(unit.category),
                      from: whole(unit.from),
                      to: whole(unit.to),
                    },
                  ];
            }),
          }
        : null,
  };
}

export function asBillingAccount(raw: unknown): BillingAccount {
  const body = record(raw);
  if (typeof body.currency !== 'string')
    throw shapeError('/api/orgs/{id}/billing-account', 'BillingAccountController');
  const method = body.paymentMethod == null ? null : record(body.paymentMethod);

  return {
    currency: body.currency,
    countryCode: textOrNull(body.countryCode) ?? '',
    creditBalance: whole(body.creditBalance),
    paymentMethod:
      method == null || typeof method.type !== 'string'
        ? null
        : {
            type: method.type,
            brand: textOrNull(method.brand),
            last4: textOrNull(method.last4),
            expiryMonth: wholeOrNull(method.expiryMonth),
            expiryYear: wholeOrNull(method.expiryYear),
          },
    organisations: typeof body.organisations === 'number' ? body.organisations : 1,
  };
}

/** A row's line on On this account (sc-3944): joining at its renewal, once its open payment is settled, or paying separately from a date. */
export type AccountLine =
  { kind: 'joins'; at: string } | { kind: 'joinsOpen' } | { kind: 'leaves'; at: string } | null;

/** What the reader may press on a row; the API decides. */
export type AccountAction = 'paySeparately' | 'cancelJoin' | 'keep';

export interface AccountOrganisation {
  id: string;
  name: string;
  plan: Plan;
  here: boolean;
  line: AccountLine;
  action: AccountAction | null;
  /** Its next renewal, the date a Pay separately takes effect; null when nothing renews it. */
  renews: string | null;
}

/** What stands where Add an organisation would. */
export type AccountAddPlace = 'add' | 'needsMethod' | 'settleFirst' | 'none';

/** On this account (sc-3944): the organisations one billing account pays for, and those joining it. */
export interface BillingAccountOrganisations {
  currency: string;
  timeZone: string;
  add: AccountAddPlace;
  organisations: AccountOrganisation[];
}

export interface AccountPrice {
  amount: number;
  currency: string;
  interval: 'month' | 'year';
}

/** An organisation the reader may add: `joinsAt` is null on Free (it joins now) and with an open payment (after it). */
export interface AccountCandidate {
  id: string;
  name: string;
  plan: Plan;
  open: boolean;
  joinsAt: string | null;
  price: AccountPrice | null;
  priceHere: AccountPrice | null;
}

const ADD_PLACES: readonly AccountAddPlace[] = ['add', 'needsMethod', 'settleFirst', 'none'];
const ACTIONS: readonly AccountAction[] = ['paySeparately', 'cancelJoin', 'keep'];

export function asAccountLine(raw: unknown): AccountLine {
  const line = record(raw);
  if (line.kind === 'joinsOpen') return { kind: 'joinsOpen' };
  if ((line.kind === 'joins' || line.kind === 'leaves') && typeof line.at === 'string')
    return { kind: line.kind, at: line.at };

  return null;
}

function asAccountPrice(raw: unknown): AccountPrice | null {
  const price = record(raw);

  return typeof price.amount === 'number' &&
    typeof price.currency === 'string' &&
    (price.interval === 'month' || price.interval === 'year')
    ? { amount: price.amount, currency: price.currency, interval: price.interval }
    : null;
}

export function asBillingAccountOrganisations(raw: unknown): BillingAccountOrganisations {
  const body = record(raw);
  if (typeof body.currency !== 'string' || !Array.isArray(body.organisations))
    throw shapeError(
      '/api/orgs/{id}/billing/account/organisations',
      'AccountOrganisationsController',
    );

  return {
    currency: body.currency,
    timeZone: textOrNull(body.timeZone) ?? 'UTC',
    add: ADD_PLACES.find((place) => place === body.add) ?? 'none',
    organisations: body.organisations.flatMap((one): AccountOrganisation[] => {
      const row = record(one);
      const plan = PLANS.find((known) => known === row.plan);
      if (typeof row.id !== 'string' || typeof row.name !== 'string' || plan == null) return [];

      return [
        {
          id: row.id,
          name: row.name,
          plan,
          here: row.here === true,
          line: asAccountLine(row.line),
          action: ACTIONS.find((action) => action === row.action) ?? null,
          renews: textOrNull(row.renews),
        },
      ];
    }),
  };
}

export function asAccountCandidates(raw: unknown): AccountCandidate[] {
  const body = record(raw);
  if (!Array.isArray(body.organisations))
    throw shapeError('/api/orgs/{id}/billing/account/candidates', 'AccountOrganisationsController');

  return body.organisations.flatMap((one): AccountCandidate[] => {
    const row = record(one);
    const plan = PLANS.find((known) => known === row.plan);
    if (typeof row.id !== 'string' || typeof row.name !== 'string' || plan == null) return [];

    return [
      {
        id: row.id,
        name: row.name,
        plan,
        open: row.open === true,
        joinsAt: textOrNull(row.joinsAt),
        price: asAccountPrice(row.price),
        priceHere: asAccountPrice(row.priceHere),
      },
    ];
  });
}

export type PaymentTerms = 'net_15' | 'net_30' | 'net_45' | 'net_60';

/** Plan and billing on a contract (sc-613): the running term as the customer agreed it, `price` after any discount, which is never shown. `today` is the organisation's day. */
export interface BillingContract {
  today: string;
  contract: {
    startsOn: string;
    endsOn: string;
    price: number;
    currency: string;
    paymentTerms: PaymentTerms;
    purchaseOrder: string | null;
    billingContacts: string[];
  } | null;
}

const TERMS: readonly PaymentTerms[] = ['net_15', 'net_30', 'net_45', 'net_60'];

export function asBillingContract(raw: unknown): BillingContract {
  const body = record(raw);
  const contract = body.contract == null ? null : record(body.contract);
  if (typeof body.today !== 'string')
    throw shapeError('/api/orgs/{id}/billing/contract', 'ContractController');

  return {
    today: body.today,
    contract:
      contract == null
        ? null
        : {
            startsOn: textOrNull(contract.startsOn) ?? '',
            endsOn: textOrNull(contract.endsOn) ?? '',
            price: whole(contract.price),
            currency: textOrNull(contract.currency) ?? 'USD',
            paymentTerms: TERMS.find((one) => one === contract.paymentTerms) ?? 'net_30',
            purchaseOrder: textOrNull(contract.purchaseOrder),
            billingContacts: Array.isArray(contract.billingContacts)
              ? contract.billingContacts.filter((one): one is string => typeof one === 'string')
              : [],
          },
  };
}

export interface StaffContractForm {
  organisation: { id: string; name: string };
  currency: string;
  catalogueVersion: string;
  staff: string;
  foundingOffer: {
    lastStart: string | null;
    hadContract: boolean;
    monthlyPrice: number | null;
    annualPrice: number | null;
  };
}

export function asStaffContractForm(raw: unknown): StaffContractForm {
  const body = record(raw);
  const organisation = record(body.organisation);
  if (typeof organisation.id !== 'string' || typeof body.currency !== 'string')
    throw shapeError('/api/support/organisations/{id}/contract', 'StaffContractController');

  const foundingOffer = record(body.foundingOffer);

  return {
    organisation: { id: organisation.id, name: textOrNull(organisation.name) ?? '' },
    currency: body.currency,
    catalogueVersion: textOrNull(body.catalogueVersion) ?? '',
    staff: textOrNull(body.staff) ?? '',
    foundingOffer: {
      lastStart: textOrNull(foundingOffer.lastStart),
      hadContract: foundingOffer.hadContract === true,
      monthlyPrice: wholeOrNull(foundingOffer.monthlyPrice),
      annualPrice: wholeOrNull(foundingOffer.annualPrice),
    },
  };
}

/** The staff form as sent: amounts as typed, an empty discount for none. */
export interface ContractSetUp {
  startsOn: string;
  endsOn: string;
  price: string;
  discount: string | null;
  discountReason: string | null;
  paymentTerms: PaymentTerms;
  purchaseOrder: string | null;
  billingContacts: string[];
  reason: string;
}

const LINE_KINDS = [
  'bought',
  'included',
  'lapsed',
  'refunded',
  'granted',
  'moved',
  'reversed',
  'restored',
] as const;
const CHANNELS: readonly CreditChannel[] = ['whatsapp', 'sms', 'ai_request', 'floor_plan'];

export function creditLinesOf(raw: unknown): CreditLine[] {
  return (Array.isArray(raw) ? raw.map(record) : []).flatMap((line): CreditLine[] => {
    if (
      typeof line.key !== 'string' ||
      typeof line.at !== 'string' ||
      typeof line.credits !== 'number'
    )
      return [];
    const base = { key: line.key, at: line.at, credits: line.credits };
    if (line.kind === 'used') {
      const channel = CHANNELS.find((one) => one === line.channel);

      return channel == null ? [] : [{ ...base, kind: 'used', channel, units: whole(line.units) }];
    }
    const kind = LINE_KINDS.find((one) => one === line.kind);

    return kind == null ? [] : [{ ...base, kind }];
  });
}

export function asCreditLinePage(raw: unknown): CreditLinePage {
  const body = record(raw);
  if (!Array.isArray(body.lines))
    throw shapeError('/api/orgs/{id}/billing/credits/entries', 'PlanAndBillingController');

  return {
    timeZone: typeof body.timeZone === 'string' ? body.timeZone : 'UTC',
    lines: creditLinesOf(body.lines),
    next: typeof body.next === 'string' ? body.next : null,
  };
}

const RATE_KEYS: readonly MessageRateKey[] = ['sms', 'utility', 'marketing'];

const creditsOrNull = (raw: unknown): number | null => (typeof raw === 'number' ? raw : null);

function asMessageRate(raw: unknown): MessageRate {
  const rate = record(raw);
  const changes = Array.isArray(rate.changes) ? rate.changes.map(record) : [];

  return {
    credits: creditsOrNull(rate.credits),
    changes: changes.flatMap((change) =>
      typeof change.from === 'string'
        ? [{ from: change.from, credits: creditsOrNull(change.credits) }]
        : [],
    ),
  };
}

export function asMessageRates(raw: unknown): MessageRates {
  const body = record(raw);
  if (typeof body.country !== 'string' || typeof body.providerMicroDollarsPerCredit !== 'number')
    throw shapeError('/api/orgs/{id}/billing/message-rates', 'PlanAndBillingController');
  const rates = record(body.rates);

  return {
    country: body.country,
    timeZone: typeof body.timeZone === 'string' ? body.timeZone : 'UTC',
    providerMicroDollarsPerCredit: body.providerMicroDollarsPerCredit,
    rates: Object.fromEntries(
      Object.entries(rates).map(([country, raw]) => {
        const three = record(raw);

        return [
          country,
          Object.fromEntries(RATE_KEYS.map((key) => [key, asMessageRate(three[key])])) as Record<
            MessageRateKey,
            MessageRate
          >,
        ];
      }),
    ),
    whatsAppRise: textOrNull(body.whatsAppRise),
  };
}
