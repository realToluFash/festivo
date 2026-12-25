import { describe, expect, it } from 'vitest';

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
  it('name saved numbers only when there are some', () => {
    expect(NO_TEXT.settings('the United States', true)).toMatch(
      /saved numbers have not changed\.$/u,
    );
    expect(NO_TEXT.settings('the United States', false)).toMatch(/Use a different number\.$/u);
  });
});

describe('a saved number opened to be edited', () => {
  it('is the country and the number as the form holds them', () => {
    expect(numberDraft(NIGERIA_PHONE)).toEqual({ country: 'NG', number: '0803 555 0142' });
    expect(numberDraft(SECOND_PHONE)).toEqual({ country: 'GB', number: '07700 900461' });
    expect(numberDraft('')).toBeNull();
  });
});
