import type { Href } from 'expo-router';

import { SAMPLE } from '../samples.ts';

/** What the device offers when Continue with Google is tapped on Android (sc-554). */
export const GOOGLE_STATES = ['chooser', 'none', 'noPlay', 'refused', 'linked'] as const;
export type GoogleState = (typeof GOOGLE_STATES)[number];

export function googleStateOf(asked: string | undefined): GoogleState | null {
  return GOOGLE_STATES.find((state) => state === asked) ?? null;
}

export interface GoogleAccount {
  name: string;
  email: string;
}

const ON_DEVICE: readonly GoogleAccount[] = [
  { name: SAMPLE.name, email: 'folake.adeyemi@gmail.com' },
  { name: SAMPLE.name, email: SAMPLE.email },
];

/** No account on the device until one is added in Google's own sheet. */
export function accountsOn(state: GoogleState): readonly GoogleAccount[] {
  return state === 'none' ? [] : ON_DEVICE;
}

/** The account Google's Add account ends with, standing in for the steps Google draws. */
export const ADDED: GoogleAccount = ON_DEVICE[0]!;

/** How long the API takes to answer once an account is chosen. */
export const ANSWER_MS = 1200;

/** The app's own providerFailed notice, word for word (sc-554 draws no new state). */
export const GOOGLE_FAILED = [
  'Google sign-in did not work',
  'Nothing was changed. Try Google again, or sign in with your email and password.',
] as const;

/** Where a chosen account goes: a first link lands signed in with the notice, a new account onboards, a refused token stays put. */
export function afterChosen(state: GoogleState): Href | null {
  if (state === 'refused') return null;

  return state === 'linked' ? '/demo/today?linked=google' : '/demo/organisation?via=google';
}

export const GOOGLE_BOARDS = [
  {
    title: 'Welcome · Google on Android',
    what: 'Google’s account chooser over the app; choose, the buttons fade while the API answers, then onboarding',
    href: '/demo/welcome?google=chooser',
  },
  {
    title: 'Welcome · Google on Android, chooser open',
    what: 'Leave it, and welcome is as it was, with no banner',
    href: '/demo/welcome?google=chooser&open=1',
  },
  {
    title: 'Welcome · Google, no account on the device',
    what: 'Google’s own Add account; leaving it is a dismissal',
    href: '/demo/welcome?google=none&open=1',
  },
  {
    title: 'Welcome · Google, no Google Play services',
    what: 'Google cannot be offered: the sign-in-did-not-work notice, the button still there',
    href: '/demo/welcome?google=noPlay',
  },
  {
    title: 'Sign in · Google, no Google Play services',
    what: 'The same notice on the sign-in screen, under the heading and above the email form',
    href: '/demo/sign-in?google=noPlay',
  },
  {
    title: 'Welcome · Google, token refused',
    what: 'An account chosen, the API refuses it: the same notice, the button still there',
    href: '/demo/welcome?google=refused',
  },
  {
    title: 'Welcome · Google, a first link',
    what: 'An existing account linked: Today says so once',
    href: '/demo/welcome?google=linked',
  },
] as const;
