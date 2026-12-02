/** What a country calls the tax on Soirely's prices (sc-3940); each client words it in the reader's language. */
export type TaxName = 'vat' | 'gst' | 'iva' | 'sales_tax';

/** Tax and invoices' Tax ID (sc-3940): at most one, saved only once the provider has checked it. */
export interface TaxIdRead {
  taxId: { number: string; countryCode: string; taxName: TaxName } | null;
  accountCountryCode: string;
  /** Every country whose row in the per-country table offers a tax ID. */
  countries: { code: string; taxName: TaxName }[];
}

export type InvoiceStatus = 'due' | 'failed' | 'paid' | 'refunded';

export type InvoiceFilter = 'all' | 'open' | 'paid';

/** One invoice the provider issued, as its webhooks last described it. */
export interface Invoice {
  id: string;
  number: string;
  issuedAt: string;
  /** Null for anything but a plan. */
  plan: 'free' | 'enterprise' | null;
  interval: 'month' | 'year' | null;
  /** With tax, in the currency's minor unit. */
  total: { amount: number; currency: string };
  status: InvoiceStatus;
}

/** A page of the list, newest first; `any` is false only when the account has no invoice at all. */
export interface InvoicePage {
  invoices: Invoice[];
  more: boolean;
  any: boolean;
}

const TAX_NAMES: readonly TaxName[] = ['vat', 'gst', 'iva', 'sales_tax'];
const STATUSES: readonly InvoiceStatus[] = ['due', 'failed', 'paid', 'refunded'];

const record = (value: unknown): Record<string, unknown> =>
  value != null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const taxNameOf = (value: unknown): TaxName =>
  TAX_NAMES.find((name) => name === value) ?? 'sales_tax';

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
      const status = STATUSES.find((known) => known === invoice.status);
      if (
        typeof invoice.id !== 'string' ||
        typeof invoice.number !== 'string' ||
        typeof invoice.issuedAt !== 'string' ||
        typeof total.amount !== 'number' ||
        typeof total.currency !== 'string' ||
        status == null
      )
        return [];

      return [
        {
          id: invoice.id,
          number: invoice.number,
          issuedAt: invoice.issuedAt,
          plan: invoice.plan === 'free' || invoice.plan === 'enterprise' ? invoice.plan : null,
          interval:
            invoice.interval === 'month' || invoice.interval === 'year' ? invoice.interval : null,
          total: { amount: total.amount, currency: total.currency },
          status,
        },
      ];
    }),
    more: body.more === true,
    any: body.any === true,
  };
}
