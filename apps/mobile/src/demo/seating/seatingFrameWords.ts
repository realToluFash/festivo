import type { TFunction } from 'i18next';

import type { FrameIn } from '../assistant/assistantModel.ts';
import { W, say } from './SeatingWords.ts';

export interface SeatingFrameWords {
  summary: (tables: number, seated: number, coming: number, free: number) => string;
  print: string;
  cancel: string;
  addSection: string;
}

/** Seating's summary line, Print and Add a section's buttons in the frame's locale: the demo's English, or the app's catalogue (sc-3983, qa's #195768). */
export function seatingFrameWordsOf(frameIn: FrameIn, t: TFunction): SeatingFrameWords {
  if (frameIn === 'en')
    return {
      summary: say.summary,
      print: W.print,
      cancel: W.cancel,
      addSection: W.addSectionVerb,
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
  };
}
