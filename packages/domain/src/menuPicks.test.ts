import {
  ApiError,
  type EventPicks,
  type MenuDish,
  type PickableGuest,
  type PicksCourse,
  type PicksWaiting,
} from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  courseHostCount,
  defaultedOn,
  goesBackTo,
  hostCount,
  leadsOwing,
  leadsToWriteTo,
  pressWriteToThem,
  showsDefaulted,
  waitingSplit,
  writesFromPicks,
} from './menuPicks.ts';

const course = (over: Partial<PicksCourse> = {}): PicksCourse => ({
  id: 'main',
  name: 'Main course',
  asksNothing: false,
  skippable: true,
  closed: false,
  default: null,
  rows: [],
  kitchen: 0,
  skipped: 0,
  needsHost: 0,
  notChosen: 0,
  menuChanged: 0,
  menuChangedAllergen: 0,
  room: 48,
  answered: 0,
  ...over,
});

const row = (id: string, kind: 'dish' | 'variant', chosen: number, defaulted: number) => ({
  id,
  kind,
  name: id,
  dish: kind === 'dish' ? null : 'jollof',
  for: null,
  allergens: [],
  chosen,
  defaulted,
  holders: null,
});

describe('Needs the host', () => {
  it('counts a person a menu change flagged for an added allergen, though the course counts them as Menu changed', () => {
    const main = course({ needsHost: 1, menuChanged: 2, menuChangedAllergen: 1 });

    expect(courseHostCount(main)).toBe(2);
    expect(hostCount({ courses: [main, course({ id: 'starter' })] } as never)).toBe(2);
  });
});

describe('a course with a default', () => {
  it('counts the defaulted beside the chosen, from its dish rows alone', () => {
    const main = course({
      rows: [
        row('jollof', 'dish', 14, 2),
        row('chicken', 'variant', 9, 2),
        row('fish', 'dish', 6, 1),
      ],
    });

    expect(defaultedOn(main)).toBe(3);
    expect(showsDefaulted(main)).toBe(true);
  });

  it('shows the Defaulted column once it has a default, before anyone is given it', () => {
    const before = course({
      default: { dish: 'jollof', variant: null, options: [], chooseBy: '2027-05-28' },
    });

    expect(showsDefaulted(before)).toBe(true);
    expect(showsDefaulted(course())).toBe(false);
  });
});

describe('Who hasn’t picked', () => {
  const waiting: PicksWaiting[] = [
    {
      id: 'p1',
      replier: 'Kojo Asante',
      people: [
        { id: 'kojo', name: 'Kojo Asante', courses: ['main'], changed: [], excluded: [] },
        {
          id: 'bea',
          name: 'Bea Mensah',
          courses: ['main', 'dessert'],
          changed: [],
          excluded: [{ course: 'main', reason: 'vegetarian' }],
        },
      ],
    },
    {
      id: 'p2',
      replier: 'Nadia Petrova',
      people: [
        {
          id: 'nadia',
          name: 'Nadia Petrova',
          courses: ['main'],
          changed: [],
          excluded: [{ course: 'main', reason: 'other' }],
        },
      ],
    },
  ];

  it('lists the people never given the default first, apart from the parties', () => {
    const { never, parties } = waitingSplit(waiting);

    expect(never.map((one) => one.id)).toEqual(['bea', 'nadia']);
    expect(parties).toEqual([{ ...waiting[0], people: [waiting[0]?.people[0]] }]);
  });
});

describe('Choose who gets it, taken back', () => {
  const dish: MenuDish = {
    id: 'jollof',
    name: 'Jollof rice',
    description: null,
    allergens: [],
    diets: [],
    libraryDishId: null,
    picked: true,
    variants: [
      {
        id: 'full',
        name: 'Full bowl',
        for: 'everyone',
        allergens: ['celery'],
        diets: [],
        picked: true,
      },
      {
        id: 'kids',
        name: 'Children’s portion',
        for: 'children',
        allergens: [],
        diets: [],
        picked: true,
      },
    ],
    choices: [],
    offered: true,
    items: [],
  };

  it('goes back to not chosen on a course that asks guests something', () => {
    expect(goesBackTo(course(), dish, { allergens: [] })).toEqual({ kind: 'notChosen' });
  });

  it('goes back to the Everyone variant on a course that asks nothing', () => {
    expect(goesBackTo(course({ asksNothing: true }), dish, { allergens: [] })).toEqual({
      kind: 'dish',
      name: 'Full bowl',
    });
  });

  it('goes to Needs the host when the Everyone variant rules them out too', () => {
    expect(goesBackTo(course({ asksNothing: true }), dish, { allergens: ['celery'] })).toEqual({
      kind: 'needsHost',
    });
  });
});

describe('Write to them (sc-216604)', () => {
  const person = (id: string, courses: string[], changed: string[] = []) => ({
    id,
    name: id,
    courses,
    changed: changed.map((one) => ({ course: one, picked: 'Chin chin' })),
    excluded: [],
  });
  const picks = {
    courses: [
      course({ id: 'starter', closed: true }),
      course({ id: 'main' }),
      course({ id: 'dessert' }),
      course({ id: 'cake', asksNothing: true }),
    ],
    waiting: [
      {
        id: 'bisi',
        replier: 'Bisi Adewale',
        people: [person('bisi', ['main', 'dessert']), person('femi', ['main', 'dessert'])],
      },
      { id: 'lucia', replier: 'Lucía Ortega', people: [person('mateo', ['dessert'])] },
      { id: 'camille', replier: 'Camille Dubois', people: [person('hugo', ['starter'])] },
      { id: 'kwame', replier: 'Kwame Mensah', people: [person('kwame', [], ['dessert'])] },
      { id: 'ada', replier: 'Ada Obi', people: [person('ada', ['cake'])] },
    ],
  };

  it('chooses each party’s lead once, for the picks guests can still make', () => {
    expect(leadsOwing(picks, null)).toEqual(['bisi', 'lucia', 'kwame']);
    expect(leadsOwing(picks, 'main')).toEqual(['bisi']);
    expect(leadsOwing(picks, 'dessert')).toEqual(['bisi', 'lucia', 'kwame']);
    expect(leadsOwing(picks, 'starter')).toEqual([]);
  });

  it('chooses nobody without the names', () => {
    expect(leadsOwing({ ...picks, waiting: null }, null)).toEqual([]);
  });

  it('leaves out a lead Choose guests does not list, such as a walk-in', () => {
    expect(leadsToWriteTo(picks, null, [{ id: 'kwame' }, { id: 'bisi' }])).toEqual([
      'bisi',
      'kwame',
    ]);
  });

  it('needs messages.manage and an event that can send', () => {
    const event = {
      permissions: ['messages.manage'],
      phase: 'live',
      concludedAt: null,
      endsAt: '2027-06-01T22:00:00Z',
    };
    const now = new Date('2027-07-15T12:00:00Z');

    expect(writesFromPicks(event, now)).toBe(true);
    expect(writesFromPicks({ ...event, permissions: ['guests.manage'] }, now)).toBe(false);
    expect(writesFromPicks({ ...event, phase: 'draft' }, now)).toBe(false);
    expect(writesFromPicks({ ...event, phase: 'finished' }, now)).toBe(false);
  });

  describe('pressed', () => {
    const now = new Date('2027-05-15T12:00:00Z');
    const fresh = picks as unknown as EventPicks;
    const guests = [{ id: 'bisi' }, { id: 'kwame' }] as PickableGuest[];
    const event = {
      permissions: ['messages.manage'],
      phase: 'live',
      concludedAt: null,
      endsAt: '2027-06-01T22:00:00Z',
    };

    it('writes to the leads still owing, on the course it was pressed for', async () => {
      const read = async () => [fresh, guests, event] as const;

      expect(await pressWriteToThem(read, null, now)).toEqual({
        kind: 'write',
        leads: ['bisi', 'kwame'],
      });
      expect(await pressWriteToThem(read, 'main', now)).toEqual({ kind: 'write', leads: ['bisi'] });
    });

    it('writes to nobody once the last party has picked, and hands back what was read', async () => {
      const done = { ...fresh, waiting: [] };

      expect(await pressWriteToThem(async () => [done, guests, event], null, now)).toEqual({
        kind: 'nobody',
        withdrawn: false,
        picks: done,
        guests,
      });
    });

    it('is withdrawn when the event no longer lets them write, though picks are owed', async () => {
      const read = async () => [fresh, guests, { ...event, permissions: [] }] as const;

      expect(await pressWriteToThem(read, null, now)).toMatchObject({
        kind: 'nobody',
        withdrawn: true,
      });
    });

    it.each([
      [403, 'refused'],
      [404, 'refused'],
      [500, 'failed'],
    ])('on a %i answer it is %s', async (status, kind) => {
      const read = async () => {
        throw new ApiError({ type: 'about:blank', title: 'No', status, code: 'no' } as never);
      };

      expect(await pressWriteToThem(read, null, now)).toEqual({ kind });
    });

    it('fails when Soirely was never reached', async () => {
      const read = async () => {
        throw new TypeError('Network request failed');
      };

      expect(await pressWriteToThem(read, null, now)).toEqual({ kind: 'failed' });
    });
  });
});
