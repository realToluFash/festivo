import { describe, expect, it } from 'vitest';

import {
  MESSAGE_MOST,
  type Messages,
  SUBJECT_MOST,
  reduce,
  startOf,
} from '../messages/MessagesModel.ts';
import { tokenText } from '../messages/TokenText.ts';

import {
  ALLOWANCE,
  type ChipsIn,
  DRAFT_STATES,
  INCOMPLETE,
  NOT_REPLIED,
  OUT_OF_REACH,
  REMINDER,
  THANKS,
  TYPED,
  audienceLine,
  audienceOfTo,
  bodyOf,
  chipsIn,
  composerFields,
  costLine,
  draftChips,
  draftChipsShown,
  draftStartOf,
  fieldsOf,
  fillActions,
  latchUndo,
  leftOutOf,
  notRepliedCount,
  overviewChips,
  sameFields,
  typedIn,
  undoableOf,
} from './draftMessageModel.ts';

const BEFORE: ChipsIn = {
  manage: true,
  draftingOn: true,
  closed: false,
  today: '2026-11-02',
  firstDay: '2026-11-05',
  lastDay: '2026-11-07',
  notReplied: 61,
};

describe('the chips', () => {
  it('offers the reminder until the first day begins, while anyone has not replied', () => {
    expect(draftChips(BEFORE)).toEqual(['reminder']);
    expect(draftChips({ ...BEFORE, notReplied: 0 })).toEqual([]);
  });

  it('offers the thank-you from the last day on, and never both', () => {
    expect(draftChips({ ...BEFORE, today: '2026-11-07' })).toEqual(['thanks']);
    expect(draftChips({ ...BEFORE, today: '2026-11-09' })).toEqual(['thanks']);
    for (const today of ['2026-11-01', '2026-11-05', '2026-12-01'])
      expect(draftChips({ ...BEFORE, today }).length).toBeLessThanOrEqual(1);
  });

  it('offers only the reminder on an event with no date', () => {
    expect(draftChips({ ...BEFORE, firstDay: null, lastDay: null })).toEqual(['reminder']);
  });

  it('offers none without messages.manage, with drafting off, or with Messages closed', () => {
    expect(draftChips({ ...BEFORE, manage: false })).toEqual([]);
    expect(draftChips({ ...BEFORE, draftingOn: false })).toEqual([]);
    expect(draftChips({ ...BEFORE, closed: true })).toEqual([]);
  });

  it('puts sc-3992’s two chips first on Overview, the reminder third', () => {
    expect(overviewChips(BEFORE)).toEqual(['summarise', 'late', 'reminder']);
  });

  it('turns over at the event’s midnight, not the viewer’s', () => {
    const start = draftStartOf('chipsReminder');
    const eve = new Date('2026-11-04T23:30:00Z');
    const lastEve = new Date('2026-11-06T23:30:00Z');
    expect(draftChips(chipsIn(start, eve, 'Europe/London'))).toEqual(['reminder']);
    expect(draftChips(chipsIn(start, eve, 'Africa/Lagos'))).toEqual([]);
    expect(draftChips(chipsIn(start, lastEve, 'Europe/London'))).toEqual([]);
    expect(draftChips(chipsIn(start, lastEve, 'Africa/Lagos'))).toEqual(['thanks']);
  });

  it('offers the sample wedding no chip on its middle day', () => {
    const said = chipsIn(draftStartOf('chipsThanks'), new Date('2026-11-06T10:00:00Z'));
    expect(said).toMatchObject({ firstDay: '2026-11-05', lastDay: '2026-11-07' });
    expect(draftChips(said)).toEqual([]);
  });

  it('offers the sample wedding the reminder before its day and the thank-you after', () => {
    expect(draftChips(chipsIn(draftStartOf('chipsReminder')))).toEqual(['reminder']);
    expect(draftChips(chipsIn(draftStartOf('chipsThanks')))).toEqual(['thanks']);
  });

  it('says the included drafts while any are left, then the price', () => {
    expect(costLine(ALLOWANCE.included, 'en-GB')).toBe('12 of 100 included drafts left this month');
    expect(costLine(ALLOWANCE.credits, 'en-GB')).toBe(
      'A draft costs 13 credits · 240 credits left',
    );
  });
});

describe('the card', () => {
  it('names the audience as To does, with the sample’s count, not the model’s', () => {
    expect(audienceLine(NOT_REPLIED)).toBe(`Hasn’t replied · ${notRepliedCount()}`);
  });

  it('marks Insert’s four tokens as the composer does, never as typed braces', () => {
    expect(bodyOf('{greeting}, see you at {event} on {date}. {hosts}')).toBe(
      `${tokenText('Greeting')}, see you at ${tokenText('Event')} on ${tokenText('Date')}. ${tokenText('Hosts')}`,
    );
    expect(fieldsOf(REMINDER)?.body).not.toContain('{');
  });

  it('can use the reminder and the thank-you', () => {
    expect(leftOutOf(REMINDER)).toBeNull();
    expect(leftOutOf(THANKS)).toBeNull();
  });
});

describe('left out whole', () => {
  it('as incomplete, for a placeholder Insert does not offer', () => {
    expect(leftOutOf(INCOMPLETE)).toBe('incomplete');
    expect(fieldsOf(INCOMPLETE)).toBeNull();
  });

  it('as incomplete, for braces in the Subject or a guest reference', () => {
    expect(leftOutOf({ ...REMINDER, subject: 'For {first name}' })).toBe('incomplete');
    expect(leftOutOf({ ...REMINDER, message: 'Ask g7 if they can come.' })).toBe('incomplete');
  });

  it('as incomplete, over the composer’s limits', () => {
    expect(leftOutOf({ ...REMINDER, subject: 'a'.repeat(SUBJECT_MOST + 1) })).toBe('incomplete');
    expect(leftOutOf({ ...REMINDER, message: 'a'.repeat(MESSAGE_MOST + 1) })).toBe('incomplete');
    expect(leftOutOf({ ...REMINDER, subject: 'a'.repeat(SUBJECT_MOST) })).toBeNull();
  });

  it('as incomplete, for chosen guests or an audience To does not offer', () => {
    expect(
      leftOutOf({
        ...REMINDER,
        audience: { kind: 'who', conditions: [], pick: 'chosen', chosen: ['g1'] },
      }),
    ).toBe('incomplete');
    expect(leftOutOf({ ...REMINDER, audience: { kind: 'other', condition: 'vip' } })).toBe(
      'incomplete',
    );
  });

  it('as out of reach, for a group that is not this event’s', () => {
    expect(leftOutOf(OUT_OF_REACH)).toBe('out_of_reach');
    expect(fieldsOf(OUT_OF_REACH)).toBeNull();
  });
});

describe('beside New message', () => {
  it('counts To, a Subject or a Message as the person’s words', () => {
    expect(typedIn(null)).toBe(false);
    expect(typedIn({ audience: { kind: 'all' }, subject: '', body: ' ' })).toBe(false);
    expect(typedIn({ audience: NOT_REPLIED, subject: '', body: '' })).toBe(true);
    expect(typedIn({ audience: { kind: 'all' }, subject: 'Hi', body: '' })).toBe(true);
    expect(typedIn(TYPED)).toBe(true);
  });

  it('reads New message’s To as an audience', () => {
    expect(audienceOfTo('all')).toEqual({ kind: 'all' });
    expect(audienceOfTo('notReplied')).toEqual(NOT_REPLIED);
    expect(audienceOfTo('all', NOT_REPLIED)).toBe(NOT_REPLIED);
  });

  const typedAt = (step: 'preview' | 'check'): Messages => {
    let m = reduce(startOf(null, false), { type: 'newMessage' });
    for (const action of fillActions(TYPED)) m = reduce(m, action);
    m = reduce(m, { type: 'preview' });
    return step === 'check' ? reduce(m, { type: 'send' }) : m;
  };

  it('reads the person’s words at every step of writing, so a draft never replaces them unasked', () => {
    let m = reduce(startOf(null, false), { type: 'newMessage' });
    for (const action of fillActions(TYPED)) m = reduce(m, action);
    expect(m.draft?.step).toBe('write');
    expect(composerFields(m)).toEqual(TYPED);
    for (const step of ['preview', 'check'] as const) {
      const at = typedAt(step);
      expect(at.draft?.step).toBe(step);
      expect(composerFields(at)).toEqual(TYPED);
      expect(typedIn(composerFields(at))).toBe(true);
    }
  });

  it('leaves a message on its way to go, and starts a new one for the draft', () => {
    const counting = startOf('countdown', false);
    const going = counting.draft;
    expect(composerFields(counting)).toBeNull();
    const used = fieldsOf(REMINDER);
    if (used == null || going == null) throw new Error('The reminder is usable.');

    let m = counting;
    for (const action of fillActions(used)) m = reduce(m, action);
    expect(m.thread?.id).not.toBe(counting.thread?.id);
    expect(composerFields(m)).toEqual(used);
    expect(m.kept.find((kept) => kept.id === counting.thread?.id)?.draft).toEqual(going);
  });

  it('fills the message being written, at whatever step it is', () => {
    const used = fieldsOf(REMINDER);
    if (used == null) throw new Error('The reminder is usable.');
    for (const step of ['preview', 'check'] as const) {
      let m = typedAt(step);
      for (const action of fillActions(used)) m = reduce(m, action);
      expect(m.thread?.id).toBe(typedAt(step).thread?.id);
      expect(composerFields(m)).toEqual(used);
    }
  });

  it('holds Undo only while the three are what the draft put there', () => {
    const used = fieldsOf(REMINDER);
    if (used == null) throw new Error('The reminder is usable.');
    expect(sameFields(used, { ...used })).toBe(true);
    expect(sameFields(used, { ...used, subject: 'Changed' })).toBe(false);
  });
});

describe('Undo', () => {
  const used = fieldsOf(REMINDER);
  if (used == null) throw new Error('The reminder is usable.');
  const edited = { ...used, subject: 'Changed' };
  const step = (card: Parameters<typeof latchUndo>[0], armed: boolean, holding: typeof used) =>
    latchUndo(card, armed, undoableOf({ card, used, holding, shown: true }));

  it('waits for New message to hold the draft, then arms', () => {
    expect(step('replaced', false, TYPED)).toEqual({ card: 'replaced', armed: false });
    expect(step('replaced', false, used)).toEqual({ card: 'replaced', armed: true });
  });

  it('lapses at the next change and stays lapsed when the edit is typed back', () => {
    const changed = step('replaced', true, edited);
    expect(changed).toEqual({ card: 'opened', armed: false });
    expect(step(changed.card, changed.armed, used)).toEqual({ card: 'opened', armed: false });
  });

  it('is not offered while New message is off screen', () => {
    expect(undoableOf({ card: 'replaced', used, holding: used, shown: false })).toBe(false);
  });
});

describe('the chips’ place', () => {
  it('shows them only in the empty conversation', () => {
    expect(draftChipsShown({ asked: false, chips: 1, talked: false })).toBe(true);
    expect(draftChipsShown({ asked: true, chips: 1, talked: false })).toBe(false);
    expect(draftChipsShown({ asked: false, chips: 1, talked: true })).toBe(false);
    expect(draftChipsShown({ asked: false, chips: 0, talked: false })).toBe(false);
  });
});

describe('the states', () => {
  it('opens each one', () => {
    for (const state of DRAFT_STATES) expect(draftStartOf(state)).toBeDefined();
    expect(draftStartOf('beside').composer).toBe(TYPED);
    expect(draftStartOf('undo').before).toBe(TYPED);
    expect(draftStartOf('overview').area).toBe('overview');
    expect(draftStartOf('explainsOnly').manage).toBe(false);
  });
});
