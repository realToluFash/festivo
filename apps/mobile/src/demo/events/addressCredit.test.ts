import { describe, expect, it } from 'vitest';

import { CREDIT_TYPED, creditLanguageOf, isCreditState } from './addressCredit.ts';
import { suggestionsFor as found } from './EventsModel.ts';

describe('the Google Maps credit (sc-141232)', () => {
  it('types what each state needs into Address', () => {
    expect(found(CREDIT_TYPED.venueOne)).toHaveLength(1);
    expect(found(CREDIT_TYPED.venueShort)).toHaveLength(0);
    expect(found(CREDIT_TYPED.venueNoMatch)).toHaveLength(0);
    expect(found(CREDIT_TYPED.venueFrench)).toHaveLength(3);
  });

  it('is French only in the French state', () => {
    expect(creditLanguageOf('venueFrench')).toBe('fr');
    expect(creditLanguageOf('venueSuggestions')).toBe('en');
    expect(isCreditState('venueNoMatch')).toBe(true);
    expect(isCreditState('venue')).toBe(false);
  });
});
