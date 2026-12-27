import { describe, expect, it } from 'vitest';

import { type CrewItem } from '@soirely/api-client';

import { crewDayName, crewTime, underTitle } from '../routes/crew/crew.ts';
import { CREW_STATES, type CrewStateName, crewPage } from './crewLinks.ts';
import { sampleItems } from './schedule.ts';

function days(state: CrewStateName, over = {}) {
  const shown = crewPage({ ...CREW_STATES[state], ...over });

  if (shown.kind !== 'order') throw new Error('expected an order');

  return shown.days;
}

function row(state: CrewStateName, id: string): CrewItem {
  const found = days(state)
    .flatMap((one) => one.items)
    .find((one) => one.id === id);

  if (found == null) throw new Error(`no ${id}`);

  return found;
}

describe('the crew page', () => {
  it('shows every item, hidden from guests, unowned, done and skipped ones included', () => {
    const ids = days('skipped').flatMap((one) => one.items.map((item) => item.id));

    expect([...ids].sort()).toEqual(
      sampleItems()
        .map((one) => one.id)
        .sort(),
    );
    expect(row('skipped', 'speeches').state).toBe('skipped');
    expect(row('skipped', 'entrance').state).toBe('done');
  });

  it('answers no owner name, note, guest flag or lateness', () => {
    expect(Object.keys(row('live', 'photos')).sort()).toEqual([
      'id',
      'lengthMinutes',
      'place',
      'role',
      'startsAt',
      'state',
      'title',
    ]);
  });

  it('is one list per event day across places, a start past midnight under the day before', () => {
    const [thursday, friday] = days('before');

    expect(thursday?.day).toBe('2026-11-05');
    expect(friday?.items.map((one) => one.place).filter((one) => one != null)).toContain('Garden');
    expect(friday?.items.at(-1)?.id).toBe('late');
    expect(crewTime(friday?.items.at(-1) as CrewItem, '2026-11-06', 'en-GB')).toBe('Sat 00:30');
  });

  it('marks each running item, two at once', () => {
    const on = days('live')
      .flatMap((one) => one.items)
      .filter((one) => one.state === 'now');

    expect(on.map((one) => one.id).sort()).toEqual(['photos', 'reception']);
  });

  it('rounds down to 5 minutes during the event: 19:22 reads 19:20', () => {
    expect(row('rounded', 'speeches').startsAt).toBe('2026-11-06T19:20');
  });

  it('sorts before it rounds, so 19:21 comes before 19:24 though both read 19:20', () => {
    const items = sampleItems().filter((one) => ['dinner', 'speeches'].includes(one.id));
    const friday = days('rounded', {
      items,
      marks: {
        dinner: { started: '2026-11-06T19:24' },
        speeches: { started: '2026-11-06T19:21' },
      },
    })[0];

    expect(friday?.items.map((one) => [one.id, one.startsAt.slice(11)])).toEqual([
      ['speeches', '19:20'],
      ['dinner', '19:20'],
    ]);
  });

  it('shows the planned start as planned before the event', () => {
    const items = sampleItems().map((one) =>
      one.id === 'dinner' ? { ...one, starts: '2026-11-06T17:32' } : one,
    );
    const dinner = days('before', { items })[1]?.items.find((one) => one.id === 'dinner');

    expect(dinner?.startsAt).toBe('2026-11-06T17:32');
  });

  it('leaves out a missing place or role with its dot', () => {
    expect(underTitle(row('live', 'photos'))).toBe('Garden · Photographer');
    expect(underTitle(row('sparse', 'photos'))).toBe('Photographer');
    expect(underTitle(row('sparse', 'entrance'))).toBe('Ballroom');
    expect(underTitle(row('sparse', 'dinner'))).toBe('');
  });

  it('is empty, not gone, once the schedule is cleared', () => {
    expect(days('empty')).toEqual([]);
  });

  it('says nothing of the event once replaced, Finished or called off', () => {
    expect(crewPage(CREW_STATES.replaced)).toEqual({ kind: 'gone' });
    expect(crewPage(CREW_STATES.ended)).toEqual({ kind: 'gone' });
  });

  it('names a day in the reader’s language', () => {
    expect(crewDayName('2026-11-06', 'en-GB')).toBe('Friday 6 November');
    expect(crewDayName('2026-11-06', 'fr-FR')).toBe('Vendredi 6 novembre');
  });

  it.each([
    ['live', '2026-11-06'],
    ['afterMidnight', '2026-11-06'],
    ['before', null],
    ['oneDay', null],
    ['noHeading', null],
    ['empty', null],
  ] as const)('opens at the current event day, or the top: %s', (state, day) => {
    const shown = crewPage(CREW_STATES[state]);

    expect(shown.kind === 'order' && shown.opensAt).toBe(day);
  });

  it('shows Now, Done and Skipped in one order', () => {
    const states = days('marks').flatMap((one) => one.items.map((item) => item.state));

    expect(new Set(states)).toEqual(new Set(['now', 'done', 'skipped', 'ahead']));
  });
});
