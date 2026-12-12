import { describe, expect, it } from 'vitest';

import { ALLOWANCE } from './assistantDraft.ts';
import {
  type ChipsIn,
  INCOMPLETE,
  OUT_OF_REACH,
  REMINDER,
  TYPED,
  changedSince,
  chipsIn,
  composerDraft,
  draftChips,
  draftCostLine,
  leftOutOf,
  overviewChips,
  putBack,
  replaced,
  segmentsOf,
  typedIn,
} from './draftMessage.ts';
import { draftOf } from './messages.ts';
import { BOOK } from './messagesTo.ts';

const BEFORE: ChipsIn = {
  manage: true,
  draftingOn: true,
  closed: false,
  today: '2026-11-02',
  firstDay: '2026-11-05',
  lastDay: '2026-11-06',
  notReplied: 25,
};

describe('the drafting chips (sc-3994)', () => {
  it('offers the reminder until the first day begins, while anyone has not replied', () => {
    expect(draftChips(BEFORE)).toEqual(['reminder']);
    expect(draftChips({ ...BEFORE, today: '2026-11-04' })).toEqual(['reminder']);
    expect(draftChips({ ...BEFORE, today: '2026-11-05' })).toEqual([]);
    expect(draftChips({ ...BEFORE, notReplied: 0 })).toEqual([]);
  });

  it('offers the thank-you from the last day on, and never both', () => {
    expect(draftChips({ ...BEFORE, today: '2026-11-06' })).toEqual(['thanks']);
    expect(draftChips({ ...BEFORE, today: '2026-12-01' })).toEqual(['thanks']);
  });

  it('offers only the reminder on an event with no date', () => {
    expect(draftChips({ ...BEFORE, firstDay: null, lastDay: null })).toEqual(['reminder']);
    expect(draftChips({ ...BEFORE, firstDay: null, lastDay: null, notReplied: 0 })).toEqual([]);
  });

  it('offers none without messages.manage, with drafting off, or with Messages closed', () => {
    expect(draftChips({ ...BEFORE, manage: false })).toEqual([]);
    expect(draftChips({ ...BEFORE, draftingOn: false })).toEqual([]);
    expect(draftChips({ ...BEFORE, closed: true })).toEqual([]);
  });

  it('puts sc-3992’s two first on Overview, this story’s chip third', () => {
    expect(overviewChips(BEFORE)).toEqual(['summarise', 'late', 'reminder']);
    expect(overviewChips({ ...BEFORE, manage: false })).toEqual(['summarise', 'late']);
  });

  it('turns the chips over at the event’s midnight, not the viewer’s', () => {
    const start = { manage: true, draftingOn: true, chip: 'reminder' as const };
    const eve = new Date('2026-11-04T23:30:00Z');
    const lastEve = new Date('2026-11-06T23:30:00Z');

    expect(draftChips(chipsIn(start, eve, 'Europe/London'))).toEqual(['reminder']);
    expect(draftChips(chipsIn(start, eve, 'Africa/Lagos'))).toEqual([]);
    expect(draftChips(chipsIn(start, lastEve, 'Europe/London'))).toEqual([]);
    expect(draftChips(chipsIn(start, lastEve, 'Africa/Lagos'))).toEqual(['thanks']);
  });

  it('offers the sample wedding no chip on its middle day', () => {
    const start = { manage: true, draftingOn: true, chip: 'thanks' as const };
    const said = chipsIn(start, new Date('2026-11-06T10:00:00Z'));

    expect(said).toMatchObject({ firstDay: '2026-11-05', lastDay: '2026-11-07' });
    expect(draftChips(said)).toEqual([]);
  });

  it('offers the sample wedding the reminder before its day and the thank-you after', () => {
    const start = { manage: true, draftingOn: true };

    expect(draftChips(chipsIn({ ...start, chip: 'reminder' }))).toEqual(['reminder']);
    expect(draftChips(chipsIn({ ...start, chip: 'thanks' }))).toEqual(['thanks']);
  });

  it('words the cost line as sc-3989 does', () => {
    expect(draftCostLine(ALLOWANCE.included, 'en-GB')).toBe(
      '12 of 100 included drafts left this month',
    );
    expect(draftCostLine(ALLOWANCE.credits, 'en-GB')).toBe(
      'A draft costs 13 credits · 240 credits left',
    );
  });
});

describe('a draft the composer can take (sc-3994)', () => {
  it('reads Insert’s four tokens as chips and refuses any other placeholder', () => {
    expect(segmentsOf('{greeting}, see you on {date}')).toEqual([
      { kind: 'token', token: 'greeting' },
      { kind: 'text', text: ', see you on ' },
      { kind: 'token', token: 'date' },
    ]);
    expect(segmentsOf('Hi {first name}')).toBeNull();
  });

  it('is usable as drafted', () => {
    expect(leftOutOf(REMINDER, BOOK)).toBeNull();
  });

  it('is left out as incomplete for another placeholder, a guest reference or an audience the composer does not offer', () => {
    expect(leftOutOf(INCOMPLETE, BOOK)).toBe('incomplete');
    expect(leftOutOf({ ...REMINDER, message: 'Hi g7, can you come?' }, BOOK)).toBe('incomplete');
    expect(leftOutOf({ ...REMINDER, subject: 'For {event}' }, BOOK)).toBe('incomplete');
    expect(
      leftOutOf({ ...REMINDER, audience: { kind: 'other', condition: 'hasDiet' } }, BOOK),
    ).toBe('incomplete');
    expect(
      leftOutOf(
        { ...REMINDER, audience: { kind: 'who', conditions: [], pick: 'chosen', chosen: ['a'] } },
        BOOK,
      ),
    ).toBe('incomplete');
  });

  it('is left out as incomplete over the composer’s limits, counted as the composer counts', () => {
    expect(leftOutOf({ ...REMINDER, subject: 'a'.repeat(150) }, BOOK)).toBeNull();
    expect(leftOutOf({ ...REMINDER, subject: 'a'.repeat(151) }, BOOK)).toBe('incomplete');
    expect(leftOutOf({ ...REMINDER, message: 'a'.repeat(10_001) }, BOOK)).toBe('incomplete');
  });

  it('is left out as out of reach for a group that is not this event’s', () => {
    expect(leftOutOf(OUT_OF_REACH, BOOK)).toBe('out_of_reach');
  });

  it('fills New message with its To, Subject and Message, tokens as chips', () => {
    const filled = composerDraft(REMINDER);

    expect(filled?.to).toEqual(REMINDER.audience);
    expect(filled?.subject).toBe(REMINDER.subject);
    expect(filled?.body[0]).toEqual({ kind: 'token', token: 'greeting' });
    expect(filled?.body.some((part) => part.kind === 'text' && part.text.includes('{'))).toBe(
      false,
    );
  });
});

describe('a draft beside typed words (sc-3994)', () => {
  const used = composerDraft(REMINDER);

  it('counts To, Subject or Message as typed, but not an untouched New message', () => {
    expect(typedIn(draftOf({ kind: 'all' }, 'write', false))).toBe(false);
    expect(typedIn(TYPED)).toBe(true);
    expect(typedIn(null)).toBe(false);
  });

  it('replaces all three together, and Undo puts all three back', () => {
    if (used == null) throw new Error('usable');
    const now = replaced(TYPED, used);

    expect([now.to, now.subject, now.body]).toEqual([used.to, used.subject, used.body]);
    const back = putBack(now, TYPED);
    expect([back.to, back.subject, back.body]).toEqual([TYPED.to, TYPED.subject, TYPED.body]);
  });

  it('holds Undo only until the message is next changed', () => {
    if (used == null) throw new Error('usable');
    const now = replaced(TYPED, used);

    expect(changedSince(now, now)).toBe(false);
    expect(changedSince({ ...now, subject: `${now.subject}!` }, now)).toBe(true);
  });
});
