import { init } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';

import { shownEvent } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { GUESTS_BOARDS } from './GuestsBoards.ts';
import { areaStart, countsAt, guestsAt, recorded, roleOf } from './GuestsModel.ts';
import { TODAY, WEDDING } from './GuestsSample.ts';
import {
  NDW,
  NEW_DATES_STATES,
  type NewDatesState,
  agreeTo,
  answeringOf,
  datesAsked,
  datesTally,
  onNewDates,
} from './NewDates.ts';

beforeAll(() => init({ lng: 'en', resources: { en: { translation: en } } }));

const wedding = sampleEvent(WEDDING);
if (wedding == null) throw new Error('The sample has the wedding.');

const names = (state: NewDatesState) =>
  datesTally(guestsAt(state)).waiting.map((one) => [one.name, one.newDates]);
const card = (state: NewDatesState) => {
  const guests = guestsAt(state);
  const counts = countsAt(state, WEDDING, guests, 0);

  return [
    NDW.coming(counts.coming, counts.invited),
    NDW.agreed(datesTally(guests).agreed, onNewDates(state, wedding)),
  ];
};

describe('who has confirmed the new dates (sc-219127)', () => {
  it('draws the story’s example: five people, two parties, one awaiting and one not yet asked', () => {
    expect(card('newDates')).toEqual([
      'Coming (people): 5 of 8 invited',
      '2 guest parties confirmed for the new dates',
    ]);
    expect(names('newDates')).toEqual([
      ['Alhaji Musa Bello', 'asked'],
      ['Kwame Mensah', undefined],
    ]);
  });

  it('takes a guest who confirms off the list, adds one party and leaves the headcount', () => {
    const before = guestsAt('newDatesAnswer');
    const after = agreeTo(before, answeringOf('newDatesAnswer') ?? '');

    expect(datesTally(after).agreed).toBe(datesTally(before).agreed + 1);
    expect(datesTally(after).waiting.map((one) => one.name)).toEqual(['Kwame Mensah']);
    expect(countsAt('newDatesAnswer', WEDDING, after, 0).coming).toBe(5);
  });

  it('counts a reply recorded as Coming for the current dates, and one that declines not at all', () => {
    const record = (answer: 'coming' | 'notcoming') =>
      datesTally(
        guestsAt('newDates').map((one) =>
          one.key === 'musa' ? recorded(one, answer, 'By phone', [true], TODAY) : one,
        ),
      );

    expect(record('coming').agreed).toBe(3);
    expect(record('notcoming').agreed).toBe(2);
    expect(record('notcoming').waiting).toHaveLength(1);
  });

  it('shows no party left when all have confirmed and when nobody is still coming', () => {
    expect(names('newDatesAll')).toEqual([]);
    expect(card('newDatesAll')[1]).toBe('4 guest parties confirmed for the new dates');
    expect(names('newDatesNobody')).toEqual([]);
    expect(card('newDatesNobody')).toEqual([
      'Coming (people): 0 of 8 invited',
      '0 guest parties confirmed for the new dates',
    ]);
  });

  it('lists those awaiting a reply first, each by name', () => {
    const replies = names('newDatesMany').map(([, reply]) => reply);

    expect(replies.length).toBeGreaterThan(2);
    expect(replies.lastIndexOf('asked')).toBeLessThan(replies.indexOf(undefined));
  });

  it('says the new date of an event of one day', () => {
    const oneDay = onNewDates('newDatesOneDay', wedding);

    expect(NDW.title(oneDay)).toBe('Yet to confirm the new date');
    expect(NDW.agreed(1, oneDay)).toBe('1 guest party confirmed for the new date');
    expect(shownEvent(oneDay, new Date('2026-11-03T09:41:00Z')).endsAt).toContain('2026-11-13');
  });

  it('leaves Guests as it is until the host asks, and the event where it was elsewhere', () => {
    expect(datesAsked('newDatesNotAsked')).toBe(false);
    expect(datesAsked('inUse')).toBe(false);
    expect(onNewDates('inUse', wedding)).toBe(wedding);
  });

  it('opens each state from the demo’s home, with its phase and its role', () => {
    for (const state of NEW_DATES_STATES)
      expect(GUESTS_BOARDS.map((board) => board.href)).toContain(`/demo/guests?state=${state}`);
    expect(areaStart('newDatesLoading').phase).toBe('loading');
    expect(areaStart('newDatesFailed').phase).toBe('failed');
    expect(roleOf('newDatesViewer')).toBe('viewer');
  });
});
