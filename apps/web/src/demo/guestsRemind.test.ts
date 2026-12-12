import { describe, expect, it } from 'vitest';

import { type SampleEvent, sampleEvent } from './events.ts';
import { type Guest, WALK_IN, WEDDING, sampleGuests } from './guests.ts';
import { eventSends, leftOutLine, nobodyWords, reminderOf, remindable } from './guestsRemind.ts';

const list: Guest[] = [...sampleGuests(WEDDING), WALK_IN];

function names(guests: readonly Guest[]): string[] {
  return guests.map((one) => one.id);
}

describe('Send reminder (sc-3981)', () => {
  it('chooses only the selected guests with no reply, from a mix of every reply', () => {
    const mix = new Set(['emeka', 'tomas', 'sophie', 'folasade', 'camille', 'bisi', WALK_IN.id]);
    const reminder = reminderOf(list, mix);

    expect(names(reminder.chosen)).toEqual(['emeka', 'tomas']);
    expect(reminder.replied).toBe(3);
    expect(reminder.notInvited).toBe(2);
  });

  it('never chooses or counts a companion, who answers through their guest', () => {
    const reminder = reminderOf(list, new Set(['emeka', 'emeka-c1', 'sophie-c1']));

    expect(names(reminder.chosen)).toEqual(['emeka']);
    expect(reminder.replied + reminder.notInvited).toBe(0);
  });

  it('says one whole sentence per reason that applies, and nothing with nobody left out', () => {
    expect(leftOutLine({ replied: 0, notInvited: 0 })).toBeNull();
    expect(leftOutLine({ replied: 1, notInvited: 0 })).toBe(
      '1 guest who has replied was left out.',
    );
    expect(leftOutLine({ replied: 3, notInvited: 0 })).toBe(
      '3 guests who have replied were left out.',
    );
    expect(leftOutLine({ replied: 0, notInvited: 1 })).toBe(
      '1 guest who was never sent an invitation was left out.',
    );
    expect(leftOutLine({ replied: 0, notInvited: 2 })).toBe(
      '2 guests who were never sent an invitation were left out.',
    );
    expect(leftOutLine({ replied: 3, notInvited: 1 })).toBe(
      '3 guests who have replied were left out. 1 guest who was never sent an invitation was left out.',
    );
    expect(leftOutLine({ replied: 1, notInvited: 2 })).toBe(
      '1 guest who has replied was left out. 2 guests who were never sent an invitation were left out.',
    );
    expect(leftOutLine({ replied: 1200, notInvited: 0 })).toBe(
      '1,200 guests who have replied were left out.',
    );
  });

  it('has nobody to remind when every selected guest is left out, with the same counts', () => {
    const reminder = reminderOf(list, new Set(['sophie', 'bisi', 'yusuf']));

    expect(reminder.chosen).toEqual([]);
    expect(nobodyWords(reminder)).toEqual([
      'Nobody to remind.',
      '1 selected guest has replied.',
      '2 selected guests were never sent an invitation.',
    ]);
  });

  it('gives the nobody line only the reasons that apply, each its own plural', () => {
    expect(nobodyWords({ replied: 1, notInvited: 0 })).toEqual([
      'Nobody to remind.',
      '1 selected guest has replied.',
    ]);
    expect(nobodyWords({ replied: 3, notInvited: 0 })).toEqual([
      'Nobody to remind.',
      '3 selected guests have replied.',
    ]);
    expect(nobodyWords({ replied: 0, notInvited: 1 })).toEqual([
      'Nobody to remind.',
      '1 selected guest was never sent an invitation.',
    ]);
    expect(nobodyWords({ replied: 3, notInvited: 1 })).toEqual([
      'Nobody to remind.',
      '3 selected guests have replied.',
      '1 selected guest was never sent an invitation.',
    ]);
  });

  it('offers a guest’s details Send reminder only for an invited guest with no reply', () => {
    const offered = (id: string) => remindable(list.find((one) => one.id === id) as Guest);

    expect(offered('emeka')).toBe(true);
    for (const id of ['kwame', 'folasade', 'camille', 'bisi', WALK_IN.id])
      expect(offered(id)).toBe(false);
  });

  it('hides it while the event can’t send: a Draft, or finished over 30 days ago', () => {
    const at = {
      startsAt: '2026-11-05T17:00:00Z',
      endsAt: '2026-11-05T23:00:00Z',
      concludedAt: null,
    };
    const now = new Date('2026-11-03T09:00:00Z');

    expect(eventSends({ ...at, status: 'live' }, now)).toBe(true);
    expect(eventSends({ ...at, status: 'draft' }, now)).toBe(false);
    expect(eventSends({ ...at, status: 'ended' }, new Date('2026-12-04T22:00:00Z'))).toBe(true);
    expect(eventSends({ ...at, status: 'ended' }, new Date('2026-12-05T23:00:00Z'))).toBe(false);
  });

  it('counts the 30 days from when an event was called off, not from its planned end', () => {
    const off = sampleEvent('evt-off') as SampleEvent;

    expect(eventSends(off, new Date('2026-11-28T09:00:00Z'))).toBe(true);
    expect(eventSends(off, new Date('2026-12-05T09:00:00Z'))).toBe(false);
  });
});
