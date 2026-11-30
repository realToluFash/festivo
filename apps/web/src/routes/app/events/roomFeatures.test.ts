import {
  SEATING_LIMITS,
  type RoomFeature,
  type SeatingNotes,
  type SeatingPlan,
  type SeatingTable,
} from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.ts';
import {
  checkNeed,
  exitDistanceWords,
  exitLimitWords,
  featureInside,
  featureMovedTo,
  featureNameError,
  featureResized,
  featureTurned,
  nearestExitCm,
  needWords,
} from './roomFeatures.ts';
import { lengthWords } from './seatingUnits.ts';
import { brokenNotes } from './seatingNotes.ts';

const t = i18next.getFixedT('en');
const METRIC = { system: 'metric', locale: 'en' } as const;

function feature(over: Partial<RoomFeature> = {}): RoomFeature {
  return {
    id: 'f1',
    kind: 'exit',
    name: null,
    shape: 'rectangle',
    widthCm: 160,
    lengthCm: 30,
    rotation: 0,
    xCm: 1000,
    yCm: 15,
    version: 1,
    changedBy: null,
    ...over,
  };
}

function table(over: Partial<SeatingTable> = {}): SeatingTable {
  return {
    id: 't1',
    name: 'Table 1',
    sectionId: null,
    shape: 'round',
    seats: 10,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: 1000,
    yCm: 800,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
    ...over,
  };
}

function plan(tables: SeatingTable[], features: RoomFeature[], seatedAt = 't1'): SeatingPlan {
  return {
    widthCm: 2400,
    lengthCm: 1800,
    tables,
    rows: [],
    singleSeats: [],
    features,
    guests: [
      {
        id: 'sofia',
        fullName: 'Sofia Rossi',
        leadId: null,
        position: 1,
        reply: 'coming',
        groupId: null,
        groupName: null,
        seat: { kind: 'table', id: seatedAt, seat: 3 },
      },
    ],
  } as unknown as SeatingPlan;
}

const book = (access: SeatingNotes['guests'][number]['access']): SeatingNotes => ({
  notes: [],
  guests: [{ id: 'sofia', fullName: 'Sofia Rossi', access }],
});

describe('Near an exit (sc-4010)', () => {
  it('measures edge to edge, from the table top to the exit', () => {
    const room = plan([table({ yCm: 30 + 90 + 500 })], [feature()]);
    const item = { kind: 'table' as const, one: room.tables[0]! };

    expect(nearestExitCm(room, item, 3)).toBeCloseTo(500, 0);
  });

  it('keeps the need at 5 m exactly and breaks it just past', () => {
    const at = plan([table({ yCm: 30 + 90 + 500 })], [feature()]);
    const past = plan([table({ yCm: 30 + 90 + 501 })], [feature()]);

    expect(checkNeed(t, at, 'sofia', 'near_exit', 'metric', 'en').state).toBe('kept');
    expect(checkNeed(t, past, 'sofia', 'near_exit', 'metric', 'en')).toMatchObject({
      state: 'broken',
      line: 'Needs a seat near an exit · nearest exit 5.1 m from Table 1',
    });
  });

  it('says no exits are drawn when the room has none', () => {
    expect(checkNeed(t, plan([table()], []), 'sofia', 'near_exit', 'metric', 'en').line).toBe(
      'Needs a seat near an exit · No exits are drawn',
    );
  });

  it('measures from the nearest of several exits, and ignores the other kinds', () => {
    const room = plan(
      [table({ xCm: 200, yCm: 900 })],
      [
        feature(),
        feature({ id: 'f2', xCm: 15, yCm: 900, rotation: 90 }),
        feature({ id: 'f3', kind: 'stage', xCm: 400, yCm: 900 }),
      ],
    );

    expect(checkNeed(t, room, 'sofia', 'near_exit', 'metric', 'en').state).toBe('kept');
  });

  it('rounds up, to a tenth under 10 m and whole metres or feet past it', () => {
    expect(exitDistanceWords(501, 'metric', 'en')).toBe('5.1 m');
    expect(exitDistanceWords(900, 'metric', 'en')).toBe('9 m');
    expect(exitDistanceWords(1401, 'metric', 'en')).toBe('15 m');
    expect(exitDistanceWords(549, 'us', 'en')).toBe('19 ft');
  });

  it("names the near-exit limit in the plan's units, never past the check's edge", () => {
    expect(
      t('seating.featureExitNear', { distance: exitLimitWords(500, 'metric', 'en') }),
    ).toContain('within 5 m of');
    expect(t('seating.featureExitNear', { distance: exitLimitWords(500, 'us', 'en') })).toContain(
      'within 16 ft of',
    );

    const at16ft = plan([table({ yCm: 30 + 90 + 16 * 30.48 })], [feature()]);
    const past = plan([table({ yCm: 30 + 90 + 513 })], [feature()]);

    expect(checkNeed(t, at16ft, 'sofia', 'near_exit', 'us', 'en').state).toBe('kept');
    expect(checkNeed(t, past, 'sofia', 'near_exit', 'us', 'en')).toMatchObject({
      state: 'broken',
      line: 'Needs a seat near an exit · nearest exit 17 ft from Table 1',
    });
  });
});

describe('Space for a wheelchair (sc-4010)', () => {
  it('is kept in a wheelchair space and broken in a chair', () => {
    const space = plan([table({ wheelchairSpaces: [3] })], []);
    const chair = plan([table({ name: 'Table 6' })], []);

    expect(checkNeed(t, space, 'sofia', 'wheelchair_space', 'metric', 'en').state).toBe('kept');
    expect(checkNeed(t, chair, 'sofia', 'wheelchair_space', 'metric', 'en').line).toBe(
      'Needs space for a wheelchair · Seated in a chair at Table 6',
    );
  });

  it('waits while the guest has no seat', () => {
    const room = { ...plan([table()], []), guests: [] } as SeatingPlan;

    expect(checkNeed(t, room, 'sofia', 'wheelchair_space', 'metric', 'en').state).toBe('waiting');
  });

  it("names each need as the guest form does, in a guest's Access needs", () => {
    expect(needWords(t, 'wheelchair_space')).toBe('Space for a wheelchair at the table');
    expect(needWords(t, 'near_exit')).toBe('A seat near an exit');
  });
});

describe("A feature's size line (sc-4010)", () => {
  it('reads a part metre in hundredths, and a whole metre bare', () => {
    const size = (cm: number) =>
      lengthWords(t, 'en', cm, 'metric', { hundredths: true }).replaceAll('\u00a0', ' ');

    expect([size(300), size(80), size(150), size(30)]).toEqual([
      '3 m',
      '0.80 m',
      '1.50 m',
      '0.30 m',
    ]);
  });
});

describe('A broken need among the notes (sc-4010)', () => {
  it('joins the notes after Together and Apart, named for its guest, and updates when the exit moves', () => {
    const far = plan([table()], [feature()]);
    const near = plan([table()], [feature({ yCm: 800 - 90 - 15 - 100 })]);

    expect(brokenNotes(t, far, book(['near_exit']), METRIC).map((one) => one.words)).toEqual([
      'Sofia Rossi: Needs a seat near an exit · nearest exit 6.8 m from Table 1',
    ]);
    expect(brokenNotes(t, near, book(['near_exit']), METRIC)).toEqual([]);
  });

  it('never counts a guest without the need', () => {
    expect(brokenNotes(t, plan([table()], []), book([]), METRIC)).toEqual([]);
  });
});

describe('A feature on the plan (sc-4010)', () => {
  const room = { widthCm: 2400, lengthCm: 1800 };

  it('stops a move at the wall', () => {
    expect(featureMovedTo(feature({ kind: 'bar', widthCm: 300 }), room, [-50, 900])).toEqual([
      150, 900,
    ]);
  });

  it('refuses a turn that would cross the wall', () => {
    const stage = feature({ kind: 'stage', widthCm: 600, lengthCm: 300, xCm: 300, yCm: 150 });

    expect(featureTurned(stage, room, false)).toBeNull();
    expect(featureTurned({ ...stage, xCm: 1200, yCm: 900 }, room, true)).toBe(345);
  });

  it('resizes about its centre from 30 cm, never past the walls', () => {
    const pillar = feature({
      kind: 'pillar',
      shape: 'oval',
      widthCm: 50,
      lengthCm: 50,
      xCm: 1200,
      yCm: 900,
    });

    expect(featureResized(pillar, room, [1201, 901])).toEqual({ widthCm: 30, lengthCm: 30 });
    expect(featureResized(pillar, room, [1300, 1000])).toEqual({ widthCm: 200, lengthCm: 200 });
    expect(featureInside({ ...pillar, xCm: 10 }, room)).toBe(false);
  });
});

describe('An area name (sc-4010)', () => {
  const t = i18next.t.bind(i18next);

  it('counts visible characters, as the server does', () => {
    const family = 'Photo wall 👨‍👩‍👧' + 'a'.repeat(28);

    expect(featureNameError(t, 'area', family)).toBeUndefined();
    expect(featureNameError(t, 'area', 'e\u0301'.repeat(40))).toBeUndefined();
    expect(featureNameError(t, 'area', 'a'.repeat(41))).toBe(
      t('seating.featureNameTooLong', { most: SEATING_LIMITS.featureNameMaximum }),
    );
    expect(featureNameError(t, 'area', 'a'.repeat(41))).toContain('40');
  });
});
