import { ApiError } from '@soirely/api-client';
import {
  type NextAsk,
  type ServiceAskRead,
  type ServiceCourseRead,
  type ServiceGuestRead,
  ownAnswer,
  tapNow,
} from '@soirely/domain';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import {
  answerRefusal,
  askNews,
  askOptions,
  askTitle,
  openAskNow,
  seatShowsChoices,
} from './askWords.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const NO_FLAGS = { allergens: [], allergenOther: null, diet: [], dietOther: null };

const course: ServiceCourseRead = {
  course: { id: 'main', name: 'Main' },
  items: [
    { key: 'chicken', name: 'Chicken', state: 'runOut', readyIn: null },
    { key: 'fish', name: 'Grilled fish', state: 'ready', readyIn: null },
    { key: 'beef', name: 'Beef', state: 'ready', readyIn: null },
    { key: 'suya', name: 'Suya', state: 'runOut', readyIn: null },
    { key: 'rice', name: 'Jollof rice', state: 'ready', readyIn: null },
  ],
  tables: [],
  trays: [],
};

function ask(extra: Partial<ServiceAskRead> = {}): ServiceAskRead {
  return {
    guestId: 'tb',
    at: '2027-03-06T19:12:00Z',
    by: 'u-lead',
    endedAt: null,
    ended: null,
    has: ['chicken', 'rice'],
    refused: {},
    emptied: false,
    ...extra,
  };
}

function guest(replacements: { with: string | null; byGuest: boolean }[] = []): ServiceGuestRead {
  return {
    id: 'tb',
    seat: 3,
    name: 'Tunde Bakare',
    flags: { ...NO_FLAGS, allergens: ['fish'] },
    noOrder: null,
    order: {
      id: 'p1',
      guestId: 'tb',
      courseId: 'main',
      isOrder: true,
      stage: 'toServe',
      items: [],
      trayId: null,
      owedReason: null,
      sentBack: [],
      held: false,
      holding: [],
      choice: null,
      owed: [],
      replacements: replacements.map((one) => ({
        item: 'chicken',
        withName: null,
        at: '2027-03-06T19:15:00Z',
        by: 'u-bisi',
        ...one,
      })),
    },
  };
}

describe('what an asked guest may have (sc-59426)', () => {
  it('offers what Choose for offers: the items not run out and not on the plate, then without', () => {
    const options = askOptions(t, course, guest(), 'chicken', ask(), 'Tunde Bakare');

    expect(options.map((one) => [one.label, one.now])).toEqual([
      ['Serve Grilled fish', false],
      ['Serve Beef', false],
      ['Serve without Chicken', false],
    ]);
  });

  it('makes a conflicting item a line naming the guest and the flag, and says when allergens aren’t stated', () => {
    const refused = askOptions(
      t,
      course,
      guest(),
      'chicken',
      ask({ refused: { fish: { why: 'allergen', flag: 'fish' }, beef: { why: 'notStated' } } }),
      'Tunde Bakare',
    );

    expect(refused[0]?.refused).toEqual({ line: 'Not for Tunde Bakare · Fish allergy', note: '' });
    expect(refused[1]?.refused).toEqual({
      line: 'Not for Tunde Bakare · Fish allergy',
      note: 'Beef’s allergens aren’t stated',
    });
    expect(refused[2]?.refused).toBeNull();
  });

  it('ends each choice’s spoken name with the guest, so a choice reached on its own says whose it is', () => {
    const options = askOptions(t, course, guest(), 'chicken', ask(), 'Tunde Bakare');

    expect(options.map((one) => one.said)).toEqual([
      'Serve Grilled fish, Tunde Bakare',
      'Serve Beef, Tunde Bakare',
      'Serve without Chicken, Tunde Bakare',
    ]);
  });

  it('makes a Floor seat’s name the heading while it shows the guest’s choices, and only then', () => {
    expect(seatShowsChoices(true, 1, null)).toBe(true);
    expect(seatShowsChoices(true, 0, 'chicken')).toBe(true);
    expect(seatShowsChoices(true, 0, null)).toBe(false);
    expect(seatShowsChoices(false, 2, null)).toBe(false);
  });

  it('leaves out without when it would empty the order', () => {
    const options = askOptions(t, course, guest(), 'chicken', ask({ emptied: true }), 'Tunde');

    expect(options.map((one) => one.with)).toEqual(['fish', 'beef']);
  });

  it('marks the guest’s own answer when it is changed, though it is on the plate', () => {
    const changed = guest([{ with: 'beef', byGuest: true }]);
    const options = askOptions(
      t,
      course,
      changed,
      'chicken',
      ask({ has: ['beef', 'rice'], ended: 'answered' }),
      'Tunde Bakare',
    );

    expect(options.map((one) => [one.with, one.now])).toEqual([
      ['fish', false],
      ['beef', true],
      [null, false],
    ]);
    expect(ownAnswer(changed.order, 'chicken')).toMatchObject({ with: 'beef' });
    expect(ownAnswer(guest([{ with: 'beef', byGuest: false }]).order, 'chicken')).toBeNull();
  });

  it('titles an ask by table, item and the guests still to answer', () => {
    const one = {
      item: { key: 'chicken', name: 'Chicken' },
      guests: [{}, {}],
    } as unknown as NextAsk;

    expect(askTitle(t, one, 'Table 14')).toBe('Table 14 · Chicken has run out · ask 2 guests');
  });

  it('refuses a change from Dishing on, an answer after the item is back, and no connection', () => {
    const problem = (type: string, status: number) =>
      new ApiError({ type: `https://soirely.com/errors/${type}`, title: '', status });

    expect(
      answerRefusal(t, problem('plate_stage_invalid', 409), {
        item: 'Chicken',
        who: 'Tunde Bakare',
      }),
    ).toBe('Tunde Bakare’s plate is Dishing now, so it can’t change. Nothing changed.');
    expect(
      answerRefusal(t, problem('item_not_run_out', 409), { item: 'Chicken', who: 'Tunde Bakare' }),
    ).toBe('Chicken is available again.');
    expect(tapNow('answer', { state: 'noConnection', asOf: null, waiting: 0 })).toEqual({
      refused: 'service.needsConnection.answer',
    });
    expect(t('service.needsConnection.answer')).toBe(
      'Needs a connection to record an answer. Nothing is kept to send later.',
    );
  });
});

describe('what Next says of its asks (sc-59426)', () => {
  const ask = (key: string, guests: number) => ({ key, line: `${key}: ask ${String(guests)}` });

  it('says nothing on the first read, whatever is open already', () => {
    const first = askNews(null, [ask('14|chicken', 3)]);

    expect(first.line).toBeNull();
    expect(askNews(first.said, [ask('14|chicken', 3)]).line).toBeNull();
  });

  it('says nothing as guests answer and the count goes down', () => {
    const { said } = askNews(null, [ask('14|chicken', 3)]);
    const second = askNews(said, [ask('14|chicken', 2)]);

    expect(second.line).toBeNull();
    expect(askNews(second.said, [ask('14|chicken', 1)]).line).toBeNull();
  });

  it('says a new table or item once', () => {
    const { said } = askNews(null, []);
    const now = [ask('14|chicken', 2), ask('14|fish', 1)];
    const second = askNews(said, now);

    expect(second.line).toBe('14|chicken: ask 2 14|fish: ask 1');
    expect(askNews(second.said, now).line).toBeNull();
    expect(askNews(second.said, [...now, ask('9|chicken', 1)]).line).toBe('9|chicken: ask 1');
  });

  it('says an ask again once it has left and come back', () => {
    const { said } = askNews(askNews(null, [ask('14|chicken', 2)]).said, []);

    expect(askNews(said, [ask('14|chicken', 1)]).line).toBe('14|chicken: ask 1');
  });
});

describe('the ask open on Next once it ends (sc-59426)', () => {
  it('stays open while it is listed, and nothing opens by itself', () => {
    expect(openAskNow('14|chicken', ['14|chicken', '14|fish'], true)).toBe('14|chicken');
    expect(openAskNow(null, ['14|fish'], true)).toBeNull();
  });

  it('closes back to the list while other asks are open', () => {
    expect(openAskNow('14|chicken', ['14|fish'], true)).toBeNull();
    expect(openAskNow('14|chicken', ['14|fish'], false)).toBeNull();
  });

  it('stays on a phone’s page to say no asks are open once there are none, and closes on a tablet', () => {
    expect(openAskNow('14|chicken', [], true)).toBe('14|chicken');
    expect(openAskNow('14|chicken', [], false)).toBeNull();
  });
});
