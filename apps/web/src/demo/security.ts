import { PROVE_WORDS, WRONG_CODE, WRONG_FACTOR } from './account.ts';
import { writtenTime } from './clock.ts';
import { SAMPLE } from './rules.ts';
import { APP_ON, PASSKEYS, PASSKEY_RESULTS, type Passkey, TEN_PASSKEYS } from './passkeys.ts';
import { type DemoLink, VIEWERS, type Viewer, settingsPath } from './settings.ts';

export type Provider = 'Google' | 'Apple';
export type DeviceKind = 'device' | 'laptop' | 'tablet';

export interface Ways {
  password: boolean;
  Google: boolean;
  Apple: boolean;
}

export interface Device {
  id: string;
  kind: DeviceKind;
  name: string;
  here: boolean;
  signedIn: Date;
  lastUsed: Date | null;
  expires: Date;
  ip: string;
}

export interface SecurityPage {
  ways: Ways;
  on: boolean;
  unused: number;
  devices: readonly string[];
  providerRule: boolean;
  twoFactorRule: boolean;
  factor: 'loaded' | 'loading' | 'failed';
  /** The day the app was turned on (`TwoFactorFactor.activatedAt`), or none. */
  app: Date | null;
  passkeys: readonly Passkey[];
  /** The browser has `PublicKeyCredential`: without it, no step offers a passkey. */
  webauthn: boolean;
}

export const PROVIDERS: readonly Provider[] = ['Google', 'Apple'];
export const ORG = SAMPLE.organisation;
export const PROOF_MINUTES = 5;
export const CODES_MADE = 10;
export const SEND_MS = 500;
export const FACTOR_LOADING_MS = 8000;
export const RESEND_FROM = 42;
export const NEW_PASSWORD = 'violet confetti hall';
export const SHORT_PASSWORD = 'short pwd';
export const WRONG_PASSWORD = 'horse battery';
export const AUTHENTICATOR_KEY = 'KZ4TQ7MB2XRAH5VN6JDWP3YCLFREGSUZ';
export { WRONG_CODE, WRONG_FACTOR };

export const RECOVERY_CODES: readonly string[] = [
  SAMPLE.recovery,
  'k4mq-8wze',
  'n2df-tq6a',
  'hx7c-3pmv',
  'r9ja-wk4s',
  'e6bn-y2qh',
  'm3tz-pf8d',
  'q7wg-5cxn',
  'a8ks-hv3j',
  'z5ry-dm9t',
];

export const NEW_CODES: readonly string[] = [
  'p6dw-jn3k',
  'c2xh-v8rm',
  'w9tb-4fqe',
  'g3ns-k7ya',
  'u8mc-2zdp',
  'b5ve-r6wq',
  'y4kf-h9sn',
  'd7qa-m3tx',
  'f2jz-c5wb',
  's6hp-e8gu',
];

/** At a desk this device is the browser, so the app's iPhone is one of the others. */
export const DEVICES: readonly [Device, Device, Device] = [
  {
    id: 'safari',
    kind: 'laptop',
    name: 'Safari on macOS',
    here: true,
    signedIn: new Date(2026, 9, 28, 16, 2),
    lastUsed: null,
    expires: new Date(2026, 11, 3),
    ip: '198.51.100.7',
  },
  {
    id: 'iphone',
    kind: 'device',
    name: 'Soirely app on iPhone',
    here: false,
    signedIn: new Date(2026, 9, 12, 9, 14),
    lastUsed: new Date(2026, 10, 3, 18, 40),
    expires: new Date(2026, 11, 4),
    ip: '203.0.113.24',
  },
  {
    id: 'ipad',
    kind: 'tablet',
    name: 'Soirely app on iPad',
    here: false,
    signedIn: new Date(2026, 8, 30, 11, 20),
    lastUsed: new Date(2026, 10, 1, 14, 15),
    expires: new Date(2026, 11, 1),
    ip: '192.0.2.61',
  },
];

const ALL_DEVICES = DEVICES.map((device) => device.id);
const OTHER_DEVICE = DEVICES[1];

function counted(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

export const SECURITY_WORDS = {
  title: 'Security',
  on: 'Two-factor is on',
  off: 'Two-factor is off',
  summary: (ways: number, devices: number) =>
    `${counted(ways, '1 way', `${ways} ways`)} to sign in · ${counted(devices, '1 device', `${devices} devices`)}`,
  offLine:
    'Your account holds your clients’ guest lists; two-factor keeps a stolen password from being enough.',
  turnOn: 'Turn on two-factor',
  ways: 'Ways to sign in',
  password: 'Password',
  passwordSet: 'Set up · used with your email to sign in',
  passwordNone: 'Not set up',
  linked: (address: string | null) => (address == null ? 'Linked' : `Linked · ${address}`),
  notLinked: 'Not linked',
  last: (provider: Provider) =>
    `${provider} is your only way to sign in, so it can't be removed. Set a password or link another account before removing this one.`,
  link: (provider: Provider) => `Link ${provider}`,
  linkNote: (provider: Provider, email: string) =>
    `Next, ${provider} opens so you can choose the account to link. Its address doesn't have to match ${email}.`,
  unlinkAsking: 'Unlink…',
  unlinkKept: 'Unlink',
  unlinkLine: (provider: Provider, still: string) =>
    `Devices signed in with ${provider} are signed out. ${still}`,
  stillPassword: 'You can still sign in with your password.',
  stillProvider: (provider: Provider) => `You can still sign in with ${provider}.`,
  keptWay: (provider: Provider, other: Provider) =>
    `A rule set by ${ORG}: everyone in it signs in with Google or Apple, so your last one cannot be removed. Link ${other} first if you want to unlink ${provider}.`,
  twoFactor: 'Two-factor authentication',
  factorFailed: 'Two-factor did not load',
  factorFailedLine: 'Something went wrong on our side. Try again in a moment.',
  loading: 'Loading…',
  authenticator: 'Authenticator app',
  onLine: 'On · every sign-in asks for a code',
  offRow: 'Off',
  offFoot:
    'Asks for a code from an authenticator app every time you sign in, whether with your password, Google or Apple.',
  offFootPasskey:
    'Asks for your passkey or a code from an authenticator app every time you sign in, whether with your password, Google or Apple.',
  turnOffAsking: 'Turn off two-factor…',
  turnOffKept: 'Turn off two-factor',
  turnOffLine: (email: string) =>
    `Sign-ins stop asking for a code. We will email ${email} to say it was turned off.`,
  keptTwoFactor: `${ORG} requires two-factor, so you cannot turn it off.`,
  recoveryCodes: 'Recovery codes',
  codesLine: (left: number) => `${left} of ${CODES_MADE} unused · each works once`,
  newCodes: 'Make new codes',
  newCodesLine: 'New codes replace every code you have now, used or not, as soon as they are made.',
  devices: 'Signed in on',
  here: 'This device · in use now',
  used: (when: string) => `Last used ${when}`,
  signedFrom: (when: string, ip: string) => `Signed in ${when} · from ${ip}`,
  expires: (day: string) => `Expires ${day} if not used again`,
  signOut: 'Sign out',
  signOutAsking: 'Sign out…',
  hereOut: 'You leave Soirely on this device. Your other devices stay signed in.',
  signInAgain:
    'It has to sign in again before it can carry on, so first check that nobody is using it at an event.',
  devicesFoot:
    'Each device is listed as it described itself when it signed in, with the network address it used. Soirely cannot check either, or tell where a device is. Sign out any you do not recognise.',
  everywhere: 'Sign out everywhere else…',
  everywhereHint: 'Every device except this one. Asks you to confirm it is you first.',
} as const;

export const ASK_WORDS = {
  unlinkTitle: (provider: Provider) => `Unlink ${provider}?`,
  unlinkLine: (provider: Provider, address: string | null, still: string) =>
    `You'll no longer be able to sign in with ${provider}${address == null ? '' : ` as ${address}`}. Devices signed in with ${provider} are signed out. ${still}`,
  keepLinked: 'Keep it linked',
  unlinkGo: (provider: Provider) => `Unlink ${provider}`,
  signOutTitle: (name: string) => `Sign out ${name}?`,
  signOutLine:
    'Whoever has it is signed out, and you stay signed in here. If somebody else may have it, change your password as well; that signs out every other device.',
  keepSignedIn: 'Keep it signed in',
  signOutGo: 'Sign it out',
  turnOffTitle: 'Turn off two-factor?',
  keepOn: 'Keep it on',
  turnOffGo: 'Turn it off',
  newCodesTitle: 'Make new recovery codes?',
  keepCodes: 'Keep current codes',
  everywhereTitle: 'Sign out everywhere else?',
  everywhereLine: (others: number) =>
    others === 1
      ? 'This signs out your other device, whoever has it. It has to sign in again before it can carry on. This device stays signed in.'
      : `This signs out your ${others} other devices, whoever has them. They have to sign in again before they can carry on. This device stays signed in.`,
  keepThem: (others: number) => counted(others, 'Keep it signed in', 'Keep them signed in'),
  everywhereGo: (others: number) => counted(others, 'Sign it out', 'Sign them out'),
  passwordStays: 'Your password stays as it was.',
} as const;

export const CONFIRM_WORDS = {
  codeHelp: PROVE_WORDS.codeHelp,
  line: (verb: 'link' | 'unlink', provider: Provider) =>
    `To ${verb} ${provider}, confirm it’s you. You won’t be asked again for ${PROOF_MINUTES} minutes.`,
  everywhereWhy: 'So that nobody who picks up this device can do this without you.',
  codeOnly: 'Enter a code from your authenticator app, or one of your recovery codes.',
  everywhereHelp:
    'From your authenticator app, or one of your recovery codes. Two-factor protects this the way it protects signing in.',
  offEmailed: (email: string) => `We will email ${email} to say it was turned off.`,
} as const;

export const RESULT_WORDS = {
  changed: (others: number) =>
    others === 0
      ? 'Password changed. No other device was signed in.'
      : `Password changed. ${counted(others, 'Your other device is', `Your ${others} other devices are`)} signed out.`,
  added: (provider: Provider) => `Password added. You can sign in with it or with ${provider}.`,
  linked: (provider: Provider) =>
    `${provider} is linked. We emailed your verified addresses to say so.`,
  unlinked: (provider: Provider) =>
    `${provider} is unlinked. Devices signed in with it are signed out.`,
  on: 'Two-factor is on. Every sign-in now asks for a code from your app.',
  off: (email: string) => `Two-factor is off. We emailed ${email} to say so.`,
  newCodes: 'New recovery codes made. Your old ones no longer work.',
  device: (name: string) => `${name} is signed out.`,
  everywhere: (others: number) =>
    `${counted(others, 'Your other device is', `Your ${others} other devices are`)} signed out.`,
} as const;

const W = SECURITY_WORDS;

/** The viewer's own sign-in: their address, and the Google account linked to it. */
export function yourSecurity(viewer: Pick<Viewer, 'key' | 'name' | 'id'>) {
  const google =
    viewer.key === 'folake'
      ? SAMPLE.otherEmail
      : `${viewer.name.toLowerCase().replace(/\s+/g, '.')}@gmail.com`;

  return {
    email: viewer.id,
    address: { Google: google, Apple: null } as Record<Provider, string | null>,
  };
}

export function linkedProviders(ways: Ways): Provider[] {
  return PROVIDERS.filter((provider) => ways[provider]);
}

export function waysCount(ways: Ways): number {
  return Number(ways.password) + linkedProviders(ways).length;
}

export function onlyWayIn(ways: Ways, provider: Provider): boolean {
  return ways[provider] && !ways.password && linkedProviders(ways).length === 1;
}

export function keptByRule(page: SecurityPage, provider: Provider): boolean {
  return page.providerRule && page.ways[provider] && linkedProviders(page.ways).length === 1;
}

export function otherProvider(provider: Provider): Provider {
  return provider === 'Google' ? 'Apple' : 'Google';
}

export function stillLine(ways: Ways, provider: Provider): string {
  if (ways.password) return W.stillPassword;
  const other = linkedProviders(ways).find((each) => each !== provider);

  return other == null ? '' : W.stillProvider(other);
}

export function devicesOf(page: SecurityPage): Device[] {
  return DEVICES.filter((device) => page.devices.includes(device.id));
}

export function othersOf(page: SecurityPage): number {
  return devicesOf(page).filter((device) => !device.here).length;
}

/** The card: how you are protected, then what you just did, or why two-factor matters while it is off. */
export function cardOf(page: SecurityPage, said: string | null) {
  return {
    says: page.on ? W.on : W.off,
    summary: W.summary(waysCount(page.ways), page.devices.length),
    line: said ?? (page.on ? null : W.offLine),
    done: said != null,
    step: page.on ? null : W.turnOn,
  };
}

export function dayOf(when: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(when);
}

export function dayAtTime(when: Date, locale: string): string {
  return `${dayOf(when, locale)} at ${writtenTime(when, locale)}`;
}

export function deviceLine(device: Device, locale: string): string {
  return device.lastUsed == null ? W.here : W.used(dayAtTime(device.lastUsed, locale));
}

export type Purpose =
  'link' | 'unlink' | 'everywhere' | 'turnOff' | 'newCodes' | 'addPasskey' | 'addApp' | 'remove';

export interface ProveAsks {
  lead: string;
  note: string | null;
  password: boolean;
  provider: Provider | null;
  code: boolean;
  codeHelp: string;
}

/** What Confirm it's you asks: your password where the product asks it, a code while two-factor is on, a provider when there is no password. */
export function proveAsks(
  purpose: Purpose,
  provider: Provider | null,
  page: SecurityPage,
  email: string,
): ProveAsks {
  const codeOnly = purpose === 'turnOff' || purpose === 'newCodes';
  const by = linkedProviders(page.ways)[0] ?? null;
  const lead =
    purpose === 'link' || purpose === 'unlink'
      ? CONFIRM_WORDS.line(purpose, provider ?? 'Google')
      : purpose === 'everywhere'
        ? CONFIRM_WORDS.everywhereWhy
        : CONFIRM_WORDS.codeOnly;

  return {
    lead,
    note: purpose === 'link' && provider != null ? W.linkNote(provider, email) : null,
    password: !codeOnly && page.ways.password,
    provider: !codeOnly && !page.ways.password ? by : null,
    code: codeOnly || page.on,
    codeHelp:
      purpose === 'everywhere'
        ? CONFIRM_WORDS.everywhereHelp
        : purpose === 'turnOff'
          ? CONFIRM_WORDS.offEmailed(email)
          : CONFIRM_WORDS.codeHelp,
  };
}

/** A drawn QR, not an encoding: its three finder squares and a scatter from `seed`, `quiet` modules of white around it. */
export function qrPath(modules = 21, seed = 4, quiet = 0): string {
  let state = seed;
  const next = (): number => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const finder = (x: number, y: number): boolean =>
    (x < 8 && y < 8) || (x > modules - 9 && y < 8) || (x < 8 && y > modules - 9);
  let path = '';

  for (let y = 0; y < modules; y += 1)
    for (let x = 0; x < modules; x += 1)
      if (!finder(x, y) && next() < 0.48) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;

  for (const [fx, fy] of [
    [0, 0],
    [modules - 7, 0],
    [0, modules - 7],
  ] as const) {
    const [x, y] = [fx + quiet, fy + quiet];
    path += `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
  }

  return path;
}

/** A seed for `qrPath` from a code, so each code draws its own and always the same. */
export function qrSeed(code: string): number {
  return [...code].reduce((seed, char) => (seed * 31 + char.charCodeAt(0)) % 2147483647, 7);
}

export type DialogKind =
  | 'change'
  | 'forgot'
  | 'sent'
  | 'setCode'
  | 'choose'
  | 'prove'
  | 'setup'
  | 'recovery'
  | 'choice'
  | 'password'
  | 'passkey'
  | 'codeStep'
  | 'make'
  | 'addApp';

export interface DialogStart {
  kind: DialogKind;
  purpose: Purpose | null;
  provider: Provider | null;
  typed: string;
  second: string;
  tried: boolean;
  discarding: boolean;
  copied: boolean;
  saved: boolean;
  expired: boolean;
  /** The factor Remove… is for: `auth` or a passkey's id. */
  factor: string | null;
  /** The browser's sheet is open over the step. */
  sheet: boolean;
  refused: boolean;
  paused: boolean;
  /** Recovery codes made because a passkey turned two-factor on. */
  byPasskey: boolean;
}

export function opening(kind: DialogKind, more: Partial<DialogStart> = {}): DialogStart {
  return {
    kind,
    purpose: null,
    provider: null,
    typed: '',
    second: '',
    tried: false,
    discarding: false,
    copied: false,
    saved: false,
    expired: false,
    factor: null,
    sheet: false,
    refused: false,
    paused: false,
    byPasskey: false,
    ...more,
  };
}

export type AskKind = 'unlink' | 'signOut' | 'turnOff' | 'newCodes' | 'everywhere' | 'remove';

export interface SecurityStart {
  page: SecurityPage;
  said: string | null;
  open: string | null;
  ask: AskKind | null;
  dialog: DialogStart | null;
  devices: 'loaded' | 'loading' | 'failed';
  /** sc-110203: Try again on the page fails again, every time. */
  again: boolean;
  /** How many times the new authenticator key fails to load before it arrives. */
  keyFails: number;
  everywhereRefused: EverywhereRefusal | null;
  /** The site is in preview, so nothing leads to a password reset (sc-202137). */
  preview: boolean;
}

export type EverywhereRefusal = 'limited' | 'limitedSoon' | 'failed';

export function everywhereRetryAt(): Date {
  const at = new Date();
  at.setHours(21, 36, 0, 0);
  return at;
}

/** The app's states after the page at rest, then the moments only the web links to. */
export const SECURITY_STATES = [
  'googleOnly',
  'keptByRule',
  'changePassword',
  'setPassword',
  'setPasswordExpired',
  'link',
  'unlink',
  'setup',
  'recovery',
  'newCodes',
  'turnOff',
  'signOutDevice',
  'everywhere',
  'forgot',
  'forgotSent',
] as const;

export const WEB_MOMENTS = [
  'googleOpen',
  'twoFactorKept',
  'thisDeviceOpen',
  'deviceOpen',
  'changeBlank',
  'changeWrong',
  'changeShort',
  'changeBreached',
  'changeDiscard',
  'changed',
  'previewChange',
  'previewChangeWrong',
  'previewConfirm',
  'previewConfirmWrong',
  'previewEverywhere',
  'previewEverywhereWrong',
  'forgotShape',
  'setPasswordWrong',
  'choosePassword',
  'added',
  'linkPick',
  'linkWrong',
  'linked',
  'unlinkProve',
  'unlinked',
  'setupWrong',
  'recoverySaved',
  'turnedOn',
  'newCodesProve',
  'turnOffProve',
  'turnedOff',
  'deviceSignedOut',
  'everywhereProve',
  'everywhereBlank',
  'everywhereDone',
  'everywhereLimited',
  'everywhereLimitedSoon',
  'everywhereFailed',
  'factorFailed',
  'factorFailedLinked',
  'factorLoadingSignedOut',
  'loading',
  'failed',
  'devicesFailed',
  'failedAgain',
  'everywhereListFailed',
  'setupKeyFailed',
  'setupKeyFailedAgain',
] as const;

/** sc-86885: two-factor with a passkey, on the web. */
export const PASSKEY_MOMENTS = [
  'choice',
  'choiceSheet',
  'passkeyRecovery',
  'turnedOnPasskey',
  'appOnlyOpen',
  'passkeysOnly',
  'bothFactors',
  'tenPasskeys',
  'onePasskey',
  'onePasskeyKept',
  'addPasskey',
  'addPasskeyCode',
  'addPasskeyApp',
  'makePasskey',
  'passkeyExists',
  'passkeyAdded',
  'addApp',
  'appAdded',
  'remove',
  'removeApp',
  'removeProve',
  'removed',
  'passkeyCancelled',
  'passkeyRefused',
  'passkeyPaused',
  'newCodesPasskey',
  'turnOffPasskey',
  'everywherePasskey',
  'noPasskeysTurnOn',
  'noPasskeysCard',
  'noPasskeysProve',
] as const;

type SecurityState =
  | (typeof SECURITY_STATES)[number]
  | (typeof WEB_MOMENTS)[number]
  | (typeof PASSKEY_MOMENTS)[number];

function stateOf(name: string): SecurityState | null {
  return (
    [...SECURITY_STATES, ...WEB_MOMENTS, ...PASSKEY_MOMENTS].find((state) => state === name) ?? null
  );
}

/** Two-factor off: no app, no passkey. */
export const OFF = { on: false, app: null, passkeys: [] } as const satisfies Partial<SecurityPage>;

export const REST_PAGE: SecurityPage = {
  ways: { password: true, Google: true, Apple: false },
  on: true,
  unused: 8,
  devices: ALL_DEVICES,
  providerRule: false,
  twoFactorRule: false,
  factor: 'loaded',
  app: APP_ON,
  passkeys: [],
  webauthn: true,
};

/** What a state link opens on; one the page does not know opens it at rest. */
export function securityStart(state: string, viewer: Viewer = VIEWERS.folake): SecurityStart {
  const name = stateOf(state);
  const { email } = yourSecurity(viewer);
  const REST: SecurityStart = {
    page: REST_PAGE,
    said: null,
    open: null,
    ask: null,
    dialog: null,
    devices: 'loaded',
    again: false,
    keyFails: 0,
    everywhereRefused: null,
    preview: false,
  };
  const page = (more: Partial<SecurityPage>) => ({ ...REST_PAGE, ...more });
  const googleOnly = page({ ways: { password: false, Google: true, Apple: false }, ...OFF });
  const kept = page({ providerRule: true, twoFactorRule: true });
  const here = DEVICES.filter((device) => device.here).map((device) => device.id);
  const change = (typed: string, second: string, more: Partial<DialogStart> = {}) => ({
    ...REST,
    dialog: opening('change', { typed, second, ...more }),
  });
  const prove = (purpose: Purpose, provider: Provider | null, more: Partial<DialogStart> = {}) =>
    opening('prove', { purpose, provider, ...more });
  const wrongly = { typed: WRONG_PASSWORD, second: SAMPLE.authenticator, tried: true };
  const passkeysOnly = page({ app: null, passkeys: PASSKEYS });
  const both = page({ passkeys: PASSKEYS });
  const [icloud] = PASSKEYS;
  const passkey = (purpose: Purpose, more: Partial<DialogStart> = {}) =>
    opening('passkey', { purpose, sheet: true, ...more });

  switch (name) {
    case null:
      return REST;
    case 'googleOnly':
      return { ...REST, page: googleOnly };
    case 'keptByRule':
      return { ...REST, page: kept, open: 'Google' };
    case 'googleOpen':
      return { ...REST, open: 'Google' };
    case 'twoFactorKept':
      return { ...REST, page: kept, open: 'auth' };
    case 'thisDeviceOpen':
      return { ...REST, open: here[0] ?? null };
    case 'deviceOpen':
      return { ...REST, open: OTHER_DEVICE.id };
    case 'changePassword':
      return change(SAMPLE.password, NEW_PASSWORD);
    case 'changeBlank':
      return change('', '', { tried: true });
    case 'changeWrong':
      return change(WRONG_PASSWORD, NEW_PASSWORD, { tried: true });
    case 'changeShort':
      return change(SAMPLE.password, SHORT_PASSWORD, { tried: true });
    case 'changeBreached':
      return change(SAMPLE.password, SAMPLE.breachedPassword, { tried: true });
    case 'changeDiscard':
      return change(SAMPLE.password, NEW_PASSWORD, { discarding: true });
    case 'previewChange':
      return { ...change('', ''), preview: true };
    case 'previewChangeWrong':
      return { ...change(WRONG_PASSWORD, NEW_PASSWORD, { tried: true }), preview: true };
    case 'previewConfirm':
      return { ...REST, open: 'Apple', dialog: prove('link', 'Apple'), preview: true };
    case 'previewConfirmWrong':
      return { ...REST, open: 'Apple', dialog: prove('link', 'Apple', wrongly), preview: true };
    case 'previewEverywhere':
      return { ...REST, dialog: prove('everywhere', null), preview: true };
    case 'previewEverywhereWrong':
      return { ...REST, dialog: prove('everywhere', null, wrongly), preview: true };
    case 'changed':
      return {
        ...REST,
        page: page({ devices: here }),
        said: RESULT_WORDS.changed(ALL_DEVICES.length - here.length),
      };
    case 'forgot':
      return { ...REST, dialog: opening('forgot', { typed: email }) };
    case 'forgotShape':
      return {
        ...REST,
        dialog: opening('forgot', { typed: email.replace(/\.[^.@]+$/u, ''), tried: true }),
      };
    case 'forgotSent':
      return { ...REST, dialog: opening('sent') };
    case 'setPassword':
      return { ...REST, page: googleOnly, dialog: opening('setCode') };
    case 'setPasswordExpired':
      return { ...REST, page: googleOnly, dialog: opening('setCode', { expired: true }) };
    case 'setPasswordWrong':
      return {
        ...REST,
        page: googleOnly,
        dialog: opening('setCode', { typed: WRONG_CODE, tried: true }),
      };
    case 'choosePassword':
      return { ...REST, page: googleOnly, dialog: opening('choose', { typed: NEW_PASSWORD }) };
    case 'added':
      return {
        ...REST,
        page: page({ ...OFF }),
        said: RESULT_WORDS.added('Google'),
      };
    case 'linkPick':
      return {
        ...REST,
        page: page({ ways: { password: true, Google: false, Apple: false }, providerRule: true }),
      };
    case 'link':
      return { ...REST, open: 'Apple', dialog: prove('link', 'Apple') };
    case 'linkWrong':
      return {
        ...REST,
        open: 'Apple',
        dialog: prove('link', 'Apple', {
          typed: SAMPLE.password,
          second: WRONG_FACTOR,
          tried: true,
        }),
      };
    case 'linked':
      return {
        ...REST,
        page: page({ ways: { password: true, Google: true, Apple: true } }),
        said: RESULT_WORDS.linked('Apple'),
      };
    case 'unlink':
      return { ...REST, open: 'Google', ask: 'unlink' };
    case 'unlinkProve':
      return { ...REST, open: 'Google', dialog: prove('unlink', 'Google') };
    case 'unlinked':
      return {
        ...REST,
        page: page({ ways: { password: true, Google: false, Apple: false } }),
        said: RESULT_WORDS.unlinked('Google'),
      };
    case 'setup':
      return { ...REST, page: page({ ...OFF }), dialog: opening('setup') };
    case 'setupWrong':
      return {
        ...REST,
        page: page({ ...OFF }),
        dialog: opening('setup', { typed: WRONG_FACTOR, tried: true }),
      };
    case 'recovery':
      return { ...REST, page: page({ unused: CODES_MADE }), dialog: opening('recovery') };
    case 'recoverySaved':
      return {
        ...REST,
        page: page({ unused: CODES_MADE }),
        dialog: opening('recovery', { copied: true, saved: true }),
      };
    case 'turnedOn':
      return { ...REST, page: page({ unused: CODES_MADE }), said: RESULT_WORDS.on };
    case 'newCodes':
      return { ...REST, open: 'codes', ask: 'newCodes' };
    case 'newCodesProve':
      return { ...REST, open: 'codes', dialog: prove('newCodes', null) };
    case 'turnOff':
      return { ...REST, open: 'auth', ask: 'turnOff' };
    case 'turnOffProve':
      return { ...REST, open: 'auth', dialog: prove('turnOff', null) };
    case 'turnedOff':
      return { ...REST, page: page({ ...OFF }), said: RESULT_WORDS.off(email) };
    case 'signOutDevice':
      return { ...REST, open: OTHER_DEVICE.id, ask: 'signOut' };
    case 'deviceSignedOut':
      return {
        ...REST,
        page: page({ devices: ALL_DEVICES.filter((id) => id !== OTHER_DEVICE.id) }),
        said: RESULT_WORDS.device(OTHER_DEVICE.name),
      };
    case 'everywhere':
      return { ...REST, ask: 'everywhere' };
    case 'everywhereProve':
      return { ...REST, dialog: prove('everywhere', null) };
    case 'everywhereBlank':
      return { ...REST, dialog: prove('everywhere', null, { tried: true }) };
    case 'everywhereDone':
      return {
        ...REST,
        page: page({ devices: here }),
        said: RESULT_WORDS.everywhere(ALL_DEVICES.length - here.length),
      };
    case 'everywhereLimited':
      return { ...REST, everywhereRefused: 'limited' };
    case 'everywhereLimitedSoon':
      return { ...REST, everywhereRefused: 'limitedSoon' };
    case 'everywhereFailed':
      return { ...REST, everywhereRefused: 'failed' };
    case 'factorFailed':
      return { ...REST, page: page({ factor: 'failed' }) };
    case 'failed':
      return { ...REST, page: page({ factor: 'failed' }), devices: 'failed' };
    case 'loading':
      return { ...REST, page: page({ factor: 'loading' }), devices: 'loading' };
    case 'devicesFailed':
      return { ...REST, devices: 'failed' };
    case 'failedAgain':
      return { ...REST, page: page({ factor: 'failed' }), devices: 'failed', again: true };
    case 'everywhereListFailed':
      return {
        ...REST,
        page: page({ devices: here }),
        said: RESULT_WORDS.everywhere(ALL_DEVICES.length - here.length),
        devices: 'failed',
      };
    case 'setupKeyFailed':
      return { ...REST, page: page({ ...OFF }), dialog: opening('setup'), keyFails: 1 };
    case 'setupKeyFailedAgain':
      return { ...REST, page: page({ ...OFF }), dialog: opening('setup'), keyFails: Infinity };
    case 'factorFailedLinked':
      return {
        ...REST,
        page: page({ ways: { password: true, Google: true, Apple: true }, factor: 'failed' }),
        said: RESULT_WORDS.linked('Apple'),
      };
    case 'factorLoadingSignedOut':
      return {
        ...REST,
        page: page({
          devices: ALL_DEVICES.filter((id) => id !== OTHER_DEVICE.id),
          factor: 'loading',
        }),
        said: RESULT_WORDS.device(OTHER_DEVICE.name),
      };
    case 'choice':
      return { ...REST, page: page({ ...OFF }), dialog: opening('choice') };
    case 'choiceSheet':
      return { ...REST, page: page({ ...OFF }), dialog: opening('choice', { sheet: true }) };
    case 'passkeyRecovery':
      return {
        ...REST,
        page: page({ app: null, passkeys: [icloud], unused: CODES_MADE }),
        dialog: opening('recovery', { byPasskey: true }),
      };
    case 'turnedOnPasskey':
      return {
        ...REST,
        page: page({ app: null, passkeys: [icloud], unused: CODES_MADE }),
        said: PASSKEY_RESULTS.onPasskey,
      };
    case 'appOnlyOpen':
      return { ...REST, open: 'auth' };
    case 'passkeysOnly':
      return { ...REST, page: passkeysOnly };
    case 'bothFactors':
      return { ...REST, page: both };
    case 'tenPasskeys':
      return { ...REST, page: page({ passkeys: TEN_PASSKEYS }) };
    case 'onePasskey':
      return { ...REST, page: page({ app: null, passkeys: [icloud] }), open: icloud.id };
    case 'onePasskeyKept':
      return {
        ...REST,
        page: page({ app: null, passkeys: [icloud], twoFactorRule: true }),
        open: icloud.id,
      };
    case 'addPasskey':
      return { ...REST, page: passkeysOnly, dialog: passkey('addPasskey') };
    case 'addPasskeyCode':
      return { ...REST, page: both, dialog: opening('codeStep', { purpose: 'addPasskey' }) };
    case 'addPasskeyApp':
      return { ...REST, dialog: opening('codeStep', { purpose: 'addPasskey' }) };
    case 'makePasskey':
      return { ...REST, page: passkeysOnly, dialog: opening('make') };
    case 'passkeyExists':
      return { ...REST, page: passkeysOnly, dialog: opening('make', { refused: true }) };
    case 'passkeyAdded':
      return {
        ...REST,
        page: page({
          app: null,
          passkeys: [
            { ...icloud, id: 'pk-new', added: new Date(2026, 10, 23, 9, 30) },
            ...PASSKEYS,
          ],
        }),
        said: PASSKEY_RESULTS.passkeyAdded(email),
      };
    case 'addApp':
      return { ...REST, page: passkeysOnly, dialog: opening('addApp') };
    case 'appAdded':
      return {
        ...REST,
        page: page({ app: new Date(2026, 10, 23, 9, 30), passkeys: PASSKEYS }),
        said: PASSKEY_RESULTS.appAdded(email),
      };
    case 'remove':
      return { ...REST, page: both, open: icloud.id, ask: 'remove' };
    case 'removeApp':
      return { ...REST, page: both, open: 'auth', ask: 'remove' };
    case 'removeProve':
      return {
        ...REST,
        page: both,
        open: icloud.id,
        dialog: passkey('remove', { factor: icloud.id }),
      };
    case 'removed':
      return {
        ...REST,
        page: page({ passkeys: PASSKEYS.slice(1) }),
        said: PASSKEY_RESULTS.passkeyRemoved(icloud, email),
      };
    case 'passkeyCancelled':
      return {
        ...REST,
        page: passkeysOnly,
        open: 'codes',
        dialog: passkey('newCodes', { sheet: false }),
      };
    case 'passkeyRefused':
      return {
        ...REST,
        page: passkeysOnly,
        open: 'codes',
        dialog: passkey('newCodes', { sheet: false, refused: true }),
      };
    case 'passkeyPaused':
      return {
        ...REST,
        page: passkeysOnly,
        open: 'codes',
        dialog: passkey('newCodes', { sheet: false, paused: true }),
      };
    case 'newCodesPasskey':
      return { ...REST, page: passkeysOnly, open: 'codes', dialog: passkey('newCodes') };
    case 'turnOffPasskey':
      return { ...REST, page: both, dialog: passkey('turnOff') };
    case 'everywherePasskey':
      return { ...REST, page: both, dialog: passkey('everywhere') };
    case 'noPasskeysTurnOn':
      return { ...REST, page: page({ ...OFF, webauthn: false }), dialog: opening('setup') };
    case 'noPasskeysCard':
      return { ...REST, page: { ...passkeysOnly, webauthn: false } };
    case 'noPasskeysProve':
      return {
        ...REST,
        page: { ...passkeysOnly, webauthn: false },
        dialog: opening('codeStep', { purpose: 'turnOff' }),
      };
  }
}

export interface HeldStep {
  label: string;
  opens: 'choice' | 'linkPick';
}

export const HELD_STEPS = {
  turnOn: { label: W.turnOn, opens: 'choice' },
  link: { label: 'Link Google or Apple', opens: 'linkPick' },
} as const satisfies Record<string, HeldStep>;

/** A held step elsewhere in Settings opens Security on the moment that ends the hold. */
export function heldStepPath(step: HeldStep, viewer: Pick<Viewer, 'key'>): string {
  return settingsPath('security', viewer, step.opens);
}

function security(state: string | undefined, name: string): DemoLink {
  return { to: settingsPath('security', VIEWERS.folake, state), name };
}

export const SECURITY_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The page',
    states: [
      security(undefined, 'At rest, two-factor on'),
      { to: settingsPath('security', VIEWERS.julien), name: 'The same for an admin' },
      { to: settingsPath('security', VIEWERS.ana), name: 'The same for a member' },
      security('googleOnly', 'Google only, two-factor off'),
      security('googleOpen', 'Google, opened'),
      security('keptByRule', 'Kept by a rule'),
      security('twoFactorKept', 'Two-factor kept by a rule'),
      security('thisDeviceOpen', 'This device, opened'),
      security('deviceOpen', 'Another device, opened'),
    ],
  },
  {
    name: 'Your password',
    states: [
      security('changePassword', 'Change password'),
      security('changeBlank', 'Change, left blank'),
      security('changeWrong', 'Change, a wrong current password'),
      security('changeShort', 'Change, too short'),
      security('changeBreached', 'Change, in a known breach'),
      security('changeDiscard', 'Change, Cancel after typing'),
      security('changed', 'Password changed'),
      security('previewChange', 'Change, site in preview: no Forgot it? (sc-202137)'),
      security('previewChangeWrong', 'The same, a wrong current password (sc-202137)'),
      security('previewConfirm', 'Confirm it’s you, site in preview (sc-202137)'),
      security('previewConfirmWrong', 'The same, a wrong password (sc-202137)'),
      security('previewEverywhere', 'Everywhere, site in preview (sc-202137)'),
      security('previewEverywhereWrong', 'The same, a wrong password (sc-202137)'),
      security('forgot', 'Reset your password'),
      security('forgotShape', 'Reset, not an address'),
      security('forgotSent', 'Check your email, the link sent'),
    ],
  },
  {
    name: 'Ways to sign in',
    states: [
      security('setPassword', 'Set a password, the code'),
      security('setPasswordWrong', 'Set a password, a wrong code'),
      security('setPasswordExpired', 'Set a password, the code expired'),
      security('choosePassword', 'Choose a password'),
      security('added', 'Password added'),
      security('linkPick', 'Neither linked, a held step’s landing'),
      security('link', 'Link Apple, Confirm it’s you'),
      security('linkWrong', 'Confirm it’s you, a wrong code'),
      security('linked', 'Apple linked'),
      security('unlink', 'Unlink Google?'),
      security('unlinkProve', 'Unlink, Confirm it’s you'),
      security('unlinked', 'Google unlinked'),
    ],
  },
  {
    name: 'Two-factor',
    states: [
      security('setup', 'Set up two-factor'),
      security('setupWrong', 'Set up, a wrong code'),
      security('recovery', 'Save your recovery codes'),
      security('recoverySaved', 'Codes copied and saved'),
      security('turnedOn', 'Two-factor on'),
      security('newCodes', 'Make new recovery codes?'),
      security('newCodesProve', 'New codes, Confirm it’s you'),
      security('turnOff', 'Turn off two-factor?'),
      security('turnOffProve', 'Turn off, Confirm it’s you'),
      security('turnedOff', 'Two-factor off'),
      security('factorFailed', 'Two-factor did not load, no card'),
      security('factorFailedLinked', 'Did not load, Apple linked: the line alone'),
      security('factorLoadingSignedOut', 'Still loading, a device signed out: the line alone'),
      security('loading', 'Two-factor and the devices loading'),
      security('failed', 'Two-factor and the devices did not load'),
      security('failedAgain', 'Did not load, and Try again fails again (sc-110203)'),
      security('setupKeyFailed', 'Set up, the key did not load (sc-110203)'),
      security('setupKeyFailedAgain', 'Set up, the key fails again (sc-110203)'),
    ],
  },
  {
    name: 'Two-factor with a passkey (sc-86885)',
    states: [
      security('choice', 'Turn on two-factor: How do you want to do it?'),
      security('choiceSheet', 'The choice, the browser’s sheet open'),
      security('passkeyRecovery', 'A passkey made, Save your recovery codes'),
      security('turnedOnPasskey', 'Two-factor on with a passkey'),
      security('appOnlyOpen', 'The app only, its row opened'),
      security('passkeysOnly', 'The card with passkeys only'),
      security('bothFactors', 'The card with both'),
      security('tenPasskeys', 'The card at 10 passkeys'),
      security('onePasskey', 'One passkey, the last factor'),
      security('onePasskeyKept', 'The last factor, kept by a rule'),
      security('addPasskey', 'Add a passkey, the current factor first'),
      security('addPasskeyCode', 'Add a passkey, Use a code instead'),
      security('addPasskeyApp', 'Add a passkey with the app only, its code'),
      security('makePasskey', 'Add a passkey, the browser’s sheet'),
      security('passkeyExists', 'Add a passkey, one already saved there'),
      security('passkeyAdded', 'A passkey added'),
      security('addApp', 'Add an authenticator app'),
      security('appAdded', 'The app added beside passkeys'),
      security('remove', 'Remove a passkey?'),
      security('removeApp', 'Remove the authenticator app?'),
      security('removeProve', 'Remove, the current factor'),
      security('removed', 'A passkey removed'),
      security('passkeyCancelled', 'The waiting state after a cancel'),
      security('passkeyRefused', 'A refused passkey'),
      security('passkeyPaused', 'Paused after five refused passkeys, with the time'),
      security('newCodesPasskey', 'Make new codes with a passkey'),
      security('turnOffPasskey', 'Turn off two-factor with a passkey'),
      security('everywherePasskey', 'Confirm it’s you with a passkey'),
      security('noPasskeysTurnOn', 'No passkeys in this browser: Turn on'),
      security('noPasskeysCard', 'No passkeys in this browser: the card'),
      security('noPasskeysProve', 'No passkeys in this browser: a recovery code'),
    ],
  },
  {
    name: 'Devices',
    states: [
      security('signOutDevice', 'Sign out a device?'),
      security('deviceSignedOut', 'A device signed out'),
      security('everywhere', 'Sign out everywhere else?'),
      security('everywhereProve', 'Everywhere, Confirm it’s you'),
      security('everywhereBlank', 'Everywhere, left blank'),
      security('everywhereDone', 'Everywhere else signed out'),
      security('everywhereLimited', 'Everywhere, refused for too many tries, with the time'),
      security('everywhereLimitedSoon', 'Everywhere, refused for too many tries, with no time'),
      security('everywhereFailed', 'Everywhere, no answer'),
      security('devicesFailed', 'The devices did not load (sc-110203)'),
      security('everywhereListFailed', 'Everywhere else signed out, the list did not load'),
    ],
  },
];
