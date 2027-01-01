import { describe, expect, it } from 'vitest';

import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import {
  type Draft,
  PARTS,
  type Part,
  differs,
  draftOf,
  savedAs,
  settledIn,
  startsAt,
  wrongsIn,
} from './partRules.ts';

const { event } = TOLD.planning;
const LOCALE = 'en-GB';
const draft = (change: Partial<Draft> = {}): Draft => ({ ...draftOf(event), ...change });
const hosts = (...names: string[]) => ({
  items: names.map((name, at) => ({ key: at + 1, name })),
  removed: null,
});

const CHANGES: Readonly<Record<Part, Partial<Draft>>> = {
  name: { name: 'Adaeze & Tunde get married' },
  type: { type: 'party' },
  dates: { endTime: '17:00' },
  venue: { note: 'Doors open at 17:00.' },
  hosts: { hosts: hosts('Adaeze Obi') },
  currency: { currency: 'EUR' },
};

describe('what a part saves', () => {
  it.each(PARTS)(
    'has nothing to save as it opens, and something once it is changed: %s',
    (part) => {
      expect(differs(part, draft(), event)).toBe(false);
      expect(differs(part, draft(CHANGES[part]), event)).toBe(true);
    },
  );

  it.each(PARTS)('saves its own fields alone: %s', (part) => {
    const all = Object.assign(draft(), ...Object.values(CHANGES)) as Draft;
    const saved = savedAs(part, all, event);

    for (const other of PARTS) expect(differs(other, all, saved)).toBe(other !== part);
  });

  it('takes a space typed at the end of a name for no change', () => {
    expect(differs('name', draft({ name: `${event.name} ` }), event)).toBe(false);
    expect(differs('hosts', draft({ hosts: hosts('Adaeze Obi ', 'Tunde Bakare') }), event)).toBe(
      false,
    );
  });

  it('keeps the clock readings when a venue brings its own time zone', () => {
    const saved = savedAs('venue', draft({ zone: 'Europe/Paris' }), event);

    expect(saved.startsAt).toBe('2026-11-05T17:00:00.000Z');
    expect(draftOf(saved)).toMatchObject({ startTime: '18:00', endTime: '15:00' });
  });

  it('leaves an event with neither a venue nor an address without one', () => {
    expect(savedAs('venue', draft({ venue: ' ', address: '' }), event).venue).toBeNull();
  });
});

describe('the clocks', () => {
  it('takes 02:30 for a start in the hour the clocks skip, and moves the end from there', () => {
    const { draft: next, changed } = startsAt(
      draft(),
      { date: '2027-03-28', time: '01:30' },
      LOCALE,
    );

    expect(next).toMatchObject({ startDate: '2027-03-28', startTime: '02:30' });
    expect(changed).toEqual({ starts: '02:30' });
  });

  it('keeps an hour that comes twice, and says nothing', () => {
    const moved = startsAt(draft(), { date: '2027-10-31', time: '01:30' }, LOCALE);

    expect(moved.draft.startTime).toBe('01:30');
    expect(moved.changed).toEqual({});
  });

  it('looks at both ends again in another zone', () => {
    const skipped = draft({ endDate: '2026-11-08', endTime: '02:30', zone: 'America/New_York' });

    expect(settledIn(skipped, ['starts', 'ends'], LOCALE).changed).toEqual({});
    const spring = draft({ endDate: '2027-03-14', endTime: '02:30', zone: 'America/New_York' });
    expect(settledIn(spring, ['starts', 'ends'], LOCALE).changed).toEqual({ ends: '03:30' });
  });
});

describe('what stops a save', () => {
  const wrong = (part: Part, change: Partial<Draft>, of = event) =>
    wrongsIn(part, draft(change), of).map(({ field, key }) => [field, key]);

  it.each([
    ['name', { name: ' ' }, ['name', 'eventForm.nameBlank']],
    ['name', { name: 'a'.repeat(121) }, ['name', 'eventForm.nameTooLong']],
    ['dates', { endDate: '2026-11-04' }, ['ends', 'eventForm.endBeforeStart']],
    ['venue', { venue: 'a'.repeat(400) }, ['venue', 'eventForm.venueNameTooLong']],
    ['venue', { address: 'a'.repeat(900) }, ['address', 'eventForm.venueAddressTooLong']],
    ['venue', { note: 'a'.repeat(501) }, ['note', 'eventForm.arrivalNoteTooLong']],
    ['hosts', { hosts: hosts('Ada', '') }, ['host2', 'eventHosts.blank']],
    ['hosts', { hosts: hosts('Ada', 'ada') }, ['host2', 'eventHosts.duplicate']],
    ['hosts', { hosts: hosts('a'.repeat(61)) }, ['host1', 'eventHosts.tooLong']],
  ] as const)('%s: %j', (part, change, says) => {
    expect(wrong(part, change)).toEqual([says]);
  });

  it('asks a live event’s last host for a name, and a draft’s for a name or its removal', () => {
    expect(wrong('hosts', { hosts: hosts('') })).toEqual([['host1', 'eventHosts.lastHostRefused']]);
    expect(wrong('hosts', { hosts: hosts('') }, TOLD.setup.event)).toEqual([
      ['host1', 'eventHosts.blank'],
    ]);
  });

  it('holds a part to its own fields', () => {
    expect(wrong('type', { name: '' })).toEqual([]);
    expect(wrong('name', { endDate: '2026-11-04' })).toEqual([]);
  });
});
