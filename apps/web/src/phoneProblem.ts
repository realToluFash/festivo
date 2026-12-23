import {
  type PhoneLengthProblem,
  callingCode,
  countryChoices,
  countryInSentence,
  typedPhoneCountry,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { currentLocale } from './i18n/index.ts';

/** The refusal for a typed number before it is sent, naming the country; null when it may go. */
export function phoneProblemMessage(
  problem: PhoneLengthProblem | null,
  country: string,
  t: TFunction,
): string | null {
  if (problem == null) return null;
  if (problem === 'blank') return t('verifyPhone.numberBlank');
  if (problem === 'noCountry') return t('forms.countryBlank');

  const name =
    countryChoices(currentLocale()).find(({ code }) => code === country)?.name ?? country;

  return t(problem === 'tooShort' ? 'verifyPhone.tooShort' : 'verifyPhone.tooLong', {
    country: name,
  });
}

/** The refusal for a number no code can reach (sc-201615), naming the country the whole number is in. */
export function noTextMessage(
  key: 'verifyPhone.noText' | 'contacts.noTextFirst' | 'contacts.noTextSaved',
  typed: string,
  picked: string,
  t: TFunction,
): string {
  return t(key, {
    country: countryInSentence(typedPhoneCountry(typed, picked), currentLocale()),
  });
}

/** "+44 United Kingdom", the calling code ahead of the country's name. */
export function codeChoice(code: string, name: string): string {
  return `${callingCode(code) ?? ''} ${name}`.trim();
}
