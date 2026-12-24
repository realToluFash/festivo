import type { TFunction } from 'i18next';

import { tableSizeText } from '../../kit/seatingArrange.ts';
import type { FrameIn } from '../assistant/assistantModel.ts';
import { type ViewName, shapeWord } from './SeatingModel.ts';
import type { ColourName, Item, Kind } from './SeatingSample.ts';
import { W, say } from './SeatingWords.ts';

export interface SeatingFrameWords {
  summary: (tables: number, seated: number, coming: number, free: number) => string;
  print: string;
  cancel: string;
  addSection: string;
  views: Record<ViewName, string>;
  colours: Record<ColourName, string>;
  room: string;
  roomSettings: string;
  sections: (count: number) => string;
  sectionsAtLimit: (count: number) => string;
  addASection: string;
  /** The List's headings: Name, Section, Seats and Seated. */
  columns: readonly [string, string, string, string];
  noSection: string;
  nobodyYet: string;
  of: (filled: number, usable: number) => string;
  shape: (it: Item) => string;
  /** The side panel's switch. */
  arrange: string;
  seat: string;
  snap: string;
  on: string;
  off: string;
  addTable: string;
  addRow: string;
  addSeat: string;
  /** Add table's menu, a line for each shape with the size and seats it starts at. */
  addMenu: readonly (readonly [TableKind, string])[];
}

export type TableKind = Exclude<Kind, 'row' | 'single'>;

const ADD: readonly [TableKind, string][] = [
  ['round', 'Round table · 180 cm · 10 seats'],
  ['rect', 'Rectangular table · 180 × 76 cm · 6 seats'],
  ['head', 'Head table · 240 × 76 cm · 4 seats'],
  ['cocktail', 'Cocktail table · 60 cm · 4 places'],
];

const ADDED = {
  round: { widthCm: 180, lengthCm: 180, seats: 10 },
  rect: { widthCm: 180, lengthCm: 76, seats: 6 },
  head: { widthCm: 240, lengthCm: 76, seats: 4 },
  cocktail: { widthCm: 60, lengthCm: 60, seats: 4 },
} as const satisfies Record<TableKind, object>;

const SHAPE_KEY = {
  round: 'seating.shapeRound',
  rect: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
  single: 'seating.singleSeat',
} as const;

/** Seating's summary line, Print, Add a section's buttons and colour names, the side panel's headings with their links, the List's own words, the Arrange switch, Snap to grid and Add's buttons with their menu in the frame's locale: the demo's English, or the app's catalogue (sc-3983, qa's #195768, sc-204943, sc-205642). */
export function seatingFrameWordsOf(frameIn: FrameIn, t: TFunction): SeatingFrameWords {
  if (frameIn === 'en')
    return {
      summary: say.summary,
      print: W.print,
      cancel: W.cancel,
      addSection: W.addSectionVerb,
      views: { 'Floor plan': W.floorPlan, Tables: W.tables, List: W.list },
      colours: {
        Blue: 'Blue',
        Purple: 'Purple',
        Plum: 'Plum',
        Wine: 'Wine',
        Rose: 'Rose',
        Brown: 'Brown',
        Olive: 'Olive',
        Teal: 'Teal',
      },
      room: W.room,
      roomSettings: W.roomSettings,
      sections: () => W.sections,
      sectionsAtLimit: say.sectionsCount,
      addASection: W.addSection,
      columns: [W.name, W.section, W.seats, W.seated],
      noSection: W.noSection,
      nobodyYet: W.nobodyYet,
      of: say.of,
      shape: shapeWord,
      arrange: W.arrange,
      seat: W.seat,
      snap: W.snap,
      on: W.on,
      off: W.off,
      addTable: W.addTable,
      addRow: W.addRow,
      addSeat: W.addSeat,
      addMenu: ADD,
    };

  return {
    summary: (tables, seated, coming, free) =>
      t('seating.summaryLine', {
        tables: t('seating.summaryTables', { count: tables }),
        seated: t('seating.summarySeated', { seated, count: coming }),
        free: t('seating.summaryFree', { count: free }),
      }),
    print: t('seatingPrint.print'),
    cancel: t('seating.cancel'),
    addSection: t('seating.addSection'),
    views: {
      'Floor plan': t('seating.floorPlan'),
      Tables: t('seating.tables'),
      List: t('seating.list'),
    },
    colours: {
      Blue: t('seating.colours.blue'),
      Purple: t('seating.colours.purple'),
      Plum: t('seating.colours.plum'),
      Wine: t('seating.colours.wine'),
      Rose: t('seating.colours.rose'),
      Brown: t('seating.colours.brown'),
      Olive: t('seating.colours.olive'),
      Teal: t('seating.colours.teal'),
    },
    room: t('seating.room'),
    roomSettings: t('seating.roomSettings'),
    sections: (count) => t('seating.sectionsCount', { count }),
    sectionsAtLimit: (count) => t('seating.sectionsCount', { count }),
    addASection: t('seating.addASection'),
    columns: [t('seating.name'), t('seating.section'), t('seating.seats'), t('seating.listSeated')],
    noSection: t('seating.noSection'),
    nobodyYet: t('seating.listNobodyYet'),
    of: (filled, usable) => t('seating.listCount', { taken: filled, seats: usable }),
    shape: (it) =>
      it.kind === 'row' ? t('seating.rowOf', { count: it.chairs.length }) : t(SHAPE_KEY[it.kind]),
    arrange: t('seating.arrangeTab'),
    seat: t('seating.seatBlock'),
    snap: t('seating.snap'),
    on: t('seating.on'),
    off: t('seating.off'),
    addTable: t('seating.addTable'),
    addRow: t('seating.addRow'),
    addSeat: t('seating.addSeat'),
    addMenu: ADD.map(([kind]) => {
      const { seats, ...size } = ADDED[kind];

      return [
        kind,
        t('seating.addMenuLine', {
          shape: t(SHAPE_KEY[kind]),
          size: tableSizeText(t, frameIn, { shape: kind, ...size }, 'metric'),
          seats: t(kind === 'cocktail' ? 'seating.placesCount' : 'seating.seatsCount', {
            count: seats,
          }),
        }),
      ];
    }),
  };
}
