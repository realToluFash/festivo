import { type Feature, type FeatureKind, boxOf, corners } from './roomFeatures.ts';
import { type Item, type Plan, type Room, PLACE_CLEAR, bounds, extent } from './seating.ts';

/** QA's room on sc-5032 (report #111625): 60 m by 40 m, tables added with Add table. */
export const HALL: Room = { name: 'Exhibition hall', w: 6000, l: 4000 };
export const LONG_TABLE =
  'The Adeyemi, Okonkwo and Fernández-Silva families with the bridesmaids from Lisbon';
const SNAP = 10;

function round10(n: number, name: string, x: number, y: number, d = 180, seats = 10): Item {
  const taken = (n * 7) % (seats + 1);

  return {
    id: `q${n}`,
    kind: 'round',
    name,
    x,
    y,
    d,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: seats }, (_, index) =>
      index < taken
        ? { state: 'taken' as const, who: `Guest ${n}-${index + 1}` }
        : { state: 'empty' as const },
    ),
  };
}

/** Where Add table puts round tables of 10 one after another, left to right, top to bottom: 46 cm apart on its 10 cm snap, which is 3.3 m centre to centre. */
export function addTableSpots(
  room: Room,
  keepOff: readonly Feature[] = [],
  probe: Item = round10(0, '', 0, 0),
): [number, number][] {
  const [r] = extent(probe);
  const pitch = Math.ceil((2 * r + PLACE_CLEAR) / SNAP) * SNAP;
  const spots: [number, number][] = [];
  const off = keepOff.map((one) => boxOf(corners(one)));

  for (let y = r; y + r <= room.l; y += pitch)
    for (let x = r; x + r <= room.w; x += pitch) {
      const box = bounds(probe, [x, y]);
      const clear = off.every(
        (one) =>
          box.x1 + PLACE_CLEAR <= one.x0 ||
          one.x1 + PLACE_CLEAR <= box.x0 ||
          box.y1 + PLACE_CLEAR <= one.y0 ||
          one.y1 + PLACE_CLEAR <= box.y0,
      );

      if (clear) spots.push([x, y]);
    }
  return spots;
}

function hall(name: (n: number) => string, features: Feature[] = []): Plan {
  const items = addTableSpots(HALL, features)
    .slice(0, 120)
    .map(([x, y], index) => round10(index + 1, name(index + 1), x, y));

  return { room: { ...HALL }, items, sections: [], features };
}

/** The smallest top the API takes (SeatingTable::SIZE_MINIMUM_CM): 120 round tables of 40 cm, 4 seats each, placed by Add table in the same hall. No top holds even a one-digit reference at 7 pt, so every reference is on a line. */
export const SMALL_TOP = 40;

export function smallHall(): Plan {
  const items = addTableSpots(HALL, [], round10(0, '', 0, 0, SMALL_TOP, 4))
    .slice(0, 120)
    .map(([x, y], index) => round10(index + 1, `Table ${index + 1}`, x, y, SMALL_TOP, 4));

  return { room: { ...HALL }, items, sections: [], features: [] };
}

/** QA's 120-table plan: Table 1 to Table 120, round, 10 seats each. */
export function crowdedHall(): Plan {
  return hall((n) => `Table ${n}`);
}

/** The same, named "1" to "120". */
export function numberedHall(): Plan {
  return hall((n) => String(n));
}

/** The same, Table 5 renamed "12": it carries 12, and Table 12 carries 5 (AC bullet 4). */
export function renamedHall(): Plan {
  return hall((n) => (n === 5 ? '12' : `Table ${n}`));
}

/** The same, Table 7 renamed to 84 characters of the 120 the API allows. */
export function longHall(): Plan {
  return hall((n) => (n === 7 ? LONG_TABLE : `Table ${n}`));
}

function feature(
  id: string,
  kind: FeatureKind,
  x: number,
  y: number,
  w: number,
  l: number,
  rot = 0,
  name = '',
): Feature {
  return { id, kind, name, shape: kind === 'pillar' ? 'oval' : 'rect', x, y, w, l, rot };
}

/** sc-110753's 20 features (a stage, a dance floor, four bars, six exits, six pillars, two areas) set in QA's hall. */
export const HALL_FEATURES: readonly Feature[] = [
  feature('k1', 'stage', 3000, 230, 1200, 400),
  feature('k2', 'danceFloor', 3000, 3150, 1500, 1100),
  feature('k3', 'bar', 900, 60, 600, 100),
  feature('k4', 'bar', 5100, 60, 600, 100),
  feature('k5', 'bar', 50, 2000, 600, 100, 90, 'West bar'),
  feature('k6', 'bar', 5950, 2000, 600, 100, 90, 'East bar'),
  feature('k7', 'exit', 15, 1000, 200, 30, 90),
  feature('k8', 'exit', 15, 3300, 200, 30, 90),
  feature('k9', 'exit', 5985, 1000, 200, 30, 90),
  feature('k10', 'exit', 5985, 3300, 200, 30, 90),
  feature('k11', 'exit', 1800, 3985, 200, 30),
  feature('k12', 'exit', 4200, 3985, 200, 30),
  feature('k13', 'pillar', 1950, 2700, 60, 60),
  feature('k14', 'pillar', 4050, 2700, 60, 60),
  feature('k15', 'pillar', 1950, 3600, 60, 60),
  feature('k16', 'pillar', 4050, 3600, 60, 60),
  feature('k17', 'pillar', 700, 3600, 60, 60),
  feature('k18', 'pillar', 5300, 3600, 60, 60),
  feature('k19', 'area', 1900, 230, 400, 200, 0, 'Cake table'),
  feature('k20', 'area', 4100, 230, 400, 200, 0, 'Photo booth'),
];

/** The 120 tables placed clear of sc-110753's 20 features, so the key and the features' names are seen together. */
export function featuredHall(): Plan {
  return hall(
    (n) => `Table ${n}`,
    HALL_FEATURES.map((one) => ({ ...one })),
  );
}

/** Two sections, a row, two single seats, and a table named "12" beside Table 12. */
export function mixedHall(): Plan {
  const plan = hall((n) => (n === 120 ? '12' : `Table ${n}`));
  const items = plan.items.map((item, index) =>
    index < 18 ? { ...item, sec: 'stage' } : index < 36 ? { ...item, sec: 'garden' } : item,
  );
  const row: Item = {
    id: 'qrow',
    kind: 'row',
    name: 'Row A',
    label: 'A',
    x: 1500,
    y: 3300,
    spacing: 50,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: 10 }, (_, index) =>
      index < 6
        ? { state: 'taken' as const, who: `Guest A-${index + 1}` }
        : { state: 'empty' as const },
    ),
  };
  const single = (id: string, name: string, x: number, y: number, taken: boolean): Item => ({
    id,
    kind: 'single',
    name,
    x,
    y,
    rot: 0,
    sec: null,
    chairs: [taken ? { state: 'taken', who: `Guest ${id}` } : { state: 'empty' }],
  });

  return {
    ...plan,
    items: [
      ...items,
      row,
      single('qdoor', 'By the door', 200, 3800, true),
      single('qinterp', 'Interpreter', 3600, 3300, false),
    ],
    sections: [
      { id: 'stage', name: 'Stage side', colour: 'Plum' },
      { id: 'garden', name: 'Garden side', colour: 'Teal' },
    ],
  };
}
