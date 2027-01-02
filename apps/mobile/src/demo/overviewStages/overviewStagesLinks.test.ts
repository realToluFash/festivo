import { describe, expect, it } from 'vitest';

import { type ListPlace, choiceOf, placeFor } from '../guestList/guestListRules.ts';
import { longListAt } from '../guestList/longList.ts';
import { peopleStart } from '../people/PeopleSample.ts';
import {
  areaBack,
  areaHref,
  guestsHref,
  moveTo,
  pagesBack,
  rowHref,
  wayTo,
} from './overviewStagesLinks.ts';
import { DESTINATIONS, type Destination, eventHref, hrefOf } from './overviewStagesRules.ts';
import { pageShownOf } from './overviewStagesPages.ts';
import { TOLD, staged } from './overviewStagesSample.ts';
import {
  begun,
  eventOf,
  guestsIn,
  listedIn,
  opened,
  placeIn,
  placed,
} from './overviewStagesVisit.ts';

const WEDDING = eventOf('day');
const GALA = eventOf('dayLarge');
const DRAFT = eventOf('setup');

const asked = (href: string) => {
  const { pathname, searchParams } = new URL(href, 'exp://demo');

  return [
    pathname,
    searchParams.get('event'),
    choiceOf(searchParams.get('filter') ?? undefined),
  ] as const;
};

describe('the way from an event to its guests (sc-190518)', () => {
  it('names the event and the filter, and the list reads both back', () => {
    expect(guestsHref(WEDDING, 'noReply')).toBe('/demo/guest-list?event=evt-wed-4&filter=noreply');
    for (const filter of [null, 'coming', 'noReply', 'notComing'] as const)
      expect(asked(guestsHref(GALA, filter))).toEqual(['/demo/guest-list', GALA, filter]);
  });

  it('opens from the Overview’s figures and Guests, and every other area in the event’s frame', () => {
    const told = TOLD.planning;

    expect(asked(wayTo('coming', told))).toEqual(['/demo/guest-list', WEDDING, 'coming']);
    expect(asked(wayTo('noReply', told))).toEqual(['/demo/guest-list', WEDDING, 'noReply']);
    expect(asked(wayTo('guests', TOLD.setup))).toEqual(['/demo/guest-list', DRAFT, null]);
    const areas = ['menu', 'messages', 'schedule', 'staff', 'budget', 'reports'] as const;
    for (const area of areas) expect(wayTo(area, told)).toBe(areaHref(WEDDING, area));
    for (const to of Object.keys(DESTINATIONS) as Destination[])
      if (![...areas, 'coming', 'noReply', 'guests', 'allDates', 'people', 'seating'].includes(to))
        expect(wayTo(to, told)).toBe(hrefOf(to, told.serviceDemo, WEDDING));
  });

  it('opens the wedding’s seating plan from Without a seat and from Seating (sc-190524)', () => {
    const { figures } = staged(TOLD.planning);
    const to = figures.find(({ key }) => key === 'withoutSeat')?.to;
    if (to == null) throw new Error('Without a seat opens nothing');

    expect(wayTo(to, TOLD.planning)).toBe('/demo/seating-room?event=evt-wed-4');
    expect(wayTo('seating', TOLD.canView)).toBe('/demo/seating-room?event=evt-wed-4');
    const { told } = longListAt('planning', 'manager');
    expect(wayTo('seating', told)).toBe(areaHref(told.event.id, 'seating'));
  });

  it('opens from the replies of a row on Events, and the rest of the row opens the Overview', () => {
    for (const seen of listedIn(begun('day'))) {
      const { id } = seen.told.event;

      expect(asked(rowHref(seen, 'coming', true))).toEqual(['/demo/guest-list', id, 'coming']);
      expect(rowHref(seen, null, false)).toBe(eventHref(id));
    }
    const long = longListAt('planning', 'manager');

    expect(asked(rowHref(long, 'noReply', true))[1]).toBe(long.told.event.id);
    expect(rowHref(long, null, false)).toBe(hrefOf('overview', null, long.told.event.id));
  });

  it('opens People for the wedding whose team it has, and explains it for any other', () => {
    expect(wayTo('people', TOLD.planning)).toBe('/demo/people?event=evt-wed-4');
    expect(wayTo('people', TOLD.day)).toBe('/demo/people?event=evt-wed-4');
    expect(pageShownOf(TOLD.planning).event.team).toHaveLength(
      peopleStart('people').onEvent.length,
    );
    for (const state of ['dayLarge', 'small', 'canView', 'finished'] as const)
      expect(wayTo('people', TOLD[state]), state).toBe(areaHref(TOLD[state].event.id, 'people'));
  });

  it('explains the guests of a finished event, whose list is not drawn', () => {
    const seen = listedIn(begun('finished'))[0];
    if (seen == null) throw new Error('nothing is listed');

    const { id } = seen.told.event;

    expect(wayTo('coming', seen.told)).toBe(areaHref(id, 'guests'));
    expect(rowHref(seen, 'coming', true)).toBe(areaHref(id, 'guests'));
  });
});

describe('the way back (sc-190518)', () => {
  const overview = (params: object) => ({ name: 'overview-stages', params });
  const list = { name: 'guest-list', params: { event: WEDDING, filter: 'noreply' } };

  it('goes back to the Overview behind the list, however it was opened', () => {
    const events = { name: 'overview-stages-events' };

    expect(pagesBack([events, overview({ event: WEDDING }), list], WEDDING)).toBe(1);
    expect(pagesBack([overview({ state: 'planning' }), list], WEDDING)).toBe(1);
    expect(pagesBack([overview({}), list], WEDDING)).toBe(1);
    expect(
      pagesBack([overview({ event: WEDDING }), { name: 'overview-stages-page' }, list], WEDDING),
    ).toBe(2);
  });

  it('never takes another event’s Overview for this one’s', () => {
    expect(pagesBack([overview({ event: GALA }), list], WEDDING)).toBeNull();
    expect(pagesBack([{ name: 'overview-stages-events' }, list], WEDDING)).toBeNull();
  });

  it('goes back to an area open behind, and only to that area of that event (sc-190507)', () => {
    const menu = { name: 'event-area', params: { event: WEDDING, area: 'menu' } };
    const routes = [overview({ event: WEDDING }), menu, list];

    expect(areaBack(routes, WEDDING, 'menu')).toBe(1);
    expect(areaBack(routes, WEDDING, 'staff')).toBeNull();
    expect(areaBack(routes, GALA, 'menu')).toBeNull();
  });

  it('stays this side of the page an event was opened over, and keeps what it was opened from (sc-190507)', () => {
    const over = { name: 'guest-list', params: { event: WEDDING, over: 'notifications' } };
    const behind = [overview({ event: WEDDING }), list];

    expect(pagesBack([...behind, over], WEDDING)).toBeNull();
    expect(moveTo([...behind, over], 'guest-list', '/demo/guest-list?event=x')).toEqual({
      by: 'dismissTo',
      href: '/demo/guest-list?event=x&over=notifications',
    });
    expect(moveTo([...behind, over], 'overview-stages', '/demo/overview-stages')).toEqual({
      by: 'push',
      href: '/demo/overview-stages',
    });
  });
});

describe('where each list was left (sc-190518)', () => {
  const left: ListPlace = {
    choice: 'noReply',
    typed: 'ade',
    pressed: new Map([['evt-wed-4.g3', true]]),
    at: 'evt-wed-4.g3',
  };

  it('is kept for its own event: opening the gala between changes neither the event nor the place', () => {
    const wedding = placed(begun('day'), WEDDING, left);
    const gala = placed(opened(wedding, GALA), GALA, { ...left, typed: 'gala', at: null });
    const back = opened(gala, WEDDING);

    expect(placeFor(placeIn(back, WEDDING), null)).toBe(left);
    expect(placeIn(back, GALA)?.typed).toBe('gala');
    expect(back.events[WEDDING]).toBe(wedding.events[WEDDING]);
    expect(guestsIn(back, WEDDING)).toBe(guestsIn(wedding, WEDDING));
    expect(guestsIn(back, GALA)).not.toBe(guestsIn(back, WEDDING));
  });

  it('gives way to a link that names a filter, which opens the list on it from its top', () => {
    expect(placeFor(left, 'coming')).toEqual({
      choice: 'coming',
      typed: '',
      pressed: new Map(),
      at: null,
    });
    expect(placeFor(null, null)).toBeNull();
  });

  it('is forgotten with the visit, and never begun for an event the visit has not opened', () => {
    expect(placeIn(begun('day'), WEDDING)).toBeNull();
    expect(placed(begun('day'), GALA, left)).toEqual(begun('day'));
  });
});
