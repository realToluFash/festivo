import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  type LegalDoc,
  LEGAL_WORDS,
  legalDoc,
  legalStacks,
  legalWord,
  wordRoom,
  linkNote,
} from './legalLinks.ts';

describe('Terms and Privacy from inside the app (sc-29938)', () => {
  it('uses the web footer’s words', () => {
    expect(LEGAL_WORDS).toEqual({ terms: 'Terms', privacy: 'Privacy' });
  });

  it('reads the app’s own words in Settings, in every language, and English elsewhere (sc-74249)', () => {
    for (const catalogue of [en, es, fr, pt]) {
      const t = (key: `legal.${LegalDoc}`) =>
        catalogue.legal[key === 'legal.terms' ? 'terms' : 'privacy'];

      expect(legalWord('terms', t)).toBe(catalogue.legal.terms);
      expect(legalWord('privacy', t)).toBe(catalogue.legal.privacy);
    }
    expect([legalWord('terms', null), legalWord('privacy', null)]).toEqual(['Terms', 'Privacy']);
  });

  it('sets the links one above the other only once the line is wider than its room (sc-167966)', () => {
    const french = { terms: 180, dot: 12, privacy: 240 };

    expect(legalStacks(french, 402)).toBe(true);
    expect(legalStacks(french, 432)).toBe(false);
    expect(legalStacks(french, 0)).toBe(false);
  });

  it('gives each word the line less its padding, and no room until the line is measured (sc-167966)', () => {
    expect(wordRoom(402, 16)).toBe(370);
    expect(wordRoom(20, 16)).toBe(0);
    expect(wordRoom(0, 16)).toBeUndefined();
  });

  it('opens Terms unless Privacy is asked for', () => {
    expect(legalDoc('privacy')).toBe('privacy');
    expect(legalDoc(undefined)).toBe('terms');
    expect(legalDoc('elsewhere')).toBe('terms');
  });

  it('names the page, the build’s environment and the app’s language, not the phone’s', () => {
    const note = linkNote('privacy', 'fr', 'qa', 'ios');

    expect(note.title).toBe('Demo: Privacy opens in the in-app browser');
    expect(note.address).toBe(
      'The web app’s /privacy, from the place this build talks to (qa), in French, the app’s language.',
    );
    expect(note.browser).toMatch(/^In the app, Safari’s in-app browser opens over the screen/u);
  });

  it('says Android opens a Chrome Custom Tab', () => {
    expect(linkNote('terms', 'en', 'development', 'android').browser).toMatch(
      /a Chrome Custom Tab/u,
    );
  });
});
