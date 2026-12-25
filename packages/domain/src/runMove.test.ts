import type { Schedule, ScheduleItem } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  moveChanges,
  movePlaces,
  moveRequest,
  moveOpened,
  moveStepOf,
  moveTrack,
  moveUpdated,
  movedOutside,
  offeredPlace,
  placeAmongTies,
  seenAgain,
  type MoveOpen,
  type MovePlace,
} from './runMove.ts';

function item(
  id: string,
  start: string,
  length: number | null,
  more: Partial<ScheduleItem> = {},
): ScheduleItem {
  return {
    id,
    title: id,
    startsAt: `2027-03-06T${start}:00+01:00`,
    startedAt: null,
    endedAt: null,
    skipped: false,
    day: '2027-03-06',
    lengthMinutes: length,
    place: null,
    ownerName: null,
    ownerRole: null,
    note: null,
    fixedTime: false,
    showToGuests: false,
    course: null,
    courseNotice: false,
    version: 1,
    ...more,
  };
}

const evening = (more: Record<string, Partial<ScheduleItem>> = {}): ScheduleItem[] => [
  item('Dinner', '19:00', 60, more.Dinner),
  item('Speeches', '20:00', 30, more.Speeches),
  item('First dance', '20:30', 15, more['First dance']),
  item('Cake', '20:45', 15, more.Cake),
];

/** Before the night starts, so expected times are the planned ones. */
const BEFORE = '2027-03-06T18:00:00+01:00';

const said = (changes: ReturnType<typeof moveChanges>): string[] =>
  changes.map((change) => `${change.title} ${change.from.slice(11)}→${change.to.slice(11)}`);

describe('Move on the run of show (sc-3894)', () => {
  it('places a later item after an earlier one and closes the span up behind it', () => {
    expect(
      said(moveChanges(evening(), 'Cake', { kind: 'after', id: 'Dinner', title: 'Dinner' })),
    ).toEqual(['Cake 20:45→20:00', 'Speeches 20:00→20:15', 'First dance 20:30→20:45']);
  });

  it('places an item after a later one, which moves earlier, and follows it', () => {
    expect(
      said(
        moveChanges(evening(), 'Speeches', {
          kind: 'after',
          id: 'First dance',
          title: 'First dance',
        }),
      ),
    ).toEqual(['First dance 20:30→20:00', 'Speeches 20:00→20:15']);
  });

  it('takes the first start To the start, and starts when the last ends To the end', () => {
    expect(said(moveChanges(evening(), 'Cake', { kind: 'start' }))).toEqual([
      'Cake 20:45→19:00',
      'Dinner 19:00→19:15',
      'Speeches 20:00→20:15',
      'First dance 20:30→20:45',
    ]);
    expect(said(moveChanges(evening(), 'Dinner', { kind: 'end' }))).toEqual([
      'Speeches 20:00→19:00',
      'First dance 20:30→19:30',
      'Cake 20:45→19:45',
      'Dinner 19:00→20:00',
    ]);
  });

  it('moves a 0-minute item alone, and never a fixed-time item', () => {
    const items = [...evening(), item('Toast', '21:00', 0)];
    expect(
      said(moveChanges(items, 'Toast', { kind: 'after', id: 'Dinner', title: 'Dinner' })),
    ).toEqual(['Toast 21:00→20:00']);
    expect(
      said(
        moveChanges(evening({ Speeches: { fixedTime: true } }), 'Cake', {
          kind: 'after',
          id: 'Dinner',
          title: 'Dinner',
        }),
      ),
    ).toEqual(['Cake 20:45→20:00', 'First dance 20:30→20:45']);
  });

  it('offers no place where nothing would change, and To the end for the last', () => {
    expect(movePlaces(evening(), 'First dance')).toEqual([
      { kind: 'start' },
      { kind: 'after', id: 'Dinner', title: 'Dinner' },
      { kind: 'end' },
    ]);
    expect(movePlaces(evening(), 'Cake').map((place) => place.kind)).toEqual([
      'start',
      'after',
      'after',
    ]);
  });

  it('offers a place that changes only the order', () => {
    const tied = [
      item('Dinner', '19:00', 60),
      item('Speeches', '20:00', 30),
      item('Toast', '20:00', 0, { id: 'a-toast', title: 'Toast' }),
      item('First dance', '20:30', 15),
    ];
    const afterDinner = { kind: 'after', id: 'Dinner', title: 'Dinner' } as const;
    expect(moveChanges(tied, 'a-toast', afterDinner)).toEqual([]);
    expect(movePlaces(tied, 'a-toast')).toContainEqual(afterDinner);
    expect(offeredPlace(tied, 'a-toast', afterDinner)).toEqual(afterDinner);
  });

  it('keeps the order the API lists among items that start together', () => {
    const tied = [
      item('Dinner', '19:00', 60),
      item('Toast', '20:00', 0, { id: 'z-toast', title: 'Toast' }),
      item('Speeches', '20:00', 30),
    ];
    expect(moveTrack(tied, 'Speeches').map((one) => one.title)).toEqual([
      'Dinner',
      'Toast',
      'Speeches',
    ]);
  });

  it('counts the place of an item among those on its track that start with it, as the API lists them', () => {
    const tied = [
      item('Dinner', '19:00', 60),
      item('Toast', '20:00', 0),
      item('Garden photos', '20:00', 0, { place: 'Garden' }),
      item('Speeches', '20:00', 30),
    ];
    expect(placeAmongTies(tied, 'Dinner')).toBe(0);
    expect(placeAmongTies(tied, 'Toast')).toBe(0);
    expect(placeAmongTies(tied, 'Speeches')).toBe(1);
    expect(placeAmongTies(tied, 'Garden photos')).toBe(0);
  });

  it('changes nothing for an item to follow that is no longer on the track', () => {
    expect(moveChanges(evening(), 'Cake', { kind: 'after', id: 'Gone', title: 'Gone' })).toEqual(
      [],
    );
  });

  it('keeps a chosen place only while Move still offers it', () => {
    const speeches = { kind: 'after', id: 'Speeches', title: 'Speeches' } as const;
    expect(offeredPlace(evening(), 'Cake', speeches)).toEqual(speeches);
    expect(
      offeredPlace(
        evening().filter((one) => one.id !== 'Speeches'),
        'Cake',
        speeches,
      ),
    ).toBeNull();
    expect(
      offeredPlace(
        evening({ 'First dance': { startedAt: '2027-03-06T20:31:00+01:00' } }),
        'Cake',
        speeches,
      ),
    ).toBeNull();
  });

  it('offers places only from the last started item on, and none to an item it passed over', () => {
    const items = evening({ Speeches: { startedAt: '2027-03-06T20:02:00+01:00' } });
    expect(movePlaces(items, 'Dinner')).toEqual([]);
    expect(movePlaces(items, 'Speeches')).toEqual([]);
    expect(movePlaces(items, 'Cake')).toEqual([
      { kind: 'after', id: 'Speeches', title: 'Speeches' },
    ]);
  });

  it('names each change that would start outside the event or past 05:00', () => {
    const schedule = {
      timeZone: 'Africa/Lagos',
      earliest: '2027-03-06T04:00:00+01:00',
      latest: '2027-03-06T21:30:00+01:00',
      itemsMaximum: 200,
      items: evening(),
    } satisfies Schedule;
    const dinner = schedule.items[0] as ScheduleItem;
    const changes = moveChanges(schedule.items, 'Dinner', { kind: 'end' });

    expect(movedOutside(schedule, dinner, changes)).toEqual([]);
    expect(
      movedOutside({ ...schedule, latest: '2027-03-06T19:50:00+01:00' }, dinner, changes).map(
        (one) => one.id,
      ),
    ).toEqual(['Dinner']);
  });

  it('sends every item on the track with the version it was worked out from', () => {
    expect(
      moveRequest(evening(), 'Cake', { kind: 'after', id: 'Dinner', title: 'Dinner' }),
    ).toEqual({
      place: { to: 'after', after: 'Dinner' },
      seen: ['Dinner', 'Speeches', 'First dance', 'Cake'].map((id) => ({ id, version: 1 })),
    });
  });

  it('flags a fixed item that the moved item now starts with and runs ahead of', () => {
    const items = evening({ 'First dance': { fixedTime: true } });
    const schedule: Schedule = {
      timeZone: 'Africa/Lagos',
      earliest: '2027-03-06T04:00:00+01:00',
      latest: '2027-03-07T05:00:00+01:00',
      itemsMaximum: 200,
      items,
    };
    const step = moveStepOf(
      schedule,
      moveOpened(items, 'Cake', { kind: 'after', id: 'Speeches', title: 'Speeches' }, BEFORE),
    );

    expect(step?.kind === 'changes' ? said(step.changes) : step).toEqual(['Cake 20:45→20:30']);
    expect(
      step?.kind === 'changes'
        ? step.collisions.map((one) => `${one.before.id} → ${one.fixed.id}`)
        : step,
    ).toEqual(['Cake → First dance']);
  });

  describe('with Dinner running late and Speeches already running into First dance', () => {
    const LATE_AT = '2027-03-06T19:30:00+01:00';
    const late = (extra: ScheduleItem[]): Schedule => ({
      timeZone: 'Africa/Lagos',
      earliest: '2027-03-06T04:00:00+01:00',
      latest: '2027-03-07T05:00:00+01:00',
      itemsMaximum: 200,
      items: [
        ...evening({
          Dinner: { startedAt: '2027-03-06T19:20:00+01:00' },
          'First dance': { fixedTime: true },
        }),
        ...extra,
      ],
    });
    const flagged = (schedule: Schedule, id: string, place: MovePlace): string[] | null => {
      const step = moveStepOf(schedule, moveOpened(schedule.items, id, place, LATE_AT));

      return step?.kind === 'changes'
        ? step.collisions.map((one) => `${one.before.id} → ${one.fixed.id}`)
        : null;
    };

    it('does not repeat that overrun beside a move that changes only the order', () => {
      const schedule = late([item('Sparklers', '20:45', null)]);
      const step = moveStepOf(
        schedule,
        moveOpened(
          schedule.items,
          'Sparklers',
          {
            kind: 'after',
            id: 'First dance',
            title: 'First dance',
          },
          LATE_AT,
        ),
      );

      expect(step).toMatchObject({ kind: 'changes', changes: [], collisions: [] });
    });

    it('does not repeat it for a move that leaves it as long as it was', () => {
      expect(
        flagged(late([item('Toast', '21:00', 0), item('Bouquet toss', '21:00', 10)]), 'Cake', {
          kind: 'after',
          id: 'Toast',
          title: 'Toast',
        }),
      ).toEqual([]);
    });

    it('flags the moved item that now runs into First dance in its place', () => {
      expect(
        flagged(late([]), 'Cake', { kind: 'after', id: 'Speeches', title: 'Speeches' }),
      ).toEqual(['Cake → First dance']);
    });

    it('flags the overrun again when the move makes it longer', () => {
      expect(
        flagged(late([item('Bouquet toss', '21:00', 10)]), 'Bouquet toss', {
          kind: 'after',
          id: 'Dinner',
          title: 'Dinner',
        }),
      ).toEqual(['Speeches → First dance']);
    });

    it('does not flag it under Speeches when a no-length item directly ahead of First dance moves away', () => {
      const schedule = late([item('Sparklers', '20:20', null)]);

      expect(flagged(schedule, 'Sparklers', { kind: 'end' })).toEqual([]);
    });

    it('does not flag it when the move makes it shorter', () => {
      const schedule: Schedule = {
        ...late([]),
        items: [
          item('Dinner', '19:00', 60, { startedAt: '2027-03-06T19:20:00+01:00' }),
          item('Toast', '20:00', 10),
          item('Speeches', '20:10', 30),
          item('First dance', '20:40', 15, { fixedTime: true }),
        ],
      };

      expect(flagged(schedule, 'Toast', { kind: 'end' })).toEqual([]);
    });
  });

  describe('with Dinner still running past its length', () => {
    const schedule: Schedule = {
      timeZone: 'Africa/Lagos',
      earliest: '2027-03-06T04:00:00+01:00',
      latest: '2027-03-07T05:00:00+01:00',
      itemsMaximum: 200,
      items: [
        item('Dinner', '19:00', 30, { startedAt: '2027-03-06T19:00:00+01:00' }),
        item('Speeches', '19:30', 10),
        item('First dance', '20:00', 15, { fixedTime: true }),
        item('Cake', '20:15', 10),
      ],
    };
    const afterDinner: MovePlace = { kind: 'after', id: 'Dinner', title: 'Dinner' };
    const flagged = (open: MoveOpen): string[] | null => {
      const step = moveStepOf(schedule, open);

      return step?.kind === 'changes'
        ? step.collisions.map((one) => `${one.before.id} → ${one.fixed.id}`)
        : null;
    };

    it('judges the move at the time its place was chosen, and holds that while it stays open', () => {
      const open = moveOpened(schedule.items, 'Cake', afterDinner, '2027-03-06T19:40:00+01:00');

      expect(flagged(open)).toEqual([]);
      expect(moveUpdated(schedule, open, '2027-03-06T19:50:00+01:00')).toBe(open);
      expect(flagged(open)).toEqual([]);
    });

    it('counts Dinner through the time the place is chosen again', () => {
      expect(
        flagged(moveOpened(schedule.items, 'Cake', afterDinner, '2027-03-06T19:50:00+01:00')),
      ).toEqual(['Speeches → First dance']);
    });

    it('reads the clock again when a schedule change refreshes the preview', () => {
      const open = moveOpened(schedule.items, 'Cake', afterDinner, '2027-03-06T19:40:00+01:00');
      const changed = {
        ...schedule,
        items: schedule.items.map((one) => (one.id === 'Cake' ? { ...one, version: 2 } : one)),
      };
      const updated = moveUpdated(changed, open, '2027-03-06T19:50:00+01:00');

      expect(updated?.now).toBe('2027-03-06T19:50:00+01:00');
      expect(
        updated == null ? null : seenAgain(changed.items, open, '2027-03-06T19:55:00+01:00').now,
      ).toBe('2027-03-06T19:55:00+01:00');
    });
  });

  describe('an open Move when the schedule changes under it', () => {
    const on = (items: ScheduleItem[]): Schedule => ({
      timeZone: 'Africa/Lagos',
      earliest: '2027-03-06T04:00:00+01:00',
      latest: '2027-03-07T05:00:00+01:00',
      itemsMaximum: 200,
      items,
    });
    const open = moveOpened(evening(), 'Dinner', { kind: 'end' }, BEFORE);

    it('stays as it is while its track has not changed', () => {
      expect(moveUpdated(on(evening()), open, BEFORE)).toBe(open);
    });

    it('is marked stale, not closed, when a start takes its last place away', () => {
      const now = on(evening({ Cake: { startedAt: '2027-03-06T20:45:00+01:00', version: 2 } }));
      const updated = moveUpdated(now, open, BEFORE);

      expect(updated).toMatchObject({ id: 'Dinner', stale: true, offline: false });
      expect(updated == null ? null : moveStepOf(now, updated)).toEqual({
        kind: 'places',
        places: [],
        changed: true,
      });
    });

    it('stays open on its title once its item is deleted, leaving to the item that followed it', () => {
      const now = on(evening().slice(1));
      const marked = moveUpdated(now, open, BEFORE);

      expect(marked).toMatchObject({ title: 'Dinner', stale: true });
      expect(marked == null ? null : moveUpdated(now, marked, BEFORE)).toBe(marked);
      expect(marked == null ? null : moveStepOf(now, marked)).toEqual({
        kind: 'deleted',
        title: 'Dinner',
        back: 'Speeches',
      });
    });

    it('leaves a deleted last item to the one before it, and a lone one to nothing', () => {
      const last = moveOpened(evening(), 'Cake', null, BEFORE);
      const withoutCake = on(evening().filter((one) => one.id !== 'Cake'));

      expect(moveStepOf(withoutCake, last)).toMatchObject({ kind: 'deleted', back: 'First dance' });
      expect(moveStepOf(on([]), last)).toMatchObject({
        kind: 'deleted',
        title: 'Cake',
        back: null,
      });
    });
  });
});
