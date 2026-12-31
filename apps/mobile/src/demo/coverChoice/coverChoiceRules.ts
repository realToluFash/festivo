import { schemes, tokens } from '../../theme/tokens.ts';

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

export type Choice = 'default' | 'photo' | 'colour';

export const CHOICES: readonly { key: Choice; title: string }[] = [
  { key: 'default', title: 'Default' },
  { key: 'photo', title: 'Photo' },
  { key: 'colour', title: 'Colour' },
];

export type Saved =
  | { kind: 'default' }
  | { kind: 'photo'; description: string }
  | { kind: 'colour'; swatch: SwatchName };

export interface Draft {
  choice: Choice;
  swatch: SwatchName | null;
  photo: 'saved' | 'new' | null;
  photoEdited: boolean;
}

/** Opening the editor selects what is saved; each choice keeps what it had, so Photo from a photo cover still holds that photo. */
export function draftFor(saved: Saved): Draft {
  return {
    choice: saved.kind,
    swatch: saved.kind === 'colour' ? saved.swatch : null,
    photo: saved.kind === 'photo' ? 'saved' : null,
    photoEdited: false,
  };
}

export function canSave(saved: Saved, draft: Draft): boolean {
  switch (draft.choice) {
    case 'default':
      return saved.kind !== 'default';
    case 'colour':
      return draft.swatch != null && !(saved.kind === 'colour' && saved.swatch === draft.swatch);
    case 'photo':
      return draft.photo === 'new' || (draft.photo === 'saved' && draft.photoEdited);
  }
}

/** Why Save is off, when it is off for want of something rather than for want of a change. */
export function missingLine(draft: Draft): string | null {
  if (draft.choice === 'colour' && draft.swatch == null) return 'Choose a colour to save it.';
  if (draft.choice === 'photo' && draft.photo == null) return 'Upload a photo to save it.';

  return null;
}

/** What saving this choice takes away, said before Save rather than after. */
export function replacesLine(saved: Saved, draft: Draft): string | null {
  if (saved.kind !== 'photo' || draft.choice === 'photo') return null;

  return draft.choice === 'colour'
    ? 'Saving a colour removes the photo and its description.'
    : 'Saving the default removes the photo and its description.';
}

export function savedOf(draft: Draft, description: string): Saved {
  if (draft.choice === 'colour' && draft.swatch != null)
    return { kind: 'colour', swatch: draft.swatch };
  if (draft.choice === 'photo' && draft.photo != null) return { kind: 'photo', description };

  return { kind: 'default' };
}

export function coverWords(saved: Saved): string {
  switch (saved.kind) {
    case 'default':
      return 'Default';
    case 'photo':
      return 'Photo';
    case 'colour':
      return `Colour · ${swatchOf(saved.swatch).label}`;
  }
}

export const REFUSED_LINE =
  'The cover was not saved, so the previous one stays. Choose a colour and save again.';

export const SAMPLE = {
  name: 'Summer garden party',
  date: 'Saturday, Jun 13',
  dateShort: 'Sat, Jun 13',
  starts: '18:00',
  venue: 'The Glasshouse',
  meshKey: 'evt-garden-1',
  link: 'soirely.app/i/summer-garden-party',
  description: 'Lanterns over the long table in the garden',
} as const;

export type CoverState =
  | 'new'
  | 'default'
  | 'photo'
  | 'colourOpen'
  | 'colourPicked'
  | 'colourSaved'
  | 'photoFromColour'
  | 'leave'
  | 'refused'
  | 'viewOnly'
  | 'shows';

export interface CoverStart {
  state: CoverState;
  saved: Saved;
  draft: Draft;
  editing: boolean;
  canManage: boolean;
  asking: 'discard' | null;
  refuses: boolean;
}

const START: Record<CoverState, Omit<CoverStart, 'state'>> = (() => {
  const plain = { editing: true, canManage: true, asking: null, refuses: false } as const;
  const asDefault: Saved = { kind: 'default' };
  const asPhoto: Saved = { kind: 'photo', description: SAMPLE.description };
  const asBerry: Saved = { kind: 'colour', swatch: 'berry' };

  return {
    new: { ...plain, saved: asDefault, draft: draftFor(asDefault) },
    default: { ...plain, saved: asDefault, draft: draftFor(asDefault) },
    photo: { ...plain, saved: asPhoto, draft: draftFor(asPhoto) },
    colourOpen: { ...plain, saved: asDefault, draft: { ...draftFor(asDefault), choice: 'colour' } },
    colourPicked: {
      ...plain,
      saved: asDefault,
      draft: { ...draftFor(asDefault), choice: 'colour', swatch: 'forest' },
    },
    colourSaved: { ...plain, saved: asBerry, draft: draftFor(asBerry) },
    photoFromColour: { ...plain, saved: asBerry, draft: { ...draftFor(asBerry), choice: 'photo' } },
    leave: {
      ...plain,
      saved: asPhoto,
      draft: { ...draftFor(asPhoto), choice: 'colour', swatch: 'cobalt' },
      asking: 'discard',
    },
    refused: {
      ...plain,
      saved: asPhoto,
      draft: { ...draftFor(asPhoto), choice: 'colour', swatch: 'terracotta' },
      refuses: true,
    },
    viewOnly: {
      ...plain,
      saved: asBerry,
      draft: draftFor(asBerry),
      editing: false,
      canManage: false,
    },
    shows: { ...plain, saved: asBerry, draft: draftFor(asBerry), editing: false },
  };
})();

export const COVER_STATES: readonly { key: CoverState; title: string; what: string }[] = [
  { key: 'new', title: 'New event · Cover', what: 'A new event starts on Default' },
  { key: 'default', title: 'Cover · Default', what: 'A saved event on its default cover' },
  {
    key: 'photo',
    title: 'Cover · Photo',
    what: 'Today’s photo: Change photo, position, description, Remove',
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
    what: 'Discard changes? The photo cover stays',
  },
  {
    key: 'refused',
    title: 'Cover · the save refused (422)',
    what: 'The previous photo stays, with a message',
  },
  {
    key: 'viewOnly',
    title: 'Without events.manage',
    what: 'The cover shows; no Cover row, no editing controls',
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

export function startOf(state: CoverState): CoverStart {
  return { state, ...START[state] };
}

export function coverHref(state: CoverState): string {
  return `/demo/cover-choice?state=${state}`;
}
