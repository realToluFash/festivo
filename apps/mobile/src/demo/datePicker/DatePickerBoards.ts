import type { Language } from '../replyBy/replyByWords.ts';
import { STATE_KEYS, type StateKey } from './datePickerStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  opens: ['Reply by’s calendar', 'As it opens, on today, with no day chosen yet'],
  november: ['Sunday 1 November', 'A month of six weeks, in the room of five'],
  sunday: ['Sunday 25 October', 'Its last column; scrolled to its end where it scrolls'],
  'event-date': ['An event’s start', 'Under its city’s time, in a month of six weeks'],
  'event-date-long-title': [
    'A title that does not fit',
    'Upright it scrolls with the calendar; turned, the calendar makes room for it',
  ],
};

const WORDS: readonly (readonly [Language, string])[] = [
  ['en', 'English'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['pt', 'Portuguese'],
];

export const stateHref = (state: StateKey, language: Language) =>
  `/demo/date-picker?state=${state}${language === 'en' ? '' : `&words=${language}`}` as const;

export const DATE_PICKER_BOARDS = STATE_KEYS.flatMap((state) =>
  WORDS.map(([language, named]) => {
    const [title, what] = SAYS[state];

    return { state, language, title: `${title}, ${named}`, what, href: stateHref(state, language) };
  }),
);
