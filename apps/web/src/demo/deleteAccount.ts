/** Deleting a Soirely account (sc-206806): every step, state and word, as in the app's demo. Nothing is sent. */

import { PASSWORD_MINIMUM_LENGTH, formatCountdown, meetsPasswordLength } from '@soirely/domain';

import { RESEND_SECONDS } from './rules.ts';

export const PRIVACY_CONTACT = 'support@soirely.com';
export const APPLE_STEPS = 'https://support.apple.com/en-us/102571';
export const KEPT_AT = '/privacy?lang=en#how-long-we-keep-it';
export const GONE_BY = 'Saturday, Jan 23';
export const RIGHT = {
  password: 'correct horse battery',
  code: '482913',
  second: '714302',
  recovery: 'vtxp-rh7y',
} as const;

export const SSO_EMAIL = 'ade@ire.events';

const ORG = 'Ire Events';
const SSO = 'Okta';
const LOCKED_UNTIL = '19:07';
const PROOF_MINUTES = 5;
const NOTHING = 'Nothing has been deleted.';

export type Way = 'password' | 'google' | 'apple' | 'sso' | 'phone';

export interface Who {
  way: Way;
  contact: string;
  /** Apple is linked, so the flow asks for Apple unless it was the way they confirmed. */
  apple: boolean;
  second: 'none' | 'app' | 'passkey';
  member: boolean;
  leads: boolean;
  /** Accepted the Terms for an organisation, now or before, so its work and that proof stay. */
  terms: boolean;
  blocked: boolean;
}

export interface Owned {
  id: string;
  name: string;
  held: readonly [number, number, number];
  heir: boolean;
  done: 'Transferred' | 'Deleted' | null;
}

const NOUNS = ['event', 'guest', 'member'] as const;

export function countsOf(org: Owned): string[] {
  return org.held.map((count, index) => `${count} ${NOUNS[index]}${count === 1 ? '' : 's'}`);
}

export function goesWith(org: Owned): string {
  const [events, guests, members] = countsOf(org);

  return `${events}, ${guests} and ${members} are deleted with it.`;
}

export type Trouble =
  | 'blank'
  | 'wrong'
  | 'short'
  | 'locked'
  | 'closed'
  | 'failed'
  | 'other'
  | 'expired'
  | 'exhausted'
  | 'gone'
  | 'blocked'
  | 'offline'
  | 'long';

export type Step =
  | { at: 'orgs'; load: 'ready' | 'loading' | 'failed'; missed: string | null; late: boolean }
  | { at: 'prove'; trouble: Trouble | null; help: boolean }
  | {
      at: 'code';
      trouble: Trouble | null;
      texted: boolean;
      /** Seconds until a new code can be sent. */
      wait: number;
    }
  | { at: 'second'; trouble: Trouble | null; key: boolean }
  | { at: 'setPassword'; trouble: Trouble | null; password: 'blank' | 'short' | null }
  | { at: 'apple'; trouble: Trouble | null }
  | { at: 'appleSteps' }
  | { at: 'confirm'; trouble: Trouble | null; sending: boolean }
  | { at: 'receipt' }
  | { at: 'pending' }
  | { at: 'start' }
  | { at: 'signIn'; trouble: Trouble | null; sso: boolean }
  | { at: 'number'; trouble: Trouble | null }
  | { at: 'unknown'; what: 'number' | 'google' | 'apple' | 'work' }
  | { at: 'elsewhere' }
  | { at: 'already' };

export interface Flow {
  who: Who;
  owned: readonly Owned[];
  step: Step;
  /** Started from the public page, signed out: they proved who they are before anything else, and never get a session. */
  open: boolean;
  /** The one they set on the way, which then confirms it's them. */
  password?: string;
}

export type Act =
  | 'continue'
  | 'keep'
  | 'help'
  | 'retry'
  | 'sendNew'
  | 'tick'
  | 'textInstead'
  | 'useCode'
  | 'useKey'
  | 'cantApple'
  | 'setPassword'
  | 'signIn'
  | 'useNumber'
  | 'google'
  | 'apple'
  | 'sso'
  | 'back'
  | 'end';

export interface FieldView {
  key: 'password' | 'code' | 'newPassword' | 'email';
  label: string;
  secret: boolean;
  help?: string;
  error: string | null;
}

export interface NoticeView {
  title: string;
  body?: string;
  /** Read out at once: it answers a press. */
  alert: boolean;
}

export interface View {
  title: string;
  lines: readonly string[];
  notice: NoticeView | null;
  fields: readonly FieldView[];
  provider: 'google' | 'apple' | null;
  verb: { label: string; busy: boolean } | null;
  quiet: readonly { label: string; act: Act; off?: boolean }[];
  facts: readonly string[];
  link: { before: string; label: string; to: 'privacy' | 'apple' } | null;
  help: string | null;
}

export const W = {
  wayIn: 'Delete your account…',
  wayInLine:
    'Your access ends straight away, and the account is permanently deleted within 30 days.',
  section: 'Delete your account',
  cancel: 'Cancel',
  keep: 'Keep my account',
  go: 'Delete my account',
  going: 'Deleting…',
  transfer: 'Transfer ownership',
  deleteOrg: 'Delete organisation…',
  noHeir: 'Nobody else is an active member, so there is nobody to transfer it to.',
  loading: 'Loading your organisations…',
  loadFailed: 'Your organisations could not be loaded.',
  tryAgain: 'Try again',
  linkedPage: 'Privacy notice',
  frontPage: 'Go to the front page',
  welcome: 'Go to Welcome',
  signOut: 'Sign out',
} as const;

export const PUBLIC = {
  title: 'Delete your Soirely account',
  named: 'Soirely is run by Soirely Ltd. You can do this here, without the app.',
  steps: [
    'Show that the account is yours: sign in, or use your mobile number if you worked at an event.',
    'If you are the only owner of any organisations, transfer ownership or delete each one before you continue.',
    'Confirm. Your access ends straight away, and your account is permanently deleted within 30 days.',
  ],
  signIn: 'Sign in to delete your account',
  number: 'Use my mobile number',
  summary: [
    {
      key: 'deleted',
      title: 'What is deleted',
      lead: 'Within 30 days we delete:',
      items: [
        'Your email addresses and mobile numbers',
        'Your ways of signing in',
        'Your place in any organisation',
        'Your notification settings and calendar links',
        'What you asked the assistant',
        'Export files we still hold for you',
      ],
      foot: 'Copies in our backups go within 40 days after that.',
    },
    {
      key: 'shared',
      title: 'Shared work',
      lead: 'Work you did in an organisation stays with it. We take your name off it, except on the records described below and in the Privacy notice. If someone typed your name in a title, a note or a message, it stays until they remove it or the event is permanently deleted.',
      items: [],
      foot: null,
    },
    {
      key: 'kept',
      title: 'What we keep, and for how long',
      lead: null,
      items: [
        'If you accepted our Terms for an organisation: your name, your email address or mobile number, and what you accepted and when, until six years after that organisation is permanently deleted.',
        'A record of what you did in Soirely, with your name, IP address and device. Some entries include your email address or mobile number.',
        'If you stopped messages, or email to you failed: a coded form of your number or address, so that they stay stopped.',
      ],
      foot: null,
    },
    {
      key: 'hosts',
      title: 'What hosts keep',
      lead: null,
      items: [
        'If you worked at an event, or helped run its schedule, its host keeps a record of it for as long as it keeps the event: your name, what you did, and any shifts, hours and pay.',
        'Your mobile number and email address come off an event’s staff list 30 days after the event finishes, or sooner if the host takes you off the list. If the host never publishes the event or never sets an end for it, they stay until the event is permanently deleted, unless the host takes you off the list sooner.',
        'Deleting your account does not delete what a host holds about you as a guest.',
      ],
      foot: null,
    },
  ],
  isSummary: 'This is a summary.',
  seeAll: 'See everything we keep, and for how long.',
  stuck: 'Can’t sign in?',
  reset: 'Reset your password',
  lost: 'Lost your two-factor device?',
  write: 'If neither works, email us and we will help you delete your account:',
  numberTitle: 'Use your mobile number',
  numberLead: 'Enter the mobile number you used for work on Soirely. We will send you a code.',
  tooMany: 'You have requested too many codes. Try again later.',
  country: 'Country',
  mobile: 'Mobile number',
  sendCode: 'Send code',
  back: 'Back',
  fromStaff: 'Delete your Soirely account',
} as const;

const NUMBER_TROUBLE: Partial<Record<Trouble, string>> = {
  blank: 'Enter your mobile number.',
  short: 'That number is too short. Check it and try again.',
  long: 'That number is too long. Check it and try again.',
};

export function numberTrouble(typed: string): Trouble | null {
  const digits = typed.replace(/\D/gu, '').replace(/^0/u, '');
  if (digits === '') return 'blank';
  if (digits.length < 10) return 'short';

  return digits.length > 10 ? 'long' : null;
}

export function numberLine(trouble: Trouble | null): string | null {
  return trouble == null ? null : (NUMBER_TROUBLE[trouble] ?? null);
}

const PROVIDERS = { google: 'Google', apple: 'Apple', sso: SSO } as const;

const EMPTY: Omit<View, 'title'> = {
  lines: [],
  notice: null,
  fields: [],
  provider: null,
  verb: null,
  quiet: [],
  facts: [],
  link: null,
  help: null,
};

const go = (label: string, busy = false) => ({ label, busy });
const told = (title: string, body?: string): NoticeView =>
  body == null ? { title, alert: true } : { title, body, alert: true };

export function waiting(owned: readonly Owned[]): readonly Owned[] {
  return owned.filter((one) => one.done == null);
}

function proveNotice(way: Way, trouble: Trouble | null, contact: string): NoticeView | null {
  if (trouble === 'expired')
    return told(
      'Confirm it’s you again',
      `That was more than ${PROOF_MINUTES} minutes ago. ${NOTHING}`,
    );
  if (trouble === 'locked') return told('Too many tries', `Try again at ${LOCKED_UNTIL}.`);
  if (trouble === 'blocked') return told(`We can’t send a code to ${contact}.`, NOTHING);
  if (way === 'password' || way === 'phone') return null;

  const name = PROVIDERS[way];
  const account = way === 'sso' ? 'work account' : `${name} Account`;
  switch (trouble) {
    case 'closed':
      return told(`${name} was closed before it finished.`, `${NOTHING} Try again.`);
    case 'failed':
      return told(`${name} didn’t finish.`, `${NOTHING} Try again.`);
    case 'other':
      return told(
        `That is a different ${account}.`,
        `${NOTHING} Try again with the one this Soirely account uses.`,
      );
    case 'gone':
      return told(
        `${ORG} no longer signs you in through ${name}.`,
        `${NOTHING} Set a password instead, then use it to confirm it’s you.`,
      );
    default:
      return null;
  }
}

function proveView(who: Who, step: Extract<Step, { at: 'prove' }>): View {
  const { way, contact } = who;
  const { trouble } = step;
  const base: View = {
    ...EMPTY,
    title: 'Confirm it’s you',
    notice: proveNotice(way, trouble, contact),
    quiet: [{ label: 'Can’t sign in?', act: 'help' }],
    help:
      step.help || trouble === 'blocked'
        ? `Email ${PRIVACY_CONTACT} and we will help you delete your account.`
        : null,
  };

  if (way === 'password')
    return {
      ...base,
      lines: ['So that nobody else can delete your account.'],
      fields: [
        {
          key: 'password',
          label: 'Your password',
          secret: true,
          error:
            trouble === 'blank'
              ? 'Enter your password.'
              : trouble === 'wrong'
                ? `That is not your password. ${NOTHING}`
                : null,
        },
      ],
      verb: trouble === 'locked' ? null : go('Continue'),
    };
  if (way === 'phone')
    return {
      ...base,
      lines: trouble === 'blocked' ? [] : [`We’ll send a code to ${contact}.`],
      verb: trouble === 'blocked' ? null : go('Send code'),
    };
  if (way === 'sso')
    return {
      ...base,
      lines: trouble === 'gone' ? [] : [`${ORG} signs you in through ${SSO}.`],
      verb: trouble === 'gone' ? go('Set a password') : go(`Continue to ${SSO}`),
    };

  return {
    ...base,
    lines: [
      `You sign in with ${PROVIDERS[way]}, so confirm with ${PROVIDERS[way]}.`,
      ...(way === 'apple' ? ['It also lets us disconnect Soirely from your Apple Account.'] : []),
    ],
    provider: way,
  };
}

function codeView(who: Who, step: Extract<Step, { at: 'code' }>): View {
  const { texted, trouble } = step;
  const from = texted ? 'the text' : 'WhatsApp';
  const spent = trouble === 'expired' || trouble === 'exhausted';
  const line =
    trouble === 'blank'
      ? `Enter the 6-digit code from ${from}.`
      : trouble === 'short'
        ? 'The code is 6 digits.'
        : trouble === 'wrong'
          ? `That code does not match. Check the newest ${texted ? 'text' : 'WhatsApp message'} from Soirely and try again.`
          : null;

  return {
    ...EMPTY,
    title: texted ? 'Check your messages' : 'Check WhatsApp',
    lines: [texted ? `We texted a code to ${who.contact}.` : `We sent a code to ${who.contact}.`],
    notice:
      trouble === 'expired'
        ? told('That code has expired', `Send a new one. ${NOTHING}`)
        : trouble === 'exhausted'
          ? told('Too many wrong tries', `That code no longer works. Send a new one. ${NOTHING}`)
          : null,
    fields: spent ? [] : [{ key: 'code', label: `Code from ${from}`, secret: false, error: line }],
    verb: spent ? go('Send a new code') : go('Continue'),
    quiet: spent
      ? []
      : [
          ...(texted ? [] : [{ label: 'Text it to me instead', act: 'textInstead' as const }]),
          {
            label:
              step.wait > 0
                ? `Send a new code in ${formatCountdown(step.wait)}`
                : 'Send a new code',
            act: 'sendNew',
            off: step.wait > 0,
          },
        ],
  };
}

function secondView(who: Who, step: Extract<Step, { at: 'second' }>): View {
  if (step.key)
    return {
      ...EMPTY,
      title: 'Use your passkey',
      lines: ['Your account uses two-factor. Unlock your passkey to carry on.'],
      notice:
        step.trouble === 'wrong'
          ? told('That passkey did not work.', `${NOTHING} Try again.`)
          : null,
      verb: go('Use a passkey'),
      quiet: [{ label: 'Use a code instead', act: 'useCode' }],
    };

  return {
    ...EMPTY,
    title: 'Enter your code',
    lines: ['Your account uses two-factor.'],
    fields: [
      {
        key: 'code',
        label: 'Code',
        secret: false,
        help: 'From your authenticator app, or one of your recovery codes.',
        error:
          step.trouble === 'blank'
            ? 'Enter a code from your app, or a recovery code.'
            : step.trouble === 'wrong'
              ? 'That code did not work. Check your app and try again.'
              : null,
      },
    ],
    verb: go('Continue'),
    quiet: who.second === 'passkey' ? [{ label: 'Use a passkey instead', act: 'useKey' }] : [],
  };
}

function setPasswordView(who: Who, step: Extract<Step, { at: 'setPassword' }>): View {
  const expired = step.trouble === 'expired';

  return {
    ...EMPTY,
    title: 'Set a password',
    lines: [`We sent a code to ${who.contact}. Then confirm it’s you with the new password.`],
    notice: expired ? told('That code has expired', `Send a new one. ${NOTHING}`) : null,
    fields: expired
      ? []
      : [
          {
            key: 'code',
            label: 'Code from the email',
            secret: false,
            error:
              step.trouble === 'blank'
                ? 'Enter the 6-digit code from the email.'
                : step.trouble === 'short'
                  ? 'The code is 6 digits.'
                  : step.trouble === 'wrong'
                    ? 'That code does not match. Check the newest email from Soirely and try again.'
                    : null,
          },
          {
            key: 'newPassword',
            label: 'New password',
            secret: true,
            help: `At least ${PASSWORD_MINIMUM_LENGTH} characters.`,
            error:
              step.password === 'blank'
                ? 'Enter a new password.'
                : step.password === 'short'
                  ? `Use at least ${PASSWORD_MINIMUM_LENGTH} characters.`
                  : null,
          },
        ],
    verb: expired ? go('Send a new code') : go('Set password'),
    quiet: [],
  };
}

function appleView(step: Extract<Step, { at: 'apple' }>): View {
  const notices: Partial<Record<Trouble, NoticeView>> = {
    closed: told('Apple was closed before it finished.', `${NOTHING} Try again.`),
    other: told(
      'That is a different Apple Account.',
      `${NOTHING} Try again with the one linked to this Soirely account.`,
    ),
    failed: told('Apple can’t be reached right now.', `${NOTHING} Try again in a moment.`),
  };

  return {
    ...EMPTY,
    title: 'Disconnect Soirely from Apple',
    lines: [
      'You can sign in to Soirely with Apple. Continue with Apple so that we can disconnect Soirely from your Apple Account.',
    ],
    notice: step.trouble == null ? null : (notices[step.trouble] ?? null),
    provider: 'apple',
    quiet: [{ label: 'Can’t use this Apple Account', act: 'cantApple' }],
  };
}

export function facts(who: Who): string[] {
  return [
    'Your access ends straight away, on every device.',
    ...(who.member ? ['Your membership of each organisation ends.'] : []),
    ...(who.leads ? ['The remaining owners take over the events you lead.'] : []),
    'Your account is permanently deleted within 30 days.',
    'This can’t be undone.',
  ];
}

export function keptLine(who: Who): string {
  return who.terms
    ? 'Organisations keep shared work, hosts keep their staff records and Soirely keeps security records and proof that you accepted the Terms. These records are kept for different periods.'
    : 'Hosts keep their staff records and Soirely keeps security records. These records are kept for different periods.';
}

function confirmView(who: Who, step: Extract<Step, { at: 'confirm' }>): View {
  return {
    ...EMPTY,
    title: 'Delete your account?',
    facts: facts(who),
    lines: [keptLine(who)],
    link: {
      before: 'See how long we keep these records in the',
      label: W.linkedPage,
      to: 'privacy',
    },
    notice:
      step.trouble === 'offline'
        ? told('You’re offline.', 'Nothing was deleted. Try again when you are back online.')
        : step.trouble === 'failed'
          ? told('That didn’t go through.', 'Nothing was deleted. Try again.')
          : null,
    verb: go(step.sending ? W.going : W.go, step.sending),
    quiet: [{ label: W.keep, act: 'keep' }],
  };
}

function receiptView(who: Who): View {
  return {
    ...EMPTY,
    title: 'Your account is being deleted',
    lines: [
      ...(who.blocked ? [] : [`It will be gone by ${GONE_BY}.`]),
      'You are signed out everywhere.',
      who.blocked
        ? `We can’t send a message to ${who.contact}, so note this date: ${GONE_BY}.`
        : `When it is gone, we’ll send one message to ${who.contact}.`,
    ],
    link: who.apple
      ? {
          before: 'If Soirely still appears in your Apple Account,',
          label: 'follow Apple’s steps to remove it',
          to: 'apple',
        }
      : null,
  };
}

const UNKNOWN = {
  number: 'No Soirely account signs in with this number.',
  google: 'No Soirely account signs in with that Google Account.',
  apple: 'No Soirely account signs in with that Apple Account.',
  work: 'No Soirely account signs in with that work account.',
} as const;

export function unknownLine(what: keyof typeof UNKNOWN): string {
  return UNKNOWN[what];
}

export const SIGN_IN_WRONG = 'That email and password do not match.';

export function viewOf(flow: Flow): View {
  const { who, step } = flow;
  switch (step.at) {
    case 'prove':
      return proveView(who, step);
    case 'code':
      return codeView(who, step);
    case 'second':
      return secondView(who, step);
    case 'setPassword':
      return setPasswordView(who, step);
    case 'apple':
      return appleView(step);
    case 'appleSteps':
      return {
        ...EMPTY,
        title: 'Remove Soirely from Apple yourself',
        lines: [
          'We can’t disconnect Soirely from an Apple Account you can’t use. You can still delete your Soirely account now.',
        ],
        link: {
          before: 'When you can use it again, follow',
          label: 'Apple’s steps for removing access',
          to: 'apple',
        },
        verb: go('Continue'),
      };
    case 'confirm':
      return confirmView(who, step);
    case 'receipt':
      return receiptView(who);
    case 'pending':
      return {
        ...EMPTY,
        title: 'This account is being deleted.',
        lines: [`It will be gone by ${GONE_BY}.`],
      };
    case 'orgs': {
      const [only] = flow.owned;
      const one = step.load === 'ready' && flow.owned.length === 1 && only != null;

      return {
        ...EMPTY,
        title: one ? 'Your organisation' : 'Your organisations',
        lines: [
          waiting(flow.owned).length === 0
            ? 'Nothing is left to sort out.'
            : one
              ? `You are the only owner of ${only.name}. ${only.heir ? 'Pass it to someone else or delete it' : 'Delete it'}, then you can delete your account.`
              : 'You are the only owner of these. Pass each one to someone else or delete it, then you can delete your account.',
        ],
        notice: step.late
          ? told(
              `You are now the only owner of ${waiting(flow.owned)[0]?.name ?? ORG}.`,
              'Nothing was deleted. Sort it out here, then carry on.',
            )
          : null,
        verb: step.load === 'ready' ? go('Continue') : null,
      };
    }
    case 'elsewhere':
      return {
        ...EMPTY,
        title: 'Confirm another way',
        lines: [
          `A code sent to your phone cannot sign you in to this account. ${ORG} asks everyone in it to use ${SSO}.`,
          NOTHING,
        ],
        verb: go(`Continue to ${SSO}`),
      };
    case 'already':
      return {
        ...EMPTY,
        title: PUBLIC.title,
        lines: [`You are signed in as ${who.contact}.`],
        verb: go('Continue'),
        quiet: [{ label: W.signOut, act: 'end' }],
      };
    case 'unknown':
    case 'start':
    case 'signIn':
    case 'number':
      return { ...EMPTY, title: PUBLIC.title };
  }
}

export function missedLine(name: string): string {
  return `Transfer or delete ${name} before you continue.`;
}

const AT = {
  orgs: { at: 'orgs', load: 'ready', missed: null, late: false },
  prove: { at: 'prove', trouble: null, help: false },
  code: { at: 'code', trouble: null, texted: false, wait: RESEND_SECONDS },
  setPassword: { at: 'setPassword', trouble: null, password: null },
  apple: { at: 'apple', trouble: null },
  confirm: { at: 'confirm', trouble: null, sending: false },
} as const satisfies Record<string, Step>;

const at = (flow: Flow, step: Step): Flow => ({ ...flow, step });

/** After the way in answered: two-factor, then the organisations for somebody who started signed out, then Apple where it is linked and was not that way in, then the last question. */
function afterProof(flow: Flow, secondDone: boolean): Flow {
  const { who } = flow;
  if (!secondDone && who.second !== 'none')
    return at(flow, { at: 'second', trouble: null, key: who.second === 'passkey' });
  if (flow.open && waiting(flow.owned).length > 0) return at(flow, AT.orgs);

  return lastSteps(flow);
}

function lastSteps(flow: Flow): Flow {
  const { who } = flow;

  return at(flow, who.apple && who.way !== 'apple' ? AT.apple : AT.confirm);
}

export function firstStep(flow: Flow): Flow {
  return waiting(flow.owned).length > 0 ? at(flow, AT.orgs) : at(flow, AT.prove);
}

export type Typed = Partial<Record<FieldView['key'] | 'contact', string>>;

export function masked(dial: string, number: string): string {
  return `${dial} ••• ••• ${number.replace(/\D/gu, '').slice(-4)}`;
}

function signedInBy(act: Act): Pick<Flow, 'who' | 'owned'> {
  if (act === 'sso') return { who: ADE, owned: [] };
  if (act === 'google') return { who: { ...FOLAKE, way: 'google' }, owned: [IRE] };
  if (act === 'apple') return { who: { ...FOLAKE, way: 'apple', apple: true }, owned: [IRE] };

  return { who: FOLAKE, owned: [IRE] };
}

function codeTrouble(typed: string, right: readonly string[], figures: boolean): Trouble | null {
  const plain = typed.trim().toLowerCase();
  if (plain === '') return 'blank';
  if (figures && !/^\d{6}$/u.test(plain)) return 'short';

  return right.includes(plain) ? null : 'wrong';
}

export function firstField(view: View): number {
  return Math.max(
    0,
    view.fields.findIndex((field) => field.error != null),
  );
}

export function autoFill(key: keyof Typed): string {
  if (key === 'code') return 'one-time-code';
  if (key === 'email') return 'email';

  return key === 'password' ? 'current-password' : 'new-password';
}

/** Whether what is typed stays after a press that stays on its step: a new code or another way to prove it starts empty. */
export function keepsTyped(act: Act): boolean {
  return act === 'continue' || act === 'help';
}

/** What a press does. Null ends the flow with nothing changed. */
export function press(flow: Flow, act: Act, typed: Typed = {}): Flow | null {
  const { who, step } = flow;
  if (act === 'keep' || act === 'end') return null;
  switch (step.at) {
    case 'orgs': {
      if (act === 'retry') return at(flow, { ...step, load: 'ready' });
      const left = waiting(flow.owned)[0];

      if (left == null) return flow.open ? lastSteps(flow) : at(flow, AT.prove);

      return at(flow, { ...step, missed: left.id });
    }
    case 'prove': {
      if (act === 'help') return at(flow, { ...step, help: !step.help });
      if (who.way === 'phone') return at(flow, AT.code);
      if (step.trouble === 'gone') return at(flow, AT.setPassword);
      if (who.way !== 'password') return afterProof(flow, false);
      const password = typed.password ?? '';
      if (password === '') return at(flow, { ...step, trouble: 'blank' });

      return password === (flow.password ?? RIGHT.password)
        ? afterProof(flow, false)
        : at(flow, { ...step, trouble: 'wrong' });
    }
    case 'code': {
      if (act === 'tick') return at(flow, { ...step, wait: Math.max(0, step.wait - 1) });
      if (act === 'textInstead') return at(flow, { ...AT.code, texted: true });
      if (act === 'sendNew')
        return step.wait > 0 ? flow : at(flow, { ...AT.code, texted: step.texted });
      if (step.trouble === 'expired' || step.trouble === 'exhausted')
        return at(flow, { ...AT.code, texted: step.texted });
      const trouble = codeTrouble(typed.code ?? '', [RIGHT.code], true);

      return trouble == null ? afterProof(flow, false) : at(flow, { ...step, trouble });
    }
    case 'second': {
      if (act === 'useCode' || act === 'useKey')
        return at(flow, { at: 'second', trouble: null, key: act === 'useKey' });
      const trouble = step.key
        ? null
        : codeTrouble(typed.code ?? '', [RIGHT.second, RIGHT.recovery], false);

      return trouble == null ? afterProof(flow, true) : at(flow, { ...step, trouble });
    }
    case 'setPassword': {
      if (step.trouble === 'expired') return at(flow, AT.setPassword);
      const password = typed.newPassword ?? '';
      const found = codeTrouble(typed.code ?? '', [RIGHT.code], true);
      const weak = password === '' ? 'blank' : meetsPasswordLength(password) ? null : 'short';
      if (found != null || weak != null)
        return at(flow, {
          at: 'setPassword',
          trouble: found === 'wrong' && weak != null ? null : found,
          password: weak,
        });

      return { ...flow, password, who: { ...who, way: 'password' }, step: AT.prove };
    }
    case 'apple':
      return at(flow, act === 'cantApple' ? { at: 'appleSteps' } : AT.confirm);
    case 'appleSteps':
      return at(flow, AT.confirm);
    case 'confirm':
      return at(flow, step.sending ? { at: 'receipt' } : { ...AT.confirm, sending: true });
    case 'start':
    case 'unknown':
      return act === 'signIn'
        ? { ...flow, who: FOLAKE, step: { at: 'signIn', trouble: null, sso: false } }
        : { ...flow, who: GRACE, step: { at: 'number', trouble: null } };
    case 'signIn':
      if (act === 'back') return at(flow, { at: 'start' });
      if (act === 'continue' && typed.password !== RIGHT.password)
        return at(flow, { at: 'signIn', trouble: 'wrong', sso: false });

      return afterProof({ ...flow, ...signedInBy(act) }, false);
    case 'number':
      return act === 'back'
        ? at(flow, { at: 'start' })
        : { ...flow, who: { ...who, contact: typed.contact ?? who.contact }, step: AT.code };
    case 'elsewhere':
      return afterProof({ ...flow, who: { ...who, way: 'sso' } }, false);
    case 'already':
      return firstStep({ ...flow, open: false });
    case 'receipt':
    case 'pending':
      return null;
  }
}

export function sorted(flow: Flow, id: string, how: 'Transferred' | 'Deleted'): Flow {
  return {
    ...flow,
    owned: flow.owned.map((one) => (one.id === id ? { ...one, done: how } : one)),
    step: AT.orgs,
  };
}

const FOLAKE: Who = {
  way: 'password',
  contact: 'f•••@ire.events',
  apple: false,
  second: 'none',
  member: true,
  leads: false,
  terms: true,
  blocked: false,
};
const GRACE: Who = {
  ...FOLAKE,
  way: 'phone',
  contact: '+44 ••• ••• 3456',
  member: false,
  terms: false,
};
const ADE: Who = { ...FOLAKE, way: 'sso', contact: 'a•••@ire.events' };

const IRE: Owned = {
  id: 'ire',
  name: ORG,
  held: [4, 512, 8],
  heir: true,
  done: null,
};
const SUPPER: Owned = {
  id: 'supper',
  name: 'Lagos Supper Club',
  held: [1, 24, 1],
  heir: false,
  done: null,
};
const HALL: Owned = {
  id: 'hall',
  name: 'Adeyemi Hall',
  held: [3, 210, 4],
  heir: true,
  done: null,
};

export type Place = 'account' | 'staff' | 'public';

interface Drawn {
  place: Place;
  name: string;
  who?: Partial<Who>;
  from?: Who;
  owned?: readonly Owned[];
  step: Step;
}

const orgs = (more: Partial<Extract<Step, { at: 'orgs' }>> = {}): Step => ({
  at: 'orgs',
  load: 'ready',
  missed: null,
  late: false,
  ...more,
});
const prove = (trouble: Trouble | null = null, help = false): Step => ({
  at: 'prove',
  trouble,
  help,
});
const code = (trouble: Trouble | null = null, texted = false, wait = 42): Step => ({
  at: 'code',
  trouble,
  texted,
  wait,
});
const second = (trouble: Trouble | null = null, key = false): Step => ({
  at: 'second',
  trouble,
  key,
});
const DONE_HALL = { ...HALL, done: 'Transferred' } as const;

export const DRAWN = {
  'delete-org': {
    place: 'account',
    name: 'One organisation to sort out',
    owned: [IRE],
    step: orgs(),
  },
  'delete-orgs': {
    place: 'account',
    name: 'Several, one sorted out',
    owned: [DONE_HALL, IRE, SUPPER],
    step: orgs(),
  },
  'delete-org-alone': {
    place: 'account',
    name: 'Nobody to transfer to',
    owned: [SUPPER],
    step: orgs(),
  },
  'delete-orgs-sorted': {
    place: 'account',
    name: 'All sorted out',
    owned: [DONE_HALL, { ...SUPPER, done: 'Deleted' }],
    step: orgs(),
  },
  'delete-orgs-missed': {
    place: 'account',
    name: 'Continue with one left',
    owned: [DONE_HALL, IRE],
    step: orgs({ missed: 'ire' }),
  },
  'delete-orgs-loading': {
    place: 'account',
    name: 'Organisations loading',
    owned: [IRE],
    step: orgs({ load: 'loading' }),
  },
  'delete-orgs-failed': {
    place: 'account',
    name: 'Organisations did not load',
    owned: [IRE],
    step: orgs({ load: 'failed' }),
  },
  'delete-password': { place: 'account', name: 'Password', step: prove() },
  'delete-password-blank': { place: 'account', name: 'Password, blank', step: prove('blank') },
  'delete-password-wrong': { place: 'account', name: 'Password, wrong', step: prove('wrong') },
  'delete-password-locked': {
    place: 'account',
    name: 'Password, too many tries',
    step: prove('locked'),
  },
  'delete-expired': {
    place: 'account',
    name: 'The confirmation ran out',
    step: prove('expired'),
  },
  'delete-google': { place: 'account', name: 'Google', who: { way: 'google' }, step: prove() },
  'delete-google-closed': {
    place: 'account',
    name: 'Google, closed',
    who: { way: 'google' },
    step: prove('closed'),
  },
  'delete-google-other': {
    place: 'account',
    name: 'Google, a different account',
    who: { way: 'google' },
    step: prove('other'),
  },
  'delete-apple-only': {
    place: 'account',
    name: 'Apple only',
    who: { way: 'apple', apple: true },
    step: prove(),
  },
  'delete-apple-only-help': {
    place: 'account',
    name: 'Apple only, Can’t sign in? pressed',
    who: { way: 'apple', apple: true },
    step: prove('failed', true),
  },
  'delete-sso': { place: 'account', name: 'Single sign-on', from: ADE, step: prove() },
  'delete-sso-failed': {
    place: 'account',
    name: 'Single sign-on, not finished',
    from: ADE,
    step: prove('failed'),
  },
  'delete-sso-other': {
    place: 'account',
    name: 'Single sign-on, someone else',
    from: ADE,
    step: prove('other'),
  },
  'delete-sso-gone': {
    place: 'account',
    name: 'Single sign-on turned off',
    from: ADE,
    step: prove('gone', true),
  },
  'delete-set-password': {
    place: 'account',
    name: 'Set a password',
    from: ADE,
    step: AT.setPassword,
  },
  'delete-set-password-blank': {
    place: 'account',
    name: 'Set a password, blank',
    from: ADE,
    step: { ...AT.setPassword, trouble: 'blank', password: 'blank' },
  },
  'delete-set-password-short': {
    place: 'account',
    name: 'Set a password, too short',
    from: ADE,
    step: { ...AT.setPassword, password: 'short' },
  },
  'delete-set-password-wrong': {
    place: 'account',
    name: 'Set a password, a wrong code',
    from: ADE,
    step: { ...AT.setPassword, trouble: 'wrong' },
  },
  'delete-set-password-expired': {
    place: 'account',
    name: 'Set a password, the code expired',
    from: ADE,
    step: { ...AT.setPassword, trouble: 'expired' },
  },
  'delete-second': {
    place: 'account',
    name: 'Two-factor code',
    who: { second: 'app' },
    step: second(),
  },
  'delete-second-blank': {
    place: 'account',
    name: 'Two-factor, blank',
    who: { second: 'app' },
    step: second('blank'),
  },
  'delete-second-wrong': {
    place: 'account',
    name: 'Two-factor, wrong',
    who: { second: 'app' },
    step: second('wrong'),
  },
  'delete-passkey': {
    place: 'account',
    name: 'Two-factor passkey',
    who: { second: 'passkey' },
    step: second(null, true),
  },
  'delete-apple': {
    place: 'account',
    name: 'Continue with Apple',
    who: { apple: true },
    step: { at: 'apple', trouble: null },
  },
  'delete-apple-closed': {
    place: 'account',
    name: 'Apple cancelled',
    who: { apple: true },
    step: { at: 'apple', trouble: 'closed' },
  },
  'delete-apple-other': {
    place: 'account',
    name: 'A different Apple Account',
    who: { apple: true },
    step: { at: 'apple', trouble: 'other' },
  },
  'delete-apple-failed': {
    place: 'account',
    name: 'Apple unavailable',
    who: { apple: true },
    step: { at: 'apple', trouble: 'failed' },
  },
  'delete-apple-cant': {
    place: 'account',
    name: 'Can’t use this Apple Account',
    who: { apple: true },
    step: { at: 'appleSteps' },
  },
  'delete-confirm': { place: 'account', name: 'The last question', step: AT.confirm },
  'delete-confirm-leads': {
    place: 'account',
    name: 'The last question, leads events',
    who: { leads: true },
    step: AT.confirm,
  },
  'delete-sending': {
    place: 'account',
    name: 'Sending',
    step: { at: 'confirm', trouble: null, sending: true },
  },
  'delete-failed': {
    place: 'account',
    name: 'Failed before acceptance',
    step: { at: 'confirm', trouble: 'failed', sending: false },
  },
  'delete-offline': {
    place: 'account',
    name: 'Offline',
    step: { at: 'confirm', trouble: 'offline', sending: false },
  },
  'delete-only-owner-now': {
    place: 'account',
    name: 'Became the only owner meanwhile',
    owned: [IRE],
    step: orgs({ late: true }),
  },
  receipt: { place: 'account', name: 'Receipt', step: { at: 'receipt' } },
  'receipt-blocked': {
    place: 'account',
    name: 'Receipt, no message can be sent',
    who: { blocked: true },
    step: { at: 'receipt' },
  },
  'receipt-apple': {
    place: 'account',
    name: 'Receipt, Apple linked',
    who: { apple: true },
    step: { at: 'receipt' },
  },
  'receipt-apple-blocked': {
    place: 'account',
    name: 'Receipt, Apple linked, no message can be sent',
    who: { apple: true, blocked: true },
    step: { at: 'receipt' },
  },
  'receipt-sso': {
    place: 'account',
    name: 'Receipt, single sign-on',
    from: ADE,
    step: { at: 'receipt' },
  },
  pending: { place: 'account', name: 'Signing in again', step: { at: 'pending' } },
  'phone-send': { place: 'staff', name: 'Send a code', from: GRACE, step: prove() },
  'phone-blocked': {
    place: 'staff',
    name: 'No code can reach the number',
    from: GRACE,
    step: prove('blocked'),
  },
  'phone-code': { place: 'staff', name: 'The code', from: GRACE, step: code() },
  'phone-code-blank': { place: 'staff', name: 'The code, blank', from: GRACE, step: code('blank') },
  'phone-code-short': {
    place: 'staff',
    name: 'The code, not six digits',
    from: GRACE,
    step: code('short'),
  },
  'phone-code-wrong': { place: 'staff', name: 'The code, wrong', from: GRACE, step: code('wrong') },
  'phone-code-expired': {
    place: 'staff',
    name: 'The code, expired',
    from: GRACE,
    step: code('expired'),
  },
  'phone-code-exhausted': {
    place: 'staff',
    name: 'The code, too many tries',
    from: GRACE,
    step: code('exhausted'),
  },
  'phone-text': {
    place: 'staff',
    name: 'Texted instead',
    from: GRACE,
    step: code(null, true, 0),
  },
  'phone-confirm': { place: 'staff', name: 'The last question', from: GRACE, step: AT.confirm },
  'phone-confirm-terms': {
    place: 'staff',
    name: 'The last question, accepted the Terms before',
    from: GRACE,
    who: { terms: true },
    step: AT.confirm,
  },
  'phone-receipt': { place: 'staff', name: 'Receipt', from: GRACE, step: { at: 'receipt' } },
  'phone-receipt-blocked': {
    place: 'staff',
    name: 'Receipt, the number texted STOP',
    from: GRACE,
    who: { blocked: true },
    step: { at: 'receipt' },
  },
  'phone-pending': {
    place: 'staff',
    name: 'Signing in again',
    from: GRACE,
    step: { at: 'pending' },
  },
  start: { place: 'public', name: 'At rest', step: { at: 'start' } },
  'sign-in': {
    place: 'public',
    name: 'Sign in',
    step: { at: 'signIn', trouble: null, sso: false },
  },
  'sign-in-sso': {
    place: 'public',
    name: 'Sign in, single sign-on',
    step: { at: 'signIn', trouble: null, sso: true },
  },
  'sign-in-blank': {
    place: 'public',
    name: 'Sign in, blank',
    step: { at: 'signIn', trouble: 'blank', sso: false },
  },
  'sign-in-wrong': {
    place: 'public',
    name: 'Sign in, wrong password',
    step: { at: 'signIn', trouble: 'wrong', sso: false },
  },
  'unknown-google': {
    place: 'public',
    name: 'No account, Google',
    step: { at: 'unknown', what: 'google' },
  },
  'unknown-apple': {
    place: 'public',
    name: 'No account, Apple',
    step: { at: 'unknown', what: 'apple' },
  },
  'unknown-work': {
    place: 'public',
    name: 'No account, single sign-on',
    step: { at: 'unknown', what: 'work' },
  },
  number: {
    place: 'public',
    name: 'Mobile number',
    from: GRACE,
    step: { at: 'number', trouble: null },
  },
  'number-blank': {
    place: 'public',
    name: 'Mobile number, blank',
    from: GRACE,
    step: { at: 'number', trouble: 'blank' },
  },
  'number-short': {
    place: 'public',
    name: 'Mobile number, too short',
    from: GRACE,
    step: { at: 'number', trouble: 'short' },
  },
  'number-long': {
    place: 'public',
    name: 'Mobile number, too long',
    from: GRACE,
    step: { at: 'number', trouble: 'long' },
  },
  'number-locked': {
    place: 'public',
    name: 'Mobile number, too many codes',
    from: GRACE,
    step: { at: 'number', trouble: 'locked' },
  },
  'public-code': { place: 'public', name: 'The code', from: GRACE, step: code() },
  'unknown-number': {
    place: 'public',
    name: 'No account, mobile number',
    from: GRACE,
    step: { at: 'unknown', what: 'number' },
  },
  'public-org': {
    place: 'public',
    name: 'One organisation to sort out, after signing in',
    owned: [IRE],
    step: orgs(),
  },
  elsewhere: {
    place: 'public',
    name: 'Another way in is required',
    from: ADE,
    step: { at: 'elsewhere' },
  },
  already: { place: 'public', name: 'Already signed in', step: { at: 'already' } },
  'already-staff': {
    place: 'public',
    name: 'Already signed in, phone only',
    from: GRACE,
    step: { at: 'already' },
  },
} as const satisfies Record<string, Drawn>;

export type DeleteState = keyof typeof DRAWN;

export function deleteStateOf(state: string | null | undefined): DeleteState | null {
  return state != null && Object.hasOwn(DRAWN, state) ? (state as DeleteState) : null;
}

export function receiptOf(who: Who): DeleteState {
  const found = (Object.keys(DRAWN) as DeleteState[]).find((state) => {
    const drawn = flowOf(state);

    return (
      drawn.step.at === 'receipt' &&
      drawn.who.contact === who.contact &&
      drawn.who.apple === who.apple &&
      drawn.who.blocked === who.blocked
    );
  });

  return found ?? 'receipt';
}

export function flowOf(state: DeleteState): Flow {
  const drawn: Drawn = DRAWN[state];

  return {
    who: { ...(drawn.from ?? FOLAKE), ...drawn.who },
    owned: drawn.owned ?? [],
    step: drawn.step,
    open: drawn.place === 'public',
  };
}

export function deleteStart(state: string): Flow | null {
  const drawn = deleteStateOf(state);

  return drawn != null && DRAWN[drawn].place === 'account' ? flowOf(drawn) : null;
}

export function statesAt(place: Place): readonly { state: DeleteState; name: string }[] {
  return (Object.keys(DRAWN) as DeleteState[])
    .filter((state) => DRAWN[state].place === place)
    .map((state) => ({ state, name: DRAWN[state].name }));
}

export function fromAccount(): Flow {
  return firstStep({ who: FOLAKE, owned: [IRE], step: AT.prove, open: false });
}

export function fromNight(): Flow {
  return firstStep({ who: GRACE, owned: [], step: AT.prove, open: false });
}

const pathOf = (state: DeleteState): string =>
  DRAWN[state].place === 'account' && !['receipt', 'pending'].includes(DRAWN[state].step.at)
    ? `/demo/settings/account?state=${state}`
    : `/demo/delete-account?state=${state}`;

export const DELETE_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'Delete your account, from Your account',
    states: statesAt('account').map(({ state, name }) => ({ to: pathOf(state), name })),
  },
  {
    name: 'Delete your account, a phone-only worker, from My night',
    states: statesAt('staff').map(({ state, name }) => ({ to: pathOf(state), name })),
  },
  {
    name: 'Delete your account, signed out, 320 to 1280',
    states: statesAt('public').map(({ state, name }) => ({ to: pathOf(state), name })),
  },
];
