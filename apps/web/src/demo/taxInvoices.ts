import type { Lang } from './credits.ts';
import type { DemoLink } from './settings.ts';

/** sc-3940's states, on sc-3934's A page: one `?state=` per frame of TaxInvoices-A, -A-Tax2 and -A-Invoices. */
export const TI_STATES = [
  'tax-none',
  'tax-form',
  'tax-blank',
  'tax-checking',
  'tax-rejected',
  'tax-unchecked',
  'tax-failed',
  'tax-remove-failed',
  'tax-added',
  'tax-remove',
  'invoices',
  'invoices-empty',
  'invoices-filter-empty',
  'download-failed',
  'pay-failed',
  'tax-invoices-failed',
  'billing-read',
  'invoices-orgs',
  'invoices-kinds',
  'invoices-more-failed',
] as const;

export type TiState = (typeof TI_STATES)[number];

export function tiStateOf(raw: string): TiState | null {
  return TI_STATES.find((state) => state === raw) ?? null;
}

type TaxName = 'gst' | 'vat' | 'iva' | 'salesTax';

export interface CountryRow {
  code: string;
  currency: string;
  taxName: TaxName;
  withTax: boolean;
  taxId: boolean;
  sold: boolean;
}

/** A sample of the per-country table ops reviews; the rows are not spec. */
export const COUNTRY_ROWS: readonly CountryRow[] = [
  { code: 'AU', currency: 'AUD', taxName: 'gst', withTax: true, taxId: true, sold: true },
  { code: 'CA', currency: 'CAD', taxName: 'gst', withTax: false, taxId: true, sold: true },
  { code: 'NZ', currency: 'NZD', taxName: 'gst', withTax: true, taxId: true, sold: true },
  { code: 'GB', currency: 'GBP', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'IE', currency: 'EUR', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'FR', currency: 'EUR', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'DE', currency: 'EUR', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'ES', currency: 'EUR', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'PT', currency: 'EUR', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'NG', currency: 'NGN', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'ZA', currency: 'ZAR', taxName: 'vat', withTax: true, taxId: true, sold: true },
  { code: 'MX', currency: 'MXN', taxName: 'iva', withTax: true, taxId: true, sold: true },
  { code: 'US', currency: 'USD', taxName: 'salesTax', withTax: false, taxId: false, sold: true },
];

export const DEFAULT_ROW: Omit<CountryRow, 'code'> = {
  currency: 'USD',
  taxName: 'salesTax',
  withTax: true,
  taxId: false,
  sold: true,
};

export function rowOf(code: string): Omit<CountryRow, 'code'> {
  return COUNTRY_ROWS.find((row) => row.code === code) ?? DEFAULT_ROW;
}

export function countryName(code: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
}

/** Every country whose row offers a tax ID, by its name in the reader's language, in that language's order. */
export function taxCountries(locale: string): { code: string; name: string }[] {
  const order = new Intl.Collator(locale);

  return COUNTRY_ROWS.filter((row) => row.taxId)
    .map((row) => ({ code: row.code, name: countryName(row.code, locale) }))
    .sort((a, b) => order.compare(a.name, b.name));
}

/** The billing account's country is chosen to start with only when its row offers a tax ID. */
export function startCountry(account: string): string {
  return rowOf(account).taxId ? account : '';
}

export type Status = 'paid' | 'due' | 'failed' | 'refunded';

export type Filter = 'all' | 'open' | 'paid';

export interface Invoice {
  number: string;
  date: string;
  /** `org` names the organisation on an account that pays for several (sc-3944). */
  what:
    | { kind: 'monthly'; org?: string }
    | { kind: 'yearly' }
    | { kind: 'credits'; credits: number }
    /** sc-613: paid by bank transfer, so never Pay now and never Failed. */
    | { kind: 'contract' }
    /** Anything else reads the provider's own name for the item, as its PDF does. */
    | { kind: 'other'; name: string };
  amount: number;
  currency: string;
  status: Status;
}

export const PAGE_SIZE = 20;

export function filtered(invoices: readonly Invoice[], filter: Filter): Invoice[] {
  if (filter === 'open')
    return invoices.filter((one) => one.status === 'due' || one.status === 'failed');
  if (filter === 'paid') return invoices.filter((one) => one.status === 'paid');

  return [...invoices];
}

const monthly = (date: string, n: number, status: Status = 'paid'): Invoice => ({
  number: `SOI-${date.slice(0, 4)}-${String(n).padStart(4, '0')}`,
  date,
  what: { kind: 'monthly' },
  amount: 273.9,
  currency: 'USD',
  status,
});

function monthsBack(from: string, count: number): string[] {
  const [year, month] = from.split('-').map(Number) as [number, number];

  return Array.from({ length: count }, (_, back) => {
    const at = new Date(Date.UTC(year, month - 1 - back, 2));

    return at.toISOString().slice(0, 10);
  });
}

/** Newest first: 27 months of Enterprise, two credit packs, one of each status. */
export const SAMPLE_INVOICES: readonly Invoice[] = (() => {
  const months = monthsBack('2026-11', 27).map((date, at) =>
    monthly(date, 140 - at, at === 0 ? 'due' : at === 1 ? 'failed' : 'paid'),
  );
  const packs: Invoice[] = [
    {
      number: 'SOI-2026-0131',
      date: '2026-06-14',
      what: { kind: 'credits', credits: 1000 },
      amount: 55,
      currency: 'USD',
      status: 'refunded',
    },
    {
      number: 'SOI-2025-0117',
      date: '2025-09-20',
      what: { kind: 'credits', credits: 500 },
      amount: 27.5,
      currency: 'USD',
      status: 'paid',
    },
  ];

  return [...months, ...packs].sort((a, b) => b.date.localeCompare(a.date));
})();

/** sc-3944: one account paying for three organisations, each invoiced on its own at its own renewal. */
const ORGS_INVOICES: readonly Invoice[] = (() => {
  const orgs = [
    { org: 'Ìrè Events', day: '02', first: 'due' },
    { org: 'Acme Events', day: '20', first: 'failed' },
    { org: 'Lagos Supper Club', day: '18', first: 'paid' },
  ] as const;
  let n = 160;
  const months = ['2026-11', '2026-10', '2026-09'].flatMap((month, back) =>
    orgs.map(({ org, day, first }): Invoice => {
      n -= 1;

      return {
        number: `SOI-2026-${String(n).padStart(4, '0')}`,
        date: `${month}-${day}`,
        what: { kind: 'monthly', org },
        amount: 273.9,
        currency: 'USD',
        status: back === 0 ? first : 'paid',
      };
    }),
  );
  const pack: Invoice = {
    number: 'SOI-2026-0147',
    date: '2026-10-08',
    what: { kind: 'credits', credits: 5000 },
    amount: 45,
    currency: 'USD',
    status: 'refunded',
  };

  return [...months, pack].sort((a, b) => b.date.localeCompare(a.date));
})();

/** Every kind of row the list can hold, newest first; the provider's item name is not spec. */
const KINDS_INVOICES: readonly Invoice[] = [
  {
    number: 'SOI-2026-0152',
    date: '2026-11-02',
    what: { kind: 'contract' },
    amount: 2490,
    currency: 'USD',
    status: 'due',
  },
  {
    number: 'SOI-2026-0150',
    date: '2026-10-28',
    what: { kind: 'monthly' },
    amount: 318.9,
    currency: 'USD',
    status: 'paid',
  },
  {
    number: 'SOI-2026-0149',
    date: '2026-10-21',
    what: { kind: 'other', name: 'Onboarding session' },
    amount: 150,
    currency: 'USD',
    status: 'failed',
  },
  {
    number: 'SOI-2026-0147',
    date: '2026-10-08',
    what: { kind: 'credits', credits: 5000 },
    amount: 45,
    currency: 'USD',
    status: 'paid',
  },
  {
    number: 'SOI-2025-0121',
    date: '2025-11-02',
    what: { kind: 'contract' },
    amount: 2490,
    currency: 'USD',
    status: 'paid',
  },
  {
    number: 'SOI-2024-0098',
    date: '2024-11-02',
    what: { kind: 'yearly' },
    amount: 2739,
    currency: 'USD',
    status: 'paid',
  },
];

const ALL_PAID: readonly Invoice[] = monthsBack('2026-11', 5).map((date, at) =>
  monthly(date, 140 - at),
);

export interface TaxId {
  country: string;
  number: string;
}

export type FormLine = 'rejected' | 'unchecked' | 'failed' | null;

export interface TiStart {
  tax: TaxId | null;
  form: TaxId | null;
  blank: { country: boolean; number: boolean };
  line: FormLine;
  /** A check the demo holds until a stand-in answers, or 10 seconds pass. */
  holds: boolean;
  ask: 'open' | 'failed' | null;
  invoices: readonly Invoice[];
  filter: Filter;
  downloadFailed: string | null;
  payFailed: string | null;
  loaded: boolean;
  /** Show more's next page fails once, then loads. */
  moreFails: boolean;
  /** billing.read without billing.manage. */
  readsOnly: boolean;
}

const ACCOUNT_COUNTRY = 'AU';
const ADDED: TaxId = { country: 'AU', number: '51 824 753 556' };
const TYPED: TaxId = { country: startCountry(ACCOUNT_COUNTRY), number: '51 824 753 556' };

const NONE: TiStart = {
  tax: null,
  form: null,
  blank: { country: false, number: false },
  line: null,
  holds: false,
  ask: null,
  invoices: SAMPLE_INVOICES,
  filter: 'all',
  downloadFailed: null,
  payFailed: null,
  loaded: true,
  moreFails: false,
  readsOnly: false,
};

export function tiStartOf(state: TiState): TiStart {
  const added = { ...NONE, tax: ADDED };
  switch (state) {
    case 'tax-form':
      return { ...NONE, form: { country: startCountry(ACCOUNT_COUNTRY), number: '' } };
    case 'tax-blank':
      return {
        ...NONE,
        form: { country: startCountry('US'), number: '' },
        blank: { country: true, number: true },
      };
    case 'tax-checking':
      return { ...NONE, form: TYPED, holds: true };
    case 'tax-rejected':
      return { ...NONE, form: { ...TYPED, number: '51 824 753 557' }, line: 'rejected' };
    case 'tax-unchecked':
      return { ...NONE, form: TYPED, line: 'unchecked' };
    case 'tax-failed':
      return { ...NONE, form: TYPED, line: 'failed' };
    case 'tax-remove-failed':
      return { ...added, ask: 'failed' };
    case 'tax-remove':
      return { ...added, ask: 'open' };
    case 'invoices-empty':
      return { ...NONE, invoices: [] };
    case 'invoices-filter-empty':
      return { ...added, invoices: ALL_PAID, filter: 'open' };
    case 'download-failed':
      return { ...added, downloadFailed: SAMPLE_INVOICES[0]?.number ?? null };
    case 'pay-failed':
      return { ...added, payFailed: SAMPLE_INVOICES[0]?.number ?? null };
    case 'tax-invoices-failed':
      return { ...added, loaded: false };
    case 'billing-read':
      return { ...added, readsOnly: true };
    case 'invoices-orgs':
      return { ...added, invoices: ORGS_INVOICES };
    case 'invoices-kinds':
      return { ...added, invoices: KINDS_INVOICES };
    case 'invoices-more-failed':
      return { ...added, moreFails: true };
    case 'tax-none':
      return NONE;
    default:
      return added;
  }
}

export function invoiceDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

export function amount(value: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
}

const num = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n);
const plural = (n: number, locale: string) => new Intl.PluralRules(locale).select(n);

/** The boards' English and, for length at 320 only, French; `[en]` owns the words and l10n the French. */
export const TI_WORDS = {
  en: {
    title: 'Tax and invoices',
    taxId: 'Tax ID',
    noTaxId: 'No tax ID added.',
    addATaxId: 'Add a tax ID',
    country: 'Country',
    choose: 'Choose a country',
    number: 'Tax ID',
    cancel: 'Cancel',
    addTaxId: 'Add tax ID',
    checking: 'Checking…',
    chooseCountry: 'Choose a country.',
    enterTaxId: 'Enter the tax ID.',
    rejected: (tax: string) => `This ${tax} number is not recognised for the country you chose.`,
    unchecked: (tax: string) =>
      `The ${tax} number could not be checked just now. Nothing was saved. Try again in a few minutes.`,
    didNotWork: 'That did not work. Try again.',
    labels: { tax: 'Tax', number: 'Number', country: 'Country' },
    remove: 'Remove…',
    askTitle: 'Remove this tax ID?',
    askLine:
      'Invoices already issued keep it. Later invoices won’t show it, and later prices won’t take it into account.',
    keep: 'Keep it',
    go: 'Remove',
    removing: 'Removing…',
    invoices: 'Invoices and payments',
    show: 'Show',
    filters: { all: 'All', open: 'Due or failed', paid: 'Paid' },
    columns: {
      date: 'Date',
      number: 'Number',
      what: 'What for',
      amount: 'Amount',
      status: 'Status',
      actions: 'Actions',
    },
    statuses: { paid: 'Paid', due: 'Due', failed: 'Failed', refunded: 'Refunded' },
    payNow: 'Pay now',
    payNowName: (n: string) => `Pay now, invoice ${n}`,
    download: (n: string) => `Download invoice ${n}`,
    downloadFailed: 'This invoice could not be downloaded. Try again.',
    payFailed: 'This invoice could not be opened for payment. Try again.',
    showMore: 'Show more',
    moreFailed: 'More invoices did not load. Try again in a moment.',
    moreShown: (n: number, l: string) =>
      `${num(n, l)} more ${plural(n, l) === 'one' ? 'invoice' : 'invoices'} shown.`,
    empty: 'No invoices yet. They’ll appear here after your first payment.',
    filterEmpty: 'No invoices match this filter.',
    didNotLoad: 'Tax and invoices did not load.',
    monthly: 'Enterprise, monthly',
    yearly: 'Enterprise, yearly',
    contract: 'Enterprise contract',
    forOrg: (org: string) => `Enterprise · ${org}`,
    credits: (n: number, l: string) => `${num(n, l)} credits`,
    taxNames: { gst: 'GST', vat: 'VAT', iva: 'IVA', salesTax: 'sales tax' },
  },
  fr: {
    title: 'Taxes et factures',
    taxId: 'Numéro fiscal',
    noTaxId: 'Aucun numéro fiscal ajouté.',
    addATaxId: 'Ajouter un numéro fiscal',
    country: 'Pays',
    choose: 'Choisissez un pays',
    number: 'Numéro fiscal',
    cancel: 'Annuler',
    addTaxId: 'Ajouter le numéro fiscal',
    checking: 'Vérification…',
    chooseCountry: 'Choisissez un pays.',
    enterTaxId: 'Saisissez le numéro fiscal.',
    rejected: (tax: string) => `Ce numéro de ${tax} n’est pas reconnu pour le pays choisi.`,
    unchecked: (tax: string) =>
      `Le numéro de ${tax} n’a pas pu être vérifié pour l’instant. Rien n’a été enregistré. Réessayez dans quelques minutes.`,
    didNotWork: 'Cela n’a pas fonctionné. Réessayez.',
    labels: { tax: 'Taxe', number: 'Numéro', country: 'Pays' },
    remove: 'Retirer…',
    askTitle: 'Retirer ce numéro fiscal ?',
    askLine:
      'Les factures déjà émises le conservent. Les factures suivantes ne l’afficheront plus, et les prix suivants n’en tiendront plus compte.',
    keep: 'Le garder',
    go: 'Retirer',
    removing: 'Retrait…',
    invoices: 'Factures et paiements',
    show: 'Afficher',
    filters: { all: 'Toutes', open: 'À payer ou échouées', paid: 'Payées' },
    columns: {
      date: 'Date',
      number: 'Numéro',
      what: 'Objet',
      amount: 'Montant',
      status: 'Statut',
      actions: 'Actions',
    },
    statuses: { paid: 'Payée', due: 'À payer', failed: 'Échouée', refunded: 'Remboursée' },
    payNow: 'Payer maintenant',
    payNowName: (n: string) => `Payer maintenant, facture ${n}`,
    download: (n: string) => `Télécharger la facture ${n}`,
    downloadFailed: 'Cette facture n’a pas pu être téléchargée. Réessayez.',
    payFailed: 'Cette facture n’a pas pu être ouverte pour le paiement. Réessayez.',
    showMore: 'Afficher plus',
    moreFailed: 'Les autres factures ne se sont pas chargées. Réessayez dans un instant.',
    moreShown: (n: number, l: string) =>
      plural(n, l) === 'one'
        ? `${num(n, l)} facture de plus affichée.`
        : `${num(n, l)} factures de plus affichées.`,
    empty: 'Aucune facture pour l’instant. Elles apparaîtront ici après votre premier paiement.',
    filterEmpty: 'Aucune facture ne correspond à ce filtre.',
    didNotLoad: 'Les taxes et factures ne se sont pas chargées.',
    monthly: 'Entreprise, mensuel',
    yearly: 'Entreprise, annuel',
    contract: 'Contrat Entreprise',
    forOrg: (org: string) => `Entreprise · ${org}`,
    credits: (n: number, l: string) => `${num(n, l)} crédits`,
    taxNames: { gst: 'GST', vat: 'TVA', iva: 'IVA', salesTax: 'taxe de vente' },
  },
} as const;

export function taxNameOf(country: string, lang: Lang): string {
  return TI_WORDS[lang].taxNames[rowOf(country).taxName];
}

const at = (state: TiState, name: string, more = ''): DemoLink => ({
  to: `/demo/settings/plan-and-billing?state=${state}${more}`,
  name,
});

export const TI_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Tax ID',
    states: [
      at('tax-none', 'No tax ID added'),
      at('tax-form', 'The form, the account’s country chosen'),
      at('tax-blank', 'Add tax ID pressed with both fields blank'),
      at('tax-checking', 'Checking…, the form held'),
      at('tax-rejected', 'A number the provider rejects'),
      at('tax-unchecked', 'A number that could not be checked'),
      at('tax-failed', 'Add tax ID did not work'),
      at('tax-added', 'Added: Tax, Number and Country'),
      at('tax-remove', 'Remove this tax ID?'),
      at('tax-remove-failed', 'Remove did not work, the ask still open'),
    ],
  },
  {
    name: 'Invoices and payments',
    states: [
      at('invoices', 'All four statuses, and Show more'),
      at('invoices-empty', 'No invoices yet'),
      at('invoices-filter-empty', 'A filter that matches nothing'),
      at('download-failed', 'A download that failed'),
      at('pay-failed', 'Pay now that could not open the payment'),
      at('tax-invoices-failed', 'Tax and invoices did not load'),
      at('billing-read', 'billing.read without billing.manage', '&as=julien'),
      at('invoices-orgs', 'An account paying for three organisations (sc-3944)'),
      at('invoices-kinds', 'Every kind of What for, a contract’s with no Pay now (sc-613)'),
      at('invoices-more-failed', 'Show more’s next page did not load, then loads on a retry'),
    ],
  },
  {
    name: 'At 320 px, in French length',
    states: [
      at('tax-form', 'The form in French', '&lang=fr'),
      at('tax-unchecked', 'Could not be checked in French', '&lang=fr'),
      at('tax-remove', 'The ask in French', '&lang=fr'),
      at('invoices', 'The list in French', '&lang=fr'),
      at('pay-failed', 'Pay now that failed, in French', '&lang=fr'),
      at('invoices-more-failed', 'More invoices did not load, in French', '&lang=fr'),
    ],
  },
];
