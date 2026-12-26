import { callingCode } from '@soirely/domain';

import { DOOR_EVENT } from './doorCode.ts';
import { JOB, SHIFT_NAME } from './doorCheckIn.ts';
import { type Step as RedeemStep, RESEND_FROM, DRAWN_RESEND } from './redeem.ts';
import { linkedIn, type Provider } from './providerOnly.ts';
import { SAMPLE } from './rules.ts';
import type { DemoLink } from './settings.ts';

/** A personal staff link opened in a browser, not signed in (sc-4235): Confirm it's you, the phone code, then the shift. */
export const LINK_COUNTRY = 'PT';
export const LINK_NUMBER = '+351912774512';
export const ACCOUNT_EMAIL = 'bisi.adeyemi@gmail.com';
export const OTHER_ACCOUNT = 'Samuel Okafor';
/** Too many requests: the time in the 429's Retry-After, read as a clock. */
export const RETRY_AT = '19:07';

export const S = {
  staffLink: 'Staff link',
  confirm: 'Confirm it’s you',
  sendTo: (masked: string) => `We’ll send a code to ${masked}.`,
  sendCode: 'Send code',
  notYours: 'Not your number?',
  askToChange: 'Ask the event’s organiser to change it on the roster.',
  askToAdd: 'Ask the event’s organiser to add your mobile number to the roster.',
  signIn: 'Sign in',
  signingIn: 'Signing in…',
  tooMany: 'Too many tries',
  tryAt: (time: string) => `Try again at ${time}`,
  linkFor: (name: string) => `This link is for ${name}.`,
  signedInAs: (name: string) => `Signed in as ${name}`,
  signOutContinue: 'Sign out and continue',
  signedOut: 'Signed out.',
  alternative:
    'This is an alternative number on a Soirely account, so it cannot sign you in. Make it that account’s primary number, or ask the event’s organiser to put your primary number on the roster.',
  tfTitle: 'Enter your code',
  tfIntro: (who: string) => `Open your authenticator app and enter the 6-digit code for ${who}.`,
  tfCode: 'Code',
  tfVerify: 'Verify and sign in',
  tfVerifying: 'Signing in…',
  tfRecovery: 'Use a recovery code instead',
  tfBlank: 'Enter the 6-digit code from your app.',
  tfLength: 'The code is 6 digits.',
  tfWrong: 'That code did not work. Enter the code your app shows now.',
  recoveryLater: 'Recovery codes are as sign-in draws them (page 27).',
} as const;

/** "+351 ••• ••• 4512": the country's code and the last four digits, masked by the code, never typed into the words. */
export function maskedNumber(e164: string, country = LINK_COUNTRY): string {
  const calling = callingCode(country) ?? '';
  const digits = e164.replace(/\D/gu, '');

  return `${calling} ••• ••• ${digits.slice(-4)}`;
}

export const MASKED = maskedNumber(LINK_NUMBER);
export const LINK_JOB = JOB;
export const LINK_EVENT = DOOR_EVENT;
export const ROSTER_NAME = SHIFT_NAME;

export const rightAuthenticator = (digits: string) => digits === SAMPLE.authenticator;

export function authenticatorLine(digits: string): string | null {
  if (digits === '') return S.tfBlank;

  return digits.length === 6 ? null : S.tfLength;
}

type Busy = 'no' | 'busy' | 'held';
export type CodeStep = Extract<RedeemStep, { kind: 'code' }>;

export type LinkStep =
  /** `adult`: the 18+ box, unticked each time this step opens; `adultWrong`: Send code was pressed with it unticked; any change to the box clears it, until the next press (sc-206778). */
  | {
      kind: 'confirm';
      busy: Busy;
      told: boolean;
      signedOut: boolean;
      adult: boolean;
      adultWrong: boolean;
    }
  | { kind: 'noMobile' }
  | { kind: 'tooMany' }
  | { kind: 'wrongAccount' }
  | { kind: 'alternative' }
  | { kind: 'providerOnly'; providers: readonly Provider[]; busy: Busy }
  | CodeStep
  | { kind: 'twoFactor'; digits: string; line: string | null; wrong: boolean; busy: Busy };

export const LINK_STATES = [
  'confirm',
  'adult-blank',
  'adult-confirmed',
  'sending',
  'not-your-number',
  'no-mobile',
  'code',
  'code-blank',
  'code-short',
  'code-wrong',
  'code-expired',
  'code-exhausted',
  'code-text-fails',
  'code-text-failed',
  'two-factor',
  'two-factor-no-email',
  'two-factor-blank',
  'two-factor-wrong',
  'code-alternative',
  'alternative-number',
  'code-provider-only',
  'code-provider-only-apple',
  'code-provider-only-both',
  'provider-only',
  'provider-only-apple',
  'provider-only-both',
  'wrong-account',
  'too-many',
  'signed-out',
] as const;

export type LinkState = (typeof LINK_STATES)[number];

export function linkStateOf(name: string | null): LinkState {
  return LINK_STATES.find((one) => one === name) ?? 'confirm';
}

export const freshConfirm = (
  extra: Partial<Extract<LinkStep, { kind: 'confirm' }>> = {},
): LinkStep => ({
  kind: 'confirm',
  busy: 'no',
  told: false,
  signedOut: false,
  adult: false,
  adultWrong: false,
  ...extra,
});

export const freshCode = (resend = RESEND_FROM): CodeStep => ({
  kind: 'code',
  via: 'whatsapp',
  digits: '',
  problem: null,
  line: null,
  resend,
  busy: 'no',
  wrongs: 0,
});

const code = (extra: Partial<CodeStep> = {}): LinkStep => ({
  ...freshCode(DRAWN_RESEND),
  ...extra,
});

export const freshTwoFactor = (): LinkStep => ({
  kind: 'twoFactor',
  digits: '',
  line: null,
  wrong: false,
  busy: 'no',
});

/** Who the authenticator line names: the account's email, or its masked number when it has none. */
export const twoFactorFor = (state: LinkState) =>
  state === 'two-factor-no-email' ? MASKED : ACCOUNT_EMAIL;

/** What the number turns out to be after the right code: an account with two-factor, a verified alternative on one, or a member whose organisation signs in with Google or Apple only (sc-94849). */
export type LinkStart = {
  step: LinkStep;
  twoFactor: boolean;
  alternative?: boolean;
  providers?: readonly Provider[];
  /** The first "Text it to me instead" does not get through; the next one does (sc-146027). */
  textFails?: boolean;
};

export const refusedStep = (providers: readonly Provider[]): LinkStep => ({
  kind: 'providerOnly',
  providers,
  busy: 'no',
});

/** The step a state opens on, and what the account behind the number holds. */
export function linkStart(state: LinkState): LinkStart {
  switch (state) {
    case 'adult-blank':
      return { step: freshConfirm({ adultWrong: true }), twoFactor: false };
    case 'adult-confirmed':
      return { step: freshConfirm({ adult: true }), twoFactor: false };
    case 'sending':
      return { step: freshConfirm({ busy: 'held', adult: true }), twoFactor: false };
    case 'not-your-number':
      return { step: freshConfirm({ told: true }), twoFactor: false };
    case 'no-mobile':
      return { step: { kind: 'noMobile' }, twoFactor: false };
    case 'code':
      return { step: code({ digits: '48' }), twoFactor: false };
    case 'code-blank':
      return { step: code({ line: 'blank' }), twoFactor: false };
    case 'code-short':
      return { step: code({ digits: '4829', line: 'short' }), twoFactor: false };
    case 'code-wrong':
      return { step: code({ digits: '482914', problem: 'wrong', wrongs: 1 }), twoFactor: false };
    case 'code-expired':
      return { step: code({ problem: 'expired', resend: 0 }), twoFactor: false };
    case 'code-exhausted':
      return { step: code({ problem: 'exhausted', resend: 0 }), twoFactor: false };
    case 'code-text-fails':
      return { step: code(), twoFactor: false, textFails: true };
    case 'code-text-failed':
      return { step: code({ textFailed: true }), twoFactor: false, textFails: true };
    case 'two-factor':
    case 'two-factor-no-email':
      return { step: freshTwoFactor(), twoFactor: true };
    case 'two-factor-blank':
      return { step: { ...freshTwoFactor(), line: S.tfBlank } as LinkStep, twoFactor: true };
    case 'two-factor-wrong':
      return {
        step: { kind: 'twoFactor', digits: '714303', line: null, wrong: true, busy: 'no' },
        twoFactor: true,
      };
    case 'code-alternative':
      return { step: code({ digits: '48' }), twoFactor: false, alternative: true };
    case 'alternative-number':
      return { step: { kind: 'alternative' }, twoFactor: false, alternative: true };
    case 'code-provider-only':
    case 'code-provider-only-apple':
    case 'code-provider-only-both':
      return { step: code({ digits: '48' }), twoFactor: false, providers: linkedIn(state) };
    case 'provider-only':
    case 'provider-only-apple':
    case 'provider-only-both':
      return {
        step: refusedStep(linkedIn(state)),
        twoFactor: false,
        providers: linkedIn(state),
      };
    case 'wrong-account':
      return { step: { kind: 'wrongAccount' }, twoFactor: false };
    case 'too-many':
      return { step: { kind: 'tooMany' }, twoFactor: false };
    case 'signed-out':
      return { step: freshConfirm({ signedOut: true }), twoFactor: false };
    default:
      return { step: freshConfirm(), twoFactor: false };
  }
}

/** Where the right phone code lands: the authenticator next when the account has two-factor, else the shift at once. */
export const SHIFT_HREF = '/demo/my-night';

/** A press on the staff link signed out signs in first and comes back to it (sc-112434): only the demo's own staff-link pages. */
export function landingOf(raw: string | null): string {
  return raw != null && raw.startsWith('/demo/staff-link/') ? raw : SHIFT_HREF;
}

const at = (state: LinkState, name: string): DemoLink => ({
  to: `/demo/staff-sign-in?state=${state}`,
  name,
});

export const STAFF_SIGN_IN_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Staff link · opening it, signed out',
    states: [
      at(
        'confirm',
        'Confirm it’s you: the event, the job, the masked number, the 18+ box not ticked',
      ),
      at('adult-blank', 'Send code, the 18+ box not ticked: nothing sent (sc-206778)'),
      at('adult-confirmed', 'The 18+ box ticked: Send code goes (sc-206778)'),
      at('sending', 'Send code, sending'),
      at('not-your-number', 'Not your number?: ask the organiser, nothing sent'),
      at('no-mobile', 'No mobile number on the roster'),
      at('too-many', 'Over the limit (429): nothing about the event'),
    ],
  },
  {
    name: 'Staff link · the phone code',
    states: [
      at('code', 'Check WhatsApp, Sign in'),
      at('code-blank', 'Sign in, left blank'),
      at('code-short', 'Not six digits'),
      at('code-wrong', 'A wrong code'),
      at('code-expired', 'An expired code'),
      at('code-exhausted', 'The phone code, tried five times'),
      at('code-text-fails', 'Text it to me instead does not get through: tap it'),
      at(
        'code-text-failed',
        'Text it to me instead did not get through: the note, until the next tap',
      ),
      at('two-factor', 'Two-factor next: Enter your code'),
      at('two-factor-no-email', 'Two-factor on an account with no email: the masked number'),
      at('two-factor-blank', 'Two-factor, left blank'),
      at('two-factor-wrong', 'Two-factor, a wrong code'),
      at('code-alternative', 'An alternative number on an account: the code, before the right one'),
      at('alternative-number', 'An alternative number on an account, after the right code'),
    ],
  },
  {
    name: 'Staff link · a member of an organisation that signs in with Google or Apple only (sc-94849)',
    states: [
      at('code-provider-only', 'Google linked: the code, before the right one'),
      at('provider-only', 'Google linked, after the right code: Continue with Google'),
      at('code-provider-only-apple', 'Apple linked: the code, before the right one'),
      at('provider-only-apple', 'Apple linked, after the right code: Continue with Apple'),
      at('code-provider-only-both', 'Both linked: the code, before the right one'),
      at('provider-only-both', 'Both linked, after the right code: Google, then Apple'),
    ],
  },
  {
    name: 'Staff link · signed in, and signed out',
    states: [
      at('wrong-account', 'Signed in as someone else: This link is for…'),
      { to: SHIFT_HREF, name: 'Signed in: straight to the shift, Sign out at the end' },
      at('signed-out', 'Signed out: a status above Confirm it’s you'),
    ],
  },
];
