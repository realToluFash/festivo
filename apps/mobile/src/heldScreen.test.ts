import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  acceptsSession,
  dropHeldScreen,
  dropUncheckedScreen,
  holdScreen,
  holdUntilChecked,
  linkKind,
  sessionAccepted,
  sessionRefused,
  takeHeldScreen,
} from './heldScreen.ts';

const APP = join(import.meta.dirname, '..', 'app');

function routes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = join(dir, entry.name);
    if (entry.isDirectory()) return routes(at);
    if (!entry.name.endsWith('.tsx') || entry.name.startsWith('_') || entry.name.startsWith('+'))
      return [];
    const path = relative(APP, at)
      .replace(/\.tsx$/u, '')
      .split('/')
      .filter((part) => !/^\(.*\)$/u.test(part) && part !== 'index')
      .map((part) => part.replace(/^\[(.*)\]$/u, 'x-$1'));

    return [`/${path.join('/')}`];
  });
}

describe('linkKind', () => {
  it.each([
    'soirely:///events/e1/my-night?day=2026-12-11&ask=1',
    'https://app.soirely.com/events/e1',
    '/events/e1/run',
    '/notifications',
    '/calendar',
    '/account',
    '/due/r1',
    '/settings/members/',
  ])('holds %s until sign-in', (link) => {
    expect(linkKind(link)).toBe('account');
  });

  it.each([
    '/welcome',
    '/sign-in',
    '/reset-password?token=t',
    '/join/abc',
    '/d',
    '/d/1234',
    '/demo/today',
    '/',
  ])('opens %s signed out as it is', (link) => {
    expect(linkKind(link)).toBe('open');
  });

  it.each([
    '/nowhere',
    '/events/e1/nowhere',
    'https://elsewhere.example/phish',
    '/settings/members/extra/deep',
  ])('has no screen for %s', (link) => {
    expect(linkKind(link)).toBe('unknown');
  });

  it('knows every screen in app/, so a new one is placed on purpose', () => {
    expect(routes(APP).filter((route) => linkKind(route) === 'unknown')).toEqual([]);
  });
});

describe('the held screen', () => {
  it('is taken once', () => {
    holdScreen('soirely:///events/e1');

    expect(takeHeldScreen()).toBe('/events/e1');
    expect(takeHeldScreen()).toBeNull();
  });

  it('is replaced by a second link', () => {
    holdScreen('/events/e1');
    holdScreen('/calendar');

    expect(takeHeldScreen()).toBe('/calendar');
  });

  it('can be dropped', () => {
    holdScreen('/events/e1');
    dropHeldScreen();

    expect(takeHeldScreen()).toBeNull();
  });
});

describe('a link opened on a stored session (sc-150336)', () => {
  it('is held when the API refuses the session before accepting it', () => {
    holdUntilChecked('soirely:///events/e1/my-night?day=2026-12-11&ask=1');
    sessionRefused();

    expect(takeHeldScreen()).toBe('/events/e1/my-night?day=2026-12-11&ask=1');
  });

  it('holds nothing once the API has accepted the session, though it refuses it later', () => {
    holdUntilChecked('/notifications');
    sessionAccepted();
    sessionRefused();

    expect(takeHeldScreen()).toBeNull();
  });

  it('is replaced by a second link', () => {
    holdUntilChecked('/events/e1');
    holdUntilChecked('/due/r1');
    sessionRefused();

    expect(takeHeldScreen()).toBe('/due/r1');
  });

  it('is waited on once: a second refusal holds nothing new', () => {
    holdUntilChecked('/events/e1');
    sessionRefused();
    takeHeldScreen();
    sessionRefused();

    expect(takeHeldScreen()).toBeNull();
  });

  it('holds nothing after signing out or in here', () => {
    holdUntilChecked('/events/e1');
    dropUncheckedScreen();
    sessionRefused();

    expect(takeHeldScreen()).toBeNull();
  });

  it('is dropped with the held screen, as a door code or an invitation drops it', () => {
    holdUntilChecked('/events/e1');
    dropHeldScreen();
    sessionRefused();

    expect(takeHeldScreen()).toBeNull();
  });

  it('leaves a screen held signed out where it is when no link waits', () => {
    holdScreen('/calendar');
    sessionRefused();

    expect(takeHeldScreen()).toBe('/calendar');
  });
});

describe('acceptsSession', () => {
  const signedIn = { headers: { Authorization: 'Bearer a' } };
  const api = 'https://api.soirely.test/api';

  it.each([200, 204, 403, 404, 409, 422])('a request on the session answered %i', (status) => {
    expect(acceptsSession(`${api}/notifications`, signedIn, status)).toBe(true);
  });

  it.each([401, 500, 503])('not a request on the session answered %i', (status) => {
    expect(acceptsSession(`${api}/notifications`, signedIn, status)).toBe(false);
  });

  it('not a request made with no session', () => {
    expect(acceptsSession(`${api}/app-versions/minimum`, {}, 200)).toBe(false);
  });

  it('a refresh the API granted', () => {
    expect(acceptsSession(new URL(`${api}/auth/refresh`), { method: 'POST' }, 200)).toBe(true);
  });

  it.each([400, 401, 500])('not a refresh answered %i', (status) => {
    expect(acceptsSession(`${api}/auth/refresh`, { method: 'POST' }, status)).toBe(false);
  });
});
