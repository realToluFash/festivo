import { TABLE_DEFAULTS, type TableShape } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { tableSizeText } from '../../kit/seatingArrange.ts';
import type { FrameIn } from '../assistant/assistantModel.ts';
import {
  SHAPE_CHOICES,
  SHAPE_KIND,
  type Seating,
  type ViewName,
  sectionOf,
  shapeWord,
} from './SeatingModel.ts';
import type { ChairState, ColourName, Item, Kind } from './SeatingSample.ts';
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
  addASection: string;
  /** The List's headings: Name, Section, Seats and Seated. */
  columns: readonly [string, string, string, string];
  noSection: string;
  nobodyYet: string;
  /** An open List row's chairs, with what a tap there offers. */
  seatNumber: (n: number) => string;
  chairSaid: (n: number, word: string) => string;
  chairStates: Record<Exclude<ChairState, 'taken'>, string>;
  seatHere: string;
  swap: string;
  beingMoved: string;
  unseat: string;
  moveTo: string;
  markUsable: string;
  markUnusable: string;
  /** The selected table's two pickers, whose section heading is the List's. */
  section: string;
  shapeLabel: string;
  shapeValue: (kind: Kind) => string;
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

const ADDED: readonly (readonly [TableKind, TableShape])[] = [
  ['round', 'round'],
  ['rect', 'rectangular'],
  ['head', 'head'],
  ['cocktail', 'cocktail'],
];

const SHAPE_KEY = {
  round: 'seating.shapeRound',
  rect: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
  single: 'seating.singleSeat',
} as const;

function addMenuOf(frameIn: FrameIn, t: TFunction): SeatingFrameWords['addMenu'] {
  return ADDED.map(([kind, shape]) => {
    const { seats, ...size } = TABLE_DEFAULTS[shape];

    return [
      kind,
      t('seating.addMenuLine', {
        shape: t(SHAPE_KEY[kind]),
        size: tableSizeText(t, frameIn, { shape, ...size }, 'metric'),
        seats: t(kind === 'cocktail' ? 'seating.placesCount' : 'seating.seatsCount', {
          count: seats,
        }),
      }),
    ];
  });
}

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
      sections: say.sectionsCount,
      addASection: W.addSection,
      columns: [W.name, W.section, W.seats, W.seated],
      noSection: W.noSection,
      nobodyYet: W.nobodyYet,
      seatNumber: say.seatNumber,
      chairSaid: say.chairName,
      chairStates: { empty: W.empty, held: W.held, unusable: W.unusable },
      seatHere: W.seatHere,
      swap: W.swap,
      beingMoved: W.beingMoved,
      unseat: W.unseat,
      moveTo: W.moveTo,
      markUsable: W.markUsable,
      markUnusable: W.markUnusable,
      section: W.section,
      shapeLabel: W.shape,
      shapeValue: (kind) => SHAPE_CHOICES.find((one) => SHAPE_KIND[one] === kind) ?? '',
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
      addMenu: addMenuOf(frameIn, t),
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
    addASection: t('seating.addASection'),
    columns: [t('seating.name'), t('seating.section'), t('seating.seats'), t('seating.listSeated')],
    noSection: t('seating.noSection'),
    nobodyYet: t('seating.listNobodyYet'),
    seatNumber: (n) => t('seating.seatN', { n }),
    chairSaid: (seat, state) => t('seating.seatSaid', { seat, state }),
    chairStates: {
      empty: t('seating.empty'),
      held: t('seating.held'),
      unusable: t('seating.unusable'),
    },
    seatHere: t('seating.seatHere'),
    swap: t('seating.swap'),
    beingMoved: t('seating.beingMoved'),
    unseat: t('seating.unseat'),
    moveTo: t('seating.moveTo'),
    markUsable: t('seating.markUsable'),
    markUnusable: t('seating.markUnusable'),
    section: t('seating.section'),
    shapeLabel: t('seating.shape'),
    shapeValue: (kind) => (kind === 'row' ? '' : t(SHAPE_KEY[kind])),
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
    addMenu: addMenuOf(frameIn, t),
  };
}

export function sectionIn(m: Seating, it: Item, words: SeatingFrameWords): string {
  return sectionOf(m, it.sec)?.name ?? words.noSection;
}
