import type { ConversationCounts } from '@soirely/api-client';
import { type Milestone } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

import { eventNeeds, needsSummary } from './eventNeeds.ts';
import { dayWords } from './todayMoment.ts';

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    resources: { en: { translation: en }, fr: { translation: fr } },
    lng: 'en',
    interpolation: { escapeValue: false },
  }),
);

const MANAGES = ['menu.read', 'menu.manage'];
const LAGOS = 'Africa/Lagos';

const day = (date: string, withYear: boolean): string =>
  dayWords(date, 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
  });

function milestone(at: string, overrides: Partial<Milestone> = {}): Milestone {
  return {
    at,
    title: 'Give final numbers to the kitchen',
    note: null,
    owner: 'you',
    area: 'menu',
    action: null,
    ...overrides,
  };
}

const rows = (
  milestones: Milestone[],
  now: string,
  permissions: string[] = MANAGES,
  timeZone = LAGOS,
) =>
  eventNeeds(
    milestones,
    {
      permissions,
      status: 'live',
      startsAt: '2026-12-01T12:00:00Z',
      endsAt: '2026-12-01T20:00:00Z',
    },
    timeZone,
    new Date(now),
    'en-US',
    day,
    i18n.t,
  );

describe('an event’s Needs you rows', () => {
  it('lists a You milestone for manage and none for read only', () => {
    const own = [milestone('2026-11-20T22:59:00Z')];

    expect(rows(own, '2026-11-10T09:00:00Z')).toHaveLength(1);
    expect(rows(own, '2026-11-10T09:00:00Z', ['menu.read'])).toEqual([]);
  });

  it('leaves out a You milestone its area returns done', () => {
    const done = [milestone('2026-11-10T22:59:00Z', { area: 'seating', done: true })];

    expect(rows(done, '2026-11-12T09:00:00Z', ['seating.manage'])).toEqual([]);
  });

  it('opens Seating from Share tables and the Kitchen sheet from final numbers, for a member who can act', () => {
    const own = [
      milestone('2026-11-20T22:59:00Z', { title: 'Share tables', area: 'seating' }),
      milestone('2026-11-21T22:59:00Z'),
    ];
    const at = '2026-11-10T09:00:00Z';

    expect(rows(own, at, [...MANAGES, 'seating.manage']).map((row) => row.opens)).toEqual([
      'seating',
      'kitchen',
    ]);
    expect(rows(own, at, ['seating.read'])).toEqual([]);
  });

  it('leaves out Automatic and Event milestones', () => {
    expect(
      rows(
        [
          milestone('2026-11-20T10:00:00Z', { owner: 'automatic' }),
          milestone('2026-11-20T10:00:00Z', { owner: 'event' }),
        ],
        '2026-11-10T09:00:00Z',
      ),
    ).toEqual([]);
  });

  it('words each due form and the late forms, counted in the event’s zone', () => {
    const at = (iso: string) => rows([milestone(iso)], '2026-11-10T09:00:00Z')[0];

    expect(at('2026-11-10T22:59:00Z')?.due).toBe('Due today');
    expect(at('2026-11-11T22:59:00Z')?.due).toBe('Due tomorrow');
    expect(at('2026-11-13T22:59:00Z')?.due).toBe('Due Fri, Nov 13');
    expect(at('2027-01-13T22:59:00Z')?.due).toBe('Due Wed, Jan 13, 2027');
    expect(at('2026-11-10T08:00:00Z')).toMatchObject({ due: 'Overdue', late: true });
    expect(at('2026-11-09T22:59:00Z')).toMatchObject({ due: '1 day overdue', late: true });
    expect(at('2026-11-08T22:59:00Z')).toMatchObject({ due: '2 days overdue', late: true });
  });

  it('counts the day in the event’s zone, whatever zone the reader is in', () => {
    // 23:59 in Lagos on 10 Nov is still 9 Nov in Los Angeles; the event's zone decides.
    expect(rows([milestone('2026-11-10T22:59:00Z')], '2026-11-10T08:00:00Z')[0]?.due).toBe(
      'Due today',
    );
  });

  it('puts overdue rows first and breaks a tie by title', () => {
    const list = rows(
      [
        milestone('2026-11-20T10:00:00Z', { title: 'Zeta' }),
        milestone('2026-11-05T10:00:00Z', { title: 'Late one' }),
        milestone('2026-11-20T10:00:00Z', { title: 'Alpha' }),
      ],
      '2026-11-10T09:00:00Z',
    );

    expect(list.map(({ title }) => title)).toEqual(['Late one', 'Alpha', 'Zeta']);
  });
});

const BOTH: ConversationCounts = { waiting: 10, notMatched: 2 };
const LOADED = { counts: BOTH, failed: false };

describe('the count (sc-196652)', () => {
  it('adds ten waiting and two not matched to no dates as 12, worded as Messages words them', () => {
    const card = needsSummary(0, 'loaded', LOADED, i18n.t);

    expect(card.total).toBe(12);
    expect(card.entry).toEqual({
      count: 12,
      words: '10 waiting · 2 not matched',
      name: 'Messages, 10 waiting, 2 not matched',
    });
    expect(card.heading).toBe('Needs you, 12 things');
  });

  it('adds one date to the twelve as 13', () => {
    expect(needsSummary(1, 'loaded', LOADED, i18n.t).total).toBe(13);
  });

  it('gives the all-clear only when the dates and the messages are known and empty', () => {
    const empty = { counts: { waiting: 0, notMatched: 0 }, failed: false };

    expect(needsSummary(0, 'loaded', empty, i18n.t)).toMatchObject({
      total: 0,
      allClear: true,
      entry: null,
    });
    expect(needsSummary(0, 'loading', empty, i18n.t)).toMatchObject({
      total: null,
      allClear: false,
    });
    expect(needsSummary(0, 'loaded', { counts: null, failed: false }, i18n.t)).toMatchObject({
      total: null,
      allClear: false,
      messagesLoading: true,
    });
  });

  it('holds the total back while the messages load or fail, and keeps the dates', () => {
    expect(needsSummary(2, 'loaded', { counts: null, failed: false }, i18n.t)).toMatchObject({
      entry: null,
      total: null,
      allClear: false,
      messagesLoading: true,
      messagesError: null,
    });
    expect(needsSummary(2, 'loaded', { counts: null, failed: true }, i18n.t)).toMatchObject({
      entry: null,
      total: null,
      allClear: false,
      messagesLoading: false,
      messagesError: 'The messages did not load.',
    });
  });

  it('keeps the last counts and the total when a refresh fails', () => {
    expect(needsSummary(1, 'loaded', { ...LOADED, failed: true }, i18n.t)).toMatchObject({
      total: 13,
      messagesError: 'The messages did not refresh.',
      entry: { count: 12 },
    });
  });

  it('keeps the entry while the dates are unknown, with no total', () => {
    expect(needsSummary(0, 'failed', LOADED, i18n.t)).toMatchObject({
      total: null,
      allClear: false,
      entry: { count: 12 },
    });
  });

  it('counts no conversation for a reader who can neither reply nor match', () => {
    expect(needsSummary(1, 'loaded', null, i18n.t)).toEqual({
      entry: null,
      total: 1,
      allClear: false,
      heading: 'Needs you, 1 thing',
      messagesLoading: false,
      messagesError: null,
    });
  });

  it('uses French plurals in the heading and the existing Messages wording in the entry', () => {
    const inFrench = i18n.getFixedT('fr');
    const onlyOne = needsSummary(
      0,
      'loaded',
      { counts: { waiting: 0, notMatched: 1 }, failed: false },
      inFrench,
    );
    const both = needsSummary(0, 'loaded', LOADED, inFrench);

    expect(onlyOne.heading).toBe('À traiter, 1 tâche');
    expect(onlyOne.entry?.name).toBe('Messages, 1 sans invité associé');
    expect(both.heading).toBe('À traiter, 12 tâches');
    expect(both.entry?.words).toBe('10 en attente · 2 sans invité associé');
  });
});
