import type { Currency } from './billing.ts';
import type { TaxName } from './comparePlans.ts';

export interface CountryRow {
  currency: Currency;
  tax: TaxName;
  withTax: boolean;
  sold: boolean;
}

const row = (currency: Currency, tax: TaxName, withTax = true, sold = true): CountryRow => ({
  currency,
  tax,
  withTax,
  sold,
});

export const DEFAULT_ROW: CountryRow = row('USD', 'sales_tax');

/** countries.yaml as of 12 Dec 2026 (sc-158854), copied as sample data: the product reads it from the API. */
const ROWS: Readonly<Record<string, CountryRow>> = {
  AT: row('EUR', 'vat'),
  BE: row('EUR', 'vat'),
  BG: row('EUR', 'vat'),
  CY: row('EUR', 'vat'),
  DE: row('EUR', 'vat'),
  EE: row('EUR', 'vat'),
  ES: row('EUR', 'iva'),
  FI: row('EUR', 'vat'),
  FR: row('EUR', 'vat'),
  GR: row('EUR', 'vat'),
  HR: row('EUR', 'vat'),
  IE: row('EUR', 'vat'),
  IT: row('EUR', 'iva'),
  LT: row('EUR', 'vat'),
  LU: row('EUR', 'vat'),
  LV: row('EUR', 'vat'),
  MT: row('EUR', 'vat'),
  NL: row('EUR', 'vat'),
  PT: row('EUR', 'iva'),
  SI: row('EUR', 'vat'),
  SK: row('EUR', 'vat'),
  CZ: row('USD', 'vat'),
  DK: row('USD', 'vat'),
  HU: row('USD', 'vat'),
  PL: row('USD', 'vat'),
  RO: row('USD', 'vat'),
  SE: row('USD', 'vat'),
  GB: row('GBP', 'vat'),
  AU: row('USD', 'gst'),
  IN: row('USD', 'gst'),
  NZ: row('USD', 'gst'),
  SG: row('USD', 'gst'),
  CA: row('USD', 'gst', false),
  NG: row('USD', 'vat'),
  US: row('USD', 'sales_tax', false),
  AF: row('USD', 'vat', true, false),
  AQ: row('USD', 'vat', true, false),
  MM: row('USD', 'vat', true, false),
  CF: row('USD', 'vat', true, false),
  CD: row('USD', 'vat', true, false),
  HT: row('USD', 'vat', true, false),
  IQ: row('USD', 'vat', true, false),
  LY: row('USD', 'vat', true, false),
  ML: row('USD', 'vat', true, false),
  NI: row('USD', 'vat', true, false),
  SO: row('USD', 'vat', true, false),
  SS: row('USD', 'vat', true, false),
  SD: row('USD', 'vat', true, false),
  VE: row('USD', 'vat', true, false),
  YE: row('USD', 'vat', true, false),
  ZW: row('USD', 'vat', true, false),
  CW: row('USD', 'vat', true, false),
  SX: row('USD', 'vat', true, false),
  BQ: row('USD', 'vat', true, false),
  BY: row('USD', 'vat', true, false),
  CU: row('USD', 'sales_tax', true, false),
  IR: row('USD', 'vat', true, false),
  KP: row('USD', 'vat', true, false),
  RU: row('USD', 'vat', true, false),
  SY: row('USD', 'sales_tax', true, false),
};

export function rowOf(country: string): CountryRow {
  return ROWS[country] ?? DEFAULT_ROW;
}
