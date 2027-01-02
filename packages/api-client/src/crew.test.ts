import { describe, expect, it } from 'vitest';

import { asCrewLink, asCrewPage } from './crew.ts';

describe('the crew link (sc-212706)', () => {
  const item = {
    id: 'i1',
    title: 'Welcome',
    place: 'Garden',
    role: null,
    lengthMinutes: 30,
    startsAt: '2027-03-06T14:00:00+01:00',
    state: 'now',
  };
  const page = {
    kind: 'order',
    eventId: 'e1',
    locale: 'en',
    at: '2027-03-06T14:10:00+01:00',
    opensAt: '2027-03-06',
    days: [{ day: '2027-03-06', items: [item] }],
  };

  it('reads the link', () => {
    expect(asCrewLink({ token: 'tok', replacedAt: null })).toEqual({
      token: 'tok',
      replacedAt: null,
    });
    expect(asCrewLink({ replacedAt: null })).toBeNull();
  });

  it('reads an order, an empty one, and a link that is gone', () => {
    expect(asCrewPage(page)).toEqual(page);
    expect(asCrewPage({ ...page, opensAt: null, days: [] })).toEqual({
      ...page,
      opensAt: null,
      days: [],
    });
    expect(asCrewPage({ kind: 'gone' })).toEqual({ kind: 'gone' });
  });

  it('refuses a shape it does not know', () => {
    const days = [{ day: '2027-03-06', items: [{ ...item, state: 'late' }] }];

    expect(asCrewPage({ ...page, days })).toBeNull();
    expect(asCrewPage({ ...page, days: null })).toBeNull();
    expect(asCrewPage({ kind: 'cues' })).toBeNull();
  });
});
