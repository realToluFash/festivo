import { describe, expect, it } from 'vitest';

import {
  type ChipsIn,
  type Composed,
  type MessageCard,
  draftChips,
  firstAndLastDay,
  outcomeOf,
  typedIn,
  undoStep,
  whoOf,
} from './messageDraft.ts';

const SAID: ChipsIn = {
  manage: true,
  draftingOn: true,
  closed: false,
  today: '2026-11-02',
  firstDay: '2026-11-05',
  lastDay: '2026-11-07',
  notReplied: 61,
};

describe('draftChips', () => {
  it('offers the reminder before the first day while anyone has not replied', () => {
    expect(draftChips(SAID)).toEqual(['reminder']);
    expect(draftChips({ ...SAID, notReplied: 0 })).toEqual([]);
  });

  it('offers nothing on a middle day, and the thank-you from the last day on', () => {
    expect(draftChips({ ...SAID, today: '2026-11-06' })).toEqual([]);
    expect(draftChips({ ...SAID, today: '2026-11-07' })).toEqual(['thanks']);
    expect(draftChips({ ...SAID, today: '2026-12-01' })).toEqual(['thanks']);
  });

  it('offers nothing without messages.manage, with drafting off, or once Messages is closed', () => {
    expect(draftChips({ ...SAID, manage: false })).toEqual([]);
    expect(draftChips({ ...SAID, draftingOn: false })).toEqual([]);
    expect(draftChips({ ...SAID, closed: true })).toEqual([]);
  });
});

describe('firstAndLastDay', () => {
  it('reads the days where the event happens, an end at midnight keeping the day before', () => {
    expect(
      firstAndLastDay({
        startsAt: '2026-11-05T15:00:00Z',
        endsAt: '2026-11-07T23:00:00Z',
        timeZone: 'Africa/Lagos',
      }),
    ).toEqual({ firstDay: '2026-11-05', lastDay: '2026-11-07' });
  });
});

describe('whoOf', () => {
  it('reads no conditions as All guests, a quick pick by itself as that pick, else Guests who…', () => {
    expect(whoOf([])).toEqual({ kind: 'all' });
    expect(whoOf([{ type: 'notReplied' }])).toEqual({
      kind: 'conditions',
      conditions: [{ type: 'notReplied' }],
      pick: 'notReplied',
    });
    expect(
      whoOf([
        { type: 'coming' },
        { type: 'inGroup', groupId: 'g1', group: { name: 'Family', deleted: false } },
      ]),
    ).toEqual({
      kind: 'conditions',
      conditions: [{ type: 'coming' }, { type: 'inGroup', groupId: 'g1' }],
      pick: 'who',
    });
  });
});

const USED: Composed = { who: { kind: 'all' }, subject: 'Thank you', message: 'Hello' };

function card(over: Partial<MessageCard> = {}): MessageCard {
  return {
    interactionId: 'i1',
    callId: 'c1',
    proposal: { kind: 'leftOut', reason: '' },
    at: 'replaced',
    armed: false,
    used: USED,
    recorded: null,
    ...over,
  };
}

describe('undoStep', () => {
  it('arms Undo once New message holds the draft, and ends it for good on the next change', () => {
    const replaced = card();
    const before = undoStep(replaced, { ...USED, subject: 'Mine' });
    expect(before).toBe(replaced);

    const armed = undoStep(before, USED);
    expect(armed.armed).toBe(true);
    expect(undoStep(armed, USED)).toBe(armed);

    const lapsed = undoStep(armed, { ...USED, message: 'Hello!' });
    expect(lapsed.at).toBe('opened');
    expect(undoStep(lapsed, USED)).toBe(lapsed);
  });

  it('ends Undo once New message is left', () => {
    expect(undoStep(card({ armed: true }), null).at).toBe('opened');
  });
});

describe('typedIn and outcomeOf', () => {
  it('reads anything put in New message as typed', () => {
    expect(typedIn(null)).toBe(false);
    expect(typedIn({ who: { kind: 'all' }, subject: ' ', message: '' })).toBe(false);
    expect(typedIn({ ...USED, subject: '', message: '' })).toBe(false);
    expect(typedIn({ ...USED, subject: '', message: 'greeting' })).toBe(true);
    expect(typedIn({ who: { kind: 'chosen', ids: [] }, subject: '', message: '' })).toBe(true);
  });

  it('records a used draft as accepted, and one discarded or kept away from as discarded', () => {
    expect(outcomeOf('card')).toBeNull();
    expect(outcomeOf('opened')).toBe('accepted');
    expect(outcomeOf('replaced')).toBe('accepted');
    expect(outcomeOf('discarded')).toBe('discarded');
    expect(outcomeOf('kept')).toBe('discarded');
  });
});
