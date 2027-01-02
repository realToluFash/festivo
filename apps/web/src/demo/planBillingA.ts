import type { Meter, PlanKey } from './comparePlans.ts';
import type { Lang } from './credits.ts';
import type { Method } from './billing.ts';
import type { DemoLink } from './settings.ts';
import { EVENTS } from './today.ts';
import { BA_STATES, ORGS, baStartOf } from './billingAccount.ts';
import { CEILING } from './eventCeiling.ts';
import { RATES_STATES } from './messageRates.ts';
import { TI_STATES } from './taxInvoices.ts';

export const A_STATES = [
  'a',
  'a-yearly',
  'a-free',
  'a-contract',
  'a-contract-13-dec',
  'trial',
  'trial-13-dec',
  'a-not-sold',
  'a-failed',
  'a-overdue',
  'a-read-only',
  'a-free-full',
  'a-ent-full',
  'a-ent-one',
  'a-ent-zero',
  'a-no-event',
  'a-storage-edge',
  'a-rise',
  'a-brandless',
  'a-paypal',
  'a-other',
  'a-update-failed',
  'a-plan-failed',
  'a-usage-failed',
  'a-lines-other',
  'a-credits-failed',
  'a-method-failed',
  'a-two-failed',
  'a-loading',
  'a-nothing',
  'a-arrived',
  ...TI_STATES,
  ...BA_STATES,
  ...RATES_STATES,
] as const;

export type AState = (typeof A_STATES)[number];

export function aStateOf(raw: string | null): AState | null {
  return A_STATES.find((state) => state === raw) ?? null;
}

export type CardKey = 'plan' | 'usage' | 'credits' | 'method';

export type Standing = 'active' | 'past_due' | 'read_only';

export type Rule = 'full' | 'credits' | 'waits' | 'warns';

/** sc-134121's six lines, in the AC's order: what the credits paid for. */
export const LINE_KEYS = ['guests', 'reminders', 'cues', 'staffLink', 'briefing', 'other'] as const;

export type LineKey = (typeof LINE_KEYS)[number];

export type SentLines = Readonly<Record<LineKey, number>>;

const NONE: SentLines = { guests: 0, reminders: 0, cues: 0, staffLink: 0, briefing: 0, other: 0 };

export interface Usage {
  liveEvents: number;
  seats: number;
  /** The live or draft event with the most people, or none. */
  largest: { people: number; event: string } | null;
  emails: number;
  sms: number;
  whatsapp: number;
  /** What each row's sent-from-credits count was for; each adds up to its row. */
  lines: { sms: SentLines; whatsapp: SentLines };
  drafts: number;
  bytes: number;
}

export interface Sample {
  plan: PlanKey;
  sold: boolean;
  /** On a staff-given Enterprise trial, the day it ends (sc-147457); null otherwise. */
  trialEnds: string | null;
  source: 'card' | 'invoice';
  period: 'month' | 'year';
  standing: Standing;
  renews: string;
  start: string;
  end: string;
  usage: Usage;
  balance: number;
  rise: boolean;
  method: Method | null;
  failed: readonly CardKey[];
  /** Whether the provider's hosted page opens when Update is pressed. */
  opens: boolean;
  page: 'loaded' | 'loading' | 'nothing';
}

const GB = 1_000_000_000;

const ENTERPRISE_USE: Usage = {
  liveEvents: 3,
  seats: 7,
  largest: { people: 412, event: 'Adaeze & Tunde’s wedding' },
  emails: 1840,
  sms: 126,
  whatsapp: 318,
  lines: {
    sms: { guests: 58, reminders: 24, cues: 12, staffLink: 18, briefing: 14, other: 0 },
    whatsapp: { guests: 196, reminders: 64, cues: 0, staffLink: 27, briefing: 31, other: 0 },
  },
  drafts: 63,
  bytes: 18.4 * GB,
};

const FREE_USE: Usage = {
  liveEvents: 1,
  seats: 2,
  largest: { people: 64, event: 'Adaeze & Tunde’s wedding' },
  emails: 212,
  sms: 0,
  whatsapp: 14,
  lines: { sms: NONE, whatsapp: { ...NONE, guests: 10, reminders: 4 } },
  drafts: 3,
  bytes: 1.6 * GB,
};

const ENDED_USE: Usage = { ...FREE_USE, largest: { people: 64, event: EVENTS.ireti.name } };

/** sc-222725: on Free and read-only for the ended Enterprise contract's invoice. */
export function isEnded(state: AState): boolean {
  return state === 'invoices-contract-ended' || state === 'invoices-contract-ended-unsold';
}

const FREE_FULL: Usage = {
  liveEvents: 2,
  seats: 3,
  largest: { people: 100, event: 'Adaeze & Tunde’s wedding' },
  emails: 486,
  sms: 9,
  whatsapp: 40,
  lines: { sms: { ...NONE, guests: 6, cues: 3 }, whatsapp: { ...NONE, guests: 28, reminders: 12 } },
  drafts: 7,
  bytes: 2.4 * GB,
};

const CARD = { kind: 'card', brand: 'visa', last4: '5556', month: 3, year: 2030 } as const;

const BASE: Sample = {
  plan: 'enterprise',
  sold: true,
  trialEnds: null,
  source: 'card',
  period: 'month',
  standing: 'active',
  renews: '2026-12-02',
  start: '2026-11-02',
  end: '2026-12-01',
  usage: ENTERPRISE_USE,
  balance: 2140,
  rise: false,
  method: CARD,
  failed: [],
  opens: true,
  page: 'loaded',
};

/** sc-3944's frames from Acme Events: its own plan (yearly, renewing on its date), period and usage, with the account's one balance and one method. */
const FROM_ACME: Sample = {
  ...BASE,
  period: 'year',
  renews: ORGS.acme.renews,
  start: '2026-11-20',
  end: '2026-12-19',
  usage: {
    ...ENTERPRISE_USE,
    liveEvents: 2,
    seats: 4,
    largest: { people: 180, event: 'Acme product launch' },
  },
};

/** sc-191502's contract and trial period end, read either side of a day boundary at 11:15 UTC. */
const DAY_BOUNDARY = '2026-12-13';

const PAST_DUE = { start: '2026-11-26', end: '2026-12-25', renews: '2026-12-26' } as const;

export function sampleOf(state: AState): Sample {
  const free = { plan: 'free', usage: FREE_USE, balance: 50, method: null } as const;
  if (baStartOf(state).here === ORGS.acme.id) return FROM_ACME;
  if (baStartOf(state).here === ORGS.ireti.id)
    return state === 'ba-free-left-self'
      ? { ...BASE, ...free }
      : { ...BASE, plan: 'free', usage: FREE_USE };
  switch (state) {
    case 'a-yearly':
      return { ...BASE, period: 'year', renews: '2027-11-02' };
    case 'a-free':
      return { ...BASE, ...free };
    case 'a-contract':
      return { ...BASE, source: 'invoice', renews: '2027-09-30', method: null };
    case 'a-contract-13-dec':
      return { ...BASE, source: 'invoice', renews: DAY_BOUNDARY, method: null };
    case 'trial':
      return { ...BASE, trialEnds: '2027-01-10', method: null, usage: FREE_USE, balance: 50 };
    case 'trial-13-dec':
      return { ...BASE, trialEnds: DAY_BOUNDARY, method: null, usage: FREE_USE, balance: 50 };
    case 'invoices-contract-ended':
      return { ...BASE, ...free, usage: ENDED_USE, standing: 'read_only' };
    case 'invoices-contract-settled':
      return { ...BASE, ...free, usage: ENDED_USE };
    case 'invoices-contract-ended-unsold':
      return { ...BASE, ...free, usage: ENDED_USE, standing: 'read_only', sold: false };
    case 'a-not-sold':
      return { ...BASE, ...free, sold: false };
    case 'a-failed':
      return { ...BASE, ...PAST_DUE, standing: 'past_due' };
    case 'a-overdue':
      return {
        ...BASE,
        standing: 'past_due',
        source: 'invoice',
        renews: '2027-09-30',
        method: null,
      };
    case 'a-read-only':
      return { ...BASE, ...PAST_DUE, standing: 'read_only' };
    case 'a-free-full':
      return { ...BASE, ...free, usage: FREE_FULL, balance: 0 };
    case 'a-ent-full':
      return {
        ...BASE,
        usage: { ...ENTERPRISE_USE, largest: { people: 10_000, event: 'London Design Festival' } },
      };
    case 'a-ent-one':
      return {
        ...BASE,
        usage: { ...ENTERPRISE_USE, largest: { people: 1, event: 'Board dinner' } },
      };
    case 'a-ent-zero':
      return {
        ...BASE,
        usage: { ...ENTERPRISE_USE, largest: { people: 0, event: 'Board dinner' } },
      };
    case 'a-no-event':
      return { ...BASE, ...free, usage: { ...FREE_USE, liveEvents: 0, largest: null } };
    case 'a-storage-edge':
      return { ...BASE, ...free, usage: { ...FREE_USE, bytes: 1.99 * GB } };
    case 'a-rise':
    case 'a-wa-both':
      return { ...BASE, rise: true };
    case 'a-brandless':
      return {
        ...BASE,
        method: { ...CARD, brand: 'unknown', last4: '4242', month: 8, year: 2028 },
      };
    case 'a-paypal':
      return { ...BASE, method: { kind: 'paypal' } };
    case 'a-other':
      return { ...BASE, method: { kind: 'other' } };
    case 'a-update-failed':
      return { ...BASE, opens: false };
    case 'a-plan-failed':
      return { ...BASE, failed: ['plan'] };
    case 'a-usage-failed':
      return { ...BASE, failed: ['usage'] };
    case 'a-lines-other':
      return {
        ...BASE,
        usage: {
          ...ENTERPRISE_USE,
          lines: {
            sms: { guests: 58, reminders: 24, cues: 12, staffLink: 18, briefing: 9, other: 5 },
            whatsapp: {
              guests: 189,
              reminders: 64,
              cues: 0,
              staffLink: 27,
              briefing: 31,
              other: 7,
            },
          },
        },
      };
    case 'a-credits-failed':
      return { ...BASE, failed: ['credits'] };
    case 'a-method-failed':
      return { ...BASE, failed: ['method'] };
    case 'a-two-failed':
      return { ...BASE, failed: ['plan', 'credits'] };
    case 'a-loading':
      return { ...BASE, page: 'loading' };
    case 'a-nothing':
      return { ...BASE, page: 'nothing' };
    default:
      return BASE;
  }
}

/** The page moved to a plan: a paid one always has a payment method. */
export function movedTo(sample: Sample, plan: PlanKey): Sample {
  return { ...sample, plan, method: plan === 'free' ? sample.method : (sample.method ?? CARD) };
}

/** The page on a plan and the counts its comparison and its questions use, so Usage never disagrees with them (sc-190495). */
export function sampleOn(sample: Sample, plan: PlanKey, meter: Meter): Sample {
  const { largest } = meter.overPeople > 0 ? ENTERPRISE_USE : FREE_USE;

  return {
    ...movedTo(sample, plan),
    usage: { ...sample.usage, liveEvents: meter.liveEvents, seats: meter.seats, largest },
  };
}

/** sc-3928's catalogue and sc-3930's ceiling. */
export const ALLOWANCE = {
  free: { liveEvents: 2, seats: 3, people: 100, drafts: 5, storageGb: 2, credits: 50 },
  solo: { liveEvents: 10, seats: 3, people: CEILING, drafts: 25, storageGb: 20, credits: 500 },
  agency: { liveEvents: 30, seats: 10, people: CEILING, drafts: 50, storageGb: 50, credits: 1500 },
  enterprise: {
    liveEvents: null,
    seats: null,
    people: CEILING,
    drafts: 100,
    storageGb: 100,
    credits: 3000,
  },
} as const;

export const PRICE = { month: 249, year: 2490 } as const;

const plural = (n: number, locale: string) => new Intl.PluralRules(locale).select(n);
const num = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n);

export function periodRange(start: string, end: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).formatRange(new Date(`${start}T00:00:00Z`), new Date(`${end}T00:00:00Z`));
}

export function shortDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

const UNITS = [
  { unit: 'terabyte', size: 1e12 },
  { unit: 'gigabyte', size: 1e9 },
  { unit: 'megabyte', size: 1e6 },
] as const;

export function size(bytes: number, locale: string): string {
  const { unit, size: per } = UNITS.find((one) => bytes >= one.size) ?? UNITS[2];
  const value = Math.floor((bytes / per) * 10 + 1e-9) / 10;

  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    maximumFractionDigits: 1,
  }).format(value);
}

export interface Row {
  key: string;
  name: string;
  figure: string;
  line: string | null;
  rule: Rule | null;
  meter: { used: number; of: number } | null;
  over: 'full' | 'allUsed' | null;
  /** sc-134121: under SMS and WhatsApp, the lines with a count, in the AC's order. */
  parts?: readonly Part[];
}

export interface Part {
  key: LineKey;
  name: string;
  count: string;
}

type Words = (typeof A_WORDS)[Lang];

function overOf(rule: Rule, used: number, of: number): Row['over'] {
  if (used < of) return null;

  return rule === 'full' ? 'full' : 'allUsed';
}

export function rowsOf(sample: Sample, lang: Lang, locale: string): Row[] {
  const w = A_WORDS[lang];
  const allow = ALLOWANCE[sample.plan];
  const u = sample.usage;
  const capped = (
    key: string,
    name: string,
    used: number,
    of: number | null,
    figure: (used: number, of: number) => string,
    unlimited: string,
    rule: Rule,
  ): Row =>
    of == null
      ? { key, name, figure: unlimited, line: null, rule, meter: null, over: null }
      : {
          key,
          name,
          figure: figure(used, of),
          line: null,
          rule,
          meter: { used, of },
          over: overOf(rule, used, of),
        };

  return [
    capped(
      'liveEvents',
      w.rows.liveEvents,
      u.liveEvents,
      allow.liveEvents,
      (used, of) => w.liveEventsOf(used, of, locale),
      w.unlimited(w.liveEventsCount(u.liveEvents, locale)),
      'full',
    ),
    capped(
      'seats',
      w.rows.seats,
      u.seats,
      allow.seats,
      (used, of) => w.seatsOf(used, of, locale),
      w.unlimited(w.seatsCount(u.seats, locale)),
      'full',
    ),
    peopleRow(sample, w, locale),
    {
      key: 'email',
      name: w.rows.email,
      figure: w.included(num(u.emails, locale)),
      line: null,
      rule: null,
      meter: null,
      over: null,
    },
    fromCredits('sms', w.rows.sms, u.sms, u.lines.sms, w, locale),
    fromCredits('whatsapp', w.rows.whatsapp, u.whatsapp, u.lines.whatsapp, w, locale),
    {
      key: 'drafts',
      name: w.rows.drafts,
      figure: w.draftsOf(u.drafts, allow.drafts, locale),
      line: null,
      rule: 'credits',
      meter: { used: u.drafts, of: allow.drafts },
      over: overOf('credits', u.drafts, allow.drafts),
    },
    {
      key: 'storage',
      name: w.rows.storage,
      figure: w.storageOf(size(u.bytes, locale), size(allow.storageGb * GB, locale)),
      line: null,
      rule: 'warns',
      meter: { used: u.bytes, of: allow.storageGb * GB },
      over: overOf('warns', u.bytes, allow.storageGb * GB),
    },
  ];
}

function fromCredits(
  key: string,
  name: string,
  sent: number,
  lines: SentLines,
  w: Words,
  locale: string,
): Row {
  return {
    key,
    name,
    figure: w.noneIncluded(num(sent, locale)),
    line: null,
    rule: 'waits',
    meter: null,
    over: null,
    parts: LINE_KEYS.filter((one) => lines[one] > 0).map((one) => ({
      key: one,
      name: w.lines[one],
      count: num(lines[one], locale),
    })),
  };
}

function peopleRow(sample: Sample, w: Words, locale: string): Row {
  const of = ALLOWANCE[sample.plan].people;
  const largest = sample.usage.largest;
  const base = { key: 'people', name: w.rows.people, figure: '', rule: 'full' as const };
  if (largest == null) return { ...base, line: w.upTo(of, locale), meter: null, over: null };
  const over = overOf('full', largest.people, of);
  if (sample.plan === 'free')
    return {
      ...base,
      line: w.largestOf(largest.people, of, largest.event, locale),
      meter: { used: largest.people, of },
      over,
    };

  return { ...base, line: w.largestUpTo(largest.people, of, locale), meter: null, over };
}

export function riseLines(lang: Lang, locale: string): { head: string; units: string[] } {
  const w = A_WORDS[lang];

  return {
    head: w.riseHead(shortDate('2026-12-15', locale)),
    units: [
      w.riseUnit(w.units.smsUk, 8, 10, locale),
      w.riseUnit(w.units.whatsAppBr, 2, 3, locale),
      w.riseUnit(w.units.assistant, 13, 15, locale),
    ],
  };
}

const frCount = (n: number, locale: string, one: string, other: string) => {
  const form = plural(n, locale);

  return `${num(n, locale)} ${form === 'one' ? one : form === 'many' ? `de ${other}` : other}`;
};

const people = (n: number, locale: string, lang: Lang) =>
  lang === 'fr'
    ? frCount(n, locale, 'personne', 'personnes')
    : `${num(n, locale)} ${plural(n, locale) === 'one' ? 'person' : 'people'}`;

/** The board's English and, for length at 320 only, French; `[en]` owns the words and l10n the French. */
export const A_WORDS = {
  en: {
    title: 'Plan and billing',
    yourPlan: 'Your plan',
    enterprise: 'Enterprise',
    free: 'Free',
    monthly: (price: string, date: string) => `${price} a month, renews ${date}`,
    yearly: (price: string, date: string) => `${price} a year, renews ${date}`,
    contractUntil: (date: string) => `Your contract runs until ${date}`,
    contractTalk: 'To change or renew the contract, talk to us.',
    notSold: 'Plans are not available in your country yet.',
    changePlan: 'Change plan',
    switchYearly: 'Switch to yearly',
    talk: 'Talk to us',
    status: {
      failed: 'Payment failed',
      overdue: 'Payment overdue',
      readOnly: 'Read-only',
      trial: 'Trial',
    },
    trialEnds: (date: string) => `Your Enterprise trial ends on ${date}`,
    trialAfter: 'Then the organisation returns to Free. Nothing is deleted.',
    trialTalk: 'To keep Enterprise after the trial, talk to us.',
    trialNeedsNone: 'The trial does not need a payment method.',
    usage: 'Usage this period',
    rows: {
      liveEvents: 'Live events',
      seats: 'Team seats',
      people: 'People per event',
      email: 'Email',
      sms: 'SMS',
      whatsapp: 'WhatsApp',
      drafts: 'Assistant drafts',
      storage: 'Storage',
    },
    rules: {
      full: 'No new ones once full',
      credits: 'Warns you, then uses credits',
      waits: 'Waits when credits run out',
      warns: 'Warns you; never charged',
    },
    full: 'Full',
    allUsed: 'All used',
    liveEventsOf: (n: number, of: number, l: string) =>
      `${num(n, l)} of ${num(of, l)} live ${plural(of, l) === 'one' ? 'event' : 'events'}`,
    liveEventsCount: (n: number, l: string) =>
      `${num(n, l)} live ${plural(n, l) === 'one' ? 'event' : 'events'}`,
    seatsOf: (n: number, of: number, l: string) =>
      `${num(n, l)} of ${num(of, l)} team ${plural(of, l) === 'one' ? 'seat' : 'seats'}`,
    seatsCount: (n: number, l: string) =>
      `${num(n, l)} team ${plural(n, l) === 'one' ? 'seat' : 'seats'}`,
    unlimited: (count: string) => `${count} · Unlimited`,
    included: (n: string) => `Included · ${n} sent`,
    noneIncluded: (n: string) => `None included · ${n} sent from credits`,
    lines: {
      guests: 'Messages to guests',
      reminders: 'Reminders to answer',
      cues: 'Cue links',
      staffLink: 'Staff link',
      briefing: 'Staff briefing',
      other: 'Other',
    },
    draftsOf: (n: number, of: number, l: string) =>
      `${num(n, l)} of ${num(of, l)} assistant ${plural(of, l) === 'one' ? 'draft' : 'drafts'}`,
    storageOf: (used: string, of: string) => `${used} of ${of} storage`,
    largestOf: (n: number, of: number, event: string, l: string) =>
      `Largest event: ${num(n, l)} of ${people(of, l, 'en')} · ${event}`,
    largestUpTo: (n: number, of: number, l: string) =>
      `Largest event: ${people(n, l, 'en')} · Up to ${people(of, l, 'en')} per event`,
    upTo: (of: number, l: string) => `Up to ${people(of, l, 'en')} per event`,
    credits: 'Credits',
    balance: (n: number, l: string) =>
      `${num(n, l)} ${plural(n, l) === 'one' ? 'credit' : 'credits'}`,
    eachPeriod: (n: number, l: string) =>
      `${num(n, l)} ${plural(n, l) === 'one' ? 'credit' : 'credits'} included each period`,
    riseHead: (date: string) => `Credit costs change on ${date}.`,
    riseUnit: (unit: string, from: number, to: number, l: string) =>
      `${unit}: from ${num(from, l)} to ${num(to, l)} ${plural(to, l) === 'one' ? 'credit' : 'credits'}`,
    units: {
      smsUk: 'SMS, United Kingdom, per part',
      whatsAppBr: 'WhatsApp, Brazil, per message',
      assistant: 'Assistant, per draft',
    },
    paymentMethod: 'Payment method',
    update: 'Update',
    updateName: 'Update the payment method',
    cardNote: 'Card details go to our payment provider, never to us.',
    didNotOpen: 'The payment page did not open.',
    didNotOpenLine: 'Try again in a few minutes. Your payment method has not changed.',
    noMethod: 'No payment method. You’ll add one when you change plan.',
    freeNeedsNone: 'The Free plan does not need a payment method.',
    invoice: 'Paid by invoice under your contract.',
    invoiceNote: 'Each invoice comes from our payment provider and is listed below, with its PDF.',
    loading: 'Loading plan and billing…',
    refreshing: 'Refreshing…',
    didNotLoad: {
      page: 'Plan and billing did not load.',
      plan: 'Your plan did not load.',
      usage: 'Usage did not load.',
      credits: 'Credits did not load.',
      method: 'Payment method did not load.',
    },
    failedLine: 'Check your connection and try again. Nothing about your plan has changed.',
    tryAgain: 'Try again',
    askOwner: 'Ask an owner about the plan.',
  },
  fr: {
    title: 'Forfait et facturation',
    yourPlan: 'Votre forfait',
    enterprise: 'Enterprise',
    free: 'Gratuit',
    monthly: (price: string, date: string) => `${price} par mois, renouvellement le ${date}`,
    yearly: (price: string, date: string) => `${price} par an, renouvellement le ${date}`,
    contractUntil: (date: string) => `Votre contrat court jusqu’au ${date}`,
    contractTalk: 'Pour modifier ou renouveler le contrat, contactez-nous.',
    notSold: 'Les forfaits ne sont pas encore disponibles dans votre pays.',
    changePlan: 'Changer de forfait',
    switchYearly: 'Passer à l’annuel',
    talk: 'Nous contacter',
    status: {
      failed: 'Échec du paiement',
      overdue: 'Paiement en retard',
      readOnly: 'Lecture seule',
      trial: 'Essai',
    },
    trialEnds: (date: string) => `Votre essai Enterprise se termine le ${date}`,
    trialAfter: 'L’organisation repasse ensuite au forfait Gratuit. Rien n’est supprimé.',
    trialTalk: 'Pour garder Enterprise après l’essai, contactez-nous.',
    trialNeedsNone: 'L’essai ne nécessite aucun moyen de paiement.',
    usage: 'Utilisation sur la période',
    rows: {
      liveEvents: 'Événements publiés',
      seats: 'Places d’équipe',
      people: 'Personnes par événement',
      email: 'E-mail',
      sms: 'SMS',
      whatsapp: 'WhatsApp',
      drafts: 'Brouillons de l’assistant',
      storage: 'Stockage',
    },
    rules: {
      full: 'Plus aucun ajout une fois la limite atteinte',
      credits: 'Vous prévient, puis utilise des crédits',
      waits: 'Attend si les crédits sont épuisés',
      warns: 'Vous prévient, sans jamais facturer',
    },
    full: 'Limite atteinte',
    allUsed: 'Utilisé à 100\u202f%',
    liveEventsOf: (n: number, of: number, l: string) =>
      `Événements publiés\u00a0: ${num(n, l)} sur ${num(of, l)}`,
    liveEventsCount: (n: number, l: string) =>
      frCount(n, l, 'événement publié', 'événements publiés'),
    seatsOf: (n: number, of: number, l: string) =>
      `Places d’équipe\u00a0: ${num(n, l)} sur ${num(of, l)}`,
    seatsCount: (n: number, l: string) => frCount(n, l, 'place d’équipe', 'places d’équipe'),
    unlimited: (count: string) => `${count} · Sans limite`,
    included: (n: string) => `Inclus · Envoyés\u00a0: ${n}`,
    noneIncluded: (n: string) => `Non inclus · Envoyés avec des crédits\u00a0: ${n}`,
    lines: {
      guests: 'Messages aux invités',
      reminders: 'Rappels de réponse',
      cues: 'Liens de consignes',
      staffLink: 'Lien du personnel',
      briefing: 'Briefing du personnel',
      other: 'Autres',
    },
    draftsOf: (n: number, of: number, l: string) =>
      `Brouillons de l’assistant\u00a0: ${num(n, l)} sur ${num(of, l)}`,
    storageOf: (used: string, of: string) => `${used} sur ${of} de stockage`,
    largestOf: (n: number, of: number, event: string, l: string) =>
      `Plus grand événement\u00a0: ${num(n, l)} sur ${people(of, l, 'fr')} · ${event}`,
    largestUpTo: (n: number, of: number, l: string) =>
      `Plus grand événement\u00a0: ${people(n, l, 'fr')} · Jusqu’à ${people(of, l, 'fr')} par événement`,
    upTo: (of: number, l: string) => `Jusqu’à ${people(of, l, 'fr')} par événement`,
    credits: 'Crédits',
    balance: (n: number, l: string) => frCount(n, l, 'crédit', 'crédits'),
    eachPeriod: (n: number, l: string) =>
      `${frCount(n, l, 'crédit inclus', 'crédits inclus')} à chaque période`,
    riseHead: (date: string) => `Le coût en crédits change le ${date}.`,
    riseUnit: (unit: string, from: number, to: number, l: string) =>
      `${unit}\u00a0: de ${num(from, l)} à ${frCount(to, l, 'crédit', 'crédits')}`,
    units: {
      smsUk: 'SMS, Royaume-Uni, par segment',
      whatsAppBr: 'WhatsApp, Brésil, par message',
      assistant: 'Assistant, par brouillon',
    },
    paymentMethod: 'Moyen de paiement',
    update: 'Modifier',
    updateName: 'Modifier le moyen de paiement',
    cardNote:
      'Les données de carte sont transmises à notre prestataire de paiement, jamais à nous.',
    didNotOpen: 'La page de paiement n’a pas pu s’ouvrir.',
    didNotOpenLine: 'Réessayez dans quelques minutes. Votre moyen de paiement n’a pas changé.',
    noMethod: 'Aucun moyen de paiement. Vous en ajouterez un en changeant de forfait.',
    freeNeedsNone: 'Le forfait Gratuit n’a pas besoin de moyen de paiement.',
    invoice: 'Réglé par facture, selon votre contrat.',
    invoiceNote:
      'Chaque facture vient de notre prestataire de paiement et figure ci-dessous, avec son PDF.',
    loading: 'Chargement du forfait et de la facturation…',
    refreshing: 'Actualisation…',
    didNotLoad: {
      page: 'La page Forfait et facturation n’a pas pu être chargée.',
      plan: 'Votre forfait n’a pas pu être chargé.',
      usage: 'L’utilisation n’a pas pu être chargée.',
      credits: 'Les crédits n’ont pas pu être chargés.',
      method: 'Le moyen de paiement n’a pas pu être chargé.',
    },
    failedLine: 'Vérifiez votre connexion et réessayez. Rien n’a changé dans votre forfait.',
    tryAgain: 'Réessayer',
    askOwner: 'Adressez-vous à un propriétaire au sujet du forfait.',
  },
} as const;

export const yourPlanLink = (state: AState, name: string, more = ''): DemoLink => ({
  to: `/demo/settings/plan-and-billing?state=${state}${more}`,
  name,
});

export const A_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Your plan',
    states: [
      yourPlanLink('a', 'Enterprise, monthly, an Owner'),
      yourPlanLink('a-yearly', 'Enterprise, yearly'),
      yourPlanLink('a-free', 'Free, no payment method'),
      yourPlanLink('a-contract', 'Enterprise on a contract'),
      yourPlanLink('a-contract', 'On a contract, an Administrator', '&as=julien'),
      yourPlanLink('trial', 'On an Enterprise trial given by staff (sc-147457)'),
      yourPlanLink('a-not-sold', 'Free where plans are not sold'),
      yourPlanLink('a', 'An Administrator: no change controls', '&as=julien'),
    ],
  },
  {
    name: 'Status',
    states: [
      yourPlanLink('a-failed', 'Payment failed, with sc-3937’s banner'),
      yourPlanLink('a-overdue', 'Payment overdue on a contract, with sc-613’s banner'),
      yourPlanLink('a-read-only', 'Read-only'),
      yourPlanLink('a-failed', 'Payment failed, an Administrator', '&as=julien'),
    ],
  },
  {
    name: 'Usage this period',
    states: [
      yourPlanLink('a-free-full', 'Free at and over its limits: Full and All used'),
      yourPlanLink('a-ent-full', 'Enterprise at 10,000 people: Full'),
      yourPlanLink('a-ent-one', 'Enterprise, largest event 1 person'),
      yourPlanLink('a-ent-zero', 'Enterprise, largest event 0 people'),
      yourPlanLink('a-no-event', 'No live or draft event'),
      yourPlanLink('a-storage-edge', '1.99 GB of 2 GB: no word'),
      yourPlanLink('a', 'SMS and WhatsApp split by what they were for; a line at 0 not shown'),
      yourPlanLink('a-lines-other', 'Other shown under SMS and WhatsApp'),
      yourPlanLink('a-free', 'SMS at 0: no lines under it'),
      yourPlanLink('a-arrived', 'Opened from a usage warning, at Usage this period'),
    ],
  },
  {
    name: 'Credits and Payment method',
    states: [
      yourPlanLink('a-rise', 'A rise in credit costs announced'),
      yourPlanLink('a-brandless', 'A card with no brand'),
      yourPlanLink('a-paypal', 'PayPal'),
      yourPlanLink('a-other', 'A method the provider names no way to show'),
      yourPlanLink('a-update-failed', 'Update: the payment page did not open'),
    ],
  },
  {
    name: 'Loading and failures',
    states: [
      yourPlanLink('a-loading', 'Loading plan and billing…'),
      yourPlanLink('a-plan-failed', 'Your plan did not load'),
      yourPlanLink('a-usage-failed', 'Usage did not load'),
      yourPlanLink('a-credits-failed', 'Credits did not load'),
      yourPlanLink('a-method-failed', 'Payment method did not load'),
      yourPlanLink('a-two-failed', 'Two cards did not load'),
      yourPlanLink('a-nothing', 'Nothing loaded'),
      yourPlanLink('a', 'A Member: the 403', '&as=ana'),
    ],
  },
  {
    name: 'At 320 px, in French length',
    states: [
      yourPlanLink('a', 'Enterprise in French', '&lang=fr'),
      yourPlanLink('a-free-full', 'Free at its limits in French', '&lang=fr'),
      yourPlanLink('a-ent-one', 'Largest event 1 personne', '&lang=fr'),
      yourPlanLink('a-ent-zero', 'Largest event 0 personne', '&lang=fr'),
      yourPlanLink('a-lines-other', 'SMS and WhatsApp lines in French', '&lang=fr'),
    ],
  },
];
