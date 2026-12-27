import { phoneE164, phoneFields } from '@soirely/domain';

interface CodesRoute {
  whatsApp: boolean;
  text: boolean;
  named: string;
}

const OPEN: CodesRoute = { whatsApp: true, text: true, named: '' };

/** The sample's codes routes, by where the whole number is: +1 alone is two of them (sc-201615). */
const ROUTES: Record<string, CodesRoute> = {
  US: { whatsApp: false, text: false, named: 'the United States' },
  CA: { whatsApp: false, text: true, named: 'Canada' },
  NG: { whatsApp: true, text: false, named: 'Nigeria' },
};

const DRAMA = /^\+447700900\d{3}$/u;

export const US_NUMBER = '202 555 0148';
export const US_PHONE = `+1 ${US_NUMBER}`;
export const CANADA_PHONE = '+1 416 555 0134';
export const NIGERIA_PHONE = '+234 803 555 0142';

export const NO_TEXT = {
  signUp: (country: string) =>
    `We can’t text codes to numbers in ${country} at the moment. Use a different number, or carry on without one.`,
  settings: (country: string, saved: boolean) =>
    `We can’t text codes to numbers in ${country} at the moment. ${saved ? 'Your saved numbers have not changed.' : 'Use a different number.'}`,
  text: 'We can’t text this number. If the WhatsApp code arrives, you can still use it.',
  resend: 'We can’t text this number. If the last code arrives, you can still use it.',
  spent: 'We can’t text this number.',
  failed: (shown: string) =>
    `WhatsApp didn’t reach you on ${shown}, and we can’t text this number.`,
  useAnother: 'Use a different number',
  carryOn: 'Carry on without it',
} as const;

/** The country no code can reach, as its refusal names it, or null when a route is open. */
export function closedCountry(typed: string, picked: string): string | null {
  const country = phoneFields(phoneE164(typed, picked) ?? '')?.country ?? picked;
  const route = ROUTES[country] ?? OPEN;

  return route.whatsApp || route.text ? null : route.named;
}

export interface CodeCase {
  phone: string;
  sent: 'whatsApp' | 'text';
  /** `closes`: open as the screen opened, and closed by the time it is asked for. */
  text: 'open' | 'closed' | 'closes';
  refused: 'text' | 'resend' | null;
  /** `each`: every WhatsApp code fails a few seconds after it goes, on the open screen. */
  fails: 'never' | 'already' | 'each';
}

export const CODE_CASES = [
  'codeWhatsAppOnly',
  'codeWhatsAppFails',
  'codeWhatsAppFailed',
  'codeTextCloses',
  'codeTextRefused',
  'codeResendRefused',
  'codeCanada',
] as const;

export type CodeCaseName = (typeof CODE_CASES)[number];

export const CODE_CASE_NAMES: Record<CodeCaseName, string> = {
  codeWhatsAppOnly: 'WhatsApp only: no Text it to me instead',
  codeWhatsAppFails: 'WhatsApp fails after 3 seconds, and again after each new code',
  codeWhatsAppFailed: 'WhatsApp did not deliver, and we can’t text',
  codeTextCloses: 'Texts close while it is open: press Text it to me instead',
  codeTextRefused: 'Text it to me instead, refused',
  codeResendRefused: 'Send a new code, refused after a text',
  codeCanada: 'A Canadian number, texted as usual',
};

export function isCodeCase(state: string): state is CodeCaseName {
  return CODE_CASES.some((name) => name === state);
}

/** What the code screen opens on: the state's own number, or the route the given number has. */
export function codeCase(state: string, given: string): CodeCase {
  const nigeria = routed(NIGERIA_PHONE);

  switch (state) {
    case 'codeWhatsAppOnly':
      return nigeria;
    case 'codeWhatsAppFails':
      return { ...nigeria, fails: 'each' };
    case 'codeWhatsAppFailed':
      return { ...nigeria, fails: 'already' };
    case 'codeTextCloses':
      return { ...nigeria, text: 'closes' };
    case 'codeTextRefused':
      return { ...nigeria, text: 'closes', refused: 'text' };
    case 'codeResendRefused':
      return { ...routed(US_PHONE), refused: 'resend' };
    case 'codeCanada':
      return routed(CANADA_PHONE);
    default:
      return routed(given);
  }
}

function routed(phone: string): CodeCase {
  const route = ROUTES[phoneFields(phone)?.country ?? ''] ?? OPEN;

  return {
    phone,
    sent: route.whatsApp ? 'whatsApp' : 'text',
    text: route.text ? 'open' : 'closed',
    refused: null,
    fails: 'never',
  };
}

/** A saved number as the form holds it. The library places Ofcom's drama range in no country, so it is read as the United Kingdom. */
export function numberDraft(phone: string): { country: string; number: string } | null {
  const e164 = phone.replace(/[^+\d]/gu, '');

  return (
    phoneFields(e164) ??
    (DRAMA.test(e164) ? { country: 'GB', number: `0${e164.slice(3, 7)} ${e164.slice(7)}` } : null)
  );
}
