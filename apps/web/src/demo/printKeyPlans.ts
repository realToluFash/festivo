import { densePlan } from './printFeatures.ts';
import { type Feature, type FeatureKind, boxOf, corners } from './roomFeatures.ts';
import { type Item, type Plan, type Room, PLACE_CLEAR, bounds } from './seating.ts';

/** QA's room on sc-5032 (report #111625): 60 m by 40 m, tables added with Add table. */
export const HALL: Room = { name: 'Exhibition hall', w: 6000, l: 4000 };
export const LONG_TABLE =
  'The Adeyemi, Okonkwo and Fernández-Silva families with the bridesmaids from Lisbon';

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

type Box = { x0: number; y0: number; x1: number; y1: number };

const STEP = 10;
const FEATURE_CLEAR = 30;
const REACH_RINGS = 21;

function near(box: Box, boxes: readonly Box[], clear: number): boolean {
  return boxes.some(
    (one) =>
      box.x0 < one.x1 + clear &&
      one.x0 < box.x1 + clear &&
      box.y0 < one.y1 + clear &&
      one.y0 < box.y1 + clear,
  );
}

const CELL = 400;

/** Boxes by 4 m cell, each registered one cell beyond its edges, so `by` finds every box within 4 m of any part of the asked box, however long either is. */
const NONE: readonly Box[] = [];

function gridOf(boxes: readonly Box[]): { by: (box: Box) => readonly Box[] } {
  const cells = new Map<number, Box[]>();
  const cellOf = (i: number, j: number) => i * 4096 + j;

  for (const box of boxes)
    for (let i = Math.floor(box.x0 / CELL) - 1; i <= Math.floor(box.x1 / CELL) + 1; i += 1)
      for (let j = Math.floor(box.y0 / CELL) - 1; j <= Math.floor(box.y1 / CELL) + 1; j += 1) {
        const cell = cells.get(cellOf(i, j));

        if (cell == null) cells.set(cellOf(i, j), [box]);
        else cell.push(box);
      }
  return {
    by: (box) => {
      const [i0, i1] = [Math.floor(box.x0 / CELL), Math.floor(box.x1 / CELL)];
      const [j0, j1] = [Math.floor(box.y0 / CELL), Math.floor(box.y1 / CELL)];

      if (i0 === i1 && j0 === j1) return cells.get(cellOf(i0, j0)) ?? NONE;
      const found: Box[] = [];

      for (let i = i0; i <= i1; i += 1)
        for (let j = j0; j <= j1; j += 1) found.push(...(cells.get(cellOf(i, j)) ?? NONE));
      return found;
    },
  };
}

const RINGS: [number, number][][] = [];

/** FloorGeometry::ring: nearest first; at equal distance below, then above, then right, then left. */
function ring(n: number): [number, number][] {
  if (RINGS[n] != null) return RINGS[n];
  const side = ([dx, dy]: [number, number]) =>
    Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 0 : 1) : dx > 0 ? 2 : 3;
  const tries: [number, number][] = [];

  for (let dx = -n; dx <= n; dx += 1)
    for (let dy = -n; dy <= n; dy += 1)
      if (Math.max(Math.abs(dx), Math.abs(dy)) === n) tries.push([dx, dy]);
  RINGS[n] = tries.sort(
    (a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2) || side(a) - side(b),
  );
  return RINGS[n];
}

const SEAT_NAME_ROOM = 160;

/** FloorGeometry::placingBox: its bounds, and a single seat's name to its right. */
function placing(item: Item, at: [number, number]): Box {
  const box = bounds(item, at);

  return item.kind === 'single' ? { ...box, x1: box.x1 + SEAT_NAME_ROOM } : box;
}

/** Where the last search for an item of this shape stopped: every spot before `free` overlaps and every spot before `clear` is too close, and both stay so as the room fills, so the next item of the same shape starts there. */
type Cursor = { shape: string; free: Spot; clear: Spot };
type Spot = readonly [ring: number, index: number];

const moved = (box: Box, [x, y]: readonly [number, number]): Box => ({
  x0: x + box.x0,
  y0: y + box.y0,
  x1: x + box.x1,
  y1: y + box.y1,
});

/** FloorGeometry::nearestFree from the room's centre, where Add table, Add row and Add seat start: the nearest spot in 10 cm rings inside the room, 46 cm clear of the items before it and 30 cm clear of the features; else the nearest with no overlap, once 21 rings past it hold no clear spot. */
function nearestFree(
  room: Room,
  off: readonly Box[],
  before: readonly Item[],
  item: Item,
  cursor: { at: Cursor | null },
): [number, number] {
  const from: [number, number] = [
    Math.round(room.w / 2 / STEP) * STEP,
    Math.round(room.l / 2 / STEP) * STEP,
  ];
  const theirs = gridOf(before.map((one) => placing(one, [one.x, one.y])));
  const bodies = gridOf([...before.map((one) => bounds(one)), ...off]);
  const offs = gridOf(off);
  const last = Math.max(room.w, room.l) / STEP;
  const [bodyAt, boxAt] = [bounds(item, [0, 0]), placing(item, [0, 0])];
  const shape = JSON.stringify([bodyAt, boxAt]);
  const origin: Spot = [0, 0];
  const start = cursor.at?.shape === shape ? cursor.at : { shape, free: origin, clear: origin };
  const spot = ([n, k]: Spot): [number, number] => {
    const [i, j] = ring(n)[k]!;

    return [from[0] + i * STEP, from[1] + j * STEP];
  };
  const inRoom = (body: Box) =>
    body.x0 >= -0.5 && body.y0 >= -0.5 && body.x1 <= room.w + 0.5 && body.y1 <= room.l + 0.5;
  const isFree = (at: [number, number]) => {
    const body = moved(bodyAt, at);

    return inRoom(body) && !near(body, bodies.by(body), 0);
  };
  const isClear = (at: [number, number]) => {
    const box = moved(boxAt, at);

    return (
      inRoom(moved(bodyAt, at)) &&
      !near(box, theirs.by(box), PLACE_CLEAR) &&
      !near(box, offs.by(box), FEATURE_CLEAR)
    );
  };
  const find = ([n0, k0]: Spot, test: (at: [number, number]) => boolean, upTo: number) => {
    for (let n = n0, k = k0; n <= upTo; n += 1, k = 0)
      for (; k < ring(n).length; k += 1) if (test(spot([n, k]))) return [n, k] as const;
    return null;
  };
  const free = find(start.free, isFree, last);

  if (free == null) return from;
  const after =
    start.clear[0] > free[0] || (start.clear[0] === free[0] && start.clear[1] > free[1]);
  const clearFrom = after ? start.clear : free;
  const clear = find(clearFrom, isClear, Math.min(last, free[0] + REACH_RINGS));

  cursor.at = { shape, free, clear: clear ?? clearFrom };
  return spot(clear ?? free);
}

/** Each item added one after another, features first, where the API puts it (sc-111738, PM 3 Dec: every plan in the tests is placed by Add table). */
export function addAll(
  room: Room,
  features: readonly Feature[],
  items: readonly Item[],
  before: readonly Item[] = [],
): Item[] {
  const off = features.map((one) => boxOf(corners(one)));
  const placed = [...before];
  const cursor: { at: Cursor | null } = { at: null };

  for (const item of items) {
    const [x, y] = nearestFree(room, off, placed, item, cursor);

    placed.push({ ...item, x, y });
  }
  return placed.slice(before.length);
}

const SPOTS = new Map<string, readonly (readonly [number, number])[]>();

/** Where Add table puts round tables of 10 one after another in the room; placing 120 takes seconds, so each hall is placed once. */
export function addTableSpots(
  room: Room,
  keepOff: readonly Feature[] = [],
  count = 120,
): [number, number][] {
  const key = JSON.stringify([room.w, room.l, count, keepOff]);
  let spots = SPOTS.get(key);

  if (spots == null) {
    spots = addAll(
      room,
      keepOff,
      Array.from({ length: count }, (_, n) => round10(n + 1, '', 0, 0)),
    ).map(({ x, y }) => [x, y] as const);
    SPOTS.set(key, spots);
  }
  return spots.map(([x, y]) => [x, y]);
}

function hall(name: (n: number) => string, features: Feature[] = []): Plan {
  const items = addTableSpots(HALL, features).map(([x, y], index) =>
    round10(index + 1, name(index + 1), x, y),
  );

  return { room: { ...HALL }, items, sections: [], features };
}

/** The smallest top the API takes (SeatingTable::SIZE_MINIMUM_CM): 120 round tables placed by Add table in the same hall, then each set to 40 cm and 4 seats where it stands. No top holds even a one-digit reference at 7 pt, so every reference is on a line. */
export const SMALL_TOP = 40;

export function smallHall(): Plan {
  const items = addTableSpots(HALL).map(([x, y], index) =>
    round10(index + 1, `Table ${index + 1}`, x, y, SMALL_TOP, 4),
  );

  return { room: { ...HALL }, items, sections: [], features: [] };
}

const DENSE: { items: Item[] | null } = { items: null };

/** dev2's plan the sheet refuses (#124353): 200 round tables of 40 cm and 4 seats, added one after another by Add table in the same hall. */
export function denseHall(): Plan {
  DENSE.items ??= addAll(
    HALL,
    [],
    Array.from({ length: 200 }, (_, index) =>
      round10(index + 1, `Table ${index + 1}`, 0, 0, SMALL_TOP, 4),
    ),
  );
  return {
    room: { ...HALL },
    items: DENSE.items.map((item) => ({ ...item })),
    sections: [],
    features: [],
  };
}

/** sc-145401: the "Garden exit" centred on the top wall where Part A and Part B meet (#5903), an unnamed Bar inside Part D, and a pillar inside Part D that Part C greys past its match line. */
export const PARTED_FEATURES: readonly Feature[] = [
  feature('g1', 'exit', 3000, 15, 200, 30, 0, 'Garden exit'),
  feature('g2', 'bar', 4500, 3600, 600, 100),
  feature('g3', 'pillar', 3050, 2500, 60, 60),
];

const PARTED: { items: Item[] | null } = { items: null };

/** dev2's 200 tables of 40 cm and 4 seats, added by Add table around sc-145401's three features. */
export function partedHall(): Plan {
  PARTED.items ??= addAll(
    HALL,
    PARTED_FEATURES,
    Array.from({ length: 200 }, (_, index) =>
      round10(index + 1, `Table ${index + 1}`, 0, 0, SMALL_TOP, 4),
    ),
  );
  return {
    room: { ...HALL },
    items: PARTED.items.map((item) => ({ ...item })),
    sections: [],
    features: PARTED_FEATURES.map((one) => ({ ...one })),
  };
}

/** sc-149337: two round tables of 2.4 m and 12 seats, one centred on the 2 × 2 hall's upright cut (in Part A) and one on its level cut (in Part B), placed before dev2's 200 tables of 40 cm. */
export const ON_CUT: readonly Item[] = [
  round10(201, 'Table 201', HALL.w / 2, 1000, 240, 12),
  round10(202, 'Table 202', 4500, HALL.l / 2, 240, 12),
];

const CUT: { items: Item[] | null } = { items: null };

export function cutHall(): Plan {
  CUT.items ??= [
    ...ON_CUT,
    ...addAll(
      HALL,
      [],
      Array.from({ length: 200 }, (_, index) =>
        round10(index + 1, `Table ${index + 1}`, 0, 0, SMALL_TOP, 4),
      ),
      ON_CUT,
    ),
  ];
  return {
    room: { ...HALL },
    items: CUT.items.map((item) => ({ ...item })),
    sections: [],
    features: [],
  };
}

const ADDED = new Map<string, Item[]>();

/** Tables of 40 cm and 4 seats, Table 1 to Table {count}, added one after another by Add table; each room and count is placed once. */
export function addedTables(room: Room, count: number): Plan {
  const key = `${room.w}x${room.l}x${count}`;
  let items = ADDED.get(key);

  if (items == null) {
    items = addAll(
      room,
      [],
      Array.from({ length: count }, (_, index) =>
        round10(index + 1, `Table ${index + 1}`, 0, 0, SMALL_TOP, 4),
      ),
    );
    ADDED.set(key, items);
  }
  return {
    room: { ...room },
    items: items.map((item) => ({ ...item })),
    sections: [],
    features: [],
  };
}

/** sc-124567: dev2's smaller room (#124353), 40 m by 26 m, whose 200 tables of 40 cm one page cannot label and two upright parts can. */
export const SMALL_ROOM: Room = { name: 'Garden hall', w: 4000, l: 2600 };
/** sc-124567: a long room, 60 m by 20 m, whose 120 tables of 40 cm one page cannot label and two parts can. */
export const LONG_ROOM: Room = { name: 'Long gallery', w: 6000, l: 2000 };

/** sc-124567: tables a host has dragged together until their chairs touch, as the Floor plan lets them, in a block of {cols} by {rows} in the middle of the hall. */
export function packedHall(cols: number, rows: number): Plan {
  const pitch = 2 * ((SMALL_TOP / 2 + 28 + 22) as number);
  const x0 = HALL.w / 2 - ((cols - 1) * pitch) / 2;
  const y0 = HALL.l / 2 - ((rows - 1) * pitch) / 2;
  const items = Array.from({ length: cols * rows }, (_, index) =>
    round10(
      index + 1,
      `Table ${index + 1}`,
      x0 + (index % cols) * pitch,
      y0 + Math.floor(index / cols) * pitch,
      SMALL_TOP,
      4,
    ),
  );

  return { room: { ...HALL }, items, sections: [], features: [] };
}

/** sc-124567: single seats a host has set side by side until they touch, {cols} by {rows}, in the middle of the hall. */
export function packedSeats(cols: number, rows: number, stagger = false): Plan {
  const pitch = 44;
  const x0 = HALL.w / 2 - ((cols - 1) * pitch) / 2;
  const y0 = HALL.l / 2 - ((rows - 1) * pitch) / 2;
  const items: Item[] = Array.from({ length: cols * rows }, (_, index) => {
    const row = Math.floor(index / cols);

    return {
      id: `p${index + 1}`,
      kind: 'single',
      name: `Seat ${index + 1}`,
      x: x0 + (index % cols) * pitch + (stagger && row % 2 === 1 ? pitch / 2 : 0),
      y: y0 + row * pitch,
      rot: 0,
      sec: null,
      chairs: [
        index % 3 === 0 ? { state: 'taken', who: `Guest p${index + 1}` } : { state: 'empty' },
      ],
    };
  });

  return { room: { ...HALL }, items, sections: [], features: [] };
}

/** sc-124567: rows of {seats} set back to back until their chairs touch, {count} deep, in the middle of the hall. */
export function packedRows(count: number, seats: number): Plan {
  const y0 = HALL.l / 2 - ((count - 1) * 44) / 2;
  const items: Item[] = Array.from({ length: count }, (_, index) => ({
    id: `r${index + 1}`,
    kind: 'row',
    name: `Row ${index + 1}`,
    label: String(index + 1),
    x: HALL.w / 2,
    y: y0 + index * 44,
    spacing: 50,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: seats }, (_, at) =>
      at % 3 === 0
        ? { state: 'taken' as const, who: `Guest ${index + 1}-${at + 1}` }
        : { state: 'empty' as const },
    ),
  }));

  return { room: { ...HALL }, items, sections: [], features: [] };
}

/** sc-124567: tables of 40 cm and 4 seats a host has set out over the whole hall on a square grid {pitch} cm apart, Table 1 at the top left. */
export function gridHall(pitch: number, room: Room = HALL): Plan {
  const cols = Math.floor((room.w - 140) / pitch) + 1;
  const rows = Math.floor((room.l - 140) / pitch) + 1;
  const x0 = (room.w - (cols - 1) * pitch) / 2;
  const y0 = (room.l - (rows - 1) * pitch) / 2;
  const items = Array.from({ length: cols * rows }, (_, index) =>
    round10(
      index + 1,
      `Table ${index + 1}`,
      x0 + (index % cols) * pitch,
      y0 + Math.floor(index / cols) * pitch,
      SMALL_TOP,
      4,
    ),
  );

  return { room: { ...room }, items, sections: [], features: [] };
}

/** sc-145401: tables 1.8 m apart over the whole hall, with a pillar among them in the 3 × 3 middle part, which has no outer wall. */
export function middlePillarHall(): Plan {
  return { ...gridHall(180), features: [feature('m1', 'pillar', 3090, 2180, 60, 60)] };
}

/** sc-158577: a host's banquet in the middle of the hall, four rows of ten rectangular tables of 1 m and 4 seats joined end to end, Table 1 at the top left. Keyed on one page, the references of two joined tables share a line. */
export function banquetHall(): Plan {
  const [w, cols, rows, pitch] = [100, 10, 4, 260];
  const x0 = HALL.w / 2 - ((cols - 1) * w) / 2;
  const y0 = HALL.l / 2 - ((rows - 1) * pitch) / 2;
  const items: Item[] = Array.from({ length: cols * rows }, (_, index) => ({
    id: `b${index + 1}`,
    kind: 'rect',
    name: `Table ${index + 1}`,
    x: x0 + (index % cols) * w,
    y: y0 + Math.floor(index / cols) * pitch,
    w,
    l: 76,
    ends: 0,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: 4 }, (_, at) =>
      at === 0
        ? { state: 'taken' as const, who: `Guest ${index + 1}` }
        : { state: 'empty' as const },
    ),
  }));

  return { room: { ...HALL }, items, sections: [], features: [] };
}

/** QA's 120-table plan: Table 1 to Table 120, round, 10 seats each. */
export function crowdedHall(): Plan {
  return hall((n) => `Table ${n}`);
}

export function numberedHall(): Plan {
  return hall((n) => String(n));
}

/** The same, Table 5 renamed "12": it carries 12, and Table 12 carries 5 (AC bullet 4). */
export function renamedHall(): Plan {
  return hall((n) => (n === 5 ? '12' : `Table ${n}`));
}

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
    x: 0,
    y: 0,
    spacing: 50,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: 10 }, (_, index) =>
      index < 6
        ? { state: 'taken' as const, who: `Guest A-${index + 1}` }
        : { state: 'empty' as const },
    ),
  };
  const single = (id: string, name: string, taken: boolean): Item => ({
    id,
    kind: 'single',
    name,
    x: 0,
    y: 0,
    rot: 0,
    sec: null,
    chairs: [taken ? { state: 'taken', who: `Guest ${id}` } : { state: 'empty' }],
  });

  return {
    ...plan,
    items: [
      ...items,
      ...addAll(
        HALL,
        [],
        [row, single('qdoor', 'By the door', true), single('qinterp', 'Interpreter', false)],
        items,
      ),
    ],
    sections: [
      { id: 'stage', name: 'Stage side', colour: 'Plum' },
      { id: 'garden', name: 'Garden side', colour: 'Teal' },
    ],
  };
}

/** sc-110753's named grid, on its own grid as the API's test lays it: Table 1 to Table 120 at 400 + 640·(i mod 12), 500 + 430·⌊i/12⌋ in densePlan's 78 m by 49 m ballroom, with its 20 features. Keyed, it leaves feature names and references with no place, so it is refused (sc-111738, 'Decided, 3 Dec (a feature's name with no place)'). */
export function namedGrid(): Plan {
  const plan = densePlan();
  const items = Array.from({ length: 120 }, (_, i) =>
    round10(i + 1, `Table ${i + 1}`, 400 + 640 * (i % 12), 500 + 430 * Math.floor(i / 12)),
  );

  return { ...plan, items };
}
