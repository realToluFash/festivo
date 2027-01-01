import { MESSAGE_MAXIMUM, visibleLength } from '@soirely/domain';

/** sc-224271: an answer already published on the guest page, copied into a private reply. The pairs are sc-224230's. */
export interface PublishedPair {
  question: string;
  answer: string;
}

export const USE_ANSWER_STATES = [
  'useAnswer',
  'useAnswerNone',
  'useAnswerChecking',
  'useAnswerDraft',
  'useAnswerLoading',
  'useAnswerOne',
  'useAnswerPicker',
  'useAnswerFailed',
  'useAnswerPlaced',
  'useAnswerOver',
  'useAnswerFits',
  'useAnswerFitsBreak',
  'useAnswerChanged',
  'useAnswerGone',
  'useAnswerSlow',
  'useAnswerSending',
] as const;

export type UseAnswerState = (typeof USE_ANSWER_STATES)[number];

export const USE_ANSWER_BOARDS: Record<UseAnswerState, readonly [string, string]> = {
  useAnswer: [
    'use an answer, published answers, the box empty',
    'Use an answer on its own row above the box',
  ],
  useAnswerNone: [
    'use an answer, no published answers',
    'No action and no gap; typing and Send as usual',
  ],
  useAnswerChecking: [
    'use an answer, not yet known',
    'No action while the first read runs; typing works',
  ],
  useAnswerDraft: [
    'use an answer, a draft typed',
    'Pick an answer: it goes on the next line, and the keys come back',
  ],
  useAnswerLoading: [
    'use an answer, the picker loading',
    'A menu on the iPad, a sheet with Cancel on the phone',
  ],
  useAnswerOne: [
    'use an answer, the picker, one question',
    'The question whole, its answer cut after two lines',
  ],
  useAnswerPicker: [
    'use an answer, the picker, five questions',
    'In guest-page order; a 120-letter question, a 500-letter answer',
  ],
  useAnswerFailed: [
    'use an answer, the picker did not load',
    'Try again loads it; the draft is still there',
  ],
  useAnswerPlaced: [
    'use an answer, an answer placed under a draft',
    'Editable text in the box, and nothing sent',
  ],
  useAnswerOver: [
    'use an answer, 9,999 letters',
    'A one-letter answer does not fit; shorten the draft, then pick it again',
  ],
  useAnswerFits: ['use an answer, 9,998 letters', 'A one-letter answer and its line break fit'],
  useAnswerFitsBreak: [
    'use an answer, 9,998 letters and a line break',
    'The line break already there is used',
  ],
  useAnswerChanged: [
    'use an answer, edited before the next opening',
    'Open twice: one answer has new words and one question is gone',
  ],
  useAnswerGone: [
    'use an answer, the last answer removed',
    'The next opening says so, and the action goes',
  ],
  useAnswerSlow: [
    'use an answer, a slow load',
    'Close it and open another guest before it ends: nothing opens there',
  ],
  useAnswerSending: ['use an answer, sending', 'The box is locked and the action is away'],
};

export function isUseAnswerState(state: string | null): state is UseAnswerState {
  return USE_ANSWER_STATES.some((one) => one === state);
}

const PARKING: PublishedPair = {
  question: 'Is there parking at the venue?',
  answer:
    'Yes. Parking is free for guests. Use the entrance behind the building, where someone will show you to a space.',
};

const DRESS: PublishedPair = {
  question: 'What should I wear?',
  answer: 'Formal dress, or traditional dress if you prefer.',
};

const BAGS: PublishedPair = {
  question:
    'Can guests who stay at the hotel leave their cases somewhere safe on the morning after the wedding, and until what time?',
  answer:
    'Yes. Leave your bags at the front desk from 08:00 on Friday and collect them any time before 18:00. Please put your name and your room number on each bag. The desk has labels if you need. Keep passports, medicine and anything valuable with you, because the store room is shared with other hotel guests. If your flight leaves later than that, tell the front desk when you drop the bags off and they will move them to the night office, where someone is always on duty. There is nothing to pay for this.',
};

const CHILDREN: PublishedPair = {
  question: 'Can I bring my children?',
  answer: 'Children named on your invitation are welcome. There is a quiet room next to the hall.',
};

const EVENING: PublishedPair = {
  question: 'What time does the evening end?',
  answer: 'The music stops at 01:00 and the last shuttle leaves at 01:15.',
};

export const PUBLISHED: readonly PublishedPair[] = [PARKING, DRESS, BAGS, CHILDREN, EVENING];

export const ONE_LETTER: PublishedPair = {
  question: 'Which letter is on our table card?',
  answer: 'É',
};

const EDITED: PublishedPair = {
  ...PARKING,
  answer: 'Yes. Parking is free for guests, and the entrance is now on the north side.',
};

export type PublishedRead = readonly PublishedPair[] | 'failed' | 'never';

/** `opening` is 0 for the read that only settles whether the action shows; `attempt` counts Try again. */
export function readPublished(
  state: string | null,
  opening: number,
  attempt: number,
): PublishedRead {
  switch (state) {
    case 'useAnswerNone':
      return [];
    case 'useAnswerChecking':
      return 'never';
    case 'useAnswerLoading':
      return opening === 0 ? PUBLISHED : 'never';
    case 'useAnswerOne':
      return [PARKING];
    case 'useAnswerFailed':
      return opening <= 1 && attempt === 0 ? 'failed' : PUBLISHED;
    case 'useAnswerOver':
    case 'useAnswerFits':
    case 'useAnswerFitsBreak':
      return [ONE_LETTER, PARKING, DRESS];
    case 'useAnswerChanged':
      return opening <= 1 ? PUBLISHED : [EDITED, BAGS, CHILDREN, EVENING];
    case 'useAnswerGone':
      return opening === 0 ? [PARKING] : [];
    default:
      return PUBLISHED;
  }
}

export const FIRST_READ_MS = 300;
const PICKER_READ_MS = 600;
const SLOW_READ_MS = 6000;
export const ANSWER_SENDS_MS = 1500;

export function pickerReadMs(state: string | null): number {
  return state === 'useAnswerSlow' ? SLOW_READ_MS : PICKER_READ_MS;
}

export function opensPicker(state: string | null): boolean {
  return (
    state === 'useAnswerLoading' ||
    state === 'useAnswerOne' ||
    state === 'useAnswerPicker' ||
    state === 'useAnswerFailed'
  );
}

/** The answer on the line after the draft, using a final line break already there; alone in an empty draft. */
export function withAnswer(draft: string, answer: string): string {
  return draft === '' || draft.endsWith('\n') ? draft + answer : `${draft}\n${answer}`;
}

export function replyFits(text: string): boolean {
  return visibleLength(text.trim()) <= MESSAGE_MAXIMUM;
}

export const TYPED_DRAFT = 'Hello Lucía, thank you for asking.';

const LINE = 'Thank you for writing, and here is everything about the week in one place. ';
const LAST_LINES =
  ' You also asked about the shuttle. It leaves the hotel at 14:30 and again at 15:15, and both stop at the side gate, so your mother will not have to walk far. I have put your table near the door, as you asked, and told the kitchen about the nuts. If anything changes before Thursday, write to me here and I will see it the same day.';

export function longDraft(letters: number): string {
  const filled = letters - LAST_LINES.length;

  return `${LINE.repeat(Math.ceil(filled / LINE.length)).slice(0, filled - 1)}.${LAST_LINES}`;
}

export function draftOfUseAnswer(state: UseAnswerState): string {
  switch (state) {
    case 'useAnswer':
    case 'useAnswerNone':
      return '';
    case 'useAnswerPlaced':
    case 'useAnswerSending':
      return withAnswer(TYPED_DRAFT, PARKING.answer);
    case 'useAnswerOver':
      return longDraft(MESSAGE_MAXIMUM - 1);
    case 'useAnswerFits':
      return longDraft(MESSAGE_MAXIMUM - 2);
    case 'useAnswerFitsBreak':
      return `${longDraft(MESSAGE_MAXIMUM - 2)}\n`;
    default:
      return TYPED_DRAFT;
  }
}

type Layout = 'phone' | 'landscape' | 'portrait';

export const FIELD_MOST = 140;
const FIELD_LEAST = 44;

const DRAWN: Record<Layout, Partial<Record<string, number>>> = {
  phone: { en: 128, es: 128, fr: 130, pt: 128 },
  landscape: { en: 130, es: 112, fr: 112, pt: 112 },
  portrait: {},
};

/** How tall the reply box may be while the limit's line shows: as drawn (D6), less where the keys leave less (D1, D2). */
export function fieldMostWithNote({
  layout,
  lang,
  room,
  around,
}: {
  layout: Layout;
  lang: string;
  /** What the keys leave for the transcript and the composer; null with the keys down. */
  room: number | null;
  /** The composer without its field. */
  around: number;
}): number {
  if (room == null) return FIELD_MOST;

  return Math.max(FIELD_LEAST, Math.min(DRAWN[layout][lang] ?? FIELD_MOST, room - around));
}

const MENU_LEAST = 160;
const UNDER_NAME = 8;

/** How high the menu may reach: under the guest's name, unless that leaves too little to read. */
export function menuCeiling({
  at,
  under,
  top,
}: {
  at: { top: number; y: number } | null;
  under: number | null;
  top: number;
}): number {
  if (at == null || under == null) return top;

  return Math.max(top, Math.min(at.y - under + UNDER_NAME, at.top - MENU_LEAST));
}
