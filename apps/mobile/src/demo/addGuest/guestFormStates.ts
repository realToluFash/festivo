import type { Reply } from '../addingGuests/addingGuestsRules.ts';
import { CHECKED_AT, PAST, SENT_AT } from '../addingGuests/addingGuestsSample.ts';
import type { Asked } from '../addingGuests/addingGuestsUnsure.ts';
import {
  type CompanionEdit,
  EMPTY_DRAFT,
  type FormField,
  type GuestDraft,
  type Save,
  type Sent,
  companionRemoved,
} from './guestFormRules.ts';
import {
  BLANK_ACCESS,
  EMEKA,
  KELECHI,
  LONGEST,
  NO_NAME,
  OTHER_ALLERGY,
  TEN,
  THREE_UNNAMED,
  TWO_ALLERGIES,
  WRONG,
} from './guestFormSample.ts';

export interface FormStart {
  title: string;
  what: string;
  /** The approved boards that draw it; none where only the story asks for it. */
  boards: readonly (number | string)[];
  draft: GuestDraft;
  /** Add has been pressed, so what is wrong is marked. */
  refused: boolean;
  open:
    | 'tip'
    | 'greetTip'
    | 'allergens'
    | 'duplicate'
    | 'discard'
    | 'leaving'
    | { companion: number }
    | null;
  cursor: FormField | null;
  /** The card further down the page that the link opens on. */
  card: 'needs' | 'companions' | null;
  save: 'offline' | 'refused' | 'checking' | 'retrying' | 'unknown' | 'unknownNoRetry' | null;
  /** The guest is on the list already, with the message still up or gone. */
  added: 'told' | 'listed' | null;
  /** The form was left before anybody could say whether the guest was added. */
  left: Asked | null;
  /** The app was opened again since, and holds no name. */
  reopened: boolean;
  /** What each request is answered, in turn; every one after these is saved. */
  replies: readonly Reply[];
}

const START = {
  boards: [],
  draft: KELECHI,
  refused: false,
  open: null,
  cursor: null,
  card: null,
  save: null,
  added: null,
  left: null,
  reopened: false,
  replies: [],
} as const satisfies Omit<FormStart, 'title' | 'what'>;

const LEFT: Asked = {
  sentAt: SENT_AT,
  checkedAt: null,
  stands: 'unsure',
  answers: ['unknown', 'saved'],
};

function without(at: number): GuestDraft {
  return { ...KELECHI, companions: companionRemoved(KELECHI.companions, at) };
}

function bringing(count: number): GuestDraft {
  return {
    ...KELECHI,
    companions: { ...KELECHI.companions, items: KELECHI.companions.items.slice(2 - count) },
  };
}

export const STARTS = {
  blank: {
    ...START,
    title: 'Blank',
    what: 'Five cards, and Full name is the only field marked Required; From contacts and Paste a list follow Who. At the largest text only Cancel stays, and the event’s line leads the page (screen 19)',
    boards: [1, 2],
    draft: EMPTY_DRAFT,
  },
  tip: {
    ...START,
    title: 'The tip at Full name',
    what: 'Open over the line it belongs to; it closes when Greet as takes the cursor. An iPad upright has both sentences on one line and no tip',
    boards: [22],
    open: 'tip',
  },
  greetTip: {
    ...START,
    title: 'The tip at Greet as',
    what: 'The examples and the full-name rule, under the field and pushing the rest down. Language, Allergies and Private note have the same tip where their guidance takes more than a line (sc-190495)',
    draft: EMPTY_DRAFT,
    open: 'greetTip',
  },
  filled: {
    ...START,
    title: 'Filled',
    what: 'Kelechi Nwosu with three needs noted, a private note that is not counted, one named companion and one with no name yet. At the largest text the whole name stands in Full name',
    boards: [3, 4, 5, 20, 21, 40],
  },
  nameEdited: {
    ...START,
    title: 'The name while it is edited',
    what: 'The cursor in Full name. At the largest text the field stays as tall as the name, with the keys up',
    boards: [41],
    cursor: 'fullName',
  },
  allAllergens: {
    ...START,
    title: 'Needs · all fourteen allergens',
    what: 'Show fewer folds them again, and one that is ticked stays in sight',
    boards: [6],
    draft: TWO_ALLERGIES,
    open: 'allergens',
    card: 'needs',
  },
  otherTicked: {
    ...START,
    title: 'Needs · Other allergy just ticked',
    what: 'Its box opens under the chips and takes the cursor: Needs still says 2 noted',
    boards: [7],
    draft: OTHER_ALLERGY,
    cursor: 'otherAllergy',
  },
  allergyRefused: {
    ...START,
    title: 'Needs · blank Other allergy refused',
    what: 'Add pressed on it: the notice names Allergies › Other allergy',
    boards: [8],
    draft: OTHER_ALLERGY,
    refused: true,
    cursor: 'otherAllergy',
  },
  otherBlank: {
    ...START,
    title: 'Needs count · Other left blank',
    what: 'Access Other ticked with only spaces in its box: Needs says 2 noted',
    draft: BLANK_ACCESS,
    card: 'needs',
  },
  otherRefused: {
    ...START,
    title: 'Needs · blank Other refused',
    what: 'Add pressed on that blank Other: the notice names Access › Other',
    draft: BLANK_ACCESS,
    refused: true,
    cursor: 'otherAccess',
  },
  companion: {
    ...START,
    title: 'A companion’s sheet',
    what: 'Obinna Eze’s own sheet: change something, turn the iPad, raise the keys; Cancel asks before it loses a change. At the largest text his whole name stands in Name',
    boards: [9, 42],
    open: { companion: 0 },
  },
  companionBlank: {
    ...START,
    title: 'A companion’s sheet · no name',
    what: 'A place with no name: Done keeps it, and the row says whose guest they are',
    open: { companion: 1 },
  },
  unnamed: {
    ...START,
    title: 'Three companions with no name',
    what: 'Numbered from the second, the same in the row, in its Remove and in What you sent',
    boards: [10],
    draft: THREE_UNNAMED,
    card: 'companions',
  },
  ten: {
    ...START,
    title: 'Ten companions',
    what: 'The add row gives way to the reason; remove one, then cancel a replacement and Undo is still there, or finish it and Undo goes',
    boards: [11],
    draft: TEN,
    card: 'companions',
  },
  removedNamed: {
    ...START,
    title: 'Companion removed · named',
    what: 'The strip under the card names Obinna Eze, and Undo puts him back first with his needs',
    boards: [23],
    draft: without(0),
    card: 'companions',
  },
  removedUnnamed: {
    ...START,
    title: 'Companion removed · no name',
    what: 'Companion removed, and Undo puts the place back',
    boards: [24],
    draft: without(1),
    card: 'companions',
  },
  noName: {
    ...START,
    title: 'Refused · no name',
    what: 'Add pressed with no name: the notice, the line under Full name, and the cursor in it; the address and the number typed stay',
    boards: [12],
    draft: NO_NAME,
    refused: true,
    cursor: 'fullName',
  },
  wrong: {
    ...START,
    title: 'Refused · address and number',
    what: 'An address and a number that cannot be right, each saying so under itself',
    boards: [13],
    draft: WRONG,
    refused: true,
    cursor: 'email',
  },
  duplicate: {
    ...START,
    title: 'Already on the list',
    what: 'Dr Emeka Nwosu is on the list: Change the name is the filled button, and Add anyway adds a second one',
    boards: [14],
    draft: EMEKA,
    open: 'duplicate',
  },
  discard: {
    ...START,
    title: 'Discard your changes?',
    what: 'Cancel with something typed: Keep editing is the filled button',
    boards: [15],
    open: 'discard',
  },
  offline: {
    ...START,
    title: 'Offline before it was sent',
    what: 'Every detail stays and nothing is added until Add is pressed again: the first press is still offline, the second adds them',
    boards: [16],
    save: 'offline',
    replies: ['unsent'],
  },
  checking: {
    ...START,
    title: 'Checking whether it was added',
    what: 'The answer never came: the fields give way to What you sent, Add is off and Cancel waits. The check does not find out; the next one does',
    boards: [25],
    save: 'checking',
    replies: ['lost'],
  },
  unconfirmed: {
    ...START,
    title: 'Not confirmed',
    what: 'Check again, or Retry save with the same details: the first of either finds the save still running, the second adds one guest',
    boards: [26],
    save: 'unknown',
    replies: ['running'],
  },
  retrying: {
    ...START,
    title: 'Retrying the save',
    what: 'No answer comes, so it goes back to not confirmed and never to Not added',
    boards: [32],
    save: 'retrying',
    replies: ['lost'],
  },
  noResend: {
    ...START,
    title: 'Not confirmed · Check again only',
    what: 'Where the same details cannot be sent again safely; the second check adds the guest',
    boards: [27],
    save: 'unknownNoRetry',
    replies: ['lost'],
  },
  leaving: {
    ...START,
    title: 'Leaving before it is confirmed',
    what: 'Stay goes back to the same place; Leave closes the form, sends nothing and leaves a notice on the list',
    boards: [28],
    save: 'unknown',
    open: 'leaving',
    replies: ['running'],
  },
  left: {
    ...START,
    title: 'Left before it was confirmed',
    what: 'Who it was for, how many come with them and when it was sent, ahead of the rows. Check now finds nothing yet, and Check again finds them added',
    boards: [33, 34, 35],
    left: LEFT,
  },
  leftChecking: {
    ...START,
    title: 'Left · Checking',
    what: 'The answer comes after twelve seconds here, two elsewhere: Kelechi Nwosu is on the list, once',
    boards: ['35a'],
    left: { ...LEFT, stands: 'checking', answers: ['saved'] },
  },
  leftUnknown: {
    ...START,
    title: 'Left · checked, and still not known',
    what: 'When it was sent and when it was last checked. Check again finds that the guest was not added',
    boards: ['35a'],
    left: { ...LEFT, checkedAt: CHECKED_AT, answers: ['notSaved'] },
  },
  leftRefused: {
    ...START,
    title: 'Left · found not added',
    what: 'Add guest opens a fresh form',
    boards: ['35a'],
    left: { ...LEFT, stands: 'notSaved' },
  },
  leftLongest: {
    ...START,
    title: 'Left · the longest name',
    what: 'The line wraps at 375 points, with the dot and the time together on the last line',
    boards: ['35b'],
    draft: LONGEST,
    left: LEFT,
  },
  leftOne: {
    ...START,
    title: 'Left · one companion',
    what: 'A companion with no name yet is counted',
    boards: ['35b'],
    draft: bringing(1),
    left: LEFT,
  },
  leftAlone: {
    ...START,
    title: 'Left · no companions',
    what: 'The guest alone, and when it was sent',
    boards: ['35b'],
    draft: bringing(0),
    left: LEFT,
  },
  leftReopened: {
    ...START,
    title: 'Left · the app opened again',
    what: 'Add guest, how many come with them and when it was sent, with no name. Check now finds nothing yet, and Check again finds them added',
    boards: ['101'],
    left: LEFT,
    reopened: true,
  },
  leftReopenedOne: {
    ...START,
    title: 'Left · opened again, one companion',
    what: 'The same line for one',
    boards: ['101a'],
    draft: bringing(1),
    left: LEFT,
    reopened: true,
  },
  leftReopenedAlone: {
    ...START,
    title: 'Left · opened again, no companions',
    what: 'It says there are none',
    boards: ['101a'],
    draft: bringing(0),
    left: LEFT,
    reopened: true,
  },
  leftReopenedChecking: {
    ...START,
    title: 'Left · opened again, Checking',
    what: 'The answer comes after twelve seconds here, two elsewhere',
    boards: ['101b'],
    left: { ...LEFT, stands: 'checking', answers: ['saved'] },
    reopened: true,
  },
  leftReopenedUnknown: {
    ...START,
    title: 'Left · opened again, still not known',
    what: 'Check again finds that the guest was not added',
    boards: ['101b'],
    left: { ...LEFT, checkedAt: CHECKED_AT, answers: ['notSaved'] },
    reopened: true,
  },
  leftReopenedRefused: {
    ...START,
    title: 'Left · opened again, found not added',
    what: 'The guest was not added. Add guest opens a fresh form',
    boards: ['101b'],
    left: { ...LEFT, stands: 'notSaved' },
    reopened: true,
  },
  leftPast: {
    ...START,
    title: 'Left · the day is up',
    what: 'No name and nothing to check: Dismiss takes it away',
    boards: ['101b'],
    left: { ...LEFT, sentAt: PAST.sent },
  },
  refused: {
    ...START,
    title: 'Not added',
    what: 'Refused, so the whole form is back. Add again: that answer is lost, and the check finds the guest',
    boards: [29],
    save: 'refused',
    replies: ['lost'],
  },
  refusedSame: {
    ...START,
    title: 'Not added · same name listed',
    what: 'The same refusal, not the question. Add asks about the name again; Add anyway loses its answer, and one new guest is found beside the first',
    boards: [30],
    draft: EMEKA,
    save: 'refused',
    replies: ['lost'],
  },
  added: {
    ...START,
    title: 'Added · no companions',
    what: 'The notice names the guest alone',
    draft: { ...EMPTY_DRAFT, fullName: KELECHI.fullName },
    added: 'told',
  },
  addedOne: {
    ...START,
    title: 'Added · one companion',
    what: 'A companion with no name yet is counted',
    draft: bringing(1),
    added: 'told',
  },
  addedTwo: {
    ...START,
    title: 'Added · two companions',
    what: 'Ahead of the rows, with no time on it: it counts both, and the list’s own counts have moved with it. Show on guest list opens the row',
    boards: [17, 36, 38, 39],
    added: 'told',
  },
  listed: {
    ...START,
    title: 'The new guest on the list',
    what: 'Under Not yet invited, since adding sends nothing, with the companions and their allergy, as Show on guest list leaves it',
    boards: [18, 37],
    added: 'listed',
  },
} satisfies Record<string, FormStart>;

export type StateKey = keyof typeof STARTS;
export const STATE_KEYS = Object.keys(STARTS) as StateKey[];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'blank';
}

export function stateHref(state: StateKey): string {
  return `/demo/add-guest?state=${state}`;
}

export function startOf(state: StateKey): FormStart {
  return STARTS[state];
}

export function saveOf({ save }: FormStart, sent: Sent): Save {
  switch (save) {
    case null:
      return { at: 'form', trouble: null };
    case 'offline':
    case 'refused':
      return { at: 'form', trouble: save };
    case 'retrying':
      return { at: 'retrying', sent };
    case 'checking':
      return { at: 'checking', sent, replays: true };
    default:
      return { at: 'unknown', sent, replays: save === 'unknown' };
  }
}

export function companionAt({ open, draft }: FormStart): CompanionEdit | null {
  return open != null && typeof open === 'object'
    ? (draft.companions.items[open.companion] ?? null)
    : null;
}
