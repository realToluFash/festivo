import { afterEach, describe, expect, it } from 'vitest';

import { needsSummary } from '../../kit/eventNeeds.ts';
import { demoT } from '../today/needsYou.ts';
import { type Messages, badgeOf, reduce, startOf } from '../messages/MessagesModel.ts';

import { datesOf, shownEvent } from './EventsModel.ts';
import { CLOCKS, sampleEvent } from './EventsSample.ts';
import { seedFinalNumbers } from './FinalNumbers.ts';
import {
  canActOnMessages,
  countsOf,
  messagesLoadOf,
  messagesReadOf,
  seedNeedsMessages,
} from './NeedsMessages.ts';
import { type NeedsState, needRows, readerOf } from './NeedsYouModel.ts';

const NOW = new Date(CLOCKS.reader);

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
  const rows = needRows(datesOf(shown, NOW), reader, NOW, shown.timeZone, 'en-US', demoT);

  const messages = canActOnMessages(reader, m)
    ? messagesReadOf(m, true, messagesLoadOf(state))
    : null;

  return needsSummary(rows.length, 'loaded', messages, demoT);
}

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
