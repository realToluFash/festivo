import type { Position } from '../../components/EventEdits.tsx';
import type { SampleEvent } from './EventsSample.ts';

interface CardDetails {
  startsAt: string;
  endsAt: string;
  venue: string;
}

/** sc-203585: the event's saved cover with the host's switch, Guests can open the whole picture. */
export interface HostCard {
  /** Its shape differs from the 16:9 frame, so there is more of it to open. */
  whole: boolean;
  /** The sample card with the start it had before the event moved. */
  earlier: boolean;
  guests: boolean;
  position: Position;
  description: string;
  /** The start, end and venue the card is checked against; null until the first opt-in on a copied cover. */
  against: CardDetails | null;
}

type Checked = Pick<SampleEvent, 'startsAt' | 'endsAt' | 'venue'>;

export function cardDetails({ startsAt, endsAt, venue }: Checked): CardDetails {
  return { startsAt, endsAt, venue: [venue?.name, venue?.address].filter(Boolean).join(', ') };
}

/** An editor may write the same moment with or without its milliseconds. */
function sameMoment(one: string, other: string): boolean {
  return Date.parse(one) === Date.parse(other);
}

export function cardIsStale(card: Pick<HostCard, 'guests' | 'against'>, event: Checked): boolean {
  if (!card.guests || card.against == null) return false;
  const now = cardDetails(event);

  return (
    !sameMoment(now.startsAt, card.against.startsAt) ||
    !sameMoment(now.endsAt, card.against.endsAt) ||
    now.venue !== card.against.venue
  );
}

/** Duplicate keeps the ordinary cover alone: the switch off and nothing to compare with. */
export function copiedCard(card: HostCard): HostCard {
  return { ...card, guests: false, against: null };
}

export const CARD_DESCRIPTION =
  'Invitation card in green and gold: Adaeze and Tunde’s wedding, Thursday, November 5, at The Ashcombe Rooms, London.';

export const HOST_CARD_STATES = [
  'wholeWide',
  'wholeOff',
  'wholeOn',
  'wholePickRefused',
  'wholeSaveRefused',
  'wholeStale',
  'wholeStaleRow',
] as const;

export type HostCardState = (typeof HOST_CARD_STATES)[number];

export function isHostCardState(state: string | null): state is HostCardState {
  return HOST_CARD_STATES.some((one) => one === state);
}

export function withHostCard(event: SampleEvent, state: HostCardState): SampleEvent {
  const against = cardDetails(event);
  const earlier = state === 'wholeStale' || state === 'wholeStaleRow';
  const card: HostCard = {
    whole: state !== 'wholeWide',
    earlier,
    guests: state !== 'wholeWide' && state !== 'wholeOff' && state !== 'wholeSaveRefused',
    position: earlier ? 'bottom' : 'middle',
    description: CARD_DESCRIPTION,
    against: earlier
      ? { ...against, startsAt: new Date(Date.parse(event.startsAt) - 7200000).toISOString() }
      : against,
  };

  return { ...event, photo: true, card };
}

export const HOST_CARD_WORDS = {
  staleTitle: 'This card may show old details',
  stale:
    'The start, end or venue has changed since you added this card. Guests who open it will see a notice directing them to the page for the latest details.',
  replace: 'Replace',
  stop: 'Stop showing it',
  staleRow:
    'The invitation card may show old details. Open Cover to replace it or stop showing it.',
  notSaved: 'Not saved. Guests still see the cover you saved last. Try again.',
  rowOn: 'Cover · Guests can open the whole picture',
} as const;
