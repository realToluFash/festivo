import { type StateKey, stateHref } from '../guestList/guestListRules.ts';
import { CAN_RUN_FLOOR_HREF } from './canRunFloorHref.ts';
import { type TellState, tellHref } from './tellStates.ts';

interface Board {
  title: string;
  what: string;
  href: string;
}

const LANGUAGES = [
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['pt', 'Portuguese'],
] as const;

const inEach = (boards: readonly Board[]): readonly Board[] => [
  ...boards,
  ...LANGUAGES.flatMap(([words, language]) =>
    boards.map(({ title, what, href }) => ({
      title: `${title} · ${language}`,
      what,
      href: `${href}&words=${words}`,
    })),
  ),
];

const LIST: readonly (readonly [StateKey, string, string])[] = [
  [
    'newDatesNotAsked',
    'before the question',
    'Coming in people under the reply bar, in today’s words, and no list',
  ],
  [
    'newDates',
    'after the question',
    '5 people coming, 2 guest parties confirmed and 2 yet to, over Find a guest',
  ],
  [
    'newDatesAnswer',
    'a guest confirms',
    'Three seconds in, Alhaji Musa Bello says yes: 2 becomes 3, it is read out, and the headcount stays',
  ],
  [
    'newDatesMany',
    'five yet to confirm',
    'The first two and Show all 5, which moves the focus to the third',
  ],
  ['newDatesAll', 'everyone has confirmed', 'No guest parties left to confirm'],
  ['newDatesNobody', 'nobody is coming', 'No one is coming any more, so nobody is left to confirm'],
  ['newDatesOneDay', 'one new day', 'The same in words for one date'],
  [
    'newDatesOther',
    'a second wedding on the same dates',
    'Its name heads its own list of who has yet to confirm',
  ],
  [
    'newDatesViewer',
    'for a member who can view',
    'The same figures and list, with no way to add a guest',
  ],
  ['newDatesLarge', 'at larger text', 'Five yet to confirm, with every name and status whole'],
  ['newDatesLoading', 'loading', 'The list’s own shapes, and no figure before it is read'],
  ['newDatesFailed', 'not loaded', 'The list’s own sentence and Try again'],
];

export const NEW_DATES_LIST_BOARDS = inEach(
  LIST.map(([state, title, what]) => ({
    title: `New dates, ${title}`,
    what: `sc-219127: ${what}`,
    href: stateHref(state),
  })),
);

export const NEW_DATES_OVERVIEW_BOARDS: readonly Board[] = [
  {
    title: 'For somebody who can run the floor',
    what: 'sc-219127: before the event and with no shift. The cover with their access, Signed in as and Sign out, and nothing of the guests; a phone has Overview and More',
    href: CAN_RUN_FLOOR_HREF,
  },
];

const TELL: Record<TellState, readonly [string, string]> = {
  tellAsked: ['43 credits', 'The question adds nothing to the cost, so nothing is said of it'],
  tellAskedOneLonger: ['one text grows', '44 credits, 1 of them for the question'],
  tellAskedLonger: ['22 texts grow', '65 credits, 22 of them for the question'],
  tellAskedNoTexts: ['no texts', 'Nobody is told by SMS, so the words of a text are left out'],
  tellAskedOther: [
    'a second wedding on the same dates',
    '84 guests, and its own name over the question and by Send',
  ],
};

export const NEW_DATES_TELL_BOARDS = inEach(
  Object.entries(TELL).map(([state, [title, what]]) => ({
    title: `Tell guests the new dates, ${title}`,
    what: `sc-219127: ${what}`,
    href: tellHref(state as TellState),
  })),
);
