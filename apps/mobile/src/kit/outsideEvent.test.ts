import type { OutsideEvent } from '@soirely/api-client';
import { formatEventMoment } from '@soirely/domain';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import { backPlace, eventBack } from './eventBack.ts';
import {
  cardWhen,
  chosenHref,
  heldOverScreen,
  levelLine,
  outsideGroups,
  outsideHref,
  outsideArea,
  outsideLanding,
  outsideMore,
  outsideOn,
  outsidePlaces,
  outsideTabs,
  readsOverview,
  switcherOutside,
  wayBack,
} from './outsideEvent.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const WEDDING: OutsideEvent = {
  id: 'ev_1',
  name: 'Adaeze and Tunde',
  organisationName: 'Ìrè Events',
  role: 'can_view',
  jobLabel: 'Cloakroom',
  startsAt: '2030-11-14T16:00:00+01:00',
  endsAt: '2030-11-15T02:00:00+01:00',
  timeZone: 'Europe/Lisbon',
};

const LAUNCH: OutsideEvent = { ...WEDDING, id: 'ev_2', name: 'Studio launch', role: 'can_edit' };

const MEMBERSHIP = { id: 'org_1' };

describe('what a level held from outside opens', () => {
  it('opens the reading areas at Can view', () => {
    expect(outsidePlaces('can_view')).toEqual([
      'overview',
      'guests',
      'schedule',
      'seating',
      'people',
    ]);
    expect(outsideMore('can_view')).toEqual(['schedule', 'seating', 'people']);
  });

  it('opens the same areas at Can check guests in', () => {
    expect(outsidePlaces('can_check_in')).toEqual(outsidePlaces('can_view'));
    expect(outsideMore('can_check_in')).toEqual(['schedule', 'seating', 'people']);
  });

  it('opens every area but Budget at Can edit', () => {
    const places = outsidePlaces('can_edit');

    expect(places).not.toContain('budget');
    expect(places).toEqual(
      expect.arrayContaining([
        'overview',
        'guests',
        'menu',
        'messages',
        'staff',
        'people',
        'reports',
      ]),
    );
    expect(outsideMore('can_edit')).not.toContain('overview');
    expect(outsideMore('can_edit')).not.toContain('guests');
    expect(outsideMore('can_edit')).toContain('menu');
  });
});

describe('a service level held from outside (sc-96279)', () => {
  it.each(['can_work_floor', 'can_work_pass', 'can_run_floor'] as const)(
    'opens Overview alone at %s: no Guests tab, nothing under More, no sidebar area',
    (role) => {
      expect(outsidePlaces(role)).toEqual(['overview']);
      expect(outsideTabs(role)).toEqual(['overview']);
      expect(outsideMore(role)).toEqual([]);
      expect(readsOverview(role)).toBe(true);
    },
  );

  it.each(['guests', 'schedule', 'seating', 'people', 'menu'] as const)(
    'lands a link to %s on Overview at Can work the pass',
    (asked) => {
      expect(outsideArea('can_work_pass', asked)).toBe('overview');
    },
  );

  it('keeps Guests and People open at Can view and Can check guests in', () => {
    expect(outsideTabs('can_view')).toEqual(['overview', 'guests']);
    expect(outsideTabs('can_check_in')).toEqual(['overview', 'guests']);
    expect(outsideArea('can_view', 'guests')).toBe('guests');
    expect(outsideArea('can_check_in', 'people')).toBe('people');
    expect(outsideArea('can_edit', 'menu')).toBe('menu');
  });
});

describe('where an account in no organisation lands', () => {
  it('lands on the API’s first: under way, then soonest, then the grant made first, never re-sorted here', () => {
    const account = { outsideEvents: [LAUNCH, WEDDING] };

    expect(outsideLanding({ account, organisation: null })?.id).toBe('ev_2');
  });

  it('lands nowhere with no event held from outside', () => {
    expect(outsideLanding({ account: { outsideEvents: [] }, organisation: null })).toBeNull();
  });

  it('lands nowhere in an organisation, or paused in one', () => {
    const account = { outsideEvents: [WEDDING] };

    expect(outsideLanding({ account, organisation: MEMBERSHIP })).toBeNull();
    expect(outsideLanding({ account, organisation: null, pausedIn: MEMBERSHIP })).toBeNull();
  });

  it('finds the held event by id, and no other, for a member of another organisation too', () => {
    const held = { account: { outsideEvents: [WEDDING, LAUNCH] }, organisation: null };

    expect(outsideOn(held, 'ev_2')?.role).toBe('can_edit');
    expect(outsideOn(held, 'ev_9')).toBeNull();
    expect(outsideOn({ ...held, organisation: MEMBERSHIP }, 'ev_1')?.id).toBe('ev_1');
    expect(outsideOn({ ...held, pausedIn: MEMBERSHIP }, 'ev_1')).toBeNull();
  });
});

describe('Overview held from outside', () => {
  const ENDS = { endsAt: '2030-11-15T01:00:00Z', timeZone: 'Africa/Lagos' };

  it('is the demo’s own at the two reading levels, the member’s at Can edit', () => {
    expect(readsOverview('can_view')).toBe(true);
    expect(readsOverview('can_check_in')).toBe(true);
    expect(readsOverview('can_edit')).toBe(false);
  });

  it('lines the card with the level, the job label and when it ends, in the event’s time', () => {
    expect(levelLine(t, WEDDING, ENDS, 'en-GB')).toBe(
      'Can view · Cloakroom · until Fri 15 Nov, 02:00',
    );
  });

  it('leaves the job label out when there is none', () => {
    expect(levelLine(t, { role: 'can_check_in', jobLabel: null }, ENDS, 'en-GB')).toBe(
      'Can check guests in · until Fri 15 Nov, 02:00',
    );
  });

  it('reads the level’s end on the 24-hour clock in every locale, as the web does (sc-71636)', () => {
    const EARLY = { endsAt: '2030-11-15T03:00:00+01:00', timeZone: 'Africa/Lagos' };
    const LATE = { endsAt: '2030-11-14T23:30:00+01:00', timeZone: 'Africa/Lagos' };

    expect(levelLine(t, WEDDING, EARLY, 'en-US')).toBe(
      'Can view · Cloakroom · until Fri, Nov 15, 03:00',
    );
    expect(levelLine(t, WEDDING, LATE, 'en-US')).toBe(
      'Can view · Cloakroom · until Thu, Nov 14, 23:30',
    );
    for (const locale of ['es', 'fr', 'pt']) {
      expect(levelLine(t, WEDDING, EARLY, locale)).toContain(
        formatEventMoment(EARLY.endsAt, EARLY.timeZone, locale),
      );
      expect(levelLine(t, WEDDING, EARLY, locale)).toMatch(/03:00/u);
      expect(levelLine(t, WEDDING, LATE, locale)).toMatch(/23:30/u);
    }
  });

  it('heads the card with the day, then its start to its end, as the demo writes it', () => {
    const SAME_DAY = {
      startsAt: '2030-11-14T15:00:00+01:00',
      endsAt: '2030-11-14T23:30:00+01:00',
      timeZone: 'Africa/Lagos',
    };

    expect(cardWhen(t, SAME_DAY, 'en-GB')).toBe('Thu 14 Nov · 15:00 to 23:30');
  });

  it('keeps the end’s day when the event runs past midnight, in 24 hours in every locale', () => {
    const LATE = { ...ENDS, startsAt: '2030-11-14T18:00:00Z' };

    expect(cardWhen(t, LATE, 'en-GB')).toBe('Thu 14 Nov · 19:00 to Fri 15 Nov, 02:00');
    expect(cardWhen(t, LATE, 'en-US')).toBe('Thu, Nov 14 · 19:00 to Fri, Nov 15, 02:00');
  });
});

describe('reaching each event held from outside (sc-68438)', () => {
  const NOW = new Date('2030-11-14T16:30:00Z');
  const GALA: OutsideEvent = {
    ...WEDDING,
    id: 'ev_3',
    name: 'Gala',
    organisationName: 'Les Salons',
    startsAt: '2030-11-21T19:30:00+01:00',
    endsAt: '2030-11-22T01:00:00+01:00',
    timeZone: 'Europe/Lisbon',
  };

  it('lists Your events from two, and a member’s organisations', () => {
    expect(outsideGroups({ account: { outsideEvents: [WEDDING] }, organisation: null })).toEqual({
      organisations: false,
      events: false,
    });
    expect(
      outsideGroups({ account: { outsideEvents: [WEDDING, GALA] }, organisation: MEMBERSHIP }),
    ).toEqual({ organisations: true, events: true });
  });

  it('gives the switcher a member’s events from outside, under way first, and none with no organisation', () => {
    const account = { outsideEvents: [GALA, WEDDING] };

    expect(
      switcherOutside({ account, organisation: MEMBERSHIP }, NOW).map((one) => one.id),
    ).toEqual(['ev_1', 'ev_3']);
    expect(switcherOutside({ account, organisation: null }, NOW)).toEqual([]);
  });

  it('opens another on its Overview, remembering the one it was chosen in', () => {
    expect(outsideHref('ev_3', 'ev_1')).toBe('/events/ev_3?chosen=1&cameFrom=ev_1');
  });

  it('goes back from a gone event to the one it came from, else where it would land, else on', () => {
    const held = (events: OutsideEvent[]) => ({
      account: { outsideEvents: events },
      organisation: null,
    });

    expect(wayBack(held([WEDDING, LAUNCH, GALA]), 'ev_2', 'ev_3', NOW)).toEqual({
      kind: 'event',
      event: GALA,
    });
    expect(wayBack(held([LAUNCH, GALA, WEDDING]), 'ev_2', undefined, NOW)).toEqual({
      kind: 'event',
      event: WEDDING,
    });
    expect(wayBack(held([LAUNCH]), 'ev_2', 'ev_1', NOW)).toEqual({ kind: 'continue' });
    expect(
      wayBack(
        { account: { outsideEvents: [WEDDING] }, organisation: MEMBERSHIP },
        'ev_2',
        'ev_1',
        NOW,
      ),
    ).toEqual({ kind: 'events' });
  });
});

describe('‹ on an event held from outside (sc-113614)', () => {
  const EVENT = { name: 'events/[id]/index', key: 'event-key' };
  const NIGHT = { name: 'events/[id]/my-night', key: 'night-key' };
  const titles = (key: string) => (key === 'night-key' ? 'Adébáyọ̀ at 60' : undefined);

  it('opened over Your night, names it and goes back to it', () => {
    const behind = eventBack([NIGHT, EVENT], 1, undefined, titles);

    expect(heldOverScreen(behind, false)).toBe(true);
    expect(behind).toEqual({ screen: 'shown', title: 'Adébáyọ̀ at 60', way: 'back' });
    expect(backPlace(behind, t)).toBe('Adébáyọ̀ at 60');
  });

  it('over a screen with no title, reads Back', () => {
    const behind = eventBack([NIGHT, EVENT], 1, undefined, () => null);

    expect(heldOverScreen(behind, false)).toBe(true);
    expect(backPlace(behind, t)).toBeNull();
  });

  it('where the account landed, with nothing behind it or only signing in, shows none (sc-71)', () => {
    expect(heldOverScreen(eventBack([EVENT], 0, undefined, titles), false)).toBe(false);
    expect(
      heldOverScreen(
        eventBack([{ name: 'join/[token]', key: 'join-key' }, EVENT], 1, undefined, titles),
        false,
      ),
    ).toBe(false);
  });

  it('chosen from Your events or Events from outside, keeps the top it had (sc-68438)', () => {
    expect(heldOverScreen(eventBack([NIGHT, EVENT], 1, undefined, titles), true)).toBe(false);
    expect(chosenHref('ev_3')).toBe('/events/ev_3?chosen=1');
  });
});
