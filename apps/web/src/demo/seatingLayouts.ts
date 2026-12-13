import { demoWords } from './demoWords.ts';
import { type Feature, sampleFeatures } from './roomFeatures.ts';
import {
  type Item,
  type Plan,
  type Room,
  type Section,
  type Units,
  VENUE,
  emptyChairs,
  isTable,
  lengthOf,
  samplePlan,
  usable,
} from './seating.ts';

/** sc-4718's English, from its AC and Decided, 12 Dec, with the words `Layouts.dc.html` proposed; [en] owns every word. */
export const LAYOUT_WORDS = {
  layouts: 'Layouts',
  layoutsLine_one: '1 of 50 · shared with everyone in your organisation who manages seating',
  layoutsLine_other:
    '{{count}} of 50 · shared with everyone in your organisation who manages seating',
  noLayouts: 'No layouts saved yet.',
  noLayoutsLine:
    'Save this room as a layout, and any event’s plan in your organisation can start from it.',
  saveAs: 'Save as a layout',
  saveLine: 'Saves this room, not the guests.',
  name: 'Name',
  counter: '{{count}} of 80 characters',
  saved: 'What is saved',
  savedLine:
    'The room’s name and size, its sections, tables, rows and single seats, and its features and wheelchair spaces.',
  never: 'What never is',
  neverLine: 'Who sits where, notes and access needs.',
  save: 'Save',
  cancel: 'Cancel',
  savedAs: 'Saved as a layout. Use it from any event’s Seating page.',
  nameBlank: 'Enter a name for the layout.',
  nameLong: 'Use 80 characters or fewer.',
  nameTaken: 'Your organisation already has a layout called {{name}}.',
  limit: 'Your organisation has 50 layouts. Delete one to save another.',
  startFrom: 'Start from a layout',
  startFromLine: 'The plan copies the layout’s room. Nobody is seated yet.',
  chooseLegend: 'Your organisation’s layouts',
  use: 'Use this layout',
  choose: 'Choose a layout.',
  noneSaved: 'No layout is saved yet.',
  noneSavedLine:
    'Once a room is saved as a layout from an event’s Seating page, it is listed here.',
  close: 'Close',
  used: 'The plan is ready, copied from {{name}}. Nobody is seated yet.',
  conflict:
    'This event has a plan now, so a layout can only start an empty one. To start again, delete the plan in Room settings.',
  showPlan: 'Show the plan',
  chooseHint: 'Choose a layout to see its room.',
  size: '{{width}} × {{length}}',
  tables_one: '1 table',
  tables_other: '{{count}} tables',
  seats_one: '1 seat',
  seats_other: '{{count}} seats',
  alt: 'Room {{width}} by {{length}}, {{tables}}, {{seats}}',
  rename: 'Rename',
  renameNamed: 'Rename {{name}}',
  deleteShort: 'Delete',
  deleteNamed: 'Delete {{name}}',
  deleteAsk: 'Delete {{name}}?',
  deleteLine: 'Plans made from it are unaffected.',
  keep: 'Keep it',
  delete: 'Delete layout',
  deleted: '{{name}} deleted. Plans made from it are unaffected.',
} as const;

export const LW = LAYOUT_WORDS;

export const { filled: say, many } = demoWords(LAYOUT_WORDS);

export const NAME_MAX = 80;
export const LAYOUT_LIMIT = 50;

export interface Layout {
  id: string;
  name: string;
  room: Room;
  sections: Section[];
  items: Item[];
  features: Feature[];
}

export interface LayoutUi {
  saved: Layout[];
  venue: string | null;
  saving: { name: string; error: string | null; limit: boolean } | null;
  renaming: { id: string; name: string; error: string | null } | null;
  chosen: string | null;
  chooseError: boolean;
  /** A colleague started the plan while the picker was open: Use this layout meets the 409. */
  planMeanwhile: boolean;
  conflict: boolean;
  /** sc-159808: the Arrange panel's Room heading drawn in this locale's words, to show where its links go when they do not fit. */
  head: HeadLang;
}

/** sc-159808: the Room heading and its two links as the web's four locales say them (seating.room, seating.roomSettings, seating.layouts.layouts); Spanish and French are the longest. */
export const HEAD_WORDS = {
  en: { room: 'Room', settings: 'Room settings', layouts: 'Layouts' },
  es: { room: 'Sala', settings: 'Configuración de la sala', layouts: 'Distribuciones' },
  fr: { room: 'Salle', settings: 'Paramètres de la salle', layouts: 'Dispositions' },
  pt: { room: 'Sala', settings: 'Definições da sala', layouts: 'Disposições' },
} as const;

export type HeadLang = keyof typeof HEAD_WORDS;

export function lengthIn(name: string): number {
  return [...name].length;
}

export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .toLocaleLowerCase('en');
}

export function nameDefault(room: string, venue: string | null): string {
  const named = room.trim();
  const at = venue?.trim() ?? '';

  if (named === '') return at;
  if (at === '') return named;
  const both = `${named}, ${at}`;

  return lengthIn(both) > NAME_MAX ? named : both;
}

export function nameRefusal(
  name: string,
  saved: readonly Layout[],
  except: string | null = null,
): string | null {
  const trimmed = name.trim();

  if (trimmed === '') return LW.nameBlank;
  if (lengthIn(trimmed) > NAME_MAX) return LW.nameLong;
  const taken = saved.find((one) => one.id !== except && nameKey(one.name) === nameKey(trimmed));

  return taken == null ? null : say(LW.nameTaken, { name: taken.name });
}

export function byName(saved: readonly Layout[], locale: string): Layout[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });

  return [...saved].sort((a, b) => collator.compare(a.name, b.name));
}

export function tablesIn(layout: Pick<Layout, 'items'>): number {
  return layout.items.filter(isTable).length;
}

export function seatsIn(layout: Pick<Layout, 'items'>): number {
  return layout.items.reduce((sum, item) => sum + usable(item), 0);
}

export function sizeLine(room: Room, units: Units): string {
  return say(LW.size, { width: lengthOf(room.w, units), length: lengthOf(room.l, units) });
}

export function countsLine(layout: Pick<Layout, 'items'>): string {
  return `${many('tables', tablesIn(layout))} · ${many('seats', seatsIn(layout))}`;
}

export function altOf(layout: Layout, units: Units): string {
  return say(LW.alt, {
    width: lengthOf(layout.room.w, units),
    length: lengthOf(layout.room.l, units),
    tables: many('tables', tablesIn(layout)),
    seats: many('seats', seatsIn(layout)),
  });
}

/** What Duplicate event copies of a plan (sc-3593): the room, never the guests. */
export function layoutOf(plan: Plan, id: string, name: string): Layout {
  if (plan.room == null) throw new Error('Only a plan with a room is saved as a layout');
  return {
    id,
    name: name.trim(),
    room: { ...plan.room },
    sections: plan.sections.map((one) => ({ ...one })),
    items: plan.items.map((item) => ({
      id: item.id,
      kind: item.kind,
      name: item.name,
      ...(item.label == null ? {} : { label: item.label }),
      x: item.x,
      y: item.y,
      ...(item.d == null ? {} : { d: item.d }),
      ...(item.w == null ? {} : { w: item.w }),
      ...(item.l == null ? {} : { l: item.l }),
      ...(item.ends == null ? {} : { ends: item.ends }),
      ...(item.spacing == null ? {} : { spacing: item.spacing }),
      rot: item.rot,
      sec: item.sec,
      chairs: item.chairs.map((chair) =>
        chair.state === 'unusable'
          ? { state: 'unusable' as const }
          : chair.space === true
            ? { state: 'empty' as const, space: true }
            : { state: 'empty' as const },
      ),
    })),
    features: (plan.features ?? []).map((one) => ({ ...one })),
  };
}

export function planFrom(layout: Layout): Plan {
  return {
    room: { ...layout.room },
    sections: layout.sections.map((one) => ({ ...one })),
    items: layout.items.map((item) => ({
      ...item,
      chairs: item.chairs.map((chair) => ({ ...chair })),
    })),
    features: layout.features.map((one) => ({ ...one })),
  };
}

function round(id: string, name: string, x: number, y: number, seats: number, sec: string): Item {
  return { id, kind: 'round', name, x, y, d: 150, rot: 0, sec, chairs: emptyChairs(seats) };
}

function garden(id: string, name: string): Layout {
  const spots: [number, number][] = [400, 900, 1400].flatMap((x) =>
    [500, 1000, 1500, 2000].map((y): [number, number] => [x, y]),
  );

  return {
    id,
    name,
    room: { name: 'Garden room', w: 1800, l: 2400 },
    sections: [
      { id: 'terrace', name: 'Terrace', colour: 'Teal' },
      { id: 'lawn', name: 'Lawn side', colour: 'Olive' },
    ],
    items: spots.map(([x, y], i) =>
      round(`g${i + 1}`, `Table ${i + 1}`, x, y, i < 2 ? 12 : 8, x < 900 ? 'terrace' : 'lawn'),
    ),
    features: [
      {
        id: 'g-exit',
        kind: 'exit',
        name: 'Exit',
        shape: 'rect',
        w: 180,
        l: 40,
        x: 900,
        y: 2360,
        rot: 0,
      },
    ],
  };
}

function ceremony(): Layout {
  const labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  return {
    id: 'lay-lawn',
    name: 'Ceremony lawn, Ashby Manor',
    room: { name: 'Ceremony lawn', w: 1600, l: 2000 },
    sections: [],
    items: labels.map((label, i) => ({
      id: `row${label}`,
      kind: 'row',
      name: `Row ${label}`,
      label,
      x: 800,
      y: 600 + i * 150,
      spacing: 55,
      rot: 0,
      sec: null,
      chairs: emptyChairs(12),
    })),
    features: [
      {
        id: 'l-stage',
        kind: 'stage',
        name: 'Stage',
        shape: 'rect',
        w: 600,
        l: 250,
        x: 800,
        y: 220,
        rot: 0,
      },
    ],
  };
}

export function sampleLayouts(): Layout[] {
  return [
    garden('lay-garden', 'Garden room, Hotel Lumière'),
    ceremony(),
    layoutOf(
      { ...samplePlan(), features: sampleFeatures() },
      'lay-hall',
      'Main hall, The Landmark',
    ),
  ];
}

export function fiftyLayouts(): Layout[] {
  const venues = ['Hotel Lumière', 'Ashby Manor', 'The Landmark', 'Eko Hotel', 'Kew Orangery'];
  const more = Array.from({ length: LAYOUT_LIMIT - 3 }, (_, i) =>
    garden(`lay-${i + 4}`, `Room ${i + 4}, ${venues[i % venues.length]}`),
  );

  return [...sampleLayouts(), ...more];
}

export const NO_LAYOUTS: LayoutUi = {
  saved: [],
  venue: VENUE,
  saving: null,
  renaming: null,
  chosen: null,
  chooseError: false,
  planMeanwhile: false,
  conflict: false,
  head: 'en',
};

export function freshLayouts(): LayoutUi {
  return { ...NO_LAYOUTS, saved: sampleLayouts() };
}

export const LONG_ROOM_NAME =
  'The Great Ballroom on the first floor, east wing, by the terrace doors';
