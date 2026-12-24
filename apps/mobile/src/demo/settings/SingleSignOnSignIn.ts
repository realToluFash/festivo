import { SAMPLE } from '../samples.ts';
import { OKTA } from './SingleSignOnModel.ts';
import { SSO_DOMAIN } from './SingleSignOnWords.ts';

export const SIGN_IN_SSO_STATES = ['sso_handoff', 'sso_required'] as const;

export type SignInSsoState = (typeof SIGN_IN_SSO_STATES)[number];

export function signInSsoOf(state: string | undefined): SignInSsoState | null {
  return SIGN_IN_SSO_STATES.find((one) => one === state) ?? null;
}

export const SSO_PROVIDER = OKTA.name;

export const SSO_OWNERS: readonly string[] = [SAMPLE.email];

export const SSO_MEMBER = 'priya@ire.events';

/** How an address signs in: its password, handed to the provider, or refused once its password proved right. */
export type SsoWay = 'password' | 'handoff' | 'required';

export function atSsoDomain(email: string): boolean {
  const [name, domain, ...rest] = email.trim().toLowerCase().split('@');

  return rest.length === 0 && name != null && name !== '' && domain === SSO_DOMAIN;
}

export function ssoWayFor(
  state: SignInSsoState | null,
  email: string,
  anotherWay: boolean,
  refused = false,
): SsoWay {
  if (state == null || !atSsoDomain(email)) return 'password';
  if (refused) return 'required';

  return anotherWay ? 'password' : 'handoff';
}

/** The demo's accounts, each signing in with the sample password. */
const ACCOUNTS: readonly string[] = [SAMPLE.email, SSO_MEMBER];

export type SignInOutcome = 'signedIn' | 'wrong' | 'refused';

export function signInOutcome(
  state: SignInSsoState | null,
  email: string,
  password: string,
): SignInOutcome {
  const address = email.trim().toLowerCase();

  if (!ACCOUNTS.includes(address) || password !== SAMPLE.password) return 'wrong';
  if (state === 'sso_required' && atSsoDomain(address) && !SSO_OWNERS.includes(address))
    return 'refused';

  return 'signedIn';
}

export function signInSsoHref(state: SignInSsoState, email: string): string {
  return `/demo/sign-in?state=${state}&email=${email}`;
}
