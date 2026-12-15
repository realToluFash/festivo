import { describe, expect, it } from 'vitest';

import { NOTICE_PAGES, briefingStart, cost, noticePeople } from './briefing.ts';
import {
  NO_CREDITS,
  NW,
  type Reachable,
  type Reminder,
  cardOf,
  ceilingOf,
  costLine,
  endReminderAt,
  previewOf,
  reachTally,
  removalLine,
  rowLines,
  sendsOffered,
  stateOf,
} from './notices.ts';

const FRI = 'Friday, Oct 16';
const reminder = (o: Partial<Reminder> = {}): Reminder => ({
  on: true,
  next: FRI,
  sent: null,
  concluded: null,
  balance: 1500,
  ...o,
});
const one = (o: Partial<Reachable> = {}): Reachable => ({
  brief: 'sent',
  shift: '17:00 to 23:00',
  mobile: '+447700900801',
  ...o,
});
const card = (o: Partial<Reminder> = {}) => cardOf(noticePeople(), reminder(o), cost);

describe('the reminder card', () => {
  it('counts the five briefed people, the one not briefed and the one nobody can reach', () => {
    expect(card()).toEqual({
      kind: 'open',
      top: 'Next on Friday, Oct 16, to 5 people as things stand.',
      cost: '2 by text or WhatsApp, using 40 of your credits.',
      short: 0,
      ceiling:
        'Up to 3 reminders by text or WhatsApp at the end of shifts, only to people still clocked in.',
      left: [
        '1 person has not had their briefing, so will not be reminded.',
        "1 person can't be reached.",
      ],
    });
  });

  it('says one person and many people in their own words', () => {
    expect(NW.next(FRI, 1)).toBe('Next on Friday, Oct 16, to 1 person as things stand.');
    expect(NW.sent(FRI, 1)).toBe('Sent on Friday, Oct 16, to 1 person.');
    expect(NW.sent(FRI, 5)).toBe('Sent on Friday, Oct 16, to 5 people.');
    expect(NW.notBriefed(6)).toBe('6 people have not had their briefing, so will not be reminded.');
    expect(NW.cannotReach(2)).toBe("2 people can't be reached.");
    expect(NW.short(1)).toMatch(/^1 person will not get the reminder/);
    expect(NW.short(2)).toMatch(/^2 people will not get the reminder/);
  });

  it('reads Nobody to remind yet with nobody briefed, and on an empty staff', () => {
    const none = noticePeople().map((p) => ({ ...p, brief: 'none' as const }));
    expect(cardOf(none, reminder(), cost)).toMatchObject({
      top: NW.nobody,
      cost: null,
      left: [NW.notBriefed(6), NW.cannotReach(1)],
    });
    expect(cardOf([], reminder(), cost)).toEqual({
      kind: 'open',
      top: NW.nobody,
      cost: null,
      short: 0,
      ceiling: null,
      left: [],
    });
  });

  it('has nothing under what it does while the switch is off', () => {
    expect(card({ on: false })).toEqual({
      kind: 'open',
      top: null,
      cost: null,
      short: 0,
      ceiling: null,
      left: [],
    });
  });

  it('reads the Sent line alone once the reminder has gone: no cost, shortfall or left-out line', () => {
    const none = noticePeople().map((p) => ({ ...p, brief: 'none' as const }));
    expect(cardOf(none, reminder({ sent: { date: FRI, count: 5 }, balance: 0 }), cost)).toEqual({
      kind: 'open',
      top: 'Sent on Friday, Oct 16, to 5 people.',
      cost: null,
      short: 0,
      ceiling: NW.ceiling(3),
      left: [],
    });
  });
});

describe('the end-of-shift reminder on the card (sc-12923)', () => {
  const bySms = (shift: string, o: Partial<Reachable> = {}) => one({ shift, ...o });

  it('names both reminders in the switch, and says the second in its own sentence', () => {
    expect(NW.switchLabel).toBe(
      'Remind each person the day before their shift, and at the end of it if they are still clocked in',
    );
    expect(NW.doesAtEnd).toBe(
      'Anyone still clocked in 15 minutes after their shift ends is also reminded once to clock out, by push or otherwise by text or WhatsApp.',
    );
  });

  it('says one reminder and many in their own words', () => {
    expect(NW.ceiling(1)).toBe(
      'Up to 1 reminder by text or WhatsApp at the end of a shift, only if the person is still clocked in.',
    );
    expect(NW.ceiling(2)).toBe(
      'Up to 2 reminders by text or WhatsApp at the end of shifts, only to people still clocked in.',
    );
  });

  it('counts each shift: two shifts by SMS are two, and two people on one shift are two', () => {
    expect(ceilingOf([bySms('Saturday 15:00 to 23:00', { more: ['Sunday 12:00 to 18:00'] })])).toBe(
      2,
    );
    expect(ceilingOf([bySms('17:00 to 23:00'), bySms('17:00 to 23:00')])).toBe(2);
  });

  it('counts people whether briefed or not, and leaves out push, stopped numbers and nobody to reach', () => {
    expect(ceilingOf([bySms('17:00 to 23:00', { brief: 'none' })])).toBe(1);
    expect(ceilingOf([bySms('17:00 to 23:00', { app: true })])).toBe(0);
    expect(ceilingOf([bySms('17:00 to 23:00', { stopped: true })])).toBe(0);
    expect(ceilingOf([bySms('17:00 to 23:00', { mobile: null })])).toBe(0);
    expect(ceilingOf([one({ shift: null })])).toBe(0);
  });

  it('drops a shift once its reminder time, 15 minutes after its end, has passed', () => {
    expect(endReminderAt('17:00 to 23:00')).toBe(23 * 60 + 15);
    expect(endReminderAt('18:00 to 00:00')).toBe(24 * 60 + 15);
    expect(endReminderAt('Sunday 12:00 to 18:00')).toBe(24 * 60 + 18 * 60 + 15);
    const late = [bySms('17:00 to 23:00'), bySms('18:00 to 00:00')];
    expect(ceilingOf(late, 23 * 60 + 14)).toBe(2);
    expect(ceilingOf(late, 23 * 60 + 15)).toBe(1);
    expect(ceilingOf(late, 24 * 60 + 20)).toBe(0);
  });

  it('shows the line with the cost line, the shortfall, the Sent line and Nobody to remind yet', () => {
    expect(card()).toMatchObject({ ceiling: NW.ceiling(3) });
    expect(card({ balance: 5 })).toMatchObject({ short: 2, ceiling: NW.ceiling(3) });
    expect(card({ sent: { date: FRI, count: 5 } })).toMatchObject({ ceiling: NW.ceiling(3) });
    const none = noticePeople().map((p) => ({ ...p, brief: 'none' as const }));
    expect(cardOf(none, reminder(), cost)).toMatchObject({
      top: NW.nobody,
      ceiling: NW.ceiling(3),
    });
  });

  it('leaves the line out with the switch off, with everyone on push, once every time has passed, and once Finished', () => {
    expect(card({ on: false })).toMatchObject({ ceiling: null });
    const push = noticePeople().map((p) => ({ ...p, app: true }));
    expect(cardOf(push, reminder(), cost)).toMatchObject({ cost: null, ceiling: null });
    expect(card({ sent: { date: FRI, count: 5 }, now: 24 * 60 + 20 })).toMatchObject({
      ceiling: null,
    });
    expect(card({ concluded: 'ended', sent: { date: FRI, count: 5 } })).toEqual({
      kind: 'finished',
      line: 'Sent on Friday, Oct 16, to 5 people.',
    });
  });

  it('opens each of the AC’s states on the roster', () => {
    const ids = [
      'noticesList',
      'noticesCostCredits',
      'noticesCostShort',
      'noticesCostShortReadOnly',
      'noticesEve',
      'noticesEvePassed',
      'noticesNoneBriefed',
      'noticesAllPush',
      'noticesReminderOff',
      'noticesFinishedSent',
    ] as const;
    for (const id of ids) expect(briefingStart(id).notices).not.toBeNull();
    expect(briefingStart('noticesEvePassed').notices?.now).toBe(24 * 60 + 20);
  });
});

describe('what the next reminder costs', () => {
  it('never counts push', () => {
    expect(previewOf([], 0)).toEqual({ count: 0, credits: 0, short: 0 });
    expect(costLine(previewOf([], 0))).toBeNull();
  });

  it('counts credits only, and never names included messages', () => {
    expect(card()).toMatchObject({ cost: '2 by text or WhatsApp, using 40 of your credits.' });
    expect(costLine(previewOf([31], 100))).toBe('1 by text or WhatsApp, using 31 of your credits.');
  });

  it('pays each text only while the credits cover all of it', () => {
    expect(previewOf([62, 31], 40)).toEqual({ count: 2, credits: 31, short: 1 });
  });

  it('warns in place of the cost line when the credits fall short, counting only those not covered', () => {
    expect(card({ balance: 35 })).toMatchObject({ cost: null, short: 1 });
    expect(card({ balance: 5 })).toMatchObject({ cost: null, short: 2 });
    expect(card({ balance: 40 })).toMatchObject({ short: 0 });
  });
});

describe('once the event is Finished', () => {
  it('is the heading and one line: Sent if it had gone, else why none goes, switch on or off', () => {
    const sent = { date: FRI, count: 5 };
    expect(card({ concluded: 'ended', sent })).toEqual({
      kind: 'finished',
      line: 'Sent on Friday, Oct 16, to 5 people.',
    });
    expect(card({ concluded: 'calledOff' })).toEqual({
      kind: 'finished',
      line: 'No reminder will be sent: the event has been called off.',
    });
    expect(card({ concluded: 'ended', on: false })).toEqual({
      kind: 'finished',
      line: 'No reminder will be sent: the event has ended.',
    });
  });

  it('offers no send, and no removal message', () => {
    expect(sendsOffered(true, null)).toBe(true);
    expect(sendsOffered(true, 'calledOff')).toBe(false);
    expect(sendsOffered(true, 'ended')).toBe(false);
    expect(sendsOffered(false, null)).toBe(false);
    expect(removalLine({ ...one(), name: 'Tope Balogun' }, 'ended')).toBeNull();
  });
});

describe('the lines under Briefing', () => {
  it('waits with Goes at, a line per change and the same-message line', () => {
    const waiting = one({
      brief: 'changed',
      notice: {
        kind: 'waiting',
        at: '19:55',
        changes: [
          { field: 'start', now: '15:00', was: '17:00' },
          { field: 'job', now: 'Runner', was: 'Waiter' },
        ],
      },
    });
    expect(rowLines(waiting, null)).toEqual([
      { mark: 'waiting', words: 'Goes at 19:55' },
      { mark: null, words: 'Start 15:00 (was 17:00)' },
      { mark: null, words: 'Job Runner (was Waiter)' },
      { mark: null, words: 'Edits before then go in the same message.' },
    ]);
    expect(rowLines(waiting, 'calledOff')).toEqual([]);
  });

  it('reads each delivery state with its own mark', () => {
    expect(rowLines(one({ notice: { kind: 'quiet', day: 'Friday', at: '09:00' } }), null)).toEqual([
      { mark: 'quiet', words: 'Held for quiet hours. Goes Friday at 09:00.' },
    ]);
    const told = (by: 'push' | 'text' | 'whatsApp') =>
      rowLines(one({ notice: { kind: 'told', on: 'Thursday, Oct 15', at: '15:42', by } }), null);
    expect(told('push')).toEqual([
      { mark: 'told', words: 'Told on Thursday, Oct 15 at 15:42, by push.' },
    ]);
    expect(told('text')[0]?.words).toBe('Told on Thursday, Oct 15 at 15:42, by text.');
    expect(told('whatsApp')[0]?.words).toBe('Told on Thursday, Oct 15 at 15:42, by WhatsApp.');
    expect(rowLines(one({ notice: { kind: 'failed', reason: NO_CREDITS } }), null)).toEqual([
      { mark: 'failed', words: 'Not delivered: no credits left.' },
    ]);
  });

  it('reads Yusuf’s country with no SMS price in its own words, never no reason given', () => {
    const yusuf = briefingStart('noticesNoCountryPrice').people.find((p) => p.id === 'yusuf');
    if (yusuf == null) throw new Error('yusuf');

    expect(rowLines(yusuf, null)).toEqual([
      { mark: 'failed', words: 'Not delivered: texts cannot be sent to this country.' },
    ]);
  });

  it('adds Called off or Event ended beneath the delivery state', () => {
    const told = { kind: 'told', on: 'Thursday, Oct 15', at: '19:40', by: 'push' } as const;
    expect(rowLines(one({ notice: told, ending: 'calledOff' }), 'calledOff')).toEqual([
      { mark: 'told', words: 'Told on Thursday, Oct 15 at 19:40, by push.' },
      { mark: 'calledOff', words: 'Called off' },
    ]);
    expect(rowLines(one({ ending: 'ended' }), 'ended')).toEqual([
      { mark: 'ended', words: 'Event ended' },
    ]);
  });

  it('reads Can’t be reached in place of the state word for someone with no app and no mobile', () => {
    const lost = one({ brief: 'none', mobile: null });
    expect(stateOf(lost)).toBe('unreachable');
    expect(stateOf({ ...lost, app: true })).toBe('none');
    expect(stateOf({ ...lost, shift: null })).toBe('none');
    expect(rowLines(lost, null)).toEqual([
      {
        mark: 'unreachable',
        words: "Can't be reached: no push notifications and no mobile number.",
      },
    ]);
  });
});

describe('several shifts', () => {
  const lines = (id: string) => {
    const found = briefingStart('noticesSeveralShifts').people.find((p) => p.id === id);
    if (found == null) throw new Error(id);

    return rowLines(found, null)
      .slice(1, -1)
      .map((line) => line.words);
  };

  it('reads the earliest shift with +1 more in the Shift column, as sc-3908 does', () => {
    const grace = briefingStart('noticesSeveralShifts').people.find((p) => p.id === 'grace');

    expect(grace?.shift).toBe('Saturday 15:00 to 23:00');
    expect(grace?.more).toEqual(['Sunday 12:00 to 18:00']);
  });

  it('reads a shift retimed, added, and the last taken off, one line per shift', () => {
    expect(lines('grace')).toEqual(['Shift Saturday 15:00–23:00 (was 17:00–23:00)']);
    expect(lines('tope')).toEqual(['Assigned Sunday 12:00–18:00']);
    expect(lines('yusuf')).toEqual([
      'Unassigned Saturday 18:00–Sunday 00:00',
      'No shift left, still on the staff',
    ]);
  });
});

describe('removing someone', () => {
  it('names the person whose briefing went, and only while they can be reached', () => {
    expect(removalLine({ ...one(), name: 'Tope Balogun' }, null)).toBe(
      'Tope Balogun gets one last message within 15 minutes to say so, and nothing after that.',
    );
    expect(removalLine({ ...one({ brief: 'none' }), name: 'Chidi' }, null)).toBeNull();
    expect(removalLine({ ...one({ mobile: null }), name: 'Amina' }, null)).toBeNull();
  });
});

describe('the demo states', () => {
  it('opens every listed state on its own sample', () => {
    const names = NOTICE_PAGES.flatMap((page) => page.states.map((state) => state.to));
    expect(names.length).toBeGreaterThanOrEqual(19);
    for (const to of names) expect(to).toMatch(/\?state=briefingNotices/);
    expect(briefingStart('noticesCostShort').notices).not.toBeNull();
    expect(briefingStart('populated').notices).toBeNull();
  });
});

describe('the Briefing tally (sc-96965, qa7 #142941)', () => {
  const one = (o: Partial<Reachable>): Reachable => ({
    brief: 'sent',
    shift: '18:00 to 00:00',
    mobile: '+2348031234567',
    ...o,
  });

  it("counts a briefed person nothing can reach under Can't be reached, not under Changed since sent", () => {
    const people = [
      one({ brief: 'changed' }),
      one({ brief: 'changed', mobile: null }),
      one({ brief: 'none', mobile: null }),
      one({ brief: 'read', app: true, mobile: null }),
    ];

    expect(reachTally(people, true)).toEqual({
      tally: { read: 1, sent: 0, changed: 1, none: 0 },
      unreachable: 2,
    });
  });

  it('counts everyone under their briefing word before the notices', () => {
    const people = [one({ brief: 'changed', mobile: null }), one({ brief: 'none', mobile: null })];

    expect(reachTally(people, false)).toEqual({
      tally: { read: 0, sent: 0, changed: 1, none: 1 },
      unreachable: 0,
    });
  });
});
