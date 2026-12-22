import { describe, expect, it } from 'vitest';

import {
  maskedPhone,
  callingCode,
  followCountry,
  formatPhone,
  phoneMatches,
  phoneOutOfLength,
  phoneLengthProblem,
  phoneScreenCountry,
  pickPhoneCountry,
  refusedPhoneField,
  startingPhoneCountry,
  typedPhoneCountry,
} from './phone.ts';

describe('the phone check before sending', () => {
  it('needs a number', () => {
    expect(phoneLengthProblem('  ', 'NG')).toBe('blank');
  });

  it('accepts a number typed any of the ways the API accepts', () => {
    expect(phoneLengthProblem('0803 555 0142', 'NG')).toBeNull();
    expect(phoneLengthProblem('+234 803-555-0142', 'NG')).toBeNull();
    expect(phoneLengthProblem('8035550142', 'NG')).toBeNull();
  });

  it('says too short and too long for the chosen country', () => {
    expect(phoneLengthProblem('803 55', 'NG')).toBe('tooShort');
    expect(phoneLengthProblem('0803 555 0142 9999 9999', 'NG')).toBe('tooLong');
  });

  it('says short for a length the country uses that no number that short has (sc-183962)', () => {
    expect(phoneOutOfLength('+31 6 1234')).toBe('short');
    expect(phoneOutOfLength('6 1234', 'NL')).toBe('short');
    expect(phoneOutOfLength('+31 6 12')).toBe('short');
    expect(phoneOutOfLength('+31 6 1234 5678 9012')).toBe('long');
    expect(phoneOutOfLength('+31 6 1234 5678')).toBeNull();
    expect(phoneOutOfLength('+44 7911 123456')).toBeNull();
  });

  it('leaves a number of a length its country uses that no longer number would make one (sc-183962)', () => {
    expect(phoneOutOfLength('+44 7700 900123')).toBeNull();
    expect(phoneOutOfLength('07700 900123', 'GB')).toBeNull();
    expect(phoneOutOfLength('+1 123 456 7890')).toBeNull();
    expect(phoneOutOfLength('123 456 7890', 'US')).toBeNull();
  });

  it('says short when the longer number parses with its national dialing prefix removed', () => {
    expect(phoneOutOfLength('0803 111 222', 'NG')).toBe('short');
    expect(phoneOutOfLength('+234 0803 111 222')).toBe('short');
    expect(phoneOutOfLength('1 202 555 012', 'US')).toBe('short');
  });

  it('keeps an unseparated leading 1 in a ten-digit US number', () => {
    expect(phoneOutOfLength('1202555012', 'US')).toBeNull();
    expect(phoneOutOfLength('1234567890', 'US')).toBeNull();
  });

  it('checks only presence for a country it has no lengths for', () => {
    expect(phoneLengthProblem('12', 'ZZ')).toBeNull();
  });

  it('gives the calling code for the code beside the number', () => {
    expect(callingCode('NG')).toBe('+234');
    expect(callingCode('GH')).toBe('+233');
    expect(callingCode('ZZ')).toBeNull();
  });

  it('shows a stored number as people read it', () => {
    expect(formatPhone('+2348035550142')).toBe('+234 803 555 0142');
    expect(formatPhone('not a number')).toBe('not a number');
  });
});

describe('a guest search typed as a number (sc-3772)', () => {
  const stored = '+2348031234567';

  it('matches with or without spaces, the country code or the national 0', () => {
    expect(phoneMatches(stored, '0803 123 4567')).toBe(true);
    expect(phoneMatches(stored, '+234 803 123 4567')).toBe(true);
    expect(phoneMatches(stored, '8031234567')).toBe(true);
    expect(phoneMatches(stored, '0803')).toBe(true);
    expect(phoneMatches(stored, '123 45')).toBe(true);
  });

  it('waits for 3 digits and never counts a search with letters', () => {
    expect(phoneMatches(stored, '80')).toBe(false);
    expect(phoneMatches(stored, 'ada 803')).toBe(false);
    expect(phoneMatches(stored, '0999')).toBe(false);
  });
});

describe('the phone code on "A few details"', () => {
  it('follows a changed Country, then stays once picked by hand', () => {
    let phone = startingPhoneCountry('GB', null, 'US');
    expect(phone.code).toBe('GB');

    phone = followCountry(phone, 'NG');
    expect(phone.code).toBe('NG');

    phone = pickPhoneCountry('GH');
    phone = followCountry(phone, 'KE');
    expect(phone.code).toBe('GH');
  });

  it('starts on the organisation, then the device, with no Country on the screen', () => {
    expect(startingPhoneCountry(null, 'NG', 'GB').code).toBe('NG');
    expect(startingPhoneCountry(null, null, 'GB').code).toBe('GB');
  });
});

describe('a number with no country', () => {
  it('is refused once typed, and a blank number is still blank first', () => {
    expect(phoneLengthProblem('803 555 0142', '')).toBe('noCountry');
    expect(phoneLengthProblem('', '')).toBe('blank');
    expect(phoneLengthProblem('803 555 0142', 'NG')).toBeNull();
  });
});

describe('the phone screens', () => {
  const gb = { primary: true, countryCode: 'GB' };

  it('start on the number’s country, then the Country from "A few details", then the device, else blank', () => {
    expect(phoneScreenCountry({ organisationCountry: 'GH', phoneNumbers: [gb] }, 'NG')).toBe('GB');
    expect(phoneScreenCountry({ organisationCountry: 'GH', phoneNumbers: [] }, 'NG')).toBe('GH');
    expect(phoneScreenCountry({ organisationCountry: null, phoneNumbers: [] }, 'NG')).toBe('NG');
    expect(phoneScreenCountry({ organisationCountry: '', phoneNumbers: [] }, null)).toBe('');
  });

  it('read the Country where "A few details" saves it, as /me returns an account with Ghana chosen', () => {
    const account = { countryCode: null, organisationCountry: 'GH', phoneNumbers: [] };

    expect(phoneScreenCountry(account, 'NG')).toBe('GH');
  });

  it('take a number that is not the primary for nothing', () => {
    const pending = { primary: false, countryCode: 'GB' };

    expect(phoneScreenCountry({ organisationCountry: 'GH', phoneNumbers: [pending] }, 'NG')).toBe(
      'GH',
    );
  });

  it('read a blank Country as no Country, as "A few details" does', () => {
    const blank = { organisationCountry: '', phoneNumbers: [] };

    expect(phoneScreenCountry(blank, 'NG')).toBe('NG');
    expect(startingPhoneCountry(null, '', 'NG').code).toBe('NG');
    expect(startingPhoneCountry('', null, null).code).toBe('');
  });

  it('focus the code when none is chosen, and the number otherwise', () => {
    expect(refusedPhoneField('noCountry')).toBe('country');
    expect(refusedPhoneField('blank')).toBe('number');
    expect(refusedPhoneField('tooShort')).toBe('number');
    expect(refusedPhoneField(null)).toBeNull();
  });
});

describe('a number before sign-in completes (sc-4235)', () => {
  it('shows the country code and the last four digits', () => {
    expect(maskedPhone({ countryCode: 'PT', lastDigits: '4512' })).toBe('+351 ••• ••• 4512');
    expect(maskedPhone({ countryCode: null, lastDigits: '4512' })).toBe('••• ••• 4512');
  });
});

describe('the country a typed number is in (sc-201615)', () => {
  it('reads the whole number, so the two countries on +1 stay apart', () => {
    expect(typedPhoneCountry('202 555 0148', 'US')).toBe('US');
    expect(typedPhoneCountry('416 555 0134', 'US')).toBe('CA');
    expect(typedPhoneCountry('+234 803 555 0142', 'GB')).toBe('NG');
  });

  it('keeps the country picked for a number it cannot place', () => {
    expect(typedPhoneCountry('12', 'US')).toBe('US');
    expect(typedPhoneCountry('', '')).toBe('');
  });
});
