import { fit, usable } from './SeatingGeometry.ts';
import { type Seating, isTable, length } from './SeatingModel.ts';
import {
  type Chair,
  type Item,
  ROOM,
  SECTIONS,
  type Section,
  sampleItems,
} from './SeatingSample.ts';
import type { Room } from './SeatingGeometry.ts';

/** sc-158852's English: the AC's, sc-4718's where the web says the same thing, and the rest proposed for [en]. */
export const LW = {
  startFrom: 'Start from a layout',
  line: 'The plan copies the layout’s room. Nobody is seated yet.',
  legend: 'Your organisation’s layouts',
  use: 'Use this layout',
  choose: 'Choose a layout.',
  none: 'No layout is saved yet.',
  noneLine: 'A layout is saved from an event’s Seating on a computer.',
  deleted: 'That layout was deleted. Choose another.',
  failed: 'Couldn’t load your organisation’s layouts.',
  notStarted: 'The plan was not started. Try again.',
  conflict:
    'This event has a plan now, so a layout can only start an empty one. To start again, delete the plan in Room settings.',
  chooseToSee: 'Choose a layout to see its room.',
} as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const layoutSay = {
  copied: (name: string) => `The plan is ready, copied from ${name}. Nobody is seated yet.`,
  size: (w: string, l: string) => `${w} × ${l}`,
  counts: (tables: number, seats: number) =>
    `${plural(tables, 'table', 'tables')} · ${plural(seats, 'seat', 'seats')}`,
  label: (name: string, w: string, l: string, tables: number, seats: number) =>
    `${name}, ${w} by ${l}, ${plural(tables, 'table', 'tables')}, ${plural(seats, 'seat', 'seats')}`,
};

export interface SavedLayout {
  id: string;
  name: string;
  room: Room;
  sections: Section[];
  items: Item[];
}

/** What the API holds while the list is open: the demo's stand-in for a colleague on the web. */
export interface Meanwhile {
  /** A layout deleted on the web: Use this layout meets the 404. */
  gone: string | null;
  /** The plan a colleague started: Use this layout meets the 409, and the tablet shows it. */
  plan: { room: Room; items: Item[]; sections: Section[] } | null;
  /** The next use fails any other way, once. */
  fails: boolean;
}

export interface LayoutPick {
  saved: SavedLayout[];
  listed: 'ready' | 'failed';
  chosen: string | null;
  error: 'choose' | 'deleted' | 'notStarted' | null;
  meanwhile: Meanwhile;
}

export type LayoutAction =
  | { type: 'openLayouts' }
  | { type: 'chooseLayout'; id: string }
  | { type: 'useLayout' }
  | { type: 'layoutsRetry' }
  | { type: 'closeLayouts' };

export const NOTHING_MEANWHILE: Meanwhile = { gone: null, plan: null, fails: false };

export const tablesIn = (l: Pick<SavedLayout, 'items'>): number => l.items.filter(isTable).length;
export const seatsIn = (l: Pick<SavedLayout, 'items'>): number =>
  l.items.reduce((sum, it) => sum + usable(it), 0);

export function sizeOf(m: Seating, l: SavedLayout): string {
  return layoutSay.size(length(m, l.room.w), length(m, l.room.l));
}

export function countsOf(l: SavedLayout): string {
  return layoutSay.counts(tablesIn(l), seatsIn(l));
}

export function labelOf(m: Seating, l: SavedLayout): string {
  return layoutSay.label(l.name, length(m, l.room.w), length(m, l.room.l), tablesIn(l), seatsIn(l));
}

export function byName(saved: readonly SavedLayout[], locale = 'en'): SavedLayout[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  return [...saved].sort((a, b) => collator.compare(a.name, b.name));
}

const empty = (n: number): Chair[] =>
  Array.from({ length: n }, () => ({ state: 'empty' as const, who: null }));

const nobodySeated = (chairs: readonly Chair[]): Chair[] =>
  chairs.map((c) => ({ state: c.state === 'unusable' ? 'unusable' : 'empty', who: null }));

function item(
  id: string,
  kind: Item['kind'],
  name: string,
  extra: Partial<Item>,
  seats: number,
): Item {
  return {
    id,
    kind,
    name,
    label: '',
    x: 0,
    y: 0,
    d: 0,
    w: 0,
    l: 0,
    ends: 0,
    spacing: 0,
    rot: 0,
    sec: null,
    chairs: empty(seats),
    ...extra,
  };
}

function garden(id: string, name: string): SavedLayout {
  const spots = [400, 900, 1400].flatMap((x) => [500, 1000, 1500, 2000].map((y) => ({ x, y })));
  return {
    id,
    name,
    room: { name: 'Garden room', w: 1800, l: 2400 },
    sections: [
      { key: 'terrace', name: 'Terrace', colour: 'Teal' },
      { key: 'lawn', name: 'Lawn side', colour: 'Olive' },
    ],
    items: spots.map(({ x, y }, i) =>
      item(
        `g${i + 1}`,
        'round',
        `Table ${i + 1}`,
        { x, y, d: 150, sec: x < 900 ? 'terrace' : 'lawn' },
        i < 2 ? 12 : 8,
      ),
    ),
  };
}

function ceremony(): SavedLayout {
  return {
    id: 'lay-lawn',
    name: 'Ceremony lawn, Ashby Manor',
    room: { name: 'Ceremony lawn', w: 1600, l: 2000 },
    sections: [],
    items: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((label, i) =>
      item(
        `row${label}`,
        'row',
        `Row ${label}`,
        { label, x: 800, y: 600 + i * 150, spacing: 55 },
        12,
      ),
    ),
  };
}

function hall(): SavedLayout {
  return {
    id: 'lay-hall',
    name: 'Main hall, The Ashcombe Rooms',
    room: { ...ROOM },
    sections: [...SECTIONS],
    items: sampleItems(false).map((it) => ({ ...it, chairs: nobodySeated(it.chairs) })),
  };
}

export function sampleLayouts(): SavedLayout[] {
  return [garden('lay-garden', 'Garden room, Hotel Lumière'), ceremony(), hall()];
}

/** The most Name allows (sc-4718): 80 characters. */
export const LONG_LAYOUT =
  'The Great Ballroom on the first floor, east wing, by the terrace doors, Kew Hall';

export function withLongName(): SavedLayout[] {
  return [...sampleLayouts(), garden('lay-long', LONG_LAYOUT)];
}

export function layoutPick(saved: SavedLayout[] = sampleLayouts()): LayoutPick {
  return { saved, listed: 'ready', chosen: null, error: null, meanwhile: NOTHING_MEANWHILE };
}

function planFrom(m: Seating, l: SavedLayout): Seating {
  const room = { ...l.room };
  return {
    ...m,
    load: 'ready',
    room,
    sections: l.sections.map((s) => ({ ...s })),
    items: l.items.map((it) => ({ ...it, chairs: nobodySeated(it.chairs) })),
    layouts: layoutPick(m.layouts.saved),
    shown: m.size == null ? null : fit(m.size.w, m.size.h, room, m.size.pad),
    zoom: null,
    chosen: null,
    bar: { kind: 'tint', glyph: 'tick', words: layoutSay.copied(l.name) },
    save: 'saving',
  };
}

function startFromChosen(m: Seating): Seating {
  const p = m.layouts;
  const chosen = p.saved.find((l) => l.id === p.chosen);
  if (chosen == null) return { ...m, layouts: { ...p, error: 'choose' } };
  if (p.meanwhile.plan != null) {
    const plan = p.meanwhile.plan;
    return {
      ...m,
      load: 'ready',
      room: plan.room,
      items: plan.items,
      sections: plan.sections,
      layouts: layoutPick(p.saved),
      shown: m.size == null ? null : fit(m.size.w, m.size.h, plan.room, m.size.pad),
      zoom: null,
      bar: { kind: 'amber', words: LW.conflict },
    };
  }
  if (p.meanwhile.gone === chosen.id)
    return {
      ...m,
      layouts: {
        ...p,
        saved: p.saved.filter((l) => l.id !== chosen.id),
        chosen: null,
        error: 'deleted',
        meanwhile: { ...p.meanwhile, gone: null },
      },
    };
  if (p.meanwhile.fails)
    return {
      ...m,
      layouts: { ...p, error: 'notStarted', meanwhile: { ...p.meanwhile, fails: false } },
    };
  return planFrom(m, chosen);
}

export function layoutAct(m: Seating, a: LayoutAction): Seating {
  const p = m.layouts;
  switch (a.type) {
    case 'openLayouts':
      return { ...m, load: 'layouts', layouts: { ...p, chosen: null, error: null } };
    case 'chooseLayout':
      return { ...m, layouts: { ...p, chosen: a.id, error: null } };
    case 'useLayout':
      return startFromChosen(m);
    case 'layoutsRetry':
      return { ...m, layouts: { ...p, listed: 'ready' } };
    case 'closeLayouts':
      return { ...m, load: 'noPlan', layouts: { ...p, chosen: null, error: null } };
  }
}
