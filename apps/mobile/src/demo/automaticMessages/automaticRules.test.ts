import { describe, expect, it } from 'vitest';

import {
  type Guest,
  type Setup,
  aheadOf,
  cancelledBy,
  controlOf,
  needsReplyBy,
  offQuestion,
  railOf,
  savedAsksOf,
  stateOf,
  waitingOf,
} from './automaticRules.ts';
import { BASE, FOLLOW_UP_DAY, GUESTS, withChanges } from './automaticSample.ts';
import { STARTS, type StateKey } from './automaticStates.ts';

const setup = (state: StateKey): Setup => STARTS[state]().setup;
const days = (of: Setup, message: 'reminders' | 'before' = 'reminders') =>
  aheadOf(of, message).map(({ day, sends, timings }) => [day, sends.length, ...timings]);

describe('what waits', () => {
  it('is 26, 9 and 26 reminders, 61 in all (board 02)', () => {
    expect(days(setup('timeline'))).toEqual([
      ['2026-10-28', 26, 'replies7'],
      ['2026-11-01', 9, 'follow3'],
      ['2026-11-03', 26, 'replies1'],
    ]);
    expect(waitingOf(setup('timeline'), 'reminders')).toBe(61);
    expect(days(setup('timeline'), 'before')).toEqual([['2026-11-04', 63, 'dayBefore']]);
  });

  it('counts for Before you come only the guests it can reach', () => {
    const coming = GUESTS.filter(({ standing }) => standing === 'coming');
    const byBoth = coming.find(({ email, mobile }) => email != null && mobile);
    if (byBoth == null) throw new Error('nobody coming has both an email and a mobile');
    const changed = (change: Partial<Guest>, beforeTexts = true): Setup => ({
      ...BASE,
      guests: withChanges(GUESTS, { [byBoth.id]: change }),
      switches: { ...BASE.switches, beforeTexts },
    });

    expect([coming.length, waitingOf(BASE, 'before')]).toEqual([64, 63]);
    expect(waitingOf(changed({}, false), 'before')).toBe(
      waitingOf(changed({ email: null }, false), 'before') + 1,
    );
    expect(waitingOf(changed({ email: null }), 'before')).toBe(63);
    expect(waitingOf(changed({ email: null, mobile: false }), 'before')).toBe(62);
  });

  it('is 12, 26, 21 and 26, 85 in all, with a course that closes on 2 November (board 20)', () => {
    expect(days(setup('meals'))).toEqual([
      ['2026-10-26', 12, 'meals7'],
      ['2026-10-28', 26, 'replies7'],
      ['2026-11-01', 21, 'follow3', 'meals1'],
      ['2026-11-03', 26, 'replies1'],
    ]);
    expect(waitingOf(setup('meals'), 'reminders')).toBe(85);
  });

  it('is 35, 9 and 35, 79 in all, with a course that closes with replies (board 44)', () => {
    expect(days(setup('meals-with-replies'))).toEqual([
      ['2026-10-28', 35, 'replies7', 'meals7'],
      ['2026-11-01', 9, 'follow3'],
      ['2026-11-03', 35, 'replies1', 'meals1'],
    ]);
    expect(waitingOf(setup('meals-with-replies'), 'reminders')).toBe(79);
  });

  it('is 24 on two meal dates with no reply-by date (board 23)', () => {
    expect(days(setup('no-date-meals'))).toEqual([
      ['2026-10-26', 12, 'meals7'],
      ['2026-11-01', 12, 'meals1'],
    ]);
    expect(waitingOf(setup('no-date-meals'), 'reminders')).toBe(24);
  });

  it('is 9, 14 days before the event, with no reply-by date and no course (board 14)', () => {
    expect(days(setup('no-date-far-off'))).toEqual([['2026-10-22', 9, 'follow14']]);
    expect(needsReplyBy(setup('no-date-far-off'))).toBe(false);
    expect(needsReplyBy(setup('needs-a-date'))).toBe(true);
  });

  it('leaves out what has gone: 9 and 26 on Thu 29 Oct (board 30)', () => {
    expect(days(setup('whatsapp-follow-up')).map(([, count]) => count)).toEqual([9, 26]);
  });

  it('keeps a planned day with nobody on it (board 28)', () => {
    expect(days(setup('example-nobody'))).toEqual([['2026-11-03', 0, 'replies1']]);
  });

  it('holds nothing in a draft, nor once the event’s morning has come', () => {
    for (const state of ['draft', 'before-sent'] as const)
      expect([days(setup(state)), days(setup(state), 'before')]).toEqual([[], []]);
  });
});

describe('a guest', () => {
  it('is in a day once, whatever they owe', () => {
    for (const state of ['meals', 'meals-with-replies', 'requested'] as const)
      for (const { sends } of aheadOf(setup(state), 'reminders'))
        expect(new Set(sends.map(({ guest }) => guest.id)).size).toBe(sends.length);
    const [first] = aheadOf(setup('meals-with-replies'), 'reminders');

    expect(first?.sends.filter(({ dues }) => dues.length === 2)).toHaveLength(3);
  });

  it('gets four an event at most, those already sent among them', () => {
    const to = ['anjali-mehta'];
    const went = ['2026-10-20', '2026-10-21'].map((day) => ({
      message: 'reminders' as const,
      day,
      to,
      switches: BASE.switches,
    }));

    expect(days({ ...setup('meals'), went }).map(([, count]) => count)).toEqual([12, 26, 20, 25]);
  });

  it('is asked on the day they chose, and not on the default one', () => {
    const guests = withChanges(GUESTS, { 'tariq-aziz': { askAgain: '2026-10-31' } });

    expect(days({ ...BASE, guests })).toEqual([
      ['2026-10-28', 26, 'replies7'],
      ['2026-10-31', 1, 'requested'],
      ['2026-11-01', 8, 'follow3'],
      ['2026-11-03', 26, 'replies1'],
    ]);
  });

  it('who asked never to be reminded is not asked again', () => {
    const guests = withChanges(GUESTS, { 'tariq-aziz': { askAgain: 'never' } });

    expect(days({ ...BASE, guests })[1]).toEqual([FOLLOW_UP_DAY, 8, 'follow3']);
  });
});

describe('turning a message off', () => {
  it('would cancel 61 and leave Before you come on (board 11)', () => {
    const question = offQuestion(setup('turning-off'), 'reminders');

    expect(question?.sends.map(({ day, count }) => [day, count])).toEqual([
      ['2026-10-28', 26],
      ['2026-11-01', 9],
      ['2026-11-03', 26],
    ]);
    expect([question?.stays, question?.saved]).toEqual(['before', []]);
  });

  it('would cancel 26, 8 and 26, 60 in all, and leave the one a guest asked for (board 42)', () => {
    const of = setup('turning-off-requested');
    const question = offQuestion(of, 'reminders');

    expect(waitingOf(of, 'reminders')).toBe(61);
    expect(question?.sends).toEqual([
      { day: '2026-10-28', count: 26, timings: ['replies7'] },
      { day: FOLLOW_UP_DAY, count: 8, timings: ['follow3'] },
      { day: '2026-11-03', count: 26, timings: ['replies1'] },
    ]);
    expect(question == null ? 0 : cancelledBy(question)).toBe(60);
    expect(question?.saved).toEqual([{ day: FOLLOW_UP_DAY, count: 1 }]);
  });

  it('keeps on the rail only the follow-up a guest asked for (board 22)', () => {
    expect(days(setup('requested-off'))).toEqual([[FOLLOW_UP_DAY, 1, 'requested']]);
    expect(waitingOf(setup('requested-off'), 'reminders')).toBe(1);
    expect(savedAsksOf(setup('requested-off'))).toEqual([{ day: FOLLOW_UP_DAY, count: 1 }]);
  });

  it('lists the 63 coming it can reach (board 40), and nobody as staying on (board 41)', () => {
    expect(offQuestion(setup('turning-off-before'), 'before')).toEqual({
      message: 'before',
      sends: [{ day: '2026-11-04', count: 63, timings: ['dayBefore'] }],
      stays: 'reminders',
      saved: [],
    });
    expect(offQuestion(setup('turning-off-alone'), 'reminders')?.stays).toBeNull();
  });

  it('asks nothing where nothing would be cancelled (board 43)', () => {
    expect(offQuestion(setup('before-sent'), 'reminders')).toBeNull();
    expect(offQuestion(setup('example-nobody'), 'reminders')).toBeNull();
    const asked = GUESTS.filter(({ standing }) => standing === 'maybe').map(({ id }) => id);
    const guests = withChanges(
      setup('example-nobody').guests,
      Object.fromEntries(
        asked.map((id) => [id, { standing: 'maybe' as const, askAgain: '2026-11-03' }]),
      ),
    );

    expect(offQuestion({ ...setup('example-nobody'), guests }, 'reminders')).toBeNull();
  });
});

describe('the rail', () => {
  const rail = (state: StateKey) =>
    railOf(setup(state)).map((entry) => {
      if (entry.kind === 'send')
        return [entry.point.day, entry.carriesCard ? 'card' : '-', entry.next ? 'next' : '-'];

      return entry.kind === 'undated' ? [entry.why, entry.message] : [entry.day, entry.marker];
    });

  it('carries each card at its message’s first send', () => {
    expect(rail('timeline')).toEqual([
      ['2026-10-28', 'card', 'next'],
      ['2026-11-01', '-', '-'],
      ['2026-11-03', '-', '-'],
      ['2026-11-04', 'card', '-'],
      ['2026-11-04', 'repliesClose'],
      ['2026-11-05', 'event'],
    ]);
  });

  it('puts the close of replies on its own day, before a send that comes after it', () => {
    const order = railOf({ ...setup('timeline'), replyBy: '2026-11-03' }).map((entry) => {
      if (entry.kind === 'send') return [entry.point.day, entry.point.message];

      return entry.kind === 'marker' ? [entry.day, entry.marker] : [entry.why];
    });

    expect(order).toEqual([
      ['2026-10-27', 'reminders'],
      ['2026-10-31', 'reminders'],
      ['2026-11-02', 'reminders'],
      ['2026-11-03', 'repliesClose'],
      ['2026-11-04', 'before'],
      ['2026-11-05', 'event'],
    ]);
  });

  it('keeps a card with no send ahead, and says why (boards 12, 13, 15 and 19)', () => {
    expect(rail('turned-off')).toEqual([
      ['noUpcoming', 'reminders'],
      ['2026-11-04', 'card', 'next'],
      ['2026-11-04', 'repliesClose'],
      ['2026-11-05', 'event'],
    ]);
    expect(rail('needs-a-date')).toEqual([
      ['noReplyBy', 'reminders'],
      ['2026-11-04', 'card', 'next'],
      ['2026-11-05', 'event'],
    ]);
    expect(rail('draft')).toEqual([
      ['noUpcoming', 'reminders'],
      ['noUpcoming', 'before'],
      ['2026-11-04', 'repliesClose'],
      ['2026-11-05', 'event'],
    ]);
    expect(rail('before-sent')).toEqual([
      ['noUpcoming', 'reminders'],
      ['noUpcoming', 'before'],
      ['2026-11-05', 'event'],
    ]);
  });

  it('puts the control the host has on each card', () => {
    const controls = (state: StateKey) => [
      controlOf(setup(state), 'reminders'),
      controlOf(setup(state), 'before'),
      stateOf(setup(state), 'reminders'),
    ];

    expect(controls('timeline')).toEqual(['switch', 'switch', 'on']);
    expect(controls('draft')).toEqual(['plainOff', 'plainOff', 'plainOff']);
    expect(controls('view-only')).toEqual(['readOnly', 'readOnly', 'off']);
    expect(controls('needs-a-date')).toEqual(['setDate', 'switch', 'off']);
    expect(controls('needs-a-date-text')).toEqual(['needsDate', 'switch', 'off']);
    expect(controls('no-date-meals')).toEqual(['switch', 'switch', 'on']);
  });
});
