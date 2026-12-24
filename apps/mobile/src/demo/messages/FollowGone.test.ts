import { describe, expect, it } from 'vitest';

import { MESSAGES_STATES, checkOf, reduce, resultOf, startOf } from './MessagesModel.ts';
import { allFollowChip, followCountOf, parkingLeftOf, reachViewOf } from './Reach.ts';

describe('a follow-up counts only guests still on the list (sc-178356)', () => {
  it('ends the states with the fewer and the nobody-left follow-ups, then their Who it reached (sc-174692)', () => {
    expect(MESSAGES_STATES.slice(-13, -9)).toEqual([
      'followFewer',
      'followGone',
      'reachedFewer',
      'pageOnlyGoneReached',
    ]);
  });

  it('counts the guests left once two have gone', () => {
    const m = startOf('followFewer', false);

    expect(m.open).toEqual({ kind: 'many', key: 'parking' });
    expect(parkingLeftOf(m)).toBe(140);
    expect(followCountOf(m, 'parking')).toBe(140);
  });

  it('counts the receipt over the guests still on the list (sc-174692)', () => {
    const view = reachViewOf(startOf('followFewer', false), 'parking');

    expect(view.title).toBe('Reached 129 of 140');
    expect(reachViewOf(startOf('manyNeedsYou', false), 'parking').title).toBe('Reached 131 of 142');
  });

  it('says nobody is left in Who it reached once all have gone (sc-174692)', () => {
    expect(reachViewOf(startOf('followGone', false), 'parking').title).toBe(
      'No recipients remain on the guest list',
    );
  });

  it('counts nobody once every guest it went to has gone', () => {
    expect(followCountOf(startOf('followGone', true), 'parking')).toBe(0);
  });

  it('names all guests with no count once nobody is left (sc-191106)', () => {
    expect(allFollowChip(followCountOf(startOf('followGone', true), 'parking'))).toBe('All guests');
    expect(allFollowChip(followCountOf(startOf('manyNeedsYou', true), 'parking'))).toBe(
      'All guests\u00a0·\u00a0142',
    );
  });

  it('says the line under the composer while all are still on the list', () => {
    const m = startOf('manyNeedsYou', false);

    expect(followCountOf(m, 'parking')).toBe(142);
    expect(followCountOf(m, 'invite')).toBeUndefined();
  });

  it('checks and reaches the same guests the line under the composer counts', () => {
    const written = reduce(startOf('followFewer', false), { type: 'followUp', base: 'parking' });
    const draft = written.draft;

    expect(draft?.gone).toBe(2);
    expect(draft == null ? null : checkOf(draft).count).toBe(140);
    expect(draft == null ? null : resultOf(draft).count).toBe(140);
  });

  it('leaves a follow-up to everyone at 142 while nobody has gone', () => {
    const draft = reduce(startOf('manyNeedsYou', false), {
      type: 'followUp',
      base: 'parking',
    }).draft;

    expect(draft == null ? null : checkOf(draft).count).toBe(142);
  });
});
