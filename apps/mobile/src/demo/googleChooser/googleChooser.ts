import type { Href } from 'expo-router';

import { SAMPLE } from '../samples.ts';

/** What the device offers when Continue with Google is tapped on Android (sc-554). */
export const GOOGLE_STATES = ['chooser', 'none', 'noPlay', 'linked'] as const;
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

/** Where a chosen account goes: a first link lands signed in with the notice, a new account onboards. */
export function afterChosen(state: GoogleState): Href {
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
    title: 'Welcome · Google, a first link',
    what: 'An existing account linked: Today says so once',
    href: '/demo/welcome?google=linked',
  },
] as const;
