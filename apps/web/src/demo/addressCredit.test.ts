import { describe, expect, it } from 'vitest';

import { CREDIT_TYPED, creditLanguageOf, isCreditState } from './addressCredit.ts';
import {
  GOOGLE_MAPS_CLEAR,
  GOOGLE_MAPS_LOGO_HEIGHT,
  GOOGLE_MAPS_NAME,
  heightAllowed,
  logoWidth,
} from './googleMapsCredit.ts';
import { suggestionsFor } from './events.ts';

describe('the Google Maps credit (sc-141232)', () => {
  it('draws Google’s logo 16 to 19 tall, in its own aspect ratio', () => {
    expect(heightAllowed(GOOGLE_MAPS_LOGO_HEIGHT)).toBe(true);
    expect(heightAllowed(15)).toBe(false);
    expect(heightAllowed(20)).toBe(false);
    expect(logoWidth(GOOGLE_MAPS_LOGO_HEIGHT)).toBe(98);
    expect(logoWidth(16)).toBe(87);
  });

  it('keeps Google’s clear space and names the logo Google Maps', () => {
    expect(GOOGLE_MAPS_CLEAR).toEqual({ top: 10, side: 10, bottom: 5 });
    expect(GOOGLE_MAPS_NAME).toBe('Google Maps');
  });

  it('types what each state needs into Address', () => {
    expect(suggestionsFor(CREDIT_TYPED.venueOne)).toHaveLength(1);
    expect(suggestionsFor(CREDIT_TYPED.venueShort)).toHaveLength(0);
    expect(suggestionsFor(CREDIT_TYPED.venueNoMatch)).toHaveLength(0);
    expect(suggestionsFor(CREDIT_TYPED.venueFrench)).toHaveLength(3);
  });

  it('is French only in the French state', () => {
    expect(creditLanguageOf('venueFrench')).toBe('fr');
    expect(creditLanguageOf('venueSuggestions')).toBe('en');
    expect(isCreditState('venueOne')).toBe(true);
    expect(isCreditState('venueSuggestions')).toBe(false);
  });
});
