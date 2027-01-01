import { schemes, tokens } from '../../theme/tokens.ts';
import type { CoverState as EditorState } from '../coverEditor/coverEditorRules.ts';
import type { StateKey } from '../newEvent/newEventStates.ts';

export type SwatchName = 'violet' | 'cobalt' | 'forest' | 'berry' | 'terracotta' | 'charcoal';

export interface Swatch {
  name: SwatchName;
  label: string;
  hex: string;
}

/** The six, in the story's order. Each is a colour tokens.mjs already holds, under its own name so a viewer's scheme never moves it. */
export const SWATCHES: readonly Swatch[] = [
  { name: 'violet', label: 'Violet', hex: tokens.coverParty },
  { name: 'cobalt', label: 'Cobalt', hex: schemes.cobalt.colorAccent },
  { name: 'forest', label: 'Forest', hex: schemes.garden.colorAccent },
  { name: 'berry', label: 'Berry', hex: schemes.berry.colorAccent },
  { name: 'terracotta', label: 'Terracotta', hex: schemes.terracotta.colorAccent },
  { name: 'charcoal', label: 'Charcoal', hex: tokens.seatTaken },
];

export function swatchOf(name: SwatchName): Swatch {
  return SWATCHES.find((swatch) => swatch.name === name) ?? SWATCHES[0]!;
}

export function swatchNamed(name: string | null | undefined): SwatchName | null {
  return SWATCHES.find((swatch) => swatch.name === name)?.name ?? null;
}

function channel(value: number): number {
  const part = value / 255;

  return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);

  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

export function whiteContrast(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

/** A cover as a surface that only shows it has it. */
export type Shown = { kind: 'default' } | { kind: 'colour'; swatch: SwatchName };

export const SAMPLE = {
  name: 'Summer garden party',
  date: 'Saturday, Jun 13',
  dateShort: 'Sat, Jun 13',
  starts: '18:00',
  venue: 'The Glasshouse',
  meshKey: 'evt-garden-1',
  link: 'soirely.app/i/summer-garden-party',
} as const;

/** Where each of sc-190511's states opens: the event's own Cover edit, or New event's Cover card. `shows` is a page of its own. */
const OPENS = {
  new: { on: 'form', state: 'cover-default' },
  newColour: { on: 'form', state: 'cover-colour' },
  newColourOpen: { on: 'form', state: 'cover-colour-none' },
  newRefused: { on: 'form', state: 'cover-colour-refused' },
  default: { on: 'event', state: 'default' },
  photo: { on: 'event', state: 'reopened' },
  colourOpen: { on: 'event', state: 'colourOpen' },
  colourPicked: { on: 'event', state: 'colourPicked' },
  colourSaved: { on: 'event', state: 'colourSaved' },
  photoFromColour: { on: 'event', state: 'photoFromColour' },
  leave: { on: 'event', state: 'colourLeaving' },
  refused: { on: 'event', state: 'colourNotSaved' },
  card: { on: 'event', state: 'cardToColour' },
  viewOnly: { on: 'event', state: 'viewOnly' },
  shows: { on: 'page' },
} as const satisfies Record<
  string,
  { on: 'form'; state: StateKey } | { on: 'event'; state: EditorState } | { on: 'page' }
>;

export type CoverState = keyof typeof OPENS;

export const COVER_STATES: readonly { key: CoverState; title: string; what: string }[] = [
  { key: 'new', title: 'New event · Cover', what: 'A new event starts on Default' },
  { key: 'newColour', title: 'New event · a colour chosen', what: 'Forest in the card’s frame' },
  {
    key: 'newColourOpen',
    title: 'New event · Colour, none chosen',
    what: 'Six named swatches and the line that says one is needed',
  },
  {
    key: 'newRefused',
    title: 'New event · Create pressed with no colour',
    what: 'Nothing is sent, and the card says what is missing',
  },
  { key: 'default', title: 'Cover · Default', what: 'A saved event on its default cover' },
  {
    key: 'photo',
    title: 'Cover · Photo',
    what: 'The saved crop: Change photo opens Crop photo, with its pan and zoom',
  },
  {
    key: 'colourOpen',
    title: 'Cover · Colour, none chosen',
    what: 'Six named swatches, none selected; Save off and says why',
  },
  {
    key: 'colourPicked',
    title: 'Cover · Colour, Forest chosen',
    what: 'The swatch previewed in the cover frame; Save on',
  },
  {
    key: 'colourSaved',
    title: 'Cover · a saved colour reopened',
    what: 'Berry preselected; Save off until something changes',
  },
  {
    key: 'photoFromColour',
    title: 'Cover · Photo from a colour cover',
    what: 'No photo yet: Save off until one is uploaded',
  },
  {
    key: 'leave',
    title: 'Cover · leaving without saving',
    what: 'Discard closes the edit, and the photo cover stays',
  },
  {
    key: 'refused',
    title: 'Cover · the save refused once (422)',
    what: 'Press Save: the message comes into sight and the previous photo stays',
  },
  {
    key: 'card',
    title: 'Cover · a colour over a card guests can open',
    what: 'What guests lose is said before Save',
  },
  {
    key: 'viewOnly',
    title: 'Without events.manage',
    what: 'The Cover row reads and opens nothing',
  },
  {
    key: 'shows',
    title: 'Where a saved colour shows',
    what: 'Overview, Events card, Today, guest page, link preview',
  },
];

export function coverStateOf(name: string | undefined): CoverState {
  return COVER_STATES.find((one) => one.key === name)?.key ?? 'default';
}

export function opensAs(state: CoverState) {
  return OPENS[state];
}

export function coverHref(state: CoverState): string {
  return `/demo/cover-choice?state=${state}`;
}
