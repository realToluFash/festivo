import { CALENDAR_SHOWS } from '@soirely/domain';
import { init } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import type { Days } from '../../kit/calendar.ts';
import { consultationStart, consultationStateOf } from '../enquiries/ConsultationsModel.ts';
import { type CalendarState, calendarStateOf, itemHref, startOf } from './CalendarModel.ts';
import {
  CALENDAR_ORG_BOARDS,
  type CalendarOrg,
  calendarOf,
  countedIn,
  orgDays,
  orgsOf,
  placesOf,
} from './CalendarOrgs.ts';

beforeAll(() =>
  init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  }),
);

function orgsIn(state: CalendarState): readonly [CalendarOrg, CalendarOrg] {
  const orgs = orgsOf(state);
  if (orgs == null) throw new Error(`${state} has no organisations.`);

  return orgs;
}

const opening = (state: CalendarState) => orgsIn(state)[0];

function kindsOn(days: Days): Record<string, string[]> {
  return Object.fromEntries([...days].map(([day, items]) => [day, items.map(({ kind }) => kind)]));
}

/** The board's own rule for the first-run card. */
function firstRun(org: CalendarOrg, show: (typeof CALENDAR_SHOWS)[number]): boolean {
  const calendar = calendarOf(org);

  return countedIn(calendar).length === 0 && orgDays(calendar, show).size === 0;
}

describe('an organisation with only a consultation (sc-205036)', () => {
  it.each([
    ['consultationOnly', '2026-11-19'],
    ['consultationAgenda', '2026-11-19'],
    ['consultationNextMonth', '2026-12-09'],
  ] as const)('%s draws it on %s, under Events and milestones alone', (state, day) => {
    const calendar = calendarOf(opening(state));

    expect(kindsOn(orgDays(calendar, 'all'))).toEqual({ [day]: ['consultation'] });
    expect(orgDays(calendar, 'events').size).toBe(0);
    expect(orgDays(calendar, 'needs').size).toBe(0);
  });

  it.each(CALENDAR_SHOWS)('never draws the first-run card under %s', (show) => {
    expect(firstRun(opening('consultationOnly'), show)).toBe(false);
    expect(firstRun(opening('consultationNextMonth'), show)).toBe(false);
  });

  it.each(['consultationOnly', 'consultationNextMonth'] as const)(
    'opens the enquiry that has it, at the same time, from %s',
    (state) => {
      const item = [...orgDays(calendarOf(opening(state)), 'all').values()].flat()[0];
      if (item?.kind !== 'consultation') throw new Error('No consultation is drawn.');
      const to = new URL(itemHref(item), 'https://demo.test');
      const page = consultationStart(consultationStateOf(to.searchParams.get('state')));

      expect(to.pathname).toBe('/demo/consultations');
      expect(page.enquiry.client).toBe(item.consultation.clientName);
      expect(page.list.map(({ startsAt }) => startsAt)).toEqual([item.consultation.startsAt]);
    },
  );
});

describe('the first-run card', () => {
  it.each(['consultationNotYours', 'consultationCancelled', 'consultationFree'] as const)(
    'stays for %s, whose booking the reader cannot see',
    (state) => {
      expect(opening(state).bookings).toHaveLength(1);
      for (const show of CALENDAR_SHOWS) expect(firstRun(opening(state), show)).toBe(true);
    },
  );
});

describe('switching organisation', () => {
  it('opens among events with Events only chosen, beside one with only a consultation', () => {
    const [from, to] = orgsIn('consultationSwitch');

    expect(startOf('consultationSwitch', '2026-11-03').show).toBe('events');
    expect(orgDays(calendarOf(from), 'events').size).toBeGreaterThan(0);
    expect(kindsOn(orgDays(calendarOf(to), 'all'))).toEqual({ '2026-12-09': ['consultation'] });
    expect(firstRun(to, 'events')).toBe(false);
  });

  it('offers the state’s two organisations, the same list each time', () => {
    const places = placesOf('consultationSwitch');

    expect(places?.map(({ name }) => name)).toEqual(['Ire Events', 'Casa Lumen Eventos']);
    expect(placesOf('consultationSwitch')).toBe(places);
    expect(placesOf('populated')).toBeNull();
    expect(placesOf(null)).toBeNull();
  });
});

describe('events beside consultations', () => {
  const kinds = (show: (typeof CALENDAR_SHOWS)[number]) =>
    new Set(Object.values(kindsOn(orgDays(calendarOf(opening('consultationMixed')), show))).flat());

  it('draws each option’s own rows', () => {
    expect(kinds('all')).toEqual(new Set(['event', 'milestone', 'consultation']));
    expect(kinds('events')).toEqual(new Set(['event']));
    expect(kinds('needs')).toEqual(new Set(['milestone']));
  });
});

it('lists every state with organisations in the demo, once', () => {
  const states = CALENDAR_ORG_BOARDS.map(({ href }) =>
    calendarStateOf(new URL(href, 'https://demo.test').searchParams.get('state') ?? undefined),
  );

  expect(new Set(states).size).toBe(8);
  for (const state of states) expect(orgsOf(state)).not.toBeNull();
});
