import type { StaffEntry, StaffReminder } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import type { Translate } from './eventWords.ts';
import { noticeClock, noticeLines, reachTally, reminderLines, slotWords } from './staffNotices.ts';

const EN: Record<string, string> = {
  'notices.sent_one': 'Sent on {{date}}, to 1 person.',
  'notices.sent_other': 'Sent on {{date}}, to {{count}} people.',
  'notices.next_one': 'Next on {{date}}, to 1 person as things stand.',
  'notices.next_other': 'Next on {{date}}, to {{count}} people as things stand.',
  'notices.nobody': 'Nobody to remind yet.',
  'notices.notBriefed_one': '1 person has not had their briefing, so will not be reminded.',
  'notices.notBriefed_other':
    '{{count}} people have not had their briefing, so will not be reminded.',
  'notices.cannotReach_one': '1 person can’t be reached.',
  'notices.cannotReach_other': '{{count}} people can’t be reached.',
  'notices.noneCalledOff': 'No reminder will be sent: the event has been called off.',
  'notices.noneEnded': 'No reminder will be sent: the event has ended.',
  'notices.goesAt': 'Goes at {{time}}',
  'notices.start': 'Start {{new}} (was {{old}})',
  'notices.end': 'End {{new}} (was {{old}})',
  'notices.job': 'Job {{new}} (was {{old}})',
  'notices.date': 'Date {{new}} (was {{old}})',
  'notices.venue': 'Venue {{new}} (was {{old}})',
  'notices.assigned': 'Assigned {{start}}–{{end}}',
  'notices.unassigned': 'Unassigned {{start}}–{{end}}',
  'notices.retimed': 'Shift {{start}}–{{end}} (was {{oldStart}}–{{oldEnd}})',
  'notices.noShift': 'No shift left, still on the staff',
  'notices.sameMessage': 'Edits before then go in the same message.',
  'notices.told': 'Told on {{date}} at {{time}}, by push.',
  'notices.calledOff': 'Called off',
  'notices.ended': 'Event ended',
  'notices.unreachableLine': 'Can’t be reached: no push notifications and no mobile number.',
  'notices.quiet': 'Held for quiet hours. Goes {{date}} at {{time}}.',
  'notices.toldByText': 'Told on {{date}} at {{time}}, by text.',
  'notices.failed': 'Not delivered: {{reason}}.',
  'notices.reason.no_credits': 'no credits left',
  'notices.reason.no_country_price': 'texts cannot be sent to this country',
  'notices.reason.phone_off': 'phone off or out of signal ({{code}})',
  'notices.cost_one': '1 by text or WhatsApp, using {{credits}} of your credits.',
  'notices.cost_other': '{{count}} by text or WhatsApp, using {{credits}} of your credits.',
  'notices.ceiling_one':
    'Up to 1 reminder by text or WhatsApp at the end of a shift, only if the person is still clocked in.',
  'notices.ceiling_other':
    'Up to {{count}} reminders by text or WhatsApp at the end of shifts, only to people still clocked in.',
};

const t: Translate = (key: string, values?: Record<string, string | number>) => {
  const count = typeof values?.count === 'number' ? values.count : null;
  const template =
    count == null ? EN[key] : (EN[`${key}_${count === 1 ? 'one' : 'other'}`] ?? EN[key]);

  return (template ?? key).replace(/{{(\w+)}}/g, (_, name: string) => String(values?.[name] ?? ''));
};

const EVENT = {
  startsAt: '2026-10-17T16:00:00Z',
  endsAt: '2026-10-17T23:00:00Z',
  timeZone: 'Africa/Lagos',
};
const CLOCK = noticeClock(EVENT, 'en-US');

function person(more: Partial<StaffEntry> = {}): StaffEntry {
  return {
    id: 'st_1',
    fullName: 'Tope Bello',
    briefing: 'sent',
    inApp: true,
    noticeReach: 'push',
    shifts: [{ id: 'sh_1' }],
    notice: null,
    ...more,
  } as StaffEntry;
}

const words = (one: StaffEntry, finished = false) =>
  noticeLines(one, finished, CLOCK, t).map((line) => line.words);

describe('the Briefing column’s notice lines (sc-4333)', () => {
  it('reads a waiting change: when it goes, each change, and that edits join it', () => {
    const one = person({
      notice: {
        state: 'waiting',
        goesAt: '2026-10-15T19:55:00+01:00',
        changes: [
          {
            kind: 'start_time',
            start: '2026-10-17T15:00:00+01:00',
            end: null,
            oldStart: '2026-10-17T17:00:00+01:00',
            oldEnd: null,
            new: null,
            old: null,
            count: 0,
            on: '2026-10-17T15:00:00+01:00',
            dated: false,
          },
          {
            kind: 'job',
            start: null,
            end: null,
            oldStart: null,
            oldEnd: null,
            new: 'Bar',
            old: 'Floor',
            count: 0,
            on: null,
            dated: false,
          },
        ],
      },
    });

    expect(words(one)).toEqual([
      'Goes at 19:55',
      'Start 15:00 (was 17:00)',
      'Job Bar (was Floor)',
      'Edits before then go in the same message.',
    ]);
  });

  it.each([
    [
      false,
      '2026-10-18',
      ['Start Sunday 18:00 (was Saturday 18:00)', 'End Sunday 23:00 (was Saturday 23:00)'],
    ],
    [
      true,
      '2026-10-24',
      [
        'Start Saturday, Oct 24, 18:00 (was Saturday, Oct 17, 18:00)',
        'End Saturday, Oct 24, 23:00 (was Saturday, Oct 17, 23:00)',
      ],
    ],
  ])('names a moved shift’s new day, dated %s (sc-100276)', (dated, day, lines) => {
    const line = (kind: 'start_time' | 'end_time', hour: string) => ({
      kind,
      start: `${day}T${hour}:00+01:00`,
      end: null,
      oldStart: `2026-10-17T${hour}:00+01:00`,
      oldEnd: null,
      new: null,
      old: null,
      count: 0,
      on: null,
      dated,
    });
    const one = person({
      notice: {
        state: 'waiting',
        goesAt: '2026-10-15T19:55:00+01:00',
        changes: [line('start_time', '18:00'), line('end_time', '23:00')],
      },
    });

    expect(words(one).slice(1, 3)).toEqual(lines);
  });

  it('keeps the weekday on the old end of a moved shift over midnight (sc-100276)', () => {
    const one = person({
      notice: {
        state: 'waiting',
        goesAt: '2026-10-15T19:55:00+01:00',
        changes: [
          {
            kind: 'end_time',
            start: '2026-10-19T02:00:00+01:00',
            end: null,
            oldStart: '2026-10-18T02:00:00+01:00',
            oldEnd: null,
            new: null,
            old: null,
            count: 0,
            on: null,
            dated: false,
          },
        ],
      },
    });

    expect(words(one)[1]).toBe('End Monday 02:00 (was Sunday 02:00)');
  });

  it('names the weekday on a shift’s start, and on an end only past midnight', () => {
    const one = person({
      notice: {
        state: 'waiting',
        goesAt: '2026-10-15T19:55:00+01:00',
        changes: [
          {
            kind: 'shift_added',
            start: '2026-10-17T22:00:00+01:00',
            end: '2026-10-18T02:00:00+01:00',
            oldStart: null,
            oldEnd: null,
            new: null,
            old: null,
            count: 0,
            on: null,
            dated: false,
          },
          {
            kind: 'shift_retimed',
            start: '2026-10-17T15:00:00+01:00',
            end: '2026-10-17T23:00:00+01:00',
            oldStart: '2026-10-17T17:00:00+01:00',
            oldEnd: '2026-10-17T23:00:00+01:00',
            new: null,
            old: null,
            count: 0,
            on: null,
            dated: false,
          },
          {
            kind: 'no_shift_left',
            start: null,
            end: null,
            oldStart: null,
            oldEnd: null,
            new: null,
            old: null,
            count: 0,
            on: null,
            dated: false,
          },
        ],
      },
    });

    expect(words(one).slice(1, 4)).toEqual([
      'Assigned Saturday 22:00–Sunday 02:00',
      'Shift Saturday 15:00–23:00 (was 17:00–23:00)',
      'No shift left, still on the staff',
    ]);
  });

  it('names the weekday on an end time on another day than the start of its shift', () => {
    const one = person({
      notice: {
        state: 'waiting',
        goesAt: '2026-10-15T19:55:00+01:00',
        changes: [
          {
            kind: 'end_time',
            start: '2026-10-18T01:00:00+01:00',
            end: null,
            oldStart: '2026-10-17T23:00:00+01:00',
            oldEnd: null,
            new: null,
            old: null,
            count: 0,
            on: '2026-10-17T17:00:00+01:00',
            dated: false,
          },
        ],
      },
    });

    expect(words(one)[1]).toBe('End Sunday 01:00 (was 23:00)');
  });

  it('carries the date with the weekday on an event over more than seven days', () => {
    const long = noticeClock({ ...EVENT, endsAt: '2026-10-27T23:00:00Z' }, 'en-US');

    expect(slotWords('2026-10-17T15:00:00+01:00', null, long)).toBe('Saturday, Oct 17, 15:00');
  });

  it('reads Told, with the call-off on its own line, and hides a waiting change once Finished', () => {
    const told = person({
      notice: { state: 'told', at: '2026-10-15T19:40:00+01:00', channel: 'push', ending: null },
    });
    const calledOff = person({
      notice: {
        state: 'told',
        at: '2026-10-15T19:40:00+01:00',
        channel: 'push',
        ending: 'called_off',
      },
    });
    const waiting = person({
      notice: { state: 'waiting', goesAt: '2026-10-15T19:55:00+01:00', changes: [] },
    });

    expect(words(told)).toEqual(['Told on Thursday, Oct 15 at 19:40, by push.']);
    expect(words(calledOff)).toEqual(['Told on Thursday, Oct 15 at 19:40, by push.', 'Called off']);
    expect(words(waiting, true)).toEqual([]);
  });
});

describe('the Briefing column’s lines by text (sc-96965)', () => {
  it('reads Can’t be reached for a briefed person neither push nor a number reaches', () => {
    expect(words(person({ noticeReach: 'none' }))).toEqual([
      'Can’t be reached: no push notifications and no mobile number.',
    ]);
    expect(words(person({ noticeReach: 'none', briefing: 'none' }))).toEqual([]);
    expect(words(person({ noticeReach: 'stopped' }))).toEqual([]);
  });

  it('reads a text held for quiet hours at the recipient’s own clock', () => {
    const quiet = person({
      noticeReach: 'text',
      notice: { state: 'quiet', goesAt: '2026-10-16T09:00:00+00:00' },
    });

    expect(words(quiet)).toEqual(['Held for quiet hours. Goes Friday at 09:00.']);
    expect(words(quiet, true)).toEqual([]);
  });

  it('reads told by text, and not delivered with why', () => {
    expect(
      words(
        person({
          noticeReach: 'text',
          notice: { state: 'told', at: '2026-10-15T19:40:00+01:00', channel: 'text', ending: null },
        }),
      ),
    ).toEqual(['Told on Thursday, Oct 15 at 19:40, by text.']);
    expect(
      words(
        person({
          noticeReach: 'text',
          notice: { state: 'failed', reason: 'phone_off', code: '30003' },
        }),
      ),
    ).toEqual(['Not delivered: phone off or out of signal (30003).']);
    expect(
      words(
        person({
          noticeReach: 'text',
          notice: { state: 'failed', reason: 'no_credits', code: null },
        }),
      ),
    ).toEqual(['Not delivered: no credits left.']);
    expect(
      words(
        person({
          noticeReach: 'text',
          notice: { state: 'failed', reason: 'no_country_price', code: null },
        }),
      ),
    ).toEqual(['Not delivered: texts cannot be sent to this country.']);
  });
});

describe('the Briefing tally (sc-96965)', () => {
  it('counts a briefed person nothing can reach under Can’t be reached, not under Changed since sent', () => {
    const people = [
      person({ briefing: 'changed', noticeReach: 'text' }),
      person({ briefing: 'changed', noticeReach: 'none' }),
      person({ briefing: 'none', noticeReach: 'none' }),
      person({ briefing: 'changed', noticeReach: 'stopped' }),
      person({ briefing: 'read' }),
    ];

    expect(reachTally(people)).toEqual({
      tally: { read: 1, sent: 0, changed: 2, none: 1 },
      unreachable: 1,
    });
  });
});

describe('the Reminder the day before card (sc-4333)', () => {
  const card: StaffReminder = {
    on: true,
    time: '10:00',
    next: { date: '2026-10-16', count: 3 },
    notBriefed: 1,
    unreachable: 2,
    sent: null,
    concluded: null,
    texts: null,
    clockOutTexts: 0,
  };

  it('says when the next goes, to how many, and who is left out', () => {
    expect(reminderLines(card, 'en-US', t)).toEqual({
      kind: 'open',
      top: 'Next on Friday, Oct 16, to 3 people as things stand.',
      cost: null,
      short: 0,
      ceiling: null,
      left: [
        '1 person has not had their briefing, so will not be reminded.',
        '2 people can’t be reached.',
      ],
    });
    expect(
      reminderLines({ ...card, next: null, notBriefed: 0, unreachable: 0 }, 'en-US', t),
    ).toEqual({
      kind: 'open',
      top: 'Nobody to remind yet.',
      cost: null,
      short: 0,
      ceiling: null,
      left: [],
    });
  });

  it('prices the next reminder’s texts, or in its place counts those the credits do not cover (sc-96965)', () => {
    const lines = (texts: StaffReminder['texts']) => reminderLines({ ...card, texts }, 'en-US', t);

    expect(lines({ count: 2, credits: 124, short: 0 })).toMatchObject({
      cost: '2 by text or WhatsApp, using 124 of your credits.',
      short: 0,
    });
    expect(lines({ count: 2, credits: 62, short: 1 })).toMatchObject({ cost: null, short: 1 });
    expect(lines({ count: 0, credits: 0, short: 0 })).toMatchObject({ cost: null, short: 0 });
  });

  it('shows nothing under what it does while off, and the Sent line alone once the last has gone', () => {
    expect(reminderLines({ ...card, on: false }, 'en-US', t)).toEqual({
      kind: 'open',
      top: null,
      cost: null,
      short: 0,
      ceiling: null,
      left: [],
    });
    expect(reminderLines({ ...card, sent: { date: '2026-10-16', count: 1 } }, 'en-US', t)).toEqual({
      kind: 'open',
      top: 'Sent on Friday, Oct 16, to 1 person.',
      cost: null,
      short: 0,
      ceiling: null,
      left: [],
    });
  });

  it('counts the end-of-shift texts still to come under any line while on, never off or once Finished (sc-12923)', () => {
    const lines = (more: Partial<StaffReminder>) =>
      reminderLines({ ...card, clockOutTexts: 2, ...more }, 'en-US', t);
    const other =
      'Up to 2 reminders by text or WhatsApp at the end of shifts, only to people still clocked in.';

    expect(lines({ clockOutTexts: 1 })).toMatchObject({
      ceiling:
        'Up to 1 reminder by text or WhatsApp at the end of a shift, only if the person is still clocked in.',
    });
    expect(lines({})).toMatchObject({ ceiling: other });
    expect(lines({ sent: { date: '2026-10-16', count: 1 } })).toMatchObject({ ceiling: other });
    expect(lines({ next: null })).toMatchObject({ top: 'Nobody to remind yet.', ceiling: other });
    expect(lines({ texts: { count: 2, credits: 62, short: 1 } })).toMatchObject({
      short: 1,
      ceiling: other,
    });
    expect(lines({ clockOutTexts: 0 })).toMatchObject({ ceiling: null });
    expect(lines({ on: false })).toMatchObject({ ceiling: null });
    expect(lines({ concluded: 'ended' })).toEqual({
      kind: 'finished',
      line: 'No reminder will be sent: the event has ended.',
    });
  });

  it('once Finished, keeps the Sent line or says why none will go, the switch off too', () => {
    const finished = (more: Partial<StaffReminder>) =>
      reminderLines({ ...card, ...more }, 'en-US', t);

    expect(finished({ concluded: 'ended', sent: { date: '2026-10-16', count: 5 } })).toEqual({
      kind: 'finished',
      line: 'Sent on Friday, Oct 16, to 5 people.',
    });
    expect(finished({ concluded: 'called_off' })).toEqual({
      kind: 'finished',
      line: 'No reminder will be sent: the event has been called off.',
    });
    expect(finished({ concluded: 'ended', on: false })).toEqual({
      kind: 'finished',
      line: 'No reminder will be sent: the event has ended.',
    });
  });
});
