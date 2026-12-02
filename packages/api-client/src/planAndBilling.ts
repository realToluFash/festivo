import type { Plan, SubscriptionStatus } from './client.ts';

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
  /** A paid plan the provider bills and the catalogue sells through its checkout. */
  selfServe: boolean;
  /** False where the provider cannot sell plans (sc-3940): Free there reads so, with Talk to us in place of Change plan. */
  sold: boolean;
  /** The downgrade or cancellation waiting for the period to end. */
  scheduled: { plan: Plan; at: string } | null;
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
  sms: BillingMetered;
  whatsapp: BillingMetered;
  assistantDrafts: BillingMetered;
  storageBytes: BillingMetered;
}

export type RisingUnit = 'email' | 'assistant_draft' | 'assistant_question' | 'sms' | 'whatsapp';

export interface CreditRise {
  unit: RisingUnit;
  country: string | null;
  category: string | null;
  from: number;
  to: number;
}

/** Credits' card (sc-3934): the balance, what each period includes, and a rise announced and not yet in force. */
export interface BillingCredits {
  balance: number;
  includedEachPeriod: number;
  rise: { effectiveFrom: string; units: CreditRise[] } | null;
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
  if ((plan !== 'free' && plan !== 'enterprise') || typeof status !== 'string')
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
    selfServe: body.selfServe === true,
    sold: body.sold !== false,
    scheduled: asScheduled(body.scheduled),
  };
}

function asScheduled(raw: unknown): BillingPlan['scheduled'] {
  const body = record(raw);
  const plan = body.plan;

  return (plan === 'free' || plan === 'enterprise') && typeof body.at === 'string'
    ? { plan, at: body.at }
    : null;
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
    sms: asMetered(body.sms),
    whatsapp: asMetered(body.whatsapp),
    assistantDrafts: asMetered(body.assistantDrafts),
    storageBytes: asMetered(body.storageBytes),
  };
}

const UNITS: readonly RisingUnit[] = [
  'email',
  'assistant_draft',
  'assistant_question',
  'sms',
  'whatsapp',
];

export function asBillingCredits(raw: unknown): BillingCredits {
  const body = record(raw);
  if (typeof body.balance !== 'number')
    throw shapeError('/api/orgs/{id}/billing/credits', 'PlanAndBillingController');
  const rise = record(body.rise);
  const units = Array.isArray(rise.units) ? rise.units.map(record) : [];

  return {
    balance: body.balance,
    includedEachPeriod: whole(body.includedEachPeriod),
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
  };
}

export type PaymentTerms = 'net_15' | 'net_30' | 'net_45' | 'net_60';

export type ContractInvoiceStatus = 'due' | 'paid' | 'past_due';

/** One of the provider's invoices for a contract (sc-613); amounts in the minor unit, days in the organisation's zone. */
export interface ContractInvoice {
  id: string;
  issuedOn: string;
  dueOn: string;
  total: number;
  owed: number;
  currency: string;
  status: ContractInvoiceStatus;
}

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
  invoices: ContractInvoice[];
}

const TERMS: readonly PaymentTerms[] = ['net_15', 'net_30', 'net_45', 'net_60'];
const INVOICE_STATUSES: readonly ContractInvoiceStatus[] = ['due', 'paid', 'past_due'];

export function asBillingContract(raw: unknown): BillingContract {
  const body = record(raw);
  const contract = body.contract == null ? null : record(body.contract);
  if (typeof body.today !== 'string' || !Array.isArray(body.invoices))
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
    invoices: body.invoices.map((one: unknown) => {
      const invoice = record(one);

      return {
        id: textOrNull(invoice.id) ?? '',
        issuedOn: textOrNull(invoice.issuedOn) ?? '',
        dueOn: textOrNull(invoice.dueOn) ?? '',
        total: whole(invoice.total),
        owed: whole(invoice.owed),
        currency: textOrNull(invoice.currency) ?? 'USD',
        status: INVOICE_STATUSES.find((status) => status === invoice.status) ?? 'due',
      };
    }),
  };
}

/** What the staff contract form opens with (sc-613): the list price is the plans catalogue's yearly one, null when it has none in the currency. */
export interface StaffContractForm {
  organisation: { id: string; name: string };
  currency: string;
  catalogueVersion: string;
  listPrice: number | null;
  staff: string;
}

export function asStaffContractForm(raw: unknown): StaffContractForm {
  const body = record(raw);
  const organisation = record(body.organisation);
  if (typeof organisation.id !== 'string' || typeof body.currency !== 'string')
    throw shapeError('/api/support/organisations/{id}/contract', 'StaffContractController');

  return {
    organisation: { id: organisation.id, name: textOrNull(organisation.name) ?? '' },
    currency: body.currency,
    catalogueVersion: textOrNull(body.catalogueVersion) ?? '',
    listPrice: wholeOrNull(body.listPrice),
    staff: textOrNull(body.staff) ?? '',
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
