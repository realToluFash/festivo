import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import { capInDisc, fitWidest, titleSize } from '../../layout/textSize.ts';
import type { TabLanguage } from './undoDockRules.ts';

export const TITLE_SIZE = 30;
export const SEAT_DISC = 36;
export const SEAT_NUMBER = 15;

/** The screen's title: iOS's Title 1 at the accessibility sizes (sc-13496), stepped down while its widest word is wider than its line, never under 30. */
export function wholeTitleSize(scale: number, widestAtStart: number, room: number): number {
  const start = titleSize(TITLE_SIZE, scale);
  if (room <= 0 || widestAtStart <= 0) return start;

  return fitWidest(TITLE_SIZE, start, widestAtStart, room);
}

/** The seat's number keeps its disc's size and grows to half its side (sc-37693). */
export function seatNumberSize(scale: number): number {
  return SEAT_NUMBER * Math.min(scale, capInDisc(SEAT_DISC, SEAT_NUMBER));
}

// The product's own French for a seat's words (service.floor, service.stage, service.noOrder), so the demo's ?lang=fr shows the seats as French does.
const SEAT_WORDS_FR: Readonly<Record<string, string>> = {
  'To serve': 'À servir',
  Dishing: 'En dressage',
  Checked: 'Vérifiée',
  'On its way': 'En route',
  Served: 'Servie',
  'Waiting on the kitchen': 'En attente de la cuisine',
  'Not here yet': 'Pas encore là',
  'Not fired yet': 'Pas envoyé',
  'Nothing for this course': 'Rien pour ce service',
  Left: 'Plus là',
};

export function seatWordIn(word: string, language: TabLanguage): string {
  return language === 'fr' ? (SEAT_WORDS_FR[word] ?? word) : word;
}

export function seatLabelIn(seat: number, language: TabLanguage): string {
  return `${language === 'fr' ? 'Place' : 'Seat'} ${String(seat)}`;
}

export function seatsTitleIn(language: TabLanguage): string {
  return language === 'fr' ? 'Places' : 'Seats';
}

export function flaggedTitleIn(language: TabLanguage): string {
  return language === 'fr' ? 'Invités signalés' : 'Flagged guests';
}

type AllergyKey = keyof typeof en.guestNeeds.allergyName;

// A flag’s French is guestNeeds.allergyName’s, keyed as its English is, so ?lang=fr shows every flagged guest as French does (sc-136118).
const FLAGS_FR: ReadonlyMap<string, string> = new Map(
  (Object.keys(en.guestNeeds.allergyName) as AllergyKey[]).map((k) => [
    en.guestNeeds.allergyName[k],
    fr.guestNeeds.allergyName[k],
  ]),
);

export function flagIn(flag: string, language: TabLanguage): string {
  return language === 'fr' ? (FLAGS_FR.get(flag) ?? flag) : flag;
}
