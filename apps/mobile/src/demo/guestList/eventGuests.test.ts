import { expect, it } from 'vitest';

import { CHANGES } from '../guests/ChangedSince.ts';
import { W } from '../messages/MessagesWords.ts';
import { begun, eventOf, guestsIn } from '../overviewStages/overviewStagesVisit.ts';
import { stateOf } from './guestListRules.ts';

it('has the five guests the bell’s Guest replies row counts behind Changed since you looked, and nobody else (sc-190507)', () => {
  const guests = guestsIn(begun('planning'), eventOf('planning')) ?? [];
  const changed = guests.filter((guest) => guest.changed);

  expect(Object.fromEntries(changed.map((guest) => [guest.name, stateOf(guest)]))).toEqual({
    'Alhaji Musa Bello': 'coming',
    'Amaka Eze': 'coming',
    'Camille Dubois': 'notComing',
    'Inês Duarte': 'coming',
    'Lucía Ortega': 'maybe',
  });
  expect(changed).toHaveLength(CHANGES.length);
  expect(W.bellReplies).toBe('3 coming, 1 not coming, 1 changed their reply');
});
