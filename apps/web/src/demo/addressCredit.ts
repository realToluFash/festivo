export type CreditLanguage = 'en' | 'fr';

/** What each credit state has typed into Address. */
export const CREDIT_TYPED = {
  venueOne: 'Theatre',
  venueShort: 'Sa',
  venueNoMatch: 'Rue de Rivoli',
  venueFrench: 'Savoy',
} as const;

export type CreditState = keyof typeof CREDIT_TYPED;

export function isCreditState(state: string | null): state is CreditState {
  return state != null && state in CREDIT_TYPED;
}

export function creditLanguageOf(state: string | null): CreditLanguage {
  return state === 'venueFrench' ? 'fr' : 'en';
}
