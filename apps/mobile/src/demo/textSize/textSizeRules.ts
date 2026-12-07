import {
  atAccessibilitySizes,
  dotKept,
  fitWidest,
  piecesOf,
  wordsIn,
} from '../../layout/textSize.ts';

export type TextSizeChoice =
  'phone' | 'default' | 'a115' | 'a130' | 'a150' | 'a180' | 'android' | 'iphone' | 'twelfth';
export type TextSizeLanguage = 'en' | 'fr' | 'es' | 'pt';

export const TEXT_SIZES: readonly { key: TextSizeChoice; label: string }[] = [
  { key: 'phone', label: 'This phone' },
  { key: 'default', label: 'Default' },
  { key: 'a115', label: 'Android 115%' },
  { key: 'a130', label: 'Android 130%' },
  { key: 'a150', label: 'Android 150%' },
  { key: 'a180', label: 'Android 180%' },
  { key: 'android', label: 'Android 200%' },
  { key: 'iphone', label: 'iPhone ninth step' },
  { key: 'twelfth', label: 'iPhone twelfth step' },
];

/** What the board draws: the Settings card, Home's This week, or a phone number's two boxes (sc-13281). */
export type TextSizePart = 'card' | 'week' | 'phone';
export type TextSizeWeekState = 'events' | 'nothing';

export function partOf(name: string | undefined): TextSizePart {
  return name === 'week' || name === 'phone' ? name : 'card';
}

export function weekStateOf(name: string | undefined): TextSizeWeekState {
  return name === 'nothing' ? 'nothing' : 'events';
}

export const LANGUAGES: readonly { key: TextSizeLanguage; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'fr', label: 'French' },
  { key: 'es', label: 'Spanish' },
  { key: 'pt', label: 'Portuguese' },
];

/** Android's Font size at its largest draws text 2 times; iOS's ninth step of Larger Text, 2.14 (sc-13496), and its twelfth, 3.57. */
const SCALES: Readonly<Record<Exclude<TextSizeChoice, 'phone'>, number>> = {
  default: 1,
  a115: 1.15,
  a130: 1.3,
  a150: 1.5,
  a180: 1.8,
  android: 2,
  iphone: 2.14,
  twelfth: 3.57,
};

export function scaleFor(choice: TextSizeChoice, phoneScale: number): number {
  return choice === 'phone' ? phoneScale : SCALES[choice];
}

export function textSizeOf(name: string | undefined): TextSizeChoice {
  return TEXT_SIZES.find((size) => size.key === name)?.key ?? 'phone';
}

export function languageOf(name: string | undefined): TextSizeLanguage {
  return LANGUAGES.find((language) => language.key === name)?.key ?? 'en';
}

export const TAB_LABEL = 12;
/** Past 20 a label's line would not fit under the glyph in the 54 tab. */
export const TAB_LABEL_MOST = 20;
export const TAB_HEIGHT = 54;
export const TAB_GLYPH = 22;
export const TAB_GLYPH_GAP = 3;

/** One size for the bar's four labels: the widest word, measured at the selected weight and `12 × scale`, fits whole in its tab; never under 12, never over 20. */
export function tabLabelSize(scale: number, widest: number, slot: number): number {
  return Math.min(TAB_LABEL_MOST, fitWidest(TAB_LABEL, TAB_LABEL * scale, widest, slot));
}

/** The card's 60 tile gives its room to the words at the accessibility sizes. */
export function cardTileShown(scale: number): boolean {
  return !atAccessibilitySizes(scale);
}

/** Seven columns cannot hold a day's name or its date at the accessibility sizes, so the week strip gives way and the agenda carries the week (sc-13281). */
export function weekStripShown(scale: number): boolean {
  return !atAccessibilitySizes(scale);
}

/** Side by side, the country's box is under half the line, too narrow for Royaume-Uni at the accessibility sizes (qa3, #78429): from them on it sits over the number, each the field's full width. */
export function phoneCountryOverNumber(scale: number): boolean {
  return atAccessibilitySizes(scale);
}

/** sc-13280's longest organisation name, 100 characters. */
export const LONG_ORGANISATION =
  'The Grand Ballroom Weddings, Galas and Garden Parties Company of Lagos, Lisbon, Madrid and Monterrey';

export const QA_ORGANISATION = 'QA Organisation';

/** qa's name on sc-134573: a word with a hyphen in it, which may end a line only right after its hyphen (sc-126524). */
export const HYPHEN_ORGANISATION = 'Adeyemi-Okonkwo Celebrations';

/** 50 letters and no hyphen: wider than the chip even at the default size, so it alone breaks where each line ends (sc-134573). */
export const UNBROKEN_ORGANISATION = 'Oluwaseunfunmilayoadeyemiokonkwocelebrationslondon';

export type TextSizeOrganisation = 'qa' | 'hyphen' | 'unbroken' | 'long';

export const ORGANISATIONS: readonly { key: TextSizeOrganisation; label: string; name: string }[] =
  [
    { key: 'qa', label: QA_ORGANISATION, name: QA_ORGANISATION },
    { key: 'hyphen', label: HYPHEN_ORGANISATION, name: HYPHEN_ORGANISATION },
    { key: 'unbroken', label: '50 letters, no hyphen', name: UNBROKEN_ORGANISATION },
    { key: 'long', label: '100 characters', name: LONG_ORGANISATION },
  ];

export function organisationOf(name: string | undefined): TextSizeOrganisation {
  return ORGANISATIONS.find((organisation) => organisation.key === name)?.key ?? 'qa';
}

export function organisationName(key: TextSizeOrganisation): string {
  return ORGANISATIONS.find((organisation) => organisation.key === key)?.name ?? QA_ORGANISATION;
}

export type TextSizeWidth = 'phone' | 'narrow';

export const NARROW_PHONE = 320;

export function widthOf(name: string | undefined): TextSizeWidth {
  return name === '320' ? 'narrow' : 'phone';
}

export const ROLE_CHIP = 13;

/** Not Platform.OS: each piece is drawn as its own Text, so the chip splits after a hyphen on every OS, Android included, where `piecesOf` would keep the word whole. */
const SPLIT_AFTER_HYPHENS = 'ios';

/** `Owner ·` stays one piece so no line starts with · (sc-92250); a hyphen stays on the piece before it, split as every label is (sc-126524). Words are taken a space at a time because `wordsIn` keeps one of each, and a name may say a word twice. */
export function chipPieces(line: string): { piece: string; endsWord: boolean }[] {
  return dotKept(line)
    .split(' ')
    .flatMap((run) => wordsIn([run]))
    .flatMap((word) => {
      const parts = piecesOf(word, SPLIT_AFTER_HYPHENS);

      return parts.map((piece, at) => ({ piece, endsWord: at === parts.length - 1 }));
    });
}

/** The chip's size at `scale`: the Font size step's own, stepped down only as far as keeps its widest piece whole in `room`, never under the default (sc-131075, sc-134573). */
export function chipSize(scale: number, widestAtStart: number, room: number): number {
  return fitWidest(ROLE_CHIP, ROLE_CHIP * scale, widestAtStart, room);
}

/** Wider than the card's line at every size, so it continues after its @. */
export const LONG_EMAIL = 'folake.adeyemi@thegrandballroomcompany.events';
