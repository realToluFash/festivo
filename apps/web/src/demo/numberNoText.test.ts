import { describe, expect, it } from 'vitest';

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

  it('speaks of saved numbers only where there are some', () => {
    expect(NO_TEXT.settings('the United States', true)).toBe(
      'We can’t text codes to numbers in the United States at the moment. Your saved numbers have not changed.',
    );
    expect(NO_TEXT.settings('the United States', false)).toBe(
      'We can’t text codes to numbers in the United States at the moment. Use a different number.',
    );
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
