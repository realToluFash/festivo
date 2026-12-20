import { init } from 'i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { type Messages, badgeOf, reduce, startOf } from '../messages/MessagesModel.ts';

import { datesOf, shownEvent } from './EventsModel.ts';
import { CLOCKS, sampleEvent } from './EventsSample.ts';
import { seedFinalNumbers } from './FinalNumbers.ts';
import {
  type MessageCounts,
  canActOnMessages,
  countsOf,
  entryOf,
  messagesLoadOf,
  needsSummary,
  seedNeedsMessages,
} from './NeedsMessages.ts';
import { type NeedsState, headingLabel, needRows, readerOf } from './NeedsYouModel.ts';

const NOW = new Date(CLOCKS.reader);

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

afterEach(() => seedFinalNumbers(null));

function messagesOn(state: NeedsState | null): Messages {
  return seedNeedsMessages(startOf(null, false), state);
}

/** The card as the page builds it, for a state of the wedding. */
function cardOn(state: NeedsState | null) {
  seedFinalNumbers(state);
  const found = sampleEvent('evt-wed-4');
  if (found == null) throw new Error('no wedding');
  const shown = shownEvent(found, NOW);
  const reader = readerOf(state);
  const m = messagesOn(state);
  const rows = needRows(datesOf(shown, NOW), reader, NOW, shown.timeZone, 'en-US');

  return needsSummary({
    rows: rows.length,
    dates: 'loaded',
    messages: messagesLoadOf(state),
    counts: countsOf(m, true),
    acts: canActOnMessages(reader, m),
  });
}

const BOTH: MessageCounts = { waiting: 10, notMatched: 2 };

describe('the count (sc-196652)', () => {
  it('adds ten waiting and two not matched to no dates as 12, worded as Messages words them', () => {
    const card = needsSummary({
      rows: 0,
      dates: 'loaded',
      messages: 'loaded',
      counts: BOTH,
      acts: true,
    });

    expect(card.total).toBe(12);
    expect(card.entry).toEqual({
      count: 12,
      words: '10 waiting · 2 not matched',
      name: 'Messages, 10 waiting, 2 not matched',
    });
    expect(headingLabel(card.total ?? 0)).toBe('Needs you, 12 things');
  });

  it('adds one date to the twelve as 13', () => {
    expect(
      needsSummary({ rows: 1, dates: 'loaded', messages: 'loaded', counts: BOTH, acts: true })
        .total,
    ).toBe(13);
  });

  it('shows only the category present, and no entry at zero', () => {
    expect(entryOf({ waiting: 3, notMatched: 0 })?.words).toBe('3 waiting');
    expect(entryOf({ waiting: 0, notMatched: 1 })?.name).toBe('Messages, 1 not matched');
    expect(entryOf({ waiting: 0, notMatched: 0 })).toBeNull();
  });

  it('gives the all-clear only when the dates and the messages are known and empty', () => {
    const empty = { waiting: 0, notMatched: 0 };

    expect(
      needsSummary({ rows: 0, dates: 'loaded', messages: 'loaded', counts: empty, acts: true }),
    ).toMatchObject({ total: 0, allClear: true, entry: null });
    expect(
      needsSummary({ rows: 0, dates: 'loading', messages: 'loaded', counts: empty, acts: true }),
    ).toMatchObject({ total: null, allClear: false });
    expect(
      needsSummary({ rows: 0, dates: 'loaded', messages: 'loading', counts: null, acts: true }),
    ).toMatchObject({ total: null, allClear: false, messagesLine: 'loading' });
  });

  it('holds the total back while the messages load or fail, and keeps the dates', () => {
    expect(
      needsSummary({ rows: 2, dates: 'loaded', messages: 'loading', counts: BOTH, acts: true }),
    ).toEqual({ entry: null, total: null, allClear: false, messagesLine: 'loading' });
    expect(
      needsSummary({ rows: 2, dates: 'loaded', messages: 'failed', counts: BOTH, acts: true }),
    ).toEqual({ entry: null, total: null, allClear: false, messagesLine: 'failed' });
  });

  it('keeps the last counts and the total when a refresh fails', () => {
    expect(
      needsSummary({
        rows: 1,
        dates: 'loaded',
        messages: 'refreshFailed',
        counts: BOTH,
        acts: true,
      }),
    ).toMatchObject({ total: 13, messagesLine: 'refreshFailed', entry: { count: 12 } });
  });

  it('keeps the entry while the dates are unknown, with no total', () => {
    expect(
      needsSummary({ rows: 0, dates: 'failed', messages: 'loaded', counts: BOTH, acts: true }),
    ).toMatchObject({ total: null, allClear: false, entry: { count: 12 } });
  });

  it('counts no conversation for a reader who can neither reply nor match', () => {
    expect(
      needsSummary({ rows: 1, dates: 'loaded', messages: 'loading', counts: BOTH, acts: false }),
    ).toEqual({ entry: null, total: 1, allClear: false, messagesLine: null });
  });
});

describe('the reader', () => {
  it('acts on conversations only with messages.manage, as the API asks for both', () => {
    const m = startOf(null, false);

    expect(canActOnMessages(['messages.manage'], m)).toBe(true);
    expect(canActOnMessages(['messages.read'], m)).toBe(false);
    expect(canActOnMessages(['messages.manage'], startOf('noManage', false))).toBe(false);
  });
});

describe('the counts follow the Messages list', () => {
  it('reads the list’s own Needs you, and none on another event', () => {
    const m = startOf(null, false);

    expect(countsOf(m, true)).toEqual({ waiting: 3, notMatched: 1 });
    expect(countsOf(m, false)).toEqual({ waiting: 0, notMatched: 0 });
  });

  it('loses one waiting when the host replies to a waiting guest', () => {
    const m = reduce(startOf(null, false), { type: 'answer', key: 'ines', text: 'See you there' });

    expect(countsOf(m, true)).toEqual({ waiting: 2, notMatched: 1 });
  });

  it('loses one waiting when a conversation goes to Done', () => {
    const m = reduce(startOf(null, false), { type: 'markDone', key: 'ines' });

    expect(countsOf(m, true)).toEqual({ waiting: 2, notMatched: 1 });
  });

  it('moves a matched sender that still needs a reply from not matched to waiting, the total the same', () => {
    const m = reduce(startOf(null, false), { type: 'match', name: 'Kwame Mensah' });

    expect(badgeOf(m)).toEqual({ waiting: 4, notMatched: 0, total: 4 });
  });
});

describe('each demo state', () => {
  it.each<[NeedsState | null, number | null, string | null]>([
    [null, 4, '3 waiting · 1 not matched'],
    ['needsYouMessages', 8, '3 waiting · 1 not matched'],
    ['needsYouMessagesOnly', 4, '3 waiting · 1 not matched'],
    ['needsYouWaitingOnly', 3, '3 waiting'],
    ['needsYouNotMatchedOnly', 1, '1 not matched'],
    ['needsYouNothing', 0, null],
    ['needsYouOne', 1, null],
    ['needsYouMessagesLoading', null, null],
    ['needsYouMessagesFailed', null, null],
    ['needsYouRefreshFailed', 5, '3 waiting · 1 not matched'],
    ['needsYouNoMessages', 1, null],
    ['needsYouReadOnly', 0, null],
  ])('?state=%s counts %s, its entry %s', (state, total, words) => {
    const card = cardOn(state);

    expect(card.total).toBe(total);
    expect(card.entry?.words ?? null).toBe(words);
  });
});
