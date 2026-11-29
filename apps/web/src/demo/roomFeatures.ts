import { demoWords } from './demoWords.ts';
import {
  type Item,
  type Plan,
  type Point,
  type Room,
  type Units,
  CHAIR_R,
  bounds,
  chairsOf,
  turn,
} from './seating.ts';

/** sc-4010's English, from its AC (29 Nov), its Decided sections and the Design section of 21 Oct; [en] owns every word. */
export const FEATURE_WORDS = {
  addToRoom: 'Add to the room',
  stage: 'Stage',
  danceFloor: 'Dance floor',
  bar: 'Bar',
  exit: 'Exit',
  pillar: 'Pillar',
  area: 'Area',
  nameArea: 'Name the area',
  nameAreaLine: 'For example Cake table or Photo wall.',
  areaName: 'Name',
  counted: '{{n}} of 40',
  enterAreaName: 'Enter a name for the area.',
  areaTooLong: 'Use 40 characters or fewer.',
  addArea: 'Add the area',
  cancel: 'Cancel',
  addedCentre: '{{name}} added at the centre of the room.',
  addedNearest: '{{name}} added at the nearest free space to the centre of the room.',
  undo: 'Undo',
  holdsNobody: 'A room feature holds nobody. It never counts as a table or a seat.',
  name: 'Name',
  optional: 'Optional',
  shape: 'Shape',
  rectangle: 'Rectangle',
  oval: 'Oval',
  width: 'Width (cm)',
  length: 'Length (cm)',
  widthUs: 'Width (ft and in)',
  lengthUs: 'Length (ft and in)',
  rotation: 'Rotation',
  rotationHint: 'In 15° steps, as tables. R on the plan turns it 15°.',
  widthRange: 'Enter a width from 30 cm to {{max}} cm.',
  lengthRange: 'Enter a length from 30 cm to {{max}} cm.',
  outside: '{{the}} would sit outside the room. Move it in first.',
  exitNear: 'A seat within 5 m of this exit, edge to edge, counts as near.',
  saveChanges: 'Save changes',
  saved: 'Changes saved.',
  delete: 'Delete',
  deleteAsk: 'Delete {{the}}?',
  deleteLine: 'Nobody is unseated. Access notes measured from it update. You can’t undo this.',
  deleteExitLine:
    'Nobody is unseated. Seats near an exit are checked again against the exits left. You can’t undo this.',
  deleted: '{{name}} deleted.',
  exitDeleted: 'Exit deleted. Access notes updated.',
  notASeat: '{{name}} is not a seat. Pick a table, row or seat.',
  featureLabel: '{{name}}, {{kind}}, {{width}} by {{length}}',
  featureGroup: 'Room features',
  makeSpace: 'Make a wheelchair space',
  chairBack: 'Put a chair back',
  wheelchairSpace: 'Wheelchair space',
  someoneThere: '{{name}} is in this seat. Move them first.',
  spaceMade: 'Seat {{n}} at {{table}} is now a wheelchair space.',
  chairPut: 'Seat {{n}} at {{table}} has a chair again.',
  needs: 'Needs',
  needsBroken: 'Needs · broken',
  needExit: 'Needs a seat near an exit · nearest exit {{distance}} from {{table}}',
  needExitNone: 'Needs a seat near an exit · No exits are drawn',
  needWheelchair: 'Needs space for a wheelchair · Seated in a chair at {{table}}',
  needsOf: 'Access needs',
  needNearExit: 'A seat near an exit',
  needWheelchairSpace: 'Space for a wheelchair at the table',
  noteBroken: 'note broken',
  readOnly: 'You can see the room features. Changing them needs Manage seating.',
  movedExit: '{{who}} moved the {{name}}.',
} as const;

export const FW = FEATURE_WORDS;

export const { filled: fsay } = demoWords(FW);

export type FeatureKind = 'stage' | 'danceFloor' | 'bar' | 'exit' | 'pillar' | 'area';
export type Shape = 'rect' | 'oval';

export interface Feature {
  id: string;
  kind: FeatureKind;
  name: string;
  shape: Shape;
  w: number;
  l: number;
  x: number;
  y: number;
  rot: number;
}

export const FEATURE_KINDS: readonly FeatureKind[] = [
  'stage',
  'danceFloor',
  'bar',
  'exit',
  'pillar',
  'area',
];

export const KIND_WORDS: Readonly<Record<FeatureKind, string>> = {
  stage: FW.stage,
  danceFloor: FW.danceFloor,
  bar: FW.bar,
  exit: FW.exit,
  pillar: FW.pillar,
  area: FW.area,
};

export const START_SIZE: Readonly<Record<FeatureKind, { w: number; l: number; shape: Shape }>> = {
  stage: { w: 600, l: 300, shape: 'rect' },
  danceFloor: { w: 500, l: 500, shape: 'rect' },
  bar: { w: 300, l: 80, shape: 'rect' },
  exit: { w: 160, l: 30, shape: 'rect' },
  pillar: { w: 50, l: 50, shape: 'oval' },
  area: { w: 150, l: 150, shape: 'rect' },
};

export const SMALLEST = 30;
export const NAME_MOST = 40;
export const NEAR_CM = 500;
export const CLEAR_CM = 30;
export const GRID_CM = 50;
export const ROTATIONS: readonly number[] = Array.from({ length: 24 }, (_, i) => i * 15);

export function nameOf(feature: Feature): string {
  return feature.name.trim() === '' ? KIND_WORDS[feature.kind] : feature.name.trim();
}

/** "the Bar" for a kind, the area's own name alone for an Area (Design, 21 Oct). */
export function theOf(feature: Feature, start = false): string {
  if (feature.kind === 'area') return nameOf(feature);
  return `${start ? 'The' : 'the'} ${nameOf(feature)}`;
}

export function areaNameError(name: string): string | undefined {
  if (name.trim() === '') return FW.enterAreaName;
  if ([...name.trim()].length > NAME_MOST) return FW.areaTooLong;
  return undefined;
}

export function letters(name: string): number {
  return [...name].length;
}

export function corners(feature: Feature, at: Point = [feature.x, feature.y]): Point[] {
  const ex = feature.w / 2;
  const ey = feature.l / 2;

  if (feature.shape === 'oval')
    return Array.from({ length: 36 }, (_, i) => {
      const a = (i * 2 * Math.PI) / 36;
      const [x, y] = turn([ex * Math.cos(a), ey * Math.sin(a)], feature.rot);

      return [at[0] + x, at[1] + y] as const;
    });
  return (
    [
      [-ex, -ey],
      [ex, -ey],
      [ex, ey],
      [-ex, ey],
    ] as const
  ).map((corner) => {
    const [x, y] = turn(corner, feature.rot);

    return [at[0] + x, at[1] + y] as const;
  });
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function boxOf(points: readonly Point[]): Box {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);

  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export function insideRoom(feature: Feature, room: Room): boolean {
  const box = boxOf(corners(feature));

  return box.x0 >= -0.5 && box.y0 >= -0.5 && box.x1 <= room.w + 0.5 && box.y1 <= room.l + 0.5;
}

export interface Draft {
  name: string;
  shape: Shape;
  w: string;
  l: string;
  rot: number;
}

export interface DraftErrors {
  name?: string | undefined;
  w?: string | undefined;
  l?: string | undefined;
  rot?: string | undefined;
}

export function draftOf(feature: Feature): Draft {
  return {
    name: feature.name,
    shape: feature.shape,
    w: String(feature.w),
    l: String(feature.l),
    rot: feature.rot,
  };
}

function whole(text: string): number | null {
  const typed = text.trim().replaceAll(',', '');

  return /^\d+$/u.test(typed) ? Number(typed) : null;
}

const grouped = new Intl.NumberFormat('en-US');

export function checked(
  feature: Feature,
  draft: Draft,
  room: Room,
): { errors: DraftErrors; next: Feature | null } {
  const errors: DraftErrors = {};
  const w = whole(draft.w);
  const l = whole(draft.l);

  if (feature.kind === 'area') errors.name = areaNameError(draft.name);
  else if (letters(draft.name.trim()) > NAME_MOST) errors.name = FW.areaTooLong;
  if (w == null || w < SMALLEST || w > room.w)
    errors.w = fsay(FW.widthRange, { max: grouped.format(room.w) });
  if (l == null || l < SMALLEST || l > room.l)
    errors.l = fsay(FW.lengthRange, { max: grouped.format(room.l) });
  if (errors.name != null || errors.w != null || errors.l != null) return { errors, next: null };
  const next: Feature = {
    ...feature,
    name: draft.name.trim(),
    shape: draft.shape,
    w: w ?? feature.w,
    l: l ?? feature.l,
    rot: draft.rot,
  };

  if (!insideRoom(next, room))
    return { errors: { rot: fsay(FW.outside, { the: theOf(next, true) }) }, next: null };
  return { errors: {}, next };
}

export function turned(feature: Feature, room: Room, back: boolean): Feature | null {
  const rot = (feature.rot + (back ? 345 : 15)) % 360;
  const next = { ...feature, rot };

  return insideRoom(next, room) ? next : null;
}

export function moved(feature: Feature, room: Room, at: Point): Feature {
  const box = boxOf(corners(feature, [0, 0]));
  const x = Math.min(Math.max(at[0], -box.x0), room.w - box.x1);
  const y = Math.min(Math.max(at[1], -box.y0), room.l - box.y1);

  return { ...feature, x: Math.round(x), y: Math.round(y) };
}

export function resized(feature: Feature, room: Room, to: Point): Feature {
  const [lx, ly] = turn([to[0] - feature.x, to[1] - feature.y], -feature.rot);
  const w = Math.round(Math.min(Math.max(2 * Math.abs(lx), SMALLEST), room.w));
  const l = Math.round(Math.min(Math.max(2 * Math.abs(ly), SMALLEST), room.l));
  const next = { ...feature, w, l };

  return insideRoom(next, room) ? next : feature;
}

function grown(box: Box, by: number): Box {
  return { x0: box.x0 - by, y0: box.y0 - by, x1: box.x1 + by, y1: box.y1 + by };
}

function crosses(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** A new feature lands at the room's centre if it clears every feature and every table with its chairs by 30 cm, or else at the nearest free spot on a 50 cm grid. */
export function landing(feature: Feature, plan: Plan): { at: Point; centre: boolean } {
  const room = plan.room;

  if (room == null) return { at: [feature.x, feature.y], centre: true };
  const taken = [
    ...plan.items.map((item) => grown(bounds(item), CLEAR_CM)),
    ...(plan.features ?? []).map((one) => grown(boxOf(corners(one)), CLEAR_CM)),
  ];
  const free = (at: Point) => {
    const placed = { ...feature, x: at[0], y: at[1] };

    return insideRoom(placed, room) && taken.every((box) => !crosses(boxOf(corners(placed)), box));
  };
  const centre: Point = [room.w / 2, room.l / 2];

  if (free(centre)) return { at: centre, centre: true };
  const spots: Point[] = [];

  for (let x = GRID_CM; x < room.w; x += GRID_CM)
    for (let y = GRID_CM; y < room.l; y += GRID_CM) spots.push([x, y]);
  spots.sort(
    (a, b) =>
      Math.hypot(a[0] - centre[0], a[1] - centre[1]) -
      Math.hypot(b[0] - centre[0], b[1] - centre[1]),
  );
  const spot = spots.find(free);

  return spot == null ? { at: centre, centre: true } : { at: spot, centre: false };
}

export function newFeature(
  kind: FeatureKind,
  name: string,
  plan: Plan,
): {
  feature: Feature;
  centre: boolean;
} {
  const start = START_SIZE[kind];
  const taken = (plan.features ?? []).map((one) => Number(one.id.slice(1))).filter(Number.isFinite);
  const draft: Feature = {
    id: `f${Math.max(0, ...taken) + 1}`,
    kind,
    name: kind === 'area' ? name.trim() : '',
    shape: start.shape,
    w: start.w,
    l: start.l,
    x: 0,
    y: 0,
    rot: 0,
  };
  const { at, centre } = landing(draft, plan);

  return { feature: { ...draft, x: at[0], y: at[1] }, centre };
}

function circle(at: Point, r: number): Point[] {
  return Array.from({ length: 32 }, (_, i) => {
    const a = (i * 2 * Math.PI) / 32;

    return [at[0] + r * Math.cos(a), at[1] + r * Math.sin(a)] as const;
  });
}

/** The edge a guest is measured from: the table's top for a table, the guest's own seat for a row or a single seat (Decided, 19 Oct). */
export function seatEdge(item: Item, chair: number): Point[] {
  if (item.kind === 'round' || item.kind === 'cocktail')
    return circle([item.x, item.y], (item.d ?? 180) / 2);
  if (item.kind === 'rect' || item.kind === 'head') {
    const ex = (item.w ?? 180) / 2;
    const ey = (item.l ?? 76) / 2;

    return (
      [
        [-ex, -ey],
        [ex, -ey],
        [ex, ey],
        [-ex, ey],
      ] as const
    ).map((corner) => {
      const [x, y] = turn(corner, item.rot);

      return [item.x + x, item.y + y] as const;
    });
  }
  const [px, py] = turn(chairsOf(item)[chair] ?? [0, 0], item.rot);

  return circle([item.x + px, item.y + py], CHAIR_R);
}

function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t =
    dx === 0 && dy === 0
      ? 0
      : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));

  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function holds(polygon: readonly Point[], p: Point): boolean {
  let inside = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;

    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

export function gap(a: readonly Point[], b: readonly Point[]): number {
  if (a.some((p) => holds(b, p)) || b.some((p) => holds(a, p))) return 0;
  let least = Infinity;

  for (const [one, two] of [
    [a, b],
    [b, a],
  ] as const)
    for (const p of one)
      for (let i = 0; i < two.length; i += 1)
        least = Math.min(least, toSegment(p, two[i]!, two[(i + 1) % two.length]!));
  return least;
}

/** Rounded up, so a broken note never reads "5 m": to 0.1 m under 10 m, to a whole metre from 10 m; whole feet in US units. */
export function distanceWords(cm: number, units: Units, locale = 'en-US'): string {
  if (units === 'us')
    return new Intl.NumberFormat(locale, { style: 'unit', unit: 'foot' }).format(
      Math.ceil(cm / 30.48 - 1e-9),
    );
  const m = cm / 100;
  const up = m < 10 ? Math.ceil(m * 10 - 1e-9) / 10 : Math.ceil(m - 1e-9);

  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'meter',
    maximumFractionDigits: 1,
  }).format(up);
}

export type Need = 'exit' | 'wheelchair';
export type Needs = Readonly<Record<string, readonly Need[]>>;

export interface NeedBroken {
  id: string;
  guest: string;
  need: Need;
  table: Item;
  words: string;
}

function seatsOf(plan: Plan, guest: string): { item: Item; chair: number } | null {
  for (const item of plan.items) {
    const chair = item.chairs.findIndex((one) => one.state === 'taken' && one.who === guest);

    if (chair >= 0) return { item, chair };
  }
  return null;
}

export function nearestExit(plan: Plan, item: Item, chair: number): number | null {
  const exits = (plan.features ?? []).filter((one) => one.kind === 'exit');

  if (exits.length === 0) return null;
  const edge = seatEdge(item, chair);

  return Math.min(...exits.map((exit) => gap(edge, corners(exit))));
}

/** Checked, never enforced (Decided, 19 Oct): each seated guest whose need the seat does not meet, in the guest list's order. A guest not seated yet has nothing to break. */
export function brokenNeeds(plan: Plan, needs: Needs, units: Units = 'metric'): NeedBroken[] {
  return Object.entries(needs).flatMap(([guest, wants]) => {
    const seat = seatsOf(plan, guest);

    if (seat == null) return [];
    return wants.flatMap((need): NeedBroken[] => {
      const id = `need-${need}-${guest}`;

      if (need === 'wheelchair')
        return seat.item.chairs[seat.chair]?.space === true
          ? []
          : [
              {
                id,
                guest,
                need,
                table: seat.item,
                words: fsay(FW.needWheelchair, { table: seat.item.name }),
              },
            ];
      const near = nearestExit(plan, seat.item, seat.chair);

      if (near != null && near <= NEAR_CM) return [];
      return [
        {
          id,
          guest,
          need,
          table: seat.item,
          words:
            near == null
              ? FW.needExitNone
              : fsay(FW.needExit, {
                  distance: distanceWords(near, units),
                  table: seat.item.name,
                }),
        },
      ];
    });
  });
}

export function needsAt(broken: readonly NeedBroken[], id: string): NeedBroken[] {
  return broken.filter((one) => one.table.id === id);
}

export function toggledSpace(
  plan: Plan,
  tableId: string,
  index: number,
): { plan: Plan; words: string; refused: boolean } {
  const item = plan.items.find((one) => one.id === tableId);
  const chair = item?.chairs[index];

  if (item == null || chair == null) return { plan, words: '', refused: true };
  if (chair.state === 'taken')
    return {
      plan,
      words: fsay(FW.someoneThere, { name: chair.who ?? '' }),
      refused: true,
    };
  const space = chair.space !== true;

  return {
    plan: {
      ...plan,
      items: plan.items.map((one) =>
        one.id === tableId
          ? {
              ...one,
              chairs: one.chairs.map((c, i) =>
                i === index ? { ...c, state: 'empty', space: space ? true : undefined } : c,
              ),
            }
          : one,
      ),
    },
    words: fsay(space ? FW.spaceMade : FW.chairPut, { n: index + 1, table: item.name }),
    refused: false,
  };
}

export function sampleFeatures(): Feature[] {
  return [
    { id: 'f1', kind: 'stage', name: '', shape: 'rect', w: 600, l: 300, x: 400, y: 200, rot: 0 },
    {
      id: 'f2',
      kind: 'danceFloor',
      name: '',
      shape: 'rect',
      w: 600,
      l: 300,
      x: 1350,
      y: 1360,
      rot: 0,
    },
    { id: 'f3', kind: 'bar', name: '', shape: 'rect', w: 300, l: 80, x: 1950, y: 1520, rot: 0 },
    { id: 'f4', kind: 'exit', name: '', shape: 'rect', w: 160, l: 30, x: 15, y: 620, rot: 90 },
    { id: 'f5', kind: 'exit', name: '', shape: 'rect', w: 160, l: 30, x: 2385, y: 620, rot: 90 },
    { id: 'f6', kind: 'pillar', name: '', shape: 'oval', w: 50, l: 50, x: 1005, y: 820, rot: 0 },
    {
      id: 'f7',
      kind: 'area',
      name: 'Cake table',
      shape: 'rect',
      w: 150,
      l: 150,
      x: 2200,
      y: 260,
      rot: 0,
    },
  ];
}

/** From the guest list's access needs (sc-3777): Sofia at Table 9 and Inês at Table 5 need an exit, Elena at Table 6 and Kenji at Table 5 a wheelchair space, and Marta is not seated yet. */
export const SAMPLE_NEEDS: Needs = {
  'Sofia Rossi': ['exit'],
  'Inês Costa': ['exit'],
  'Elena Rossi': ['wheelchair'],
  'Kenji Sato': ['wheelchair'],
  'Marta Silva': ['exit'],
};

export const KENJI = { table: 't5', chair: 9 } as const;

export const FEATURE_KEYS = [
  'rfPlan',
  'rfAddMenu',
  'rfAreaName',
  'rfAreaBlank',
  'rfAreaLong',
  'rfAddedCentre',
  'rfAddedNearest',
  'rfBar',
  'rfArea',
  'rfExit',
  'rfTooWide',
  'rfOutside',
  'rfTurnRefused',
  'rfDeleteAsk',
  'rfAreaDeleteAsk',
  'rfExitDeleteAsk',
  'rfExitDeleted',
  'rfNotASeat',
  'rfChair',
  'rfSpace',
  'rfSpaceRefused',
  'rfNotes',
  'rfTag',
  'rfNoExits',
  'rfGuest',
  'rfLive',
  'rfTables',
  'rfReadOnly',
] as const;

export type FeatureState = (typeof FEATURE_KEYS)[number];

export function isFeatureState(value: string | null): value is FeatureState {
  return FEATURE_KEYS.some((key) => key === value);
}

export const FEATURE_GROUP = 'Room features and access needs (sc-4010)';

export const FEATURE_STATES: Readonly<Record<FeatureState, string>> = {
  rfPlan: 'The room with its stage, dance floor, bar, two exits, a pillar and an area',
  rfAddMenu: 'Add to the room: the six kinds',
  rfAreaName: 'Area: Name the area first',
  rfAreaBlank: 'Name the area left blank, refused',
  rfAreaLong: 'Name the area over 40 characters, refused',
  rfAddedCentre: 'A stage added at the centre of an empty room',
  rfAddedNearest: 'A bar added at the nearest free space',
  rfBar: 'The Bar chosen: its panel',
  rfArea: 'An Area chosen: Name is required',
  rfExit: 'An Exit chosen: what counts as near',
  rfTooWide: 'A width wider than the room, refused beside the field',
  rfOutside: 'A turn that would push it outside the room, refused under Rotation',
  rfTurnRefused: 'R on the plan refused at the wall',
  rfDeleteAsk: 'Delete the Bar?',
  rfAreaDeleteAsk: 'Delete Cake table?',
  rfExitDeleteAsk: 'Delete the Exit?',
  rfExitDeleted: 'Exit deleted: the notes recount',
  rfNotASeat: 'Seating a guest: a feature picked is not a seat',
  rfChair: 'A chair chosen: Make a wheelchair space',
  rfSpace: 'A wheelchair space chosen: Put a chair back',
  rfSpaceRefused: 'A taken chair: the change refused',
  rfNotes: 'Notes: the two broken needs beside sc-1364’s notes',
  rfTag: 'Table 9 chosen: the Needs tag in its panel',
  rfNoExits: 'No exits drawn: the note says so',
  rfGuest: 'A guest’s notes: Elena’s need',
  rfLive: 'A colleague moves an exit: the note mends',
  rfTables: 'The Tables view: the need on Table 6 and Table 9',
  rfReadOnly: 'Without Manage seating: features shown, nothing changes',
};
