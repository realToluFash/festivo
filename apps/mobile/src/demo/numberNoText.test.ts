import { changeLanguage, init } from 'i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import {
  CANADA_PHONE,
  CODE_CASES,
  closedCountry,
  codeCase,
  isCodeCase,
  NIGERIA_PHONE,
  NO_TEXT,
  numberDraft,
  US_NUMBER,
  US_PHONE,
} from './numberNoText.ts';
import { SAMPLE } from './samples.ts';
import { SECOND_PHONE } from './settings/AccountSample.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en }, fr: { translation: fr } },
    interpolation: { escapeValue: false },
  }),
);
afterEach(() => changeLanguage('en'));

describe('where a code can go', () => {
  it('is closed to the United States and open to Canada, both +1', () => {
    expect(closedCountry(US_NUMBER, 'US')).toBe('the United States');
    expect(closedCountry('416 555 0134', 'CA')).toBeNull();
    expect(closedCountry('416 555 0134', 'US')).toBeNull();
    expect(closedCountry(US_NUMBER, 'CA')).toBe('the United States');
  });

  it('is open to a number WhatsApp reaches with texts closed', () => {
    expect(closedCountry('803 555 0142', 'NG')).toBeNull();
    expect(closedCountry(SAMPLE.phone, 'GB')).toBeNull();
  });
});

describe('the code screen', () => {
  it('opens on the route the number has', () => {
    expect(codeCase('', SAMPLE.phoneShown)).toMatchObject({ sent: 'whatsApp', text: 'open' });
    expect(codeCase('', NIGERIA_PHONE)).toMatchObject({ sent: 'whatsApp', text: 'closed' });
    expect(codeCase('codeCanada', '')).toMatchObject({ phone: CANADA_PHONE, sent: 'text' });
  });

  it('opens each refusal on the way the code went', () => {
    expect(codeCase('codeTextRefused', '')).toMatchObject({ sent: 'whatsApp', refused: 'text' });
    expect(codeCase('codeResendRefused', '')).toMatchObject({
      phone: US_PHONE,
      sent: 'text',
      text: 'closed',
      refused: 'resend',
    });
  });

  it('knows its own states and no other', () => {
    expect(CODE_CASES.every(isCodeCase)).toBe(true);
    expect(isCodeCase('detailsNoText')).toBe(false);
  });
});

describe('the words', () => {
  const country = 'the United States';
  const said = (words: string, values: Record<string, string> = {}) =>
    Object.entries(values).reduce((line, [key, value]) => line.replace(`{{${key}}}`, value), words);

  it.each(['en', 'fr'])('are the product’s own in English, read in %s', async (language) => {
    await changeLanguage(language);

    expect(NO_TEXT.signUp(country)).toBe(said(en.verifyPhone.noText, { country }));
    expect(NO_TEXT.settings(country, true)).toBe(said(en.contacts.noTextSaved, { country }));
    expect(NO_TEXT.settings(country, false)).toBe(said(en.contacts.noTextFirst, { country }));
    expect(NO_TEXT.failed(NIGERIA_PHONE)).toBe(
      said(en.verifyPhone.undelivered, { number: NIGERIA_PHONE }),
    );
    expect(NO_TEXT.text).toBe(en.verifyPhone.textRefused);
    expect(NO_TEXT.resend).toBe(en.verifyPhone.resendRefused);
    expect(NO_TEXT.spent).toBe(en.verifyPhone.cannotText);
    expect(NO_TEXT.useAnother).toBe(en.verifyPhone.useAnother);
    expect(NO_TEXT.carryOn).toBe(en.verifyPhone.carryOnWithout);
  });
});

describe('a saved number opened to be edited', () => {
  it('is the country and the number as the form holds them', () => {
    expect(numberDraft(NIGERIA_PHONE)).toEqual({ country: 'NG', number: '0803 555 0142' });
    expect(numberDraft(SECOND_PHONE)).toEqual({ country: 'GB', number: '07700 900461' });
    expect(numberDraft('')).toBeNull();
  });
});
