import { narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { RMW } from './guestRemove.ts';
import { type Line, MMW, lineWords } from './guestsMany.ts';
import { GW } from './guestsWords.ts';

export interface RemovedWords {
  lang: string;
  line: (line: Line) => string[];
  undo: string;
  undoOpen: string;
  noGuests: string;
  addGuest: string;
}

const ENGLISH: RemovedWords = {
  lang: 'en',
  line: lineWords,
  undo: RMW.undo,
  undoOpen: MMW.undoOpen,
  noGuests: GW.noGuests,
  addGuest: GW.addGuest,
};

/** The removal's line and the empty event card in the product's own words, in English unless `?locale=` names another language, so the French and Portuguese line at its half-window cap can be seen beside No guests yet and Add guest at 320 (sc-178168). */
export function useRemovedWords(): RemovedWords {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const asked = params.get('locale');

  if (asked == null) return ENGLISH;

  const lng = narrowLocale(asked);

  return {
    lang: lng,
    line: (line) => {
      if (line.kind !== 'removed' || line.stayed.length > 0) return lineWords(line);
      const words = {
        lng,
        count: line.guests,
        guests: t('guestSelect.guests', { lng, count: line.guests }),
        companions: t('guestSelect.companions', { lng, count: line.companions }),
      };

      return [
        t(line.companions === 0 ? 'guestSelect.removed' : 'guestSelect.removedWith', words),
        t('guestSelect.undoNote', { lng }),
      ];
    },
    undo: t('toast.undo', { lng }),
    undoOpen: t('guestList.undoOpen', { lng }),
    noGuests: t('guestList.noGuests', { lng }),
    addGuest: t('guestList.addGuest', { lng }),
  };
}
