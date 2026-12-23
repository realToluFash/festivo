import { COVER_MIDDLE, coverDimensionsRefusal } from '@soirely/domain';

import type { SampleEvent } from './events.ts';
import { CARD_DESCRIPTION } from './guestCard.ts';

/** A chosen picture: `url` null is the demo's own sample card. */
export interface CoverPicture {
  url: string | null;
  /** Its shape differs from the 16:9 frame, so there is more of it to open. */
  whole: boolean;
  small: boolean;
  /** The sample card with the start it had before the event moved. */
  earlier: boolean;
}

interface CardDetails {
  startsAt: string;
  endsAt: string;
  venue: string;
}

/** sc-203585: the event's saved cover with the host's switch, Guests can open the whole picture. */
export interface HostCard extends CoverPicture {
  guests: boolean;
  position: number;
  description: string;
  /** The start, end and venue the card is checked against; null until the first opt-in on a copied cover. */
  against: CardDetails | null;
}

/** Up to and including 1% off 16:9 counts as 16:9. Whole numbers, since dividing puts 1616 × 900 past its exact 1%. */
export function opensWhole({ width, height }: { width: number; height: number }): boolean {
  const frame = 16 * height;

  return Math.abs(9 * width - frame) * 100 > frame;
}

export function pictureOf(
  url: string | null,
  size: { width: number; height: number } | null,
): CoverPicture {
  return {
    url,
    whole: size == null || opensWhole(size),
    small: coverDimensionsRefusal(size) != null,
    earlier: false,
  };
}

export function cardDetails(event: Pick<SampleEvent, 'startsAt' | 'endsAt' | 'venue'>) {
  return {
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    venue: [event.venue?.name, event.venue?.address].filter(Boolean).join(', '),
  };
}

/** An editor may write the same moment with or without its milliseconds. */
function sameMoment(one: string, other: string): boolean {
  return Date.parse(one) === Date.parse(other);
}

export function cardIsStale(
  card: Pick<HostCard, 'guests' | 'against'>,
  event: Pick<SampleEvent, 'startsAt' | 'endsAt' | 'venue'>,
): boolean {
  if (!card.guests || card.against == null) return false;
  const now = cardDetails(event);

  return (
    !sameMoment(now.startsAt, card.against.startsAt) ||
    !sameMoment(now.endsAt, card.against.endsAt) ||
    now.venue !== card.against.venue
  );
}

/** Duplicate keeps the ordinary cover alone: the switch off and nothing to compare with. */
export function copiedCard(card: HostCard | null | undefined): HostCard | null | undefined {
  return card == null ? card : { ...card, guests: false, against: null };
}

export const SAMPLE_PICTURE: CoverPicture = {
  url: null,
  whole: true,
  small: false,
  earlier: false,
};

/** Low enough for the 16:9 frame to take in the line with the start. */
const SHOWS_THE_START = 60;

export const HOST_CARD_STATES = {
  wholeNone: 'No photo: no switch',
  wholeWide: 'A 16:9 photo: no switch, there is no more of it to open',
  wholeOff: 'The hosts’ card, Guests can open the whole picture off',
  wholeOn: 'The same, on',
  wholeSmall: 'A small photo just chosen: it may look blurry, and saves',
  wholeUploading: 'A new photo uploading over the card',
  wholePickRefused: 'A failed pick: the card, its position, description and switch stay',
  wholeSaveRefused: 'A failed save: guests keep the last saved cover',
  wholeStale: 'The start has changed since: Replace, or Stop showing it',
  wholeStaleRow: 'The same, before Cover is opened',
} as const;

export type HostCardState = keyof typeof HOST_CARD_STATES;

export function isHostCardState(state: string | null): state is HostCardState {
  return state != null && Object.hasOwn(HOST_CARD_STATES, state);
}

export function withHostCard(event: SampleEvent, state: HostCardState): SampleEvent {
  if (state === 'wholeNone') return { ...event, photo: false, card: null };
  const against = cardDetails(event);
  const earlier = state === 'wholeStale' || state === 'wholeStaleRow';
  const card: HostCard = {
    ...SAMPLE_PICTURE,
    whole: state !== 'wholeWide',
    earlier,
    guests: !['wholeWide', 'wholeOff', 'wholeSmall', 'wholeSaveRefused'].includes(state),
    position: earlier ? SHOWS_THE_START : COVER_MIDDLE,
    description: CARD_DESCRIPTION,
    against: earlier
      ? { ...against, startsAt: new Date(Date.parse(event.startsAt) - 7200000).toISOString() }
      : against,
  };

  return { ...event, photo: true, card };
}

export const HOST_CARD_WORDS = {
  guests: 'Guests can open the whole picture',
  disclosure:
    'Anyone with the image link can see and share the entire picture, including any phone numbers on it.',
  on: 'On',
  off: 'Off',
  blurry: 'This photo is small, so it may look blurry.',
  accepted:
    'JPEG, PNG, WebP or HEIC, up to 15 MB. A photo under 1200 × 675 pixels may look blurry.',
  describeOn:
    'What a screen reader says for the picture. Leave it blank and guests hear that it is your invitation card, and that the details are on the page.',
  staleTitle: 'This card may show old details',
  stale:
    'The start, the end or the venue has changed since you added it. Guests who open it are told that the page has the latest.',
  replace: 'Replace',
  stop: 'Stop showing it',
  staleRow:
    'The invitation card may show old details. Open Cover to replace it or stop showing it.',
  notSaved: 'Not saved. Guests still see the cover you saved last. Try again.',
  rowOn: 'Cover · Guests can open the whole picture',
} as const;
