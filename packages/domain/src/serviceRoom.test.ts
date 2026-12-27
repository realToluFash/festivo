import { describe, expect, it } from 'vitest';

import {
  type ServiceRoom,
  type ServiceRoomTable,
  courseRelation,
  fireTargets,
  refusedInScope,
  roomControls,
  shownCues,
  steppableCourses,
  steppedSuggestAt,
} from './serviceRoom.ts';

const A = { id: 'sa', name: 'A' };

function table(key: string, extra: Partial<ServiceRoomTable> = {}): ServiceRoomTable {
  return { key, kind: 'table', name: key, seats: [], section: A, seated: 4, fired: {}, ...extra };
}

function room(extra: Partial<ServiceRoom> = {}): ServiceRoom {
  return {
    phase: 'on',
    startedAt: '2027-03-06T19:00:00.000+00:00',
    endedAt: null,
    course: { id: 'main', name: 'Main', number: 2, since: '2027-03-06T19:30:00.000+00:00' },
    courses: [
      {
        id: 'starter',
        name: 'Starter',
        number: 1,
        suggestAt: 80,
        firedAt: '2027-03-06T19:00:00.000+00:00',
      },
      {
        id: 'main',
        name: 'Main',
        number: 2,
        suggestAt: 80,
        firedAt: '2027-03-06T19:30:00.000+00:00',
      },
      { id: 'dessert', name: 'Dessert', number: 3, suggestAt: 80, firedAt: null },
    ],
    tables: [
      table('t1', { fired: { main: '2027-03-06T19:30:00.000+00:00' } }),
      table('t2'),
      table('t3', { seated: 0 }),
      table('t4', { section: null }),
    ],
    sections: [A],
    suggestion: null,
    prompt: null,
    ...extra,
  };
}

const NOW = new Date('2027-03-06T20:00:00Z');

describe('roomControls', () => {
  it('offers Start service before service, or says a menu is needed', () => {
    expect(roomControls(room({ phase: 'notStarted', course: null }), true)).toMatchObject({
      start: true,
      noMenu: false,
    });
    expect(
      roomControls(room({ phase: 'notStarted', course: null, courses: [] }), true),
    ).toMatchObject({ start: false, noMenu: true });
  });

  it('offers Start service only while the event is Happening now or Paused', () => {
    expect(roomControls(room({ phase: 'notStarted', course: null }), true, false).start).toBe(
      false,
    );
  });

  it('puts End service in Next course’s place on the last course', () => {
    expect(roomControls(room(), true)).toMatchObject({ fire: true, next: true, end: false });
    const last = room({ course: { id: 'dessert', name: 'Dessert', number: 3, since: '' } });
    expect(roomControls(last, true)).toMatchObject({ fire: true, next: false, end: true });
  });

  it('draws nothing without service.manage, or once service has ended', () => {
    expect(Object.values(roomControls(room(), false)).some(Boolean)).toBe(false);
    expect(Object.values(roomControls(room({ phase: 'ended' }), true)).some(Boolean)).toBe(false);
  });
});

describe('fireTargets', () => {
  it('leaves out a table already fired for the course and one with no one seated', () => {
    expect(fireTargets(room(), 'main', { kind: 'all' }).map((t) => t.key)).toEqual(['t2', 't4']);
    expect(refusedInScope(room(), 'main', { kind: 'all' }).map((t) => t.key)).toEqual(['t3']);
  });

  it('reaches a table in no section only through All tables or Choose tables', () => {
    expect(fireTargets(room(), 'main', { kind: 'section', id: 'sa' }).map((t) => t.key)).toEqual([
      't2',
    ]);
    expect(fireTargets(room(), 'main', { kind: 'choose' }, ['t4', 't1']).map((t) => t.key)).toEqual(
      ['t4'],
    );
  });
});

describe('courseRelation', () => {
  it('places each course against the room’s', () => {
    expect(['starter', 'main', 'dessert'].map((id) => courseRelation(room(), id))).toEqual([
      'earlier',
      'current',
      'later',
    ]);
  });
});

describe('shownCues', () => {
  const suggestion = {
    course: { id: 'dessert', name: 'Dessert' },
    after: { id: 'main', name: 'Main' },
    served: 3,
    of: 4,
    heldUntil: null,
  };
  const prompt = {
    course: { id: 'dessert', name: 'Dessert' },
    item: { id: 'i', title: 'Speeches' },
  };

  it('shows only the prompt while both name the same course', () => {
    const cues = shownCues(room({ suggestion, prompt }), { manage: true, online: true, now: NOW });
    expect([cues.prompt?.course.id, cues.suggestion]).toEqual(['dessert', null]);
  });

  it('holds the suggestion back until its time, and says when it comes back', () => {
    const held = room({
      suggestion: { ...suggestion, heldUntil: '2027-03-06T20:05:00.000+00:00' },
    });
    expect(shownCues(held, { manage: true, online: true, now: NOW })).toMatchObject({
      suggestion: null,
      held: { course: 'Dessert' },
    });
    expect(
      shownCues(held, { manage: true, online: true, now: new Date('2027-03-06T20:05:01Z') })
        .suggestion?.course.id,
    ).toBe('dessert');
  });

  it('hides both offline and without service.manage', () => {
    expect(
      shownCues(room({ suggestion, prompt }), { manage: true, online: false, now: NOW }),
    ).toEqual({ prompt: null, suggestion: null, held: null });
    expect(
      shownCues(room({ suggestion, prompt }), { manage: false, online: true, now: NOW }),
    ).toEqual({ prompt: null, suggestion: null, held: null });
  });
});

describe('thresholds', () => {
  it('steps courses not yet fired between 50% and 100% by 10', () => {
    expect(steppableCourses(room()).map((c) => c.id)).toEqual(['dessert']);
    expect([steppedSuggestAt(50, -1), steppedSuggestAt(80, 1), steppedSuggestAt(100, 1)]).toEqual([
      50, 90, 100,
    ]);
  });
});
