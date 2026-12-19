import { isPlan, type Plan } from './planChange.ts';
/** What a country calls the tax on Soirely's prices (sc-3940); each client words it in the reader's language. */
export type TaxName = 'vat' | 'gst' | 'iva' | 'sales_tax';

/** Tax and invoices' Tax ID (sc-3940): at most one, saved only once the provider has checked it. */
export interface TaxIdRead {
  taxId: { number: string; countryCode: string; taxName: TaxName } | null;
  accountCountryCode: string;
  /** Every country whose row in the per-country table offers a tax ID. */
  countries: { code: string; taxName: TaxName }[];
}

const INVOICE_STATUSES = ['due', 'failed', 'paid', 'refunded', 'cancelled'] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export function invoiceStatusOf(value: unknown): InvoiceStatus | null {
  return INVOICE_STATUSES.find((status) => status === value) ?? null;
}

export type InvoiceFilter = 'all' | 'open' | 'paid';

/** What an invoice is for, by the first that fits any of its items (sc-3940); `item` is the provider's own name for it, untranslated. */
export type InvoiceWhatFor =
  | { kind: 'contract' }
  | { kind: 'plan'; plan: Plan; interval: 'month' | 'year' | null }
  | { kind: 'credits'; count: number }
  | { kind: 'item'; name: string };

/** One invoice the provider issued, as its webhooks last described it. */
export interface Invoice {
  id: string;
  number: string;
  issuedAt: string;
  whatFor: InvoiceWhatFor;
  /** With tax, in the currency's minor unit. */
  total: { amount: number; currency: string };
  status: InvoiceStatus;
  /** The organisation a subscription's invoice is for, named only on a list holding more than one organisation's (sc-3944). */
  organisation: string | null;
}

/** A page of the list, newest first; `any` is false only when the account has no invoice at all. */
export interface InvoicePage {
  invoices: Invoice[];
  more: boolean;
  any: boolean;
}

const TAX_NAMES: readonly TaxName[] = ['vat', 'gst', 'iva', 'sales_tax'];

const record = (value: unknown): Record<string, unknown> =>
  value != null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const taxNameOf = (value: unknown): TaxName =>
  TAX_NAMES.find((name) => name === value) ?? 'sales_tax';

function whatForOf(value: unknown): InvoiceWhatFor | null {
  const what = record(value);
  switch (what.kind) {
    case 'contract':
      return { kind: 'contract' };
    case 'plan':
      return isPlan(what.plan)
        ? {
            kind: 'plan',
            plan: what.plan,
            interval: what.interval === 'month' || what.interval === 'year' ? what.interval : null,
          }
        : null;
    case 'credits':
      return typeof what.count === 'number' ? { kind: 'credits', count: what.count } : null;
    case 'item':
      return typeof what.name === 'string' ? { kind: 'item', name: what.name } : null;
    default:
      return null;
  }
}

function shapeError(path: string, controller: string): Error {
  return new Error(
    `The API answered ${path} in a shape this client does not know. Check ${controller} in services/api.`,
  );
}

export function asTaxIdRead(raw: unknown): TaxIdRead {
  const body = record(raw);
  if (typeof body.accountCountryCode !== 'string' || !Array.isArray(body.countries))
    throw shapeError('/api/orgs/{id}/billing/tax-id', 'TaxIdController');
  const taxId = record(body.taxId);

  return {
    taxId:
      typeof taxId.number === 'string' && typeof taxId.countryCode === 'string'
        ? {
            number: taxId.number,
            countryCode: taxId.countryCode,
            taxName: taxNameOf(taxId.taxName),
          }
        : null,
    accountCountryCode: body.accountCountryCode,
    countries: body.countries.flatMap((one) => {
      const row = record(one);

      return typeof row.code === 'string'
        ? [{ code: row.code, taxName: taxNameOf(row.taxName) }]
        : [];
    }),
  };
}

export function asInvoicePage(raw: unknown): InvoicePage {
  const body = record(raw);
  if (!Array.isArray(body.invoices))
    throw shapeError('/api/orgs/{id}/billing/invoices', 'InvoiceController');

  return {
    invoices: body.invoices.flatMap((one): Invoice[] => {
      const invoice = record(one);
      const total = record(invoice.total);
      const status = invoiceStatusOf(invoice.status);
      const whatFor = whatForOf(invoice.whatFor);
      if (
        typeof invoice.id !== 'string' ||
        typeof invoice.number !== 'string' ||
        typeof invoice.issuedAt !== 'string' ||
        typeof total.amount !== 'number' ||
        typeof total.currency !== 'string' ||
        status == null ||
        whatFor == null
      )
        return [];

      return [
        {
          id: invoice.id,
          number: invoice.number,
          issuedAt: invoice.issuedAt,
          whatFor,
          total: { amount: total.amount, currency: total.currency },
          status,
          organisation: typeof invoice.organisation === 'string' ? invoice.organisation : null,
        },
      ];
    }),
    more: body.more === true,
    any: body.any === true,
  };
}
