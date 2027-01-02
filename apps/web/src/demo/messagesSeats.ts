import { narrowLocale } from '@soirely/domain';
import { useSearchParams } from 'react-router';

import type { MessagesState } from './messages.ts';
import type { Audience, Condition, Saved } from './messagesTo.ts';

/** Guests whose party still needs a seat (sc-216615): a condition in New message's To, for those who can see seating. */
export const SEAT_GROUP = 'To: guests whose party still needs a seat (sc-216615)';

export const SEAT_STATES = [
  { key: 'seatOption', name: 'The seating condition in Add a condition' },
  { key: 'seatPicked', name: 'Chosen: 6 guests, See who open' },
  { key: 'seatSaved', name: 'With Is in group, from a saved audience: 2 guests' },
  { key: 'seatNobody', name: 'Everybody is seated: Nobody matches' },
  { key: 'seatNoPlan', name: 'No seating plan: Nobody matches' },
  { key: 'seatNoAccess', name: 'Without seating access: no such condition or saved audience' },
  { key: 'seatLosing', name: 'Seating access goes at the next change to To, or at Send' },
  { key: 'seatLost', name: 'Seating access lost, To open' },
  { key: 'seatLostSend', name: 'Seating access lost, Send refused' },
  { key: 'seatNobodyDue', name: 'Nobody matched when it was due' },
] as const;

export type SeatState = (typeof SEAT_STATES)[number]['key'];

/** Whether this person can see seating: they can, it goes at the next audience check, or they cannot. */
export type Seats = 'open' | 'goes' | 'none';

export function isSeatState(state: string | null): state is SeatState {
  return SEAT_STATES.some((one) => one.key === state);
}

export function seatsOf(state: MessagesState | null): Seats {
  switch (state) {
    case 'seatLosing':
      return 'goes';
    case 'seatNoAccess':
    case 'seatLost':
    case 'seatLostSend':
      return 'none';
    default:
      return 'open';
  }
}

export function holdsSeats(audience: Audience | undefined): boolean {
  return (
    audience?.kind === 'who' &&
    audience.pick !== 'chosen' &&
    audience.conditions.includes('needsSeat')
  );
}

/** The saved audiences To offers: without seating access, none that holds the seating condition. */
export function savedSeen(saved: readonly Saved[], seats: Seats): readonly Saved[] {
  return seats === 'none' ? saved.filter((one) => !one.conditions.includes('needsSeat')) : saved;
}

export const SEAT_CONDITIONS: readonly Condition[] = ['needsSeat'];
export const FAMILY_SEATS: Saved = {
  id: 'familySeats',
  name: 'Family still to seat',
  conditions: ['needsSeat', 'group:family'],
};

/** sc-216706's wording, final in all four. */
export const SEAT_WORDS = {
  en: {
    needsSeat: 'Has someone without a seat in their party',
    refused: 'You need access to seating to use this condition. Choose another audience.',
  },
  es: {
    needsSeat: 'Tiene a alguien sin asiento en su invitación',
    refused: 'Para usar esta condición, necesita acceso a Mesas. Elija otro público.',
  },
  fr: {
    needsSeat: 'A une personne sans place sur son invitation',
    refused:
      'Vous devez avoir accès au plan de table pour utiliser cette condition. Choisissez une autre audience.',
  },
  pt: {
    needsSeat: 'Tem alguém sem lugar no mesmo convite',
    refused: 'Para usar esta condição, precisa de acesso à secção Mesas. Escolha outro público.',
  },
} as const;

export type SeatLang = keyof typeof SEAT_WORDS;

function isSeatLang(lang: string): lang is SeatLang {
  return lang in SEAT_WORDS;
}

/** The condition and its refusal in the language `?locale=` names, English otherwise, so each can be checked wrapping in the picker. */
export function useSeatWords(): { lang: SeatLang; needsSeat: string; refused: string } {
  const [params] = useSearchParams();
  const asked = params.get('locale');
  const narrowed = asked == null ? 'en' : narrowLocale(asked);
  const lang = isSeatLang(narrowed) ? narrowed : 'en';

  return { lang, ...SEAT_WORDS[lang] };
}
