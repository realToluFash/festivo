import { linkedPath } from './linkedPath.ts';

/** Every screen that needs an account, as the router names it; `[…]` is one segment. */
export const ACCOUNT_SCREENS = [
  '/account',
  '/calendar',
  '/due/[reminderId]',
  '/enquiries',
  '/enquiries/[id]',
  '/events',
  '/events/new',
  '/events/[id]',
  '/events/[id]/check-in',
  '/events/[id]/dates',
  '/events/[id]/duplicate',
  '/events/[id]/edit',
  '/events/[id]/floor',
  '/events/[id]/hours',
  '/events/[id]/how-service-went',
  '/events/[id]/my-night',
  '/events/[id]/night',
  '/events/[id]/run',
  '/events/[id]/scan',
  '/events/[id]/staff-link',
  '/events/[id]/station',
  '/events/[id]/whos-here',
  '/notifications',
  '/search',
  '/security',
  '/settings',
  '/settings/account',
  '/settings/data-and-control',
  '/settings/data-and-control/audit-entry',
  '/settings/data-and-control/audit-log',
  '/settings/data-and-control/email-domains',
  '/settings/members',
  '/settings/notifications',
  '/settings/organisation',
  '/settings/personalisation',
  '/settings/plan',
  '/settings/security',
  '/settings/sign-in-rules',
  '/settings/sign-in-rules/single-sign-on',
] as const;

/** Every other screen, which opens signed out as it is: the ways in, the onboarding gates that send a stranger to Sign in themselves, and the design demo. */
export const OPEN_SCREENS = [
  '/',
  '/welcome',
  '/sign-in',
  '/forgot-password',
  '/reset-password',
  '/register',
  '/sign-up-closed',
  '/account-deleted',
  '/verify-email',
  '/verify-phone',
  '/phone',
  '/complete-profile',
  '/two-factor-again',
  '/join/[token]',
  '/d',
  '/d/[code]',
  '/sign-in-code',
  '/sign-in-recovery',
  '/lost-two-factor',
  '/oauth/apple/app',
  '/oauth/google/app',
  '/unreachable',
  '/layouts',
  '/demo/**',
] as const;

function matches(pattern: string, path: string): boolean {
  const wanted = pattern.split('/');
  const given = path.split('/');
  if (wanted.at(-1) === '**')
    return (
      given.length >= wanted.length - 1 &&
      wanted.slice(0, -1).every((part, at) => part === given[at])
    );

  return (
    wanted.length === given.length &&
    wanted.every((part, at) => (part.startsWith('[') ? given[at] !== '' : part === given[at]))
  );
}

function pathOf(link: string): string {
  const path = linkedPath(link)
    .replace(/[?#].*$/u, '')
    .replace(/\/+$/u, '');

  return path === '' ? '/' : path;
}

/** What a link opened from outside the app is to someone signed out: a screen to hold until they are in, one that opens as it is, or a screen the app does not have. */
export function linkKind(link: string): 'account' | 'open' | 'unknown' {
  const path = pathOf(link);
  if (ACCOUNT_SCREENS.some((screen) => matches(screen, path))) return 'account';

  return OPEN_SCREENS.some((screen) => matches(screen, path)) ? 'open' : 'unknown';
}

/** For this launch only, as a push tapped signed out is held: a link kept on the device could open on the next person's sign-in (sc-149971). */
let held: string | null = null;

export function holdScreen(link: string): void {
  held = linkedPath(link);
}

/** Once: signing out and back in lands where sign-in lands. */
export function takeHeldScreen(): string | null {
  const taken = held;
  held = null;

  return taken;
}

export function dropHeldScreen(): void {
  held = null;
  unchecked = null;
}

/** A link opened on a stored session the API has not yet answered for: held only if the API refuses that session before it accepts it once, as a session ending later holds nothing (sc-150336). */
let unchecked: string | null = null;

export function holdUntilChecked(link: string): void {
  unchecked = linkedPath(link);
}

export function sessionAccepted(): void {
  unchecked = null;
}

/** Signed out or in here: whatever that session answers is no longer the link's to wait on. */
export function dropUncheckedScreen(): void {
  unchecked = null;
}

export function sessionRefused(): void {
  if (unchecked != null) held = unchecked;
  unchecked = null;
}

const REFRESH = /\/api\/auth\/refresh(?:[?#]|$)/u;

/** An answer that shows the API accepted this device's session: a refresh it granted, or a request on the session it did not refuse as signed out or fail to serve. */
export function acceptsSession(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  status: number,
): boolean {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (REFRESH.test(url)) return status >= 200 && status < 300;
  const headers = new Headers(init?.headers);

  return headers.has('Authorization') && status !== 401 && status < 500;
}
