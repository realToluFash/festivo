import { ApiError } from '@soirely/api-client';

export const PAGE_SIZE = 20;

export type FormLine = 'rejected' | 'unchecked' | 'failed' | null;

/** How Add tax ID's refusal reads: the provider's no, its silence, or anything else. */
export function lineOf(error: unknown): Exclude<FormLine, null> {
  if (error instanceof ApiError) {
    if (error.status === 422 && error.problem.violations?.some((v) => v.code === 'tax_id_rejected'))
      return 'rejected';
    if (error.status === 503 && error.problem.reason === 'tax_id_unchecked') return 'unchecked';
  }

  return 'failed';
}

export function countryName(code: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
}

export function invoiceDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso));
}
