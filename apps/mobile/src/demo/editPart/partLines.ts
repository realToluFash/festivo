import {
  EVENT_NAME_MAXIMUM,
  EVENT_TYPES,
  type EventType,
  type ZoneRow,
  currencyChoices,
  eventNameLength,
  foldedName,
  heldCurrencyLabel,
} from '@soirely/domain';

import { currencyMatches } from '../../components/currencyMatches.ts';
import { zoneCityOf } from '../events/readableLabels.ts';
import { zonesAtStart } from '../events/startOffsets.ts';
import type { Language, Speech } from '../replyBy/replyByWords.ts';
import { ZONE_LISTS, heldZoneName } from '../zoneRow/zoneRows.ts';
import type { Draft } from './partRules.ts';

/** A field that grows with its words takes no break of its own, as one pasted has. */
export const onOneLine = (typed: string): string => typed.replace(/[\r\n]+/gu, ' ');

export const zonesIn = (language: Language): readonly ZoneRow[] => ZONE_LISTS[language];

export function zoneShown({ language }: Speech, draft: Draft): string {
  const start = { date: draft.startDate, time: draft.startTime };

  return heldZoneName(draft.zone, zonesAtStart(zonesIn(language), start));
}

/** The zone’s city as the form’s Time zone field has it; null with no zone. */
export const fieldCity = ({ language }: Speech, zone: string): string | null =>
  zoneCityOf(zone, zonesIn(language));

/** Null with no zone: there is no city to name. */
export function timesIn(speech: Speech, zone: string): string | null {
  const city = fieldCity(speech, zone);

  return city == null ? null : speech.t('eventForm.timesIn', { zone: city });
}

export const nameCount = ({ t }: Speech, name: string): string =>
  t('eventForm.nameCount', { count: eventNameLength(name), most: EVENT_NAME_MAXIMUM });

export const typeWords = ({ t }: Speech, type: EventType): string => t(`eventTypes.${type}`);

export function typesFound(speech: Speech, typed: string): readonly EventType[] {
  const sought = foldedName(typed.trim());

  return EVENT_TYPES.filter((type) => foldedName(typeWords(speech, type)).includes(sought));
}

const retired =
  ({ t }: Speech) =>
  (code: string) =>
    t('orgGeneral.currencyRetired', { code });

export const currencyShown = (speech: Speech, code: string): string =>
  heldCurrencyLabel(code, speech.locale, retired(speech));

/** The saved currency leads, whichever is chosen. */
export function currenciesFound(speech: Speech, saved: string, typed: string) {
  const offered = currencyChoices(saved, speech.locale, retired(speech));
  const leads = ({ code }: { code: string }) => code === saved;

  return currencyMatches(
    [...offered.filter(leads), ...offered.filter((one) => !leads(one))],
    typed.trim(),
  );
}
