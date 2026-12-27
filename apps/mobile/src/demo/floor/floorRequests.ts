import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import type { TabLanguage } from '../undoDock/undoDockRules.ts';

export const REQUESTS_TITLE_SIZE = 20;
export const REQUESTS_COUNT_SIZE = 13;
export const REQUESTS_ADD_SIZE = 14;

const WORDS = { en: en.service.floor.requests, fr: fr.service.floor.requests } as const;

/** ?requests=2 draws Table 2's Requests part with two open, ?requests=0 with none (sc-137720); without it the table draws as before. */
export function floorRequestsOf(raw: string | undefined): number | null {
  if (raw === '0') return 0;
  if (raw === '2') return 2;

  return null;
}

export function requestsTitleIn(language: TabLanguage): string {
  return WORDS[language].title;
}

export function addRequestIn(language: TabLanguage): string {
  return WORDS[language].add;
}

export function noneOpenIn(language: TabLanguage): string {
  return WORDS[language].none;
}

/** The product's "{n} open": French takes the singular at 0 and 1, English at 1 alone. */
export function openWordsIn(count: number, language: TabLanguage): string {
  const one = language === 'fr' ? count <= 1 : count === 1;
  const words = one ? WORDS[language].open_one : WORDS[language].open_other;

  return words.replace('{{count, number}}', String(count));
}

export interface TableRequest {
  id: string;
  kind: 'table' | 'other';
  seat: number | null;
  words: Readonly<Record<TabLanguage, string>>;
  minutes: number;
}

// Two open requests nobody has taken, as GuestRequestRead carries them: kind, seat, the words typed, and when it opened.
export const TABLE_2_REQUESTS: readonly TableRequest[] = [
  {
    id: 'water',
    kind: 'table',
    seat: null,
    words: { en: 'More water for the table', fr: 'Plus d’eau pour la table' },
    minutes: 6,
  },
  {
    id: 'chair',
    kind: 'other',
    seat: 3,
    words: { en: 'A high chair', fr: 'Une chaise haute' },
    minutes: 2,
  },
];

export function requestKindIn(r: TableRequest, language: TabLanguage): string {
  const kind = WORDS[language].kinds[r.kind];
  if (r.seat == null) return kind;

  return WORDS[language].seatOf.replace('{{kind}}', kind).replace('{{seat}}', String(r.seat));
}

export function nobodyOnItIn(r: TableRequest, language: TabLanguage): string {
  return WORDS[language].nobody.replace('{{minutes, number}}', String(r.minutes));
}

/** An open request nobody has taken, to a person holding service.manage: I'll do it, Done and Decline, as on main. */
export function requestButtonsIn(
  language: TabLanguage,
): readonly { key: 'take' | 'done' | 'decline'; word: string }[] {
  const w = WORDS[language];

  return [
    { key: 'take', word: w.take },
    { key: 'done', word: w.done },
    { key: 'decline', word: w.decline },
  ];
}
