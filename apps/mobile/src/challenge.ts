import {
  type Account,
  type SignInOutcome,
  type TwoFactorChallenge,
  awaiting,
} from '@soirely/api-client';

import { followAccount } from './accountLanguage.ts';
import { takeHeldLink } from './heldLink.ts';
import { dropHeldScreen } from './heldScreen.ts';
import { type Landing, landingFor } from './landing.ts';

let held: TwoFactorChallenge | null = null;
let heldAlone = false;
let heldTyped: string | null = null;
let heldCarryOn: CarryOn | null = null;
let heldResume: Resume | null = null;

/** The screen a provider sign-in began on, carrying on as the account (sc-94849). */
export type CarryOn = (account: Account) => Promise<void>;

/** The screen under the code screens made ready for the account while the code is still being checked; what it answers shows it (sc-209382). */
export type Resume = (account: Account) => Promise<() => void>;

interface Began {
  alone?: boolean;
  typed?: string | null;
  carryOn?: CarryOn | null;
  resume?: Resume | null;
}

/** In memory only: a route parameter would put a credential where logs and history keep it. */
export function holdChallenge(
  challenge: TwoFactorChallenge,
  { alone = false, typed = null, carryOn = null, resume = null }: Began = {},
): void {
  held = challenge;
  heldAlone = alone;
  heldTyped = typed;
  heldCarryOn = carryOn;
  heldResume = resume;
}

export function heldChallenge(): TwoFactorChallenge | null {
  return held;
}

/** Whether the held sign-in began on a Sign in with nothing under it, as a cold `soirely://sign-in` opens one (sc-67606). */
export function challengeBeganAlone(): boolean {
  return heldAlone;
}

/** The address typed on the Sign in the held sign-in began on, or null when it began with Google or Apple (sc-67828). */
export function challengeTypedEmail(): string | null {
  return heldTyped;
}

/** The screen under the code screen that carries on as the account once the code passes, or null when the account goes where it belongs (sc-94849). */
export function challengeCarryOn(): CarryOn | null {
  return heldCarryOn;
}

export function dropChallenge(): void {
  held = null;
  heldAlone = false;
  heldTyped = null;
  heldCarryOn = null;
  heldResume = null;
}

/** The code passed on a sign-in a door code began: back to it whatever else the account awaits, as without two-factor, and a held link stays held (sc-209382). Null for every other sign-in. */
export async function resumeAfterCode(account: Account): Promise<(() => void) | null> {
  const resume = heldResume;
  if (resume == null) return null;

  dropChallenge();
  await followAccount(account);

  return resume(account);
}

/** Where any sign-in goes next: the code screen when two-factor asks for one, else where the account belongs. */
export async function nextAfterSignIn(
  outcome: SignInOutcome,
  began: Began = {},
): Promise<Landing | '/sign-in-code' | '/two-factor-again' | `/join/${string}`> {
  if ('challenge' in outcome) {
    holdChallenge(outcome, began);
    return '/sign-in-code';
  }

  dropChallenge();
  // Before the next screen draws, so it opens in this account's language, not the last person's (sc-8006).
  await followAccount(outcome.account);

  // Two-factor was turned off to let them back in (sc-509): asked to set it up again first.
  if (outcome.account.twoFactorSetupPrompt) return '/two-factor-again';

  const landing = landingFor(awaiting(outcome.account));
  // A request link opened signed out (sc-562) comes next, once the address is proved.
  const link = landing === '/verify-email' ? null : await takeHeldLink();
  if (link == null) return landing;
  // A held invitation wins over a held screen (sc-149971).
  dropHeldScreen();

  return `/join/${link}`;
}

/** A provider sign-in from a screen that carries on as the account (sc-94849): there when nothing comes first, else over it, so the screen stays under whatever is asked first. */
export function carryOnAfter<To extends string>(
  outcome: SignInOutcome,
  next: To,
): { kind: 'here'; account: Account } | { kind: 'over'; to: To } {
  return 'challenge' in outcome || next !== '/'
    ? { kind: 'over', to: next }
    : { kind: 'here', account: outcome.account };
}

/** Where a registration goes once its code is accepted: back to a request link it started from (sc-562), else where the account belongs. */
export async function nextAfterRegistration(
  account: Account,
): Promise<Landing | `/join/${string}`> {
  const link = await takeHeldLink();
  if (link == null) return landingFor(awaiting(account));
  dropHeldScreen();

  return `/join/${link}`;
}
