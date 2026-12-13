import { type AgainstPlanCategory, type AgainstPlanQuote } from '@soirely/api-client';

/** None of a category's costs is priced: its Planned reads Not priced, never 0. */
export function categoryUnpriced(row: AgainstPlanCategory): boolean {
  const costs = row.quotes.reduce((count, quote) => count + quote.lines.length, row.lines.length);

  return costs > 0 && row.notPriced === costs;
}

/** None of a quote's costs is priced; a quote over no cost has nothing planned instead. */
export const quoteUnpriced = (quote: AgainstPlanQuote): boolean =>
  !quote.coversNoCost && quote.notPriced === quote.lines.length;
