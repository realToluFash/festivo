import {
  type CountryCode,
  getCountries,
  getCountryCallingCode,
  parseIncompletePhoneNumber,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
} from 'libphonenumber-js/min';

export type PhoneLengthProblem = 'blank' | 'noCountry' | 'tooShort' | 'tooLong';

/** Present, and a length the country uses. Full validity is the API's, by the same library's rules. */
export function phoneLengthProblem(typed: string, country: string): PhoneLengthProblem | null {
  if (typed.trim() === '') return 'blank';
  // Nothing named a country, so the code started blank: never assume one (sc-945).
  if (country === '') return 'noCountry';

  // A country the library has no lengths for is checked for presence only, and the API decides.
  if (!isPhoneCountry(country)) return null;

  switch (validatePhoneNumberLength(typed, country)) {
    case 'TOO_SHORT':
    case 'INVALID_LENGTH':
    case 'NOT_A_NUMBER':
      return 'tooShort';
    case 'TOO_LONG':
      return 'tooLong';
    default:
      return null;
  }
}

/** Whether a number is too short or too long to be one: a length the country uses can still be too short, as +31 6 1234 is for a Dutch mobile (sc-183962). */
export function phoneOutOfLength(typed: string, country?: string): 'short' | 'long' | null {
  const region = country != null && isPhoneCountry(country) ? country : undefined;
  const length = validatePhoneNumberLength(typed, region);

  if (length === 'TOO_LONG') return 'long';
  if (length != null) return 'short';
  const parsed = parsePhoneNumberFromString(typed, region);
  if (parsed == null || parsed.isValid()) return null;

  const prefixes: string[] = [parsed.number];
  const digits = parseIncompletePhoneNumber(typed);
  const callingPrefix = `+${parsed.countryCallingCode}`;
  const nationalDigits = digits.startsWith(callingPrefix)
    ? digits.slice(callingPrefix.length)
    : digits;
  // A separated NANP 1 is a dialing prefix. A 1 inside a typed area code is part of the number.
  if (
    nationalDigits.startsWith('0') ||
    (callingPrefix === '+1' && /^1[\s.(-]/u.test(typed.trim()))
  ) {
    prefixes.push(`${callingPrefix}${nationalDigits.slice(1)}`);
  }

  return becomesValidLonger(typed, region, prefixes) ? 'short' : null;
}

function becomesValidLonger(
  typed: string,
  region: CountryCode | undefined,
  prefixes: readonly string[],
): boolean {
  for (let extra = 1; extra <= 17; extra += 1) {
    const longer = DIGITS.map((digit) => `${typed}${digit.repeat(extra)}`);
    if (
      longer.some((candidate) => {
        const parsed = parsePhoneNumberFromString(candidate, region);
        return (
          parsed?.isValid() === true && prefixes.some((prefix) => parsed.number.startsWith(prefix))
        );
      })
    ) {
      return true;
    }
    if (longer.every((number) => validatePhoneNumberLength(number, region) === 'TOO_LONG')) {
      return false;
    }
  }

  return false;
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** "+234" for Nigeria, for the code beside the number. */
export function callingCode(country: string): string | null {
  return isPhoneCountry(country) ? `+${getCountryCallingCode(country)}` : null;
}

const PHONE_COUNTRIES: ReadonlySet<string> = new Set(getCountries());

function isPhoneCountry(country: string): country is CountryCode {
  return PHONE_COUNTRIES.has(country);
}

/** "+351 ••• ••• 4512": a number before sign-in completes, its country's code and the last digits (sc-4235). */
export function maskedPhone(hint: { countryCode: string | null; lastDigits: string }): string {
  const calling = hint.countryCode == null ? null : callingCode(hint.countryCode);

  return `${calling ?? ''} ••• ••• ${hint.lastDigits}`.trim();
}

/** "+234 803 555 0142": an E.164 number as people read it. */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}

/** A search typed as a number finds a stored one from 3 digits with no letters, with or without spaces, its country code or the national 0 (sc-3772): "0803 123 4567" finds +234 803 123 4567. */
export function phoneMatches(e164: string, typed: string): boolean {
  const digits = typed.replaceAll(/\D/gu, '');

  if (/\p{L}/u.test(typed) || digits.length < 3) return false;
  if (e164.replaceAll(/\D/gu, '').includes(digits)) return true;
  const national = parsePhoneNumberFromString(e164)?.nationalNumber ?? '';

  return digits.startsWith('0') && national.startsWith(digits.slice(1));
}

/** An E.164 number as the code-and-number field shows it: "+2348031234567" is NG and "0803 123 4567". */
export function phoneFields(e164: string): { country: string; number: string } | null {
  const parsed = parsePhoneNumberFromString(e164);

  return parsed?.country == null
    ? null
    : { country: parsed.country, number: parsed.formatNational() };
}

/** Where the whole number is, which its calling code alone may not say: +1 416 picked as US is CA. */
export function typedPhoneCountry(typed: string, picked: string): string {
  return phoneFields(phoneE164(typed, picked) ?? '')?.country ?? picked;
}

/** The number typed beside a country, in E.164; null when it does not parse, for the API to refuse. */
export function phoneE164(typed: string, country: string): string | null {
  return isPhoneCountry(country)
    ? (parsePhoneNumberFromString(typed, country)?.number ?? null)
    : null;
}

/** The mobile number's country code on "A few details" (sc-485): it follows the Country until picked by hand. */
export interface PhoneCountry {
  code: string;
  picked: boolean;
}

/** The one rule for where a code starts: the first country something names, skipping blanks, else blank. */
export function firstCountry(...named: readonly (string | null | undefined)[]): string {
  return named.find((code) => code != null && code !== '') ?? '';
}

/** Where it starts: the Country on the screen, else the organisation's country, else the device's region. */
export function startingPhoneCountry(
  screenCountry: string | null,
  organisationCountry: string | null,
  deviceCountry: string | null,
): PhoneCountry {
  return { code: firstCountry(screenCountry, organisationCountry, deviceCountry), picked: false };
}

/** A changed Country carries the code with it, unless the person has chosen the code themselves. */
export function followCountry(phone: PhoneCountry, country: string): PhoneCountry {
  return phone.picked ? phone : { code: country, picked: false };
}

export function pickPhoneCountry(code: string): PhoneCountry {
  return { code, picked: true };
}

/** The phone screens' code (sc-945): the primary number's country, the Country chosen on "A few details", the device, else blank. */
export function phoneScreenCountry(
  account: {
    /** "A few details" saves its Country to the organisation; the account's own country is never written. */
    organisationCountry: string | null;
    phoneNumbers: readonly { primary: boolean; countryCode: string | null }[];
  },
  deviceCountry: string | null | undefined,
): string {
  const numberCountry = account.phoneNumbers.find((phone) => phone.primary)?.countryCode;

  return firstCountry(numberCountry, account.organisationCountry, deviceCountry);
}

/** Where focus goes when a number is refused: the code when none is chosen, else the number itself. */
export function refusedPhoneField(problem: PhoneLengthProblem | null): 'country' | 'number' | null {
  if (problem == null) return null;

  return problem === 'noCountry' ? 'country' : 'number';
}
