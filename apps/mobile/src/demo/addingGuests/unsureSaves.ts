import { KELECHI } from '../addGuest/guestFormSample.ts';
import {
  FIVE_NEW,
  PASTED_SIX,
  SENT_AT,
  SENT_BEFORE_AT,
  SENT_FIRST_AT,
} from './addingGuestsSample.ts';
import type { UnsureGuestStart, UnsureStart } from './addingGuestsStates.ts';

export const UNSURE: UnsureStart = {
  source: 'contacts',
  text: '',
  sentAt: SENT_AT,
  checkedAt: null,
  stands: 'unsure',
  answers: ['unknown', 'saved'],
  held: true,
};
export const UNSURE_PASTED: UnsureStart = {
  ...UNSURE,
  source: 'pasted',
  text: PASTED_SIX,
  sentAt: SENT_FIRST_AT,
};
export const UNSURE_BEFORE: UnsureStart = { ...UNSURE, people: FIVE_NEW, sentAt: SENT_BEFORE_AT };
export const UNSURE_KELECHI: UnsureGuestStart = {
  sentAt: SENT_AT,
  checkedAt: null,
  stands: 'unsure',
  answers: ['unknown', 'saved'],
  draft: KELECHI,
};
