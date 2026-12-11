import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { dropHeldScreen, holdScreen, linkKind, takeHeldScreen } from './heldScreen.ts';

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
