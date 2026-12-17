import { listFormat, narrowLocale } from '@soirely/domain';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { EVENT_WORDS } from './events.ts';
import { RMW } from './guestRemove.ts';
import { type Line, MMW, type Stay, lineWords } from './guestsMany.ts';
import { GW } from './guestsWords.ts';

export interface RemovedWords {
  lang: string;
  /** The language a line is said in: a line the product's keys do not word here stays in English. */
  lineLang: (line: Line) => string;
  line: (line: Line) => string[];
  undo: string;
  undoOpen: string;
  secondsLeft: (left: number) => string;
  noGuests: string;
  addGuest: string;
  backToSelection: string;
  /** An empty Draft's card: why nobody can be invited yet, and Make live or Change dates beside Add guest (sc-178168, 17 Dec). */
  draft: string;
  draftLine: string;
  makeLive: string;
  changeDates: string;
  noMatch: string;
  noMatchLine: string;
  clear: string;
}

const ENGLISH: RemovedWords = {
  lang: 'en',
  lineLang: () => 'en',
  line: lineWords,
  undo: RMW.undo,
  undoOpen: MMW.undoOpen,
  secondsLeft: RMW.secondsLeft,
  noGuests: GW.noGuests,
  addGuest: GW.addGuest,
  backToSelection: MMW.backToSelection,
  draft: 'Draft',
  draftLine: GW.draftLine,
  makeLive: GW.makeLive,
  changeDates: EVENT_WORDS.changeDates,
  noMatch: GW.noMatch,
  noMatchLine: GW.noMatchLine,
  clear: GW.clear,
};

const WORDED: ReadonlySet<Line['kind']> = new Set(['removed', 'nothingRemoved', 'undone']);

/** The removal's line and the empty event card and No guests match with its Clear in the product's own words, in English unless `?locale=` names another language, so the French and Portuguese line at its half-window cap can be seen beside No guests yet and Add guest at 320 (sc-178168). */
export function useRemovedWords(): RemovedWords {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const asked = params.get('locale');

  if (asked == null) return ENGLISH;

  const lng = narrowLocale(asked);

  return {
    lang: lng,
    lineLang: (line) => (WORDED.has(line.kind) ? lng : 'en'),
    line: (line) => removalWords(t, lng, line) ?? lineWords(line),
    undo: t('toast.undo', { lng }),
    undoOpen: t('guestList.undoOpen', { lng }),
    secondsLeft: (left) => t('toast.secondsLeft', { lng, count: left }),
    noGuests: t('guestList.noGuests', { lng }),
    addGuest: t('guestList.addGuest', { lng }),
    backToSelection: t('guestSelect.backToSelection', { lng }),
    draft: t('events.draft', { lng }),
    draftLine: t('eventLive.guestsBlocked', { lng }),
    makeLive: t('eventLive.makeLive', { lng }),
    changeDates: t('eventLive.changeDates', { lng }),
    noMatch: t('guestList.noMatch', { lng }),
    noMatchLine: t('guestList.noMatchLine', { lng }),
    clear: t('guestList.clear', { lng }),
  };
}

/** The removal lines in the product's keys, as guestSelect.ts words them; null for any other line. */
export function removalWords(t: TFunction, lng: string, line: Line): string[] | null {
  switch (line.kind) {
    case 'removed': {
      const words = {
        lng,
        count: line.guests,
        guests: t('guestSelect.guests', { lng, count: line.guests }),
        companions: t('guestSelect.companions', { lng, count: line.companions }),
      };

      return [
        t(line.companions === 0 ? 'guestSelect.removed' : 'guestSelect.removedWith', words),
        ...notChanged(t, lng, line.stayed),
        t('guestSelect.undoNote', { lng }),
      ];
    }
    case 'nothingRemoved':
      return [
        t('guestSelect.nothingRemoved', { lng }),
        ...line.stayed.map((one) =>
          t(one.why === 'arrived' ? 'guestSelect.staysArrived' : 'guestSelect.staysCompanion', {
            lng,
            name: one.name,
          }),
        ),
      ];
    case 'undone':
      return [t('guestSelect.undone', { lng, count: line.guests })];
    default:
      return null;
  }
}

function notChanged(t: TFunction, lng: string, stays: readonly Stay[]): string[] {
  if (stays.length === 0) return [];
  const list = listFormat(lng, { type: 'conjunction' });

  return [
    t('guestSelect.notChanged', {
      lng,
      count: stays.length,
      reasons: list.format(
        stays.map((one) =>
          t(one.why === 'arrived' ? 'guestSelect.hasArrived' : 'guestSelect.companionHasArrived', {
            lng,
            name: one.name,
          }),
        ),
      ),
    }),
  ];
}
