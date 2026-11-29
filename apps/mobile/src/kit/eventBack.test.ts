import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { nameOrBack, pillBack } from '../layout/focusedHeader.ts';
import { BACK_KEY, OUTSIDE_THE_APP, backPlace, eventBack, overviewGivesWay } from './eventBack.ts';
import { titleAtTop } from './shownTitles.ts';

const locales = ['en', 'es', 'fr', 'pt'].map(
  (locale) =>
    JSON.parse(readFileSync(join('src', 'i18n', 'locales', `${locale}.json`), 'utf8')) as Record<
      string,
      unknown
    >,
);

const shown: Readonly<Record<string, string | null>> = {
  'whos-here-1': 'Who’s here',
  'settings-1': 'Settings',
  'security-1': 'Security',
  'floor-1': null,
};

function over(name: string, key = `${name}-key`) {
  return eventBack(
    [
      { name, key },
      { name: 'events/[id]/index', key: 'event-key' },
    ],
    1,
    undefined,
    (at) => shown[at],
  );
}

describe('an event’s ‹ names the screen behind it (sc-83008)', () => {
  it.each([
    ['events/index', 'events'],
    ['index', 'today'],
    ['calendar', 'calendar'],
    ['search', 'search'],
    ['notifications', 'notifications'],
    ['settings/data-and-control/audit-log', 'auditLog'],
    ['settings/data-and-control/audit-entry', 'entry'],
    ['events/[id]/index', 'event'],
  ])('over %s reads %s and goes back to it', (route, screen) => {
    expect(over(route)).toEqual({ screen, way: 'back' });
  });

  it('reads Events and opens Events with nothing behind it', () => {
    expect(eventBack([{ name: 'events/[id]/index' }], 0, undefined, () => 'Today')).toEqual({
      screen: 'events',
      way: 'events',
    });
  });

  it('opens Search again with what was typed when a tablet’s palette closed before the event', () => {
    expect(
      eventBack([{ name: 'calendar' }, { name: 'events/[id]/index' }], 1, 'gala', () => null),
    ).toEqual({
      screen: 'search',
      way: 'search',
      term: 'gala',
    });
  });

  it('names each screen with a key every locale already has', () => {
    for (const key of Object.values(BACK_KEY)) {
      for (const messages of locales) {
        const found = key
          .split('.')
          .reduce<unknown>(
            (at, part) =>
              typeof at === 'object' && at != null
                ? (at as Record<string, unknown>)[part]
                : undefined,
            messages,
          );
        expect(typeof found, key).toBe('string');
      }
    }
  });
});

/** An event's own route, by its area. */
function eventRoute(area: string): string {
  return `events/[id]/${area}`;
}

const IN_THE_APP = new Set([
  ...[
    'check-in',
    'dates',
    'duplicate',
    'edit',
    'floor',
    'hours',
    'index',
    'my-night',
    'night',
    'run',
    'scan',
    'staff-link',
    'station',
    'whos-here',
  ].map(eventRoute),
  'account',
  'calendar',
  'events/index',
  'events/new',
  'index',
  'layouts',
  'notifications',
  'search',
  'security',
  'settings/account',
  'settings/data-and-control/audit-entry',
  'settings/data-and-control/audit-log',
  'settings/data-and-control/email-domains',
  'settings/data-and-control/index',
  'settings/index',
  'settings/members',
  'settings/notifications',
  'settings/organisation',
  'settings/personalisation',
  'settings/security',
  'settings/sign-in-rules',
  'settings/sign-in-rules/single-sign-on',
]);

function routesOf(dir: string, under = ''): string[] {
  return readdirSync(join(dir, under), { withFileTypes: true }).flatMap((entry) => {
    const path = under === '' ? entry.name : `${under}/${entry.name}`;

    if (entry.isDirectory()) {
      if (path === 'demo') return [];

      return readdirSync(join(dir, path)).includes('_layout.tsx') ? [path] : routesOf(dir, path);
    }

    return entry.name.endsWith('.tsx') && entry.name !== '_layout.tsx'
      ? [path.replace(/\.tsx$/, '')]
      : [];
  });
}

describe('an event’s ‹ names whatever screen is behind it (sc-108272)', () => {
  const english = (key: string) =>
    String(
      key
        .split('.')
        .reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], locales[0]),
    );

  it.each([
    [eventRoute('whos-here'), 'whos-here-1', 'Who’s here'],
    ['settings/index', 'settings-1', 'Settings'],
    ['settings/security', 'security-1', 'Security'],
  ])('over %s, which sc-83008 does not list, reads the title it shows', (route, key, title) => {
    const back = over(route, key);

    expect(back).toEqual({ screen: 'shown', title, way: 'back' });
    expect(backPlace(back, english)).toBe(title);
  });

  it('reads Back over a screen that shows no title, or never said one, and still goes back to it', () => {
    for (const [route, key] of [
      ['events/[id]/floor', 'floor-1'],
      ['events/[id]/scan', 'scan-1'],
    ] as const) {
      const back = over(route, key);

      expect(back).toEqual({ screen: 'untitled', way: 'back' });
      expect(backPlace(back, english)).toBeNull();
    }
  });

  it('over a page whose body draws its title, as tablet Check-in or a member’s page upright, reads that title', () => {
    const checkIn = titleAtTop({
      title: 'Check-in',
      untitled: true,
      shownTitle: 'Check-in',
      paused: false,
    });
    const member = titleAtTop({
      title: 'Members',
      untitled: true,
      shownTitle: 'Ada Obi',
      paused: false,
    });

    expect(checkIn).toBe('Check-in');
    expect(member).toBe('Ada Obi');
    for (const [name, key, title] of [
      [eventRoute('check-in'), 'check-in-1', checkIn],
      ['settings/members', 'member-1', member],
    ] as const) {
      const back = eventBack(
        [
          { name, key },
          { name: 'events/[id]/index', key: 'event-key' },
        ],
        1,
        undefined,
        (at) => (at === key ? title : undefined),
      );

      expect(back).toEqual({ screen: 'shown', title, way: 'back' });
    }
  });

  it('records no title for a page that draws none, or under the paused card', () => {
    expect(
      titleAtTop({ title: 'Floor', untitled: true, shownTitle: null, paused: false }),
    ).toBeNull();
    expect(
      titleAtTop({ title: 'Security', untitled: false, shownTitle: null, paused: true }),
    ).toBeNull();
    expect(
      titleAtTop({ title: 'Security', untitled: false, shownTitle: null, paused: false }),
    ).toBe('Security');
  });

  it('keeps sc-83008’s words over the screens it names, whatever title they show', () => {
    expect(over('index', 'settings-1')).toEqual({ screen: 'today', way: 'back' });
  });

  it('reads Events and opens Events with only signing in, joining or a door code behind it', () => {
    for (const route of ['(sign-in)', 'join/[token]', 'd/index', 'complete-profile'])
      expect(over(route, 'settings-1')).toEqual({ screen: 'events', way: 'events' });
  });

  it('places every route in the app or before it, so a new sign-in step cannot read Back', () => {
    for (const route of routesOf('app'))
      expect(IN_THE_APP.has(route) !== OUTSIDE_THE_APP.has(route), route).toBe(true);
  });

  it('keeps a name that sits whole and reads Back once it would have to step down', () => {
    const back = pillBack(2.14);

    expect(nameOrBack(back, back.full)).toBe('name');
    expect(nameOrBack(back, back.full - 1)).toBe('back');
  });
});

describe('Refreshing… gives way to Overview’s ‹ (sc-83008)', () => {
  it('on a phone and upright, where ‹ shows above Overview', () => {
    expect(overviewGivesWay('phone', true)).toBe(true);
    expect(overviewGivesWay('tabletPortrait', true)).toBe(true);
  });

  it('nowhere ‹ does not show', () => {
    expect(overviewGivesWay('tabletLandscape', true)).toBe(false);
    expect(overviewGivesWay('phone', false)).toBe(false);
  });
});
