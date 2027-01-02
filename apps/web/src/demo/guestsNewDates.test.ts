import { describe, expect, it } from 'vitest';

import { countsOf, guestsStart } from './guests.ts';
import {
  NDW,
  NEW_DATES_STATES,
  type NewDatesState,
  agreeTo,
  datesTally,
  shortSpan,
} from './guestsNewDates.ts';

const at = (state: NewDatesState) => guestsStart(state, new URLSearchParams({ state }));
const waiting = (state: NewDatesState) =>
  datesTally(at(state).list).waiting.map((one) => one.newDates ?? 'notAsked');

describe('who has confirmed the new dates (sc-219127)', () => {
  it('draws the story’s example: five people, two parties, one awaiting and one not yet asked', () => {
    const { list } = at('newDates');

    expect(countsOf(list).coming).toBe(5);
    expect(datesTally(list).agreed).toBe(2);
    expect(waiting('newDates')).toEqual(['asked', 'notAsked']);
  });

  it('writes the current dates short, and one day alone', () => {
    expect(shortSpan({ first: '2026-11-05', last: '2026-11-08' })).toBe('Thu, Nov 5 to Sun, Nov 8');
    expect(shortSpan({ first: '2026-11-13', last: '2026-11-13' })).toBe('Fri, Nov 13');
  });

  it('takes a guest who confirms off the list, adds one party and leaves the headcount', () => {
    const { list, newDates } = at('newDatesAnswer');
    const after = agreeTo(list, newDates?.answering ?? '');

    expect(datesTally(after).agreed).toBe(3);
    expect(datesTally(after).waiting).toHaveLength(1);
    expect(countsOf(after).coming).toBe(5);
  });

  it('shows no party left when all have confirmed and when nobody is still coming', () => {
    expect(waiting('newDatesAll')).toEqual([]);
    expect(waiting('newDatesNobody')).toEqual([]);
    expect(datesTally(at('newDatesNobody').list).agreed).toBe(0);
    expect(countsOf(at('newDatesNobody').list).coming).toBe(0);
  });

  it('lists each status by name, whatever order the guests arrived in', () => {
    const { list } = at('newDatesMany');
    const names = (from: typeof list) => datesTally(from).waiting.map((one) => one.name);

    expect(names([...list].reverse())).toEqual(names(list));
  });

  it('lists those awaiting a reply before those not yet asked', () => {
    const replies = waiting('newDatesMany');

    expect(replies.length).toBeGreaterThan(2);
    expect(replies.lastIndexOf('asked')).toBeLessThan(replies.indexOf('notAsked'));
  });

  it('says one party and one day in the singular', () => {
    const now = { first: '2026-11-13', last: '2026-11-13' };

    expect(NDW.agreed(1, now)).toBe('1 guest party confirmed for the new date');
    expect(NDW.agreed(0, { ...now, last: '2026-11-15' })).toBe(
      '0 guest parties confirmed for the new dates',
    );
  });

  it('leaves Guests as it is until a guest has been asked', () => {
    expect(at('newDatesNotAsked').newDates).toBeNull();
  });

  it('opens every state, with its status and its role', () => {
    for (const { key } of NEW_DATES_STATES) expect(at(key).list.length, key).toBeGreaterThan(0);
    expect(at('newDatesLoading').status).toBe('loading');
    expect(at('newDatesFailed').status).toBe('failed');
    expect(at('newDatesViewer').role).toBe('viewer');
  });
});
