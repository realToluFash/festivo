import type {
  MeasurementSystem,
  RoomFeature,
  SeatingChair,
  SeatingPlan,
} from '@soirely/api-client';
import {
  type WaitingParty,
  followNumberLocales,
  followPluralLocales,
  followValueStops,
  formatTimeOfDay,
  listFormat,
  seatingName,
} from '@soirely/domain';
import { type TFunction, type i18n, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { fieldText, metricUnit } from '../../kit/seatingArrange.ts';
import { placeName, sectionWords, sideWords } from '../../kit/seatingWords.ts';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import { PAD_ENGLISH } from './seatingPadWords.ts';
import { type StoryKey, type StoryWords, TRANSLATED } from './seatingRoomLanguages.ts';
import type { Preset, SavedNeed } from './seatingRoomRules.ts';
import { rowOf } from './seatingRoomRows.ts';

export const LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

export function languageOf(value: string | undefined): Language {
  return LANGUAGES.find((language) => language === value) ?? 'en';
}

export const ENGLISH = {
  findGuest: 'Find a guest',
  seatedGroup: 'Seated · {{count, number}}',
  notSeatedGroup: 'Not seated yet · {{count, number}}',
  nobodyMatches: 'Nobody matches this search.',
  nobodyComing: 'Nobody who is coming matches this search.',
  includeUnsure: 'Include Not sure yet and No reply',
  showSeat: 'Show seat',
  showSeatOf: 'Show seat, {{name}}',
  reviewSeats: 'Review seats',
  showNeeds: 'Show needs',
  spaceLine: 'Wheelchair space · {{state}}',
  currentSeats: 'Current seats',
  offGuestList: 'No longer on the guest list',
  foundAt: '{{name}} is at {{place}}.',
  foundIn: '{{name}} is at {{place}} · {{section}}.',
  seatAGuest: 'Seat a guest',
  chooseGuest: 'Choose a guest for {{place}}.',
  lastSeat: 'This is the last free seat here.',
  seatedTogether_one: '{{name}} and {{count, number}} guest are at {{table}}, seats {{seats}}.',
  seatedTogether_other: '{{name}} and {{count, number}} guests are at {{table}}, seats {{seats}}.',
  seatedApart_one:
    '{{name}} and {{count, number}} guest are at {{table}}, seats {{seats}}. They are not all side by side.',
  seatedApart_other:
    '{{name}} and {{count, number}} guests are at {{table}}, seats {{seats}}. They are not all side by side.',
  swapAsk: 'Swap {{first}} and {{second}}?',
  swapLine: '{{first}} takes {{firstPlace}}. {{second}} takes {{secondPlace}}.',
  swapped: '{{first}} and {{second}} have swapped seats.',
  seatsNeeded_one: '{{count, number}} more seat is needed for {{guests}}.',
  seatsNeeded_other: '{{count, number}} more seats are needed for {{guests}}.',
  guestCount_one: '{{count, number}} guest',
  guestCount_other: '{{count, number}} guests',
  seatsTaken_one: '{{count, number}} seat taken',
  seatsTaken_other: '{{count, number}} seats taken',
  seatsHeld_one: '{{count, number}} seat held for an unnamed companion',
  seatsHeld_other: '{{count, number}} seats held for unnamed companions',
  feetHint: 'Type 12′ 6″, 12 ft 6 in, 12.5 ft or 150 in.',
  metresHint: 'Enter a measurement in metres, for example 3.75.',
  seatGone: 'That seat is no longer available. Choose another seat.',
  guestGone: '{{name}} is no longer on the guest list.',
  tableAdded: '{{name}} added.',
  noFit: 'This table does not fit. Try another shape.',
  noTables: 'No tables yet',
  viewOnly: 'You have view-only access to this plan.',
  start: 'Start',
  retryOne: '{{name}} · {{place}}',
  retryParty_one: '{{name}} and {{count, number}} guest · {{place}}',
  retryParty_other: '{{name}} and {{count, number}} guests · {{place}}',
  presets: 'Room size presets',
  privateDining: 'Private dining room',
  restaurant: 'Restaurant',
  banquetHall: 'Banquet hall',
  tablesShowHere: 'Your tables and who sits at each will appear here.',
  startingNeeds: 'Only members who can manage seating can start the plan.',
  startedFirst: 'A seating plan already exists. You are viewing it now.',
  heldCount_one: '{{count, number}} held',
  heldCount_other: '{{count, number}} held',
  unusableCount_one: '{{count, number}} unusable',
  unusableCount_other: '{{count, number}} unusable',
  hereNow: 'Here now · {{count, number}}',
  notWaiting: '{{name}} is not coming or is off the list, so they can’t have a seat.',
  ...PAD_ENGLISH,
} as const;

/** Settled in all four already: the API names a new table, and the website a landmark. */
const ELSEWHERE: Record<Language, { table: string } & Record<RoomFeature['kind'], string>> = {
  en: {
    table: 'Table {n}',
    stage: 'Stage',
    dance_floor: 'Dance floor',
    bar: 'Bar',
    exit: 'Exit',
    pillar: 'Pillar',
    area: 'Area',
  },
  es: {
    table: 'Mesa {n}',
    stage: 'Escenario',
    dance_floor: 'Pista de baile',
    bar: 'Barra',
    exit: 'Salida',
    pillar: 'Columna',
    area: 'Área',
  },
  fr: {
    table: 'Table {n}',
    stage: 'Scène',
    dance_floor: 'Piste de danse',
    bar: 'Bar',
    exit: 'Sortie',
    pillar: 'Pilier',
    area: 'Espace',
  },
  pt: {
    table: 'Mesa {n}',
    stage: 'Palco',
    dance_floor: 'Pista de dança',
    bar: 'Bar',
    exit: 'Saída',
    pillar: 'Pilar',
    area: 'Espaço',
  },
};

export const STORY_WORDS: Record<Language, StoryWords> = { en: ENGLISH, ...TRANSLATED };

const APP = { en, es, fr, pt };

export type Say = TFunction;

export function story(t: Say, key: StoryKey, values?: Record<string, unknown>): string {
  const path: string = `seatingRoom.${key}`;

  return String(t(path, values ?? {}));
}

export function nobodyFound(t: Say, widens: boolean): string {
  return story(t, widens ? 'nobodyComing' : 'nobodyMatches');
}

export interface Speech {
  language: Language;
  i18n: i18n;
  t: Say;
}

const made = new Map<Language, Speech>();

export function speechIn(language: Language): Speech {
  const known = made.get(language);
  if (known != null) return known;
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    fallbackLng: 'en',
    resources: {
      en: { translation: { ...APP.en, seatingRoom: STORY_WORDS.en } },
      [language]: { translation: { ...APP[language], seatingRoom: STORY_WORDS[language] } },
    },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  followPluralLocales(i18n.services.pluralResolver);
  if (i18n.services.formatter != null) followNumberLocales(i18n.services.formatter);
  followValueStops(i18n.services.interpolator);
  const speech: Speech = { language, i18n, t: i18n.getFixedT(language) };
  made.set(language, speech);

  return speech;
}

const SEEN_AT = '2026-10-14T14:02:00Z';

export function lastSeen({ t, language }: Speech): string {
  return t('offline.asOf', { time: formatTimeOfDay(SEEN_AT, LOCALE[language], 'UTC') });
}

export function tableNamed(language: Language): (n: number) => string {
  return (n) => ELSEWHERE[language].table.replace('{n}', String(n));
}

/** The API names a table and a single seat that is added. A row it only letters. */
export function namesIn({ t, language }: Speech): {
  table: (n: number) => string;
  seat: (n: number) => string;
} {
  return { table: tableNamed(language), seat: (n) => t('seating.seatN', { n }) };
}

export function landmarkName(language: Language, { kind, name }: RoomFeature): string {
  return name ?? ELSEWHERE[language][kind];
}

export function placeCalled(t: Say, plan: SeatingPlan, id: string): string {
  const row = rowOf(plan, id);

  return row == null ? '' : placeName(t, row);
}

export function chairPlace(t: Say, plan: SeatingPlan, chair: SeatingChair): string {
  const row = rowOf(plan, chair.id);
  if (row == null) return '';
  const table = placeName(t, row);

  return row.item.kind === 'seat' ? table : t('seating.tableSeat', { table, seat: chair.seat });
}

export function sectionOf(t: Say, plan: SeatingPlan, placeId: string): string {
  const row = rowOf(plan, placeId);

  return row == null ? '' : sectionWords(t, plan, row);
}

/** Read as one line: “in the zone No section” is not a place, so a place in none is said alone. */
export function foundSaid(t: Say, plan: SeatingPlan, name: string, chair: SeatingChair): string {
  const place = chairPlace(t, plan, chair);
  if (rowOf(plan, chair.id)?.item.one.sectionId == null)
    return story(t, 'foundAt', { name, place });

  return story(t, 'foundIn', { name, place, section: sectionOf(t, plan, chair.id) });
}

export function shortLine(
  t: Say,
  table: string,
  free: number,
  name: string,
  party: number,
): string {
  return t('seating.listShortLine', {
    short: t('seating.tableShort', { table, count: free }),
    party: t('seating.tableShortParty', { name, party }),
  });
}

/** No line starts with a middle dot or ends on a plus, and a number keeps its word: “seat 9.”, “9 of 10”, “2 m”. */
export function tied(words: string): string {
  return words
    .replace(/ · (?=[\d.,\s]+$)/u, '\u00a0·\u00a0')
    .replaceAll(' · ', '\u00a0· ')
    .replace(/ \+ (?=\d)/gu, ' +\u00a0')
    .replace(/(?<!\d)(\d{1,3}) (\p{L}{1,3}) (?=\d{1,3}(?!\d))/gu, '$1\u00a0$2\u00a0')
    .replace(/(?<=· )(\d{1,4}) (?=\p{L})/gu, '$1\u00a0')
    .replace(/(?<= \p{L}{1,3} )(\d{1,3}) (?=\p{L}{4,})/gu, '$1\u00a0')
    .replace(/ (\d{1,3}) (?=\p{L}+$)/gu, ' $1\u00a0')
    .replace(/(\p{L}) (?=\d{1,3}(?:[.,]|$))/gu, '$1\u00a0')
    .replace(/(\d) (?=(?:m|ft|in|pi|po|pol)\b)/gu, '$1\u00a0');
}

export function promptFor(t: Say, party: WaitingParty): string {
  const name = seatingName(t, party.lead);
  const count = party.companions.length;

  return count === 0 ? t('seating.pickOne', { name }) : t('seating.pickParty', { name, count });
}

export function retryLabel(t: Say, name: string, others: number, place: string): string {
  return others === 0
    ? story(t, 'retryOne', { name, place })
    : story(t, 'retryParty', { name, count: others, place });
}

export function chairList(language: Language, seats: readonly number[]): string {
  const sorted = [...seats].sort((a, b) => a - b).map(String);

  return listFormat(language, { type: 'conjunction' }).format(sorted);
}

export function asideWords(t: Say, held: number, unusable: number): string | null {
  const parts = [
    held > 0 ? story(t, 'heldCount', { count: held }) : null,
    unusable > 0 ? story(t, 'unusableCount', { count: unusable }) : null,
  ].filter((part) => part != null);

  return parts.length === 0 ? null : parts.join(' · ');
}

/** What a seat is or who is in it, after whether it is a wheelchair space. */
export function spaceWords(t: Say, space: boolean, state: string): string {
  return space ? story(t, 'spaceLine', { state }) : state;
}

export const NEED_WORDS: Record<SavedNeed, string> = {
  near_exit: 'guestNeeds.accessName.near_exit',
  wheelchair_space: 'guestNeeds.accessName.wheelchair_space',
};

export interface Sizes {
  system: MeasurementSystem;
  written: (cm: number) => string;
  shown: (cm: number) => string;
  /** With its unit, and as it can be typed: feet are shown grouped, and a typed 1,640 ft is not read. */
  limit: (cm: number) => string;
  unit: string | null;
}

export function sizesIn({ t, language }: Speech, system: MeasurementSystem): Sizes {
  const written = (cm: number) => fieldText(t, language, 'room', cm, system);
  const shown = (cm: number) => sideWords(t, language, cm, system);

  return {
    system,
    written,
    shown,
    limit: system === 'metric' ? shown : written,
    unit: system === 'metric' ? metricUnit(language, 'meter') : null,
  };
}

export function presetSize({ shown }: Sizes, { widthCm, lengthCm }: Preset): string {
  const [wide, long] = [widthCm, lengthCm].map((cm) => shown(cm).replaceAll(' ', '\u00a0'));

  return `${wide} × ${long}`;
}
