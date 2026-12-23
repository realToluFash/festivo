import { describe, expect, it } from 'vitest';

import { copyOf } from './Duplicate.ts';
import { editOf } from './EventsModel.ts';
import { type SampleEvent, sampleEvent } from './EventsSample.ts';
import { HOST_CARD_STATES, cardIsStale, isHostCardState, withHostCard } from './HostCard.ts';
import { typedFor } from './NewEventModel.ts';

const wedding = sampleEvent('evt-wed-4') as SampleEvent;
const cardOn = (state: (typeof HOST_CARD_STATES)[number]) => {
  const { card } = withHostCard(wedding, state);
  if (card == null) throw new Error(state);

  return card;
};

describe('Guests can open the whole picture, in the app (sc-203585)', () => {
  it('opens Cover on every state but the one that shows the row', () => {
    expect(HOST_CARD_STATES.filter((state) => editOf(state) !== 'cover')).toEqual([
      'wholeStaleRow',
    ]);
    expect(isHostCardState('coverPhoto')).toBe(false);
  });

  it('is off, and not offered, for a 16:9 photo', () => {
    expect(cardOn('wholeWide')).toMatchObject({ whole: false, guests: false });
    expect(cardOn('wholeOff')).toMatchObject({ whole: true, guests: false });
  });

  it('warns while it is on and the start, the end or the venue differs', () => {
    const card = cardOn('wholeOn');

    expect(cardIsStale(card, wedding)).toBe(false);
    expect(cardIsStale(card, { ...wedding, startsAt: '2026-11-05T12:00:00Z' })).toBe(true);
    expect(cardIsStale(card, { ...wedding, endsAt: '2026-11-08T12:00:00Z' })).toBe(true);
    expect(cardIsStale(card, { ...wedding, venue: null })).toBe(true);
    expect(cardIsStale({ ...card, guests: false }, { ...wedding, venue: null })).toBe(false);
    expect(cardIsStale(cardOn('wholeStale'), wedding)).toBe(true);
  });

  it('a duplicate keeps the cover, off, with nothing to compare', () => {
    const card = cardOn('wholeOn');
    const copy = copyOf({ ...wedding, photo: true, card }, '2027-11-05T18:00:00Z');

    expect(copy.photo).toBe(true);
    expect(copy.card).toEqual({ ...card, guests: false, against: null });
  });

  it('a new event starts with it off', () => {
    expect(typedFor('newWhole')).toMatchObject({ photo: true, whole: true, guests: false });
  });
});
