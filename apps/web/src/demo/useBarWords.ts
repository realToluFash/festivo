import { narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { MOST_AT_ONCE, MW } from './guestsMark.ts';
import { RDW } from './guestsRemind.ts';
import { GW } from './guestsWords.ts';

export interface BarWords {
  lang: string;
  bar: string;
  selected: (count: number) => string;
  withCompanions: (count: number) => string;
  narrowing: string;
  markAsInvited: string;
  sendInvitations: string;
  sendReminder: string;
  addToGroup: string;
  assignTable: string;
  remove: string;
  clear: string;
}

const ENGLISH: BarWords = {
  lang: 'en',
  bar: MW.bar,
  selected: MW.selected,
  withCompanions: MW.withCompanions,
  narrowing: MW.narrowing,
  markAsInvited: MW.markAsInvited,
  sendInvitations: GW.sendInvitations,
  sendReminder: RDW.sendReminder,
  addToGroup: MW.addToGroup,
  assignTable: MW.assignTable,
  remove: MW.remove,
  clear: MW.clear,
};

/** The selection bar in the product's own words, in English unless `?locale=` names another language, so six pills and Clear can be seen wrapping in French and Portuguese at a desk and at 320 (sc-166734). */
export function useBarWords(): BarWords {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const asked = params.get('locale');

  if (asked == null) return ENGLISH;

  const lng = narrowLocale(asked);

  return {
    lang: lng,
    bar: t('guestSelect.bar', { lng }),
    selected: (count) => t('guestSelect.selected', { lng, count }),
    withCompanions: (count) => t('guestSelect.withCompanions', { lng, count }),
    narrowing: t('guestSelect.narrowing', { lng, most: MOST_AT_ONCE }),
    markAsInvited: t('guestSelect.markAsInvited', { lng }),
    sendInvitations: t('guestList.sendInvitations', { lng }),
    sendReminder: t('guestSelect.sendReminder', { lng }),
    addToGroup: t('guestSelect.addToGroup', { lng }),
    assignTable: t('guestSeating.assignTable', { lng }),
    remove: t('guestSelect.remove', { lng }),
    clear: t('guestSelect.clear', { lng }),
  };
}
