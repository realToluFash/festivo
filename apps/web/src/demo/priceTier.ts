import { type Catalogue, type PaidKey, type PlanTerms } from './comparePlans.ts';
import { rowOf } from './countryRows.ts';

export type Tier = 'A' | 'B' | 'C';

/** World Bank upper-middle income, read 12 Dec 2026 (sc-181855), as sample data: the product reads the tier table from the API. */
const TIER_B =
  'AL AM AR AZ BA BR BW BZ CN CO CV DM DO DZ EC FJ FM GA GD GE GQ GT ID JM JO KZ LC LK MD ME MH MK MN MU MV MX MY PE PH PY RS SR SV TH TM TO TR TV UA VC VN WS XK ZA'.split(
    ' ',
  );

/** Lower-middle and low income, read 12 Dec 2026 (sc-181855). */
const TIER_C =
  'AO BD BF BI BJ BO BT CG CI CM DJ EG ER ET GH GM GN GW HN IN KE KG KH KI KM LA LB LR LS MA MG MR MW MZ NA NE NG NP PG PK PS RW SB SL SN ST SZ TD TG TJ TL TN TZ UG UZ VU ZM'.split(
    ' ',
  );

/** A country not sold is in no tier, and nothing prices it. */
export function tierOf(country: string): Tier | null {
  if (!rowOf(country).sold) return null;
  if (TIER_C.includes(country)) return 'C';
  if (TIER_B.includes(country)) return 'B';

  return 'A';
}

/** Tier prices in USD only; Tier A pays the list prices in its own currency, and Enterprise has no tier. */
const TIER_PRICES: Readonly<
  Record<'B' | 'C', Readonly<Record<'solo' | 'agency', { month: number; year: number }>>>
> = {
  B: { solo: { month: 34, year: 340 }, agency: { month: 89, year: 890 } },
  C: { solo: { month: 25, year: 250 }, agency: { month: 65, year: 650 } },
};

export function tieredPlan(plan: PlanTerms, country: string): PlanTerms {
  const tier = tierOf(country);
  if (tier == null || tier === 'A' || (plan.key !== 'solo' && plan.key !== 'agency')) return plan;

  return { ...plan, prices: { ...plan.prices, USD: TIER_PRICES[tier][plan.key] } };
}

export function tieredCatalogue(catalogue: Catalogue, country: string): Catalogue {
  return {
    free: catalogue.free,
    solo: tieredPlan(catalogue.solo, country),
    agency: tieredPlan(catalogue.agency, country),
    enterprise: catalogue.enterprise,
  };
}

/** Whether Buy asks first: the billing country's price for this plan and interval differs from the price last shown, or none was shown as the country is not sold in (sc-181855). */
export function priceDiffers(
  catalogue: Catalogue,
  plan: PaidKey,
  period: 'month' | 'year',
  billing: string,
  shown: string,
): boolean {
  const priceIn = (country: string) => {
    const terms = tieredPlan(catalogue[plan], country);
    const currency = rowOf(country).currency;

    return `${currency} ${terms.prices[currency][period]}`;
  };

  return !rowOf(shown).sold || priceIn(billing) !== priceIn(shown);
}

/** The billing account's country a sample currency stands for, where the demo is given no country. */
export function countryOfCurrency(currency: 'USD' | 'EUR' | 'GBP'): string {
  return currency === 'GBP' ? 'GB' : currency === 'EUR' ? 'FR' : 'US';
}
