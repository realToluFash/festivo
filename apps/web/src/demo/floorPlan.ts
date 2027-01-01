import { type Allowance, DRAFT_CREDITS, charged, costLine, spent } from './assistantDraft.ts';
import { demoWords } from './demoWords.ts';
import { type Feature, corners, insideRoom, nameOf } from './roomFeatures.ts';
import { nameKey } from './seatingLayouts.ts';
import {
  type Item,
  type Plan,
  type Room,
  DEFAULTS,
  emptyChairs,
  lengthOf,
  overlap,
  overlapsCorners,
  bounds,
} from './seating.ts';
import type { Ui } from './seatingSeed.ts';

/** sc-3996's English, a proposal from its AC and its boards; [en] owns every word. */
export const FLOOR_WORDS = {
  title: 'Propose the room from a floor plan',
  lead: 'The tables and features on it are proposed beside what is already here. Nothing changes until you accept.',
  whenCharged: 'Charged when the proposal arrives.',
  notCharged: 'Nothing is charged until the proposal arrives.',
  choose: 'Choose a file',
  drop: 'or drop it here',
  takes: 'One JPEG, PNG or HEIC image, or a one-page PDF, up to 10 MB.',
  remove: 'Remove',
  removeAt: 'Remove {{name}}',
  kept: 'The file is erased 30 days after you send it.',
  send: 'Send the floor plan',
  uploading: 'Uploading · {{percent}}',
  cancel: 'Cancel',
  failed: 'The floor plan didn’t upload',
  failedLine: 'The connection dropped before it arrived. Nothing was charged.',
  tryAgain: 'Try again',
  another: 'Choose another file',
  nothingSent: 'Nothing was sent or charged.',
  small: 'Too small to read',
  smallLine: 'Its long edge is {{edge}} px. An image needs at least 1,000 px.',
  heavy: 'Over 10 MB',
  heavyLine: 'This file is {{size}}. A floor plan can be up to 10 MB.',
  type: 'This type can’t be read',
  typeLine: 'Use a JPEG, PNG or HEIC image, or a one-page PDF.',
  pages: 'More than one page',
  pagesLine: 'This PDF has {{n}} pages. Use a one-page PDF, or an image of the floor plan.',
  short: 'Not enough credits for a floor plan',
  shortLine:
    'A floor-plan proposal needs {{n}} credits. You have {{m}} left. You can still ask questions.',
  out: 'Out of credits',
  outLine:
    'The floor plan was not read. It needs {{n}} credits and {{m}} left. Nothing was charged.',
  sizeFirst:
    'The room’s size comes first. Once the room has a width and a length, you can send its floor plan here.',
  asked: 'Propose the room from {{file}}',
  charged: 'Charged {{credits}} credits · {{m}} left',
  usedDraft: 'Used 1 included draft',
  leftOutCount: '{{n}} left out, listed at the end with the reason.',
  acceptAll: 'Accept all {{n}}',
  accept: 'Accept',
  acceptAt: 'Accept {{name}}',
  discard: 'Discard',
  discardAt: 'Discard {{name}}',
  proposed: 'Proposed',
  added: 'Added',
  discarded: 'Discarded',
  notAdded: 'Not added',
  bringBack: 'Bring back',
  bringBackAt: 'Bring back {{name}}',
  planCalls: 'The plan calls it “{{label}}”, a name already used in this room.',
  fromDoor: 'From a door on the plan',
  overlapsNow: 'It would now overlap {{name}}, added to the room since this was proposed.',
  overlapsChanged: 'It would now overlap {{name}}, changed since this was proposed.',
  refusedSaid: '{{name}} was not added. {{why}}',
  outsideNow: 'It would now fall outside the room.',
  nameTaken: 'This plan already has a table called {{name}}.',
  leftOut: 'Left out · {{n}}',
  leftOutLabel: 'Left out:',
  nothingToAdd: 'Nothing to add from this floor plan',
  nothingToAddLine: 'Everything on it was left out, so it was not charged.',
  nothingSeen:
    'I can’t see a table or a room feature in {{file}}, so there is nothing to propose. Try a photo of the whole plan, taken straight on, or the venue’s own PDF.',
  addedWhat: 'Added {{what}}.',
  clearAsk: 'Discard the proposal?',
  clearLine: 'This proposal cost {{credits}} credits. Discarding it won’t return those credits.',
  clearLineDraft: 'This proposal used 1 included draft. Discarding it won’t return that draft.',
  keepIt: 'Keep it',
  questionOnly:
    'A question answers as in sc-3982’s panel; only a floor plan sent here gets this card.',
} as const;

export const FP = FLOOR_WORDS;
export const { filled: psay } = demoWords(FP);

const count = (n: number) => n.toLocaleString('en-GB');

/** What one proposal used, as recorded on delivery: neither today's price nor today's balance. */
export type Charge = { draft: true } | { draft: false; credits: number; left: number };

export const DRAFT_USED: Charge = { draft: true };
export const creditsCharged = (credits: number, left: number): Charge => ({
  draft: false,
  credits,
  left,
});

export const costWords = (allowance: Allowance) => costLine(allowance, 'en-GB');
export const chargedWords = (charge: Charge) =>
  charge.draft
    ? FP.usedDraft
    : psay(FP.charged, {
        credits: charge.credits,
        m: charge.left === 1 ? '1 credit' : `${count(charge.left)} credits`,
      });
export const clearWords = (charge: Charge) =>
  charge.draft ? FP.clearLineDraft : psay(FP.clearLine, { credits: charge.credits });
export const shortWords = (credits: number) =>
  psay(FP.shortLine, { n: DRAFT_CREDITS, m: count(credits) });
export const outWords = (credits: number) =>
  psay(FP.outLine, { n: DRAFT_CREDITS, m: credits === 1 ? '1 is' : `${count(credits)} are` });

export interface PlanFile {
  name: string;
  what: string;
}

export const GOOD: PlanFile = {
  name: 'main-hall-plan.jpg',
  what: 'JPEG · 3.2 MB · 4,032 × 3,024 px',
};

export type Refusal = 'small' | 'heavy' | 'type' | 'pages';

export const REFUSED: Readonly<Record<Refusal, { file: PlanFile; title: string; line: string }>> = {
  small: {
    file: { name: 'hall-sketch.jpg', what: 'JPEG · 0.4 MB · 840 × 630 px' },
    title: FP.small,
    line: psay(FP.smallLine, { edge: 840 }),
  },
  heavy: {
    file: { name: 'venue-plan-scan.png', what: 'PNG · 14.2 MB · 6,200 × 4,800 px' },
    title: FP.heavy,
    line: psay(FP.heavyLine, { size: '14.2 MB' }),
  },
  type: {
    file: { name: 'floor-plan.docx', what: 'Word document · 0.8 MB' },
    title: FP.type,
    line: FP.typeLine,
  },
  pages: {
    file: { name: 'venue-pack.pdf', what: 'PDF · 2.1 MB · 3 pages' },
    title: FP.pages,
    line: psay(FP.pagesLine, { n: 3 }),
  },
};

export type RowAt = 'pending' | 'added' | 'discarded' | 'refused';

export type Thing =
  | { what: 'table'; item: Item; calls?: string | undefined }
  | { what: 'feature'; feature: Feature; door?: boolean | undefined };

export interface FloorRow {
  id: string;
  thing: Thing;
  at: RowAt;
  why?: string | undefined;
}

export interface LeftOut {
  name: string;
  what: string;
  reason: string;
}

export interface FloorProposal {
  file: PlanFile;
  rows: readonly FloorRow[];
  leftOut: readonly LeftOut[];
  /** The tables in the room as it arrived, so a refusal can say added since or changed since. */
  held: readonly string[];
  charge: Charge;
}

export type FloorStep =
  | { at: 'idle' }
  | { at: 'chosen'; file: PlanFile }
  | { at: 'uploading'; file: PlanFile; percent: number; still?: boolean | undefined }
  | { at: 'failed'; file: PlanFile }
  | { at: 'refused'; why: Refusal }
  | { at: 'outOfCredits'; file: PlanFile }
  | { at: 'nothingSeen'; file: PlanFile }
  | { at: 'proposed' };

export interface Floor {
  manage: boolean;
  /** billing.manage: Add credits, where anyone else has Ask an owner. */
  canBuy: boolean;
  asked: boolean;
  allowance: Allowance;
  /** What another draft leaves by the time the file reaches the server, which decides then. */
  meanwhile?: Allowance | undefined;
  step: FloorStep;
  proposal: FloorProposal | null;
  question?: string | undefined;
  fr?: boolean | undefined;
  scrollTo?: string | undefined;
}

const table = (
  id: string,
  kind: 'round' | 'rect' | 'head' | 'cocktail',
  name: string,
  x: number,
  y: number,
  seats = DEFAULTS[kind].seats,
): Item => {
  const { seats: _, ...shape } = DEFAULTS[kind];

  return { ...shape, id, kind, name, x, y, rot: 0, sec: null, chairs: emptyChairs(seats) };
};

const feature = (
  id: string,
  kind: Feature['kind'],
  x: number,
  y: number,
  w: number,
  l: number,
  more: Partial<Feature> = {},
): Feature => ({ id, kind, name: '', shape: 'rect', x, y, w, l, rot: 0, ...more });

const HALL: Room = { name: 'Main hall', w: 2400, l: 1800 };

export function hallPlan(): Plan {
  return {
    room: HALL,
    sections: [],
    items: [
      table('t1', 'round', 'Table 1', 230, 480),
      table('t2', 'round', 'Table 2', 580, 480),
      table('t3', 'round', 'Table 3', 230, 850),
    ],
    features: [
      feature('f1', 'stage', 1200, 170, 600, 300),
      feature('f2', 'exit', 15, 1500, 160, 30, { rot: 90 }),
    ],
  };
}

const T = (item: Item, calls?: string): FloorRow => ({
  id: item.id,
  thing: { what: 'table', item, calls },
  at: 'pending',
});
const F = (one: Feature, door = false): FloorRow => ({
  id: one.id,
  thing: { what: 'feature', feature: one, door },
  at: 'pending',
});

/** Nine tables, 68 seats, and five features. The plan's own Table 1 is not this room's, so it takes the next free default name. */
export function sampleRows(): FloorRow[] {
  return [
    T(table('p0', 'head', 'Top table', 1200, 400)),
    T(table('p1', 'round', 'Table 4', 580, 850)),
    T(table('p2', 'round', 'Table 5', 930, 1250)),
    T(table('p3', 'round', 'Table 6', 1290, 1250)),
    T(table('p4', 'round', 'Table 7', 1820, 480)),
    T(table('p5', 'round', 'Table 8', 2170, 480)),
    T(table('p6', 'rect', 'Table 9', 1820, 850), 'Table 1'),
    T(table('p7', 'cocktail', 'High 1', 1690, 1090)),
    T(table('p8', 'cocktail', 'High 2', 1950, 1090)),
    F(feature('p9', 'danceFloor', 1200, 850, 500, 500)),
    F(feature('p10', 'bar', 1900, 1710, 300, 80)),
    F(feature('p11', 'exit', 2385, 1000, 160, 30, { rot: 90 }), true),
    F(feature('p12', 'pillar', 850, 640, 50, 50, { shape: 'oval' })),
    F(feature('p13', 'area', 2200, 1500, 240, 220, { name: 'Photo booth' })),
  ];
}

export const SAMPLE_LEFT_OUT: readonly LeftOut[] = [
  { name: 'Table 2', what: 'Round · 10 seats', reason: 'it overlaps Table 2, already in the room' },
  { name: 'Table 10', what: 'Round · 8 seats', reason: 'it falls outside the room' },
  {
    name: 'Lounge',
    what: 'Curved · 8 seats',
    reason: 'the room editor has no table of this shape',
  },
  {
    name: 'Family',
    what: 'Rectangular · 36 seats',
    reason: 'it has 36 seats, and a table takes 1 to 30',
  },
  {
    name: 'Buffet',
    what: 'Rectangular · 12 m × 0.80 m',
    reason: 'one side is 12 m, and a table’s sides are 40 cm to 10 m',
  },
  {
    name: 'Reserved for the band’s equipment and sound desk',
    what: 'Area',
    reason: 'its name is over 40 characters',
  },
];

export const ALL_LEFT_OUT: readonly LeftOut[] = [
  {
    name: 'Table 1',
    what: 'Round · 10 seats',
    reason: 'it overlaps Table 1, already in the room',
  },
  { name: 'Table 2', what: 'Round · 10 seats', reason: 'it overlaps Table 2, already in the room' },
  { name: 'Table 3', what: 'Round · 10 seats', reason: 'it overlaps Table 3, already in the room' },
  { name: 'Bar', what: '3 m × 0.80 m', reason: 'it falls outside the room' },
  { name: 'Table 10', what: 'Round · 8 seats', reason: 'it falls outside the room' },
];

export const LEFT_OUT_FR = {
  heading: 'Hors proposition · {{n}}',
  label: 'Hors proposition :',
  outOfReach: 'concerne un élément que vous ne voyez pas ici',
} as const;

const SHAPES: Readonly<Record<string, string>> = {
  round: 'Round',
  rect: 'Rectangular',
  head: 'Head',
  cocktail: 'Cocktail',
};

export function thingName(thing: Thing): string {
  return thing.what === 'table' ? thing.item.name : nameOf(thing.feature);
}

export function thingLine(thing: Thing): string {
  if (thing.what === 'table')
    return `${SHAPES[thing.item.kind] ?? ''} · ${thing.item.chairs.length} seats`;
  if (thing.door === true) return FP.fromDoor;
  const size = `${lengthOf(thing.feature.w, 'metric')} × ${lengthOf(thing.feature.l, 'metric')}`;

  return thing.feature.kind === 'area' ? `Area · ${size}` : size;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function summary(rows: readonly FloorRow[]): string {
  const tables = rows.flatMap((row) => (row.thing.what === 'table' ? [row.thing.item] : []));
  const seats = tables.reduce((sum, item) => sum + item.chairs.length, 0);

  return `${plural(tables.length, 'table')}, ${plural(seats, 'seat')} and ${plural(rows.length - tables.length, 'feature')}`;
}

export const isOpen = (row: FloorRow) => row.at === 'pending' || row.at === 'refused';

function tableUnder(plan: Plan, thing: Thing): Item | undefined {
  if (thing.what === 'table') return plan.items.find((item) => overlap(item, thing.item));
  const outline = corners(thing.feature);

  return plan.items.find((item) => overlapsCorners(item, outline));
}

function overlapWords(plan: Plan, thing: Thing, held: readonly string[]): string | null {
  const over = tableUnder(plan, thing);

  if (over == null) return null;
  return psay(held.includes(over.id) ? FP.overlapsChanged : FP.overlapsNow, { name: over.name });
}

function whyNot(plan: Plan, thing: Thing, held: readonly string[]): string | null {
  if (plan.room == null) return null;
  if (thing.what === 'feature')
    return insideRoom(thing.feature, plan.room) ? overlapWords(plan, thing, held) : FP.outsideNow;
  const box = bounds(thing.item);

  if (box.x0 < 0 || box.y0 < 0 || box.x1 > plan.room.w || box.y1 > plan.room.l)
    return FP.outsideNow;
  const taken = plan.items.find((item) => nameKey(item.name) === nameKey(thing.item.name));

  if (taken != null) return psay(FP.nameTaken, { name: taken.name });
  return overlapWords(plan, thing, held);
}

function withRows(ui: Ui, change: (row: FloorRow) => FloorRow): Ui {
  const floor = ui.floor;

  if (floor?.proposal == null) return ui;
  return {
    ...ui,
    floor: { ...floor, proposal: { ...floor.proposal, rows: floor.proposal.rows.map(change) } },
  };
}

/** Accept one item or every open one: each is checked against the room as it is now, and one that no longer fits is refused alone. */
export function acceptThings(ui: Ui, ids: readonly string[] | null): Ui {
  let plan = ui.plan;
  const held = ui.floor?.proposal?.held ?? [];
  const added: FloorRow[] = [];
  const refusals: string[] = [];
  const next = withRows(ui, (row) => {
    if (!isOpen(row) || (ids != null && !ids.includes(row.id))) return row;
    const why = whyNot(plan, row.thing, held);

    if (why != null) {
      refusals.push(psay(FP.refusedSaid, { name: thingName(row.thing), why }));
      return { ...row, at: 'refused', why };
    }
    plan =
      row.thing.what === 'table'
        ? { ...plan, items: [...plan.items, row.thing.item] }
        : { ...plan, features: [...(plan.features ?? []), row.thing.feature] };
    added.push(row);
    return { ...row, at: 'added', why: undefined };
  });

  if (added.length === 0)
    return refusals.length === 0 ? next : { ...next, spoken: refusals.join(' ') };
  const tables = added.filter((row) => row.thing.what === 'table').length;
  const features = added.length - tables;
  const what =
    added.length === 1
      ? thingName(added[0]!.thing)
      : [tables > 0 ? plural(tables, 'table') : '', features > 0 ? plural(features, 'feature') : '']
          .filter(Boolean)
          .join(' and ');
  const words = psay(FP.addedWhat, { what });

  return {
    ...next,
    plan,
    undo: { plan: ui.plan, tray: ui.tray, floor: added.map((row) => row.id) },
    bar: { kind: 'undo', words, does: 'undo' },
    save: 'saving',
    spoken: [words, ...refusals].join(' '),
  };
}

export function undoOffered(ui: Ui): boolean {
  return ui.undo?.floor != null && ui.bar?.does === 'undo' && ui.bar.room !== true;
}

/** One floor-plan proposal at a time: Undo proposes its items again, so it holds the action back too. */
export function canPropose(ui: Ui): boolean {
  return !(ui.floor?.proposal?.rows ?? []).some(isOpen) && !undoOffered(ui);
}

export function undoneThings(ui: Ui): Ui {
  const ids = ui.undo?.floor ?? [];
  const next = withRows(ui, (row) => (ids.includes(row.id) ? { ...row, at: 'pending' } : row));

  return {
    ...next,
    plan: {
      ...ui.plan,
      items: ui.plan.items.filter((item) => !ids.includes(item.id)),
      features: (ui.plan.features ?? []).filter((one) => !ids.includes(one.id)),
    },
    undo: null,
    bar: null,
  };
}

export function startedAgain(ui: Ui): Ui {
  if (undoOffered(ui)) return ui;
  return (ui.floor?.proposal?.rows ?? []).some(isOpen)
    ? { ...ui, asking: { kind: 'clearProposal' } }
    : proposalCleared(ui);
}

export function proposalCleared(ui: Ui): Ui {
  return {
    ...ui,
    asking: null,
    spoken: '',
    floor: ui.floor == null ? ui.floor : { ...ui.floor, proposal: null, step: { at: 'idle' } },
  };
}

export const UNDO_MS = 10_000;

export function undoGone(ui: Ui): Ui {
  return undoOffered(ui) ? { ...ui, undo: null, bar: null } : ui;
}

function leftOutNow(plan: Plan, thing: Thing): LeftOut | null {
  const same =
    thing.what === 'feature' && (plan.features ?? []).some((one) => one.id === thing.feature.id);
  const on = same ? thingName(thing) : tableUnder(plan, thing)?.name;

  return on == null
    ? null
    : {
        name: thingName(thing),
        what: thingLine(thing),
        reason: `it overlaps ${on}, already in the room`,
      };
}

/** The server's answer to the file sent: the sample's proposal without what the room already holds, charged as it arrives. */
export function arrived(ui: Ui, file: PlanFile): Ui {
  const floor = ui.floor;

  if (floor == null) return ui;
  const allowance = floor.meanwhile ?? floor.allowance;

  if (spent(allowance))
    return {
      ...ui,
      floor: { ...floor, allowance, meanwhile: undefined, step: { at: 'outOfCredits', file } },
    };
  const rows = sampleRows().filter((row) => leftOutNow(ui.plan, row.thing) == null);
  const over = sampleRows().flatMap((row) => leftOutNow(ui.plan, row.thing) ?? []);
  const after = rows.length === 0 ? allowance : charged(allowance);
  const byDraft = allowance.total == null || allowance.included > 0;
  const charge =
    rows.length > 0 && byDraft
      ? DRAFT_USED
      : creditsCharged(allowance.credits - after.credits, after.credits);

  return {
    ...ui,
    spoken: rows.length === 0 ? `${FP.nothingToAdd}. ${FP.nothingToAddLine}` : `${summary(rows)}.`,
    floor: {
      ...floor,
      step: { at: 'proposed' },
      allowance: after,
      meanwhile: undefined,
      proposal: {
        file,
        rows,
        leftOut: [...over, ...SAMPLE_LEFT_OUT],
        held: ui.plan.items.map((item) => item.id),
        charge,
      },
    },
  };
}

export function discardThings(ui: Ui, id: string | null): Ui {
  return withRows(ui, (row) =>
    isOpen(row) && (id == null || row.id === id)
      ? { ...row, at: 'discarded', why: undefined }
      : row,
  );
}

export function broughtBack(ui: Ui, id: string): Ui {
  return withRows(ui, (row) => (row.id === id ? { ...row, at: 'pending' } : row));
}

export function colleagueAdds(ui: Ui, name: string, x: number, y: number): Ui {
  return {
    ...ui,
    plan: { ...ui.plan, items: [...ui.plan.items, table(`c-${name}`, 'round', name, x, y)] },
  };
}
