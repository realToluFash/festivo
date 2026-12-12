import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { nameOrBack, pillBack, pillWidth } from '../layout/focusedHeader.ts';
import {
  BACK_KEY,
  OUTSIDE_THE_APP,
  backPlace,
  eventBack,
  eventLeave,
  eventPageUnder,
  leaveLabel,
  overviewGivesWay,
} from './eventBack.ts';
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
    'how-service-went',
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
  'due/[reminderId]',
  'enquiries/[id]',
  'enquiries/index',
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
  'settings/plan',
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

/** Frameless in-app screens that draw a title and do not yet say it, so ‹ reads Back over them; each leaves this list as it reports. `layouts` is the removable layout sample. */
const NOT_YET_REPORTED = new Set(['layouts']);

function routeFile(route: string): string {
  return join('app', `${route}.tsx`);
}

function redirects(route: string): boolean {
  return readFileSync(routeFile(route), 'utf8').includes('<Redirect');
}

const SAYS_TITLE = /<AppFrame\b|useShownTitle\(/;

/** The route, or a screen it renders from src/components, frames itself in AppFrame or says its title, so ‹ over it is named (sc-108272, sc-110934). */
function reportsItsTitle(route: string): boolean {
  const file = routeFile(route);
  const source = readFileSync(file, 'utf8');
  const screens = [...source.matchAll(/from '(\.[^']*src\/components\/[^']*\.tsx)'/g)].map(
    (match) => readFileSync(resolve(dirname(file), match[1] ?? ''), 'utf8'),
  );

  return [source, ...screens].some((one) => SAYS_TITLE.test(one));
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
      ['layouts', 'layouts-1'],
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

  it.each([
    [eventRoute('floor'), 'service.floor.title', {}],
    [eventRoute('scan'), 'checkIn.scan.title', {}],
    [eventRoute('station'), 'station.title', { station: 'Pass' }],
  ])(
    'over %s, drawn outside the frame, reads the title it shows (sc-110934)',
    (route, key, values) => {
      const title = Object.entries(values).reduce(
        (words, [name, value]) => words.replace(`{{${name}}}`, value),
        english(key),
      );
      const back = eventBack(
        [
          { name: route, key: 'behind-1' },
          { name: 'events/[id]/index', key: 'event-key' },
        ],
        1,
        undefined,
        (at) => (at === 'behind-1' ? title : undefined),
      );

      expect(back).toEqual({ screen: 'shown', title, way: 'back' });
      expect(backPlace(back, english)).toBe(title);
      expect(reportsItsTitle(route), route).toBe(true);
    },
  );

  it.each([
    [eventRoute('my-night'), 'Lagos Supper Club'],
    [eventRoute('staff-link'), 'Ada Obi'],
  ])('over %s, drawn outside the frame, reads the name it shows (sc-110944)', (route, title) => {
    const back = eventBack(
      [
        { name: route, key: 'behind-1' },
        { name: 'events/[id]/index', key: 'event-key' },
      ],
      1,
      undefined,
      (at) => (at === 'behind-1' ? title : undefined),
    );

    expect(back).toEqual({ screen: 'shown', title, way: 'back' });
    expect(backPlace(back, english)).toBe(title);
    expect(reportsItsTitle(route), route).toBe(true);
  });

  it.each([eventRoute('my-night'), eventRoute('staff-link')])(
    'over %s while it shows no name, reads Back and goes back to it (sc-110944)',
    (route) => {
      const back = eventBack(
        [
          { name: route, key: 'behind-1' },
          { name: 'events/[id]/index', key: 'event-key' },
        ],
        1,
        undefined,
        () => null,
      );

      expect(back).toEqual({ screen: 'untitled', way: 'back' });
      expect(backPlace(back, english)).toBeNull();
    },
  );

  it('fails a screen in the app drawn outside the frame that never says its title, rather than reading Back (sc-110934)', () => {
    const silent = [...IN_THE_APP].filter(
      (route) => over(route).screen === 'untitled' && !redirects(route) && !reportsItsTitle(route),
    );

    expect(silent.sort()).toEqual([...NOT_YET_REPORTED].sort());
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

  it('keeps a name that sits whole and reads Back once it would not, at any text size', () => {
    for (const scale of [1, 2.14]) {
      const back = pillBack(scale);
      const word = 300;
      const whole = pillWidth(back, word, back.full);

      expect(nameOrBack(back, word, whole)).toBe('name');
      expect(nameOrBack(back, word, whole - 2)).toBe('back');
    }
  });

  it('draws the name until its width and room are known, to learn the room', () => {
    const back = pillBack(1);

    expect(nameOrBack(back, null, 200)).toBe('name');
    expect(nameOrBack(back, 400, null)).toBe('name');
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

describe('a page pushed inside an event draws the event’s own ‹ (sc-129079)', () => {
  const titleOf = (at: string) => shown[at];
  const run = { name: 'events/[id]/run', key: 'run-key', params: { id: 'e1' } };

  it('names Today behind the event and goes back past the event to it', () => {
    const routes = [
      { name: 'index', key: 'today-key' },
      { name: 'events/[id]/index', key: 'event-key', params: { id: 'e1' } },
      run,
    ];
    const page = eventPageUnder(routes, 2, 'e1');
    const { behind, original, go } = eventLeave(routes, 2, page, titleOf);

    expect(page?.at).toBe(1);
    expect(behind).toEqual({ screen: 'today', way: 'back' });
    expect(leaveLabel(behind, original, (key) => key).label).toBe(BACK_KEY.today);
    expect(go).toEqual({ way: 'pop', count: 2 });
  });

  it('names the event the bell opened this one over and goes back to it, not to Events (sc-84453)', () => {
    const routes = [
      { name: 'events/[id]/index', key: 'a-key', params: { id: 'a' } },
      { name: 'events/[id]/index', key: 'b-key', params: { id: 'e1' } },
      run,
    ];
    const { behind, original, go } = eventLeave(
      routes,
      2,
      eventPageUnder(routes, 2, 'e1'),
      titleOf,
    );

    expect(behind).toEqual({ screen: 'event', way: 'back' });
    expect(leaveLabel(behind, original, (key) => key).label).toBe(BACK_KEY.event);
    expect(go).toEqual({ way: 'pop', count: 2 });
  });

  it('on the event’s own page, goes back one screen, as before', () => {
    const routes = [
      { name: 'index', key: 'today-key' },
      { name: 'events/[id]/index', key: 'event-key', params: { id: 'e1' } },
    ];

    expect(
      eventLeave(routes, 1, { at: 1, searched: undefined, copiedFrom: undefined }, titleOf).go,
    ).toEqual({
      way: 'pop',
      count: 1,
    });
  });

  it('reads Events and opens Events with no event page under it', () => {
    const { behind, go } = eventLeave([run], 0, eventPageUnder([run], 0, 'e1'), titleOf);

    expect(behind).toEqual({ screen: 'events', way: 'events' });
    expect(go).toEqual({ way: 'events' });
  });

  it('takes Search and the duplicated event from the event’s page under it', () => {
    const searched = [
      { name: 'events/[id]/index', key: 'event-key', params: { id: 'e1', searched: 'Ada' } },
      run,
    ];
    const copied = [
      { name: 'events/[id]/index', key: 'o-key', params: { id: 'o', shown: 'o' } },
      { name: 'events/[id]/index', key: 'event-key', params: { id: 'e1', from: 'o' } },
      run,
    ];
    const fromCopy = eventLeave(copied, 2, eventPageUnder(copied, 2, 'e1'), titleOf);

    expect(eventLeave(searched, 1, eventPageUnder(searched, 1, 'e1'), titleOf).go).toEqual({
      way: 'search',
      term: 'Ada',
      above: 1,
    });
    expect(leaveLabel(fromCopy.behind, fromCopy.original, (key) => key)).toEqual({
      label: BACK_KEY.event,
    });
    expect(fromCopy.go).toEqual({ way: 'pop', count: 2 });
  });

  it('closes every page over a searched event’s page before Search takes its place', () => {
    const deeper = [
      { name: 'events/[id]/index', key: 'event-key', params: { id: 'e1', searched: 'Ada' } },
      { name: 'events/[id]/dates', key: 'dates-key', params: { id: 'e1' } },
      run,
    ];

    expect(eventLeave(deeper, 2, eventPageUnder(deeper, 2, 'e1'), titleOf).go).toEqual({
      way: 'search',
      term: 'Ada',
      above: 2,
    });
    expect(
      eventLeave(deeper.slice(0, 1), 0, { at: 0, searched: 'Ada', copiedFrom: undefined }, titleOf)
        .go,
    ).toEqual({ way: 'search', term: 'Ada', above: 0 });
  });
});
