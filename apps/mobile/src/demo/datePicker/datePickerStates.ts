import type { Begins } from '../../components/datePicker/DatePickerCard.tsx';
import { timesIn } from '../editPart/partLines.ts';
import type { Draft } from '../editPart/partRules.ts';
import { FILLED } from '../newEvent/newEventSample.ts';
import type { Speech } from '../replyBy/replyByWords.ts';

const BUENOS_AIRES = 'America/Argentina/Buenos_Aires';

/** A new event in the city with the board’s longest title, in a month of six weeks. */
export const EVENT: Draft = {
  ...FILLED,
  startDate: '2026-11-15',
  endDate: '2026-11-16',
  zone: BUENOS_AIRES,
};

/** The same event in a city too long for its line at the largest text. */
const LONG_CITY: Draft = { ...EVENT, zone: 'Africa/Johannesburg' };

/** The form whose calendar a link opens. */
export type Form = 'replyBy' | 'newEvent';

export interface Start {
  form: Form;
  begins: (speech: Speech) => Begins;
  /** The new event’s, where it is not `EVENT`. */
  draft?: Draft;
}

const replyBy = (begins: Begins = {}): Start => ({ form: 'replyBy', begins: () => begins });

/** Screens 283 to 319, each in the languages and on the devices it is drawn for. */
const STARTS = {
  opens: replyBy(),
  november: replyBy({ day: '2026-11-01' }),
  sunday: replyBy({ day: '2026-10-25', atEnd: true }),
  'event-date': { form: 'newEvent', begins: () => ({}) },
  'event-date-long-title': {
    form: 'newEvent',
    begins: (speech) => ({ title: timesIn(speech, BUENOS_AIRES) ?? '' }),
  },
  'event-date-long-city': { form: 'newEvent', begins: () => ({}), draft: LONG_CITY },
  'event-date-longest-day': {
    form: 'newEvent',
    begins: () => ({ day: '2026-09-30', atEnd: true }),
  },
} as const satisfies Record<string, Start>;

export type StateKey = keyof typeof STARTS;
export const STATE_KEYS = Object.keys(STARTS) as readonly StateKey[];

export const stateKeyOf = (raw: string | undefined): StateKey =>
  STATE_KEYS.find((key) => key === raw) ?? 'opens';

export const startOf = (key: StateKey): Start => STARTS[key];
