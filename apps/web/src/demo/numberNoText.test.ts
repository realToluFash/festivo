import { changeLanguage } from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { ACCOUNT_STATES, accountStart } from './account.ts';
import {
  CANADA_PHONE,
  CODE_CASES,
  NIGERIA_PHONE,
  NO_TEXT,
  US_NUMBER,
  US_PHONE,
  closedCountry,
  codeCase,
} from './numberNoText.ts';

afterEach(() => changeLanguage('en'));

describe('a number no code can reach (sc-201615)', () => {
  it('is told by the whole number, not by +1 or the country picked', () => {
    expect(closedCountry(US_NUMBER, 'US')).toBe('the United States');
    expect(closedCountry('416 555 0134', 'CA')).toBeNull();
    expect(closedCountry('416 555 0134', 'US')).toBeNull();
    expect(closedCountry(US_NUMBER, 'CA')).toBe('the United States');
  });

  it('is not one that WhatsApp still reaches', () => {
    expect(closedCountry('0803 555 0142', 'NG')).toBeNull();
    expect(closedCountry('7700 900142', 'GB')).toBeNull();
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

describe('what a code screen opens on', () => {
  it('follows the number it is given', () => {
    expect(codeCase('', '+44 7700 900142')).toMatchObject({ sent: 'whatsApp', text: 'open' });
    expect(codeCase('', NIGERIA_PHONE)).toMatchObject({ sent: 'whatsApp', text: 'closed' });
    expect(codeCase('', CANADA_PHONE)).toMatchObject({ sent: 'text', text: 'open' });
  });

  it('refuses a new text to a number whose code went by text', () => {
    expect(codeCase('codeResendRefused', '')).toMatchObject({
      phone: US_PHONE,
      sent: 'text',
      text: 'closed',
      refused: 'resend',
    });
  });

  it('has the same number on the code screen and in the list behind it, still unverified', () => {
    for (const name of CODE_CASES) {
      const { phones, dialog } = accountStart(name);

      expect(ACCOUNT_STATES).toContain(name);
      expect(phones.map((row) => [row.verified, row.primary])).toEqual([
        [true, true],
        [false, false],
      ]);
      expect(phones[1]?.shown).toBe(dialog?.code?.phone);
    }
  });
});
