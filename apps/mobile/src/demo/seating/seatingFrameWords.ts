import type { TFunction } from 'i18next';

import type { FrameIn } from '../assistant/assistantModel.ts';
import { type ViewName, shapeWord } from './SeatingModel.ts';
import type { ColourName, Item } from './SeatingSample.ts';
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
}

const SHAPE_KEY = {
  round: 'seating.shapeRound',
  rect: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
  single: 'seating.singleSeat',
} as const;

/** Seating's summary line, Print, Add a section's buttons and colour names, the side panel's headings with their links and the List's own words in the frame's locale: the demo's English, or the app's catalogue (sc-3983, qa's #195768, sc-204943). */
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
  };
}
