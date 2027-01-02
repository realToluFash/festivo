import { beforeEach, describe, expect, it } from 'vitest';

import { ANOTHER, keepAnother, keepCopy } from './anotherEvent.ts';
import { begun, eventOf, guestsIn, keepVisit, visitNow } from './overviewStagesVisit.ts';

const WEDDING = eventOf('planning');
const weddingNow = () => visitNow().events[WEDDING];

describe('an event opened over another (sc-190507)', () => {
  beforeEach(() => keepVisit(begun('planning')));

  it('joins the visit, and leaves the event it is opened over as it was', () => {
    const before = weddingNow();
    keepAnother();

    expect(visitNow().events[ANOTHER.id]?.told.event.name).toBe(ANOTHER.name);
    expect(weddingNow()).toBe(before);
  });

  it('is a copy of its own each time, with nobody on its list, beside its original', () => {
    const before = weddingNow();
    const event = before?.told.event;
    if (event == null) throw new Error('the wedding is not open');
    const [first, second] = [keepCopy(event), keepCopy(event)];

    expect(new Set([WEDDING, first, second]).size).toBe(3);
    expect(visitNow().events[first]?.told.guests.list).toBe(0);
    expect(guestsIn(visitNow(), first)).toEqual([]);
    expect(weddingNow()).toBe(before);
  });
});
