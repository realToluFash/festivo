import type { TFunction } from 'i18next';

import type { FrameIn } from '../assistant/assistantModel.ts';
import type { ViewName } from './SeatingModel.ts';
import type { ColourName } from './SeatingSample.ts';
import { W, say } from './SeatingWords.ts';

export interface SeatingFrameWords {
  summary: (tables: number, seated: number, coming: number, free: number) => string;
  print: string;
  cancel: string;
  addSection: string;
  views: Record<ViewName, string>;
  colours: Record<ColourName, string>;
}

/** Seating's summary line, Print and Add a section's buttons and colour names in the frame's locale: the demo's English, or the app's catalogue (sc-3983, qa's #195768). */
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
  };
}
