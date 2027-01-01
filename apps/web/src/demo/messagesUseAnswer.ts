import { MESSAGE_MAXIMUM, visibleLength } from '@soirely/domain';

/** sc-224271: an answer already published on the guest page, copied into a private reply. The pairs are sc-224230's. */
export interface PublishedPair {
  question: string;
  answer: string;
}

export const USE_ANSWER_GROUP = 'Use an answer in a private reply (sc-224271)';

export const USE_ANSWER_STATES = [
  { key: 'useAnswer', name: 'Answers published, the box empty' },
  { key: 'useAnswerNone', name: 'No published answers: no action' },
  { key: 'useAnswerChecking', name: 'Not yet known: no action, typing works' },
  { key: 'useAnswerDraft', name: 'A draft typed' },
  { key: 'useAnswerLoading', name: 'The picker, loading' },
  { key: 'useAnswerOne', name: 'The picker, one question' },
  { key: 'useAnswerPicker', name: 'The picker, five questions' },
  { key: 'useAnswerFailed', name: 'The picker did not load: Try again loads it' },
  { key: 'useAnswerPlaced', name: 'An answer placed under a draft' },
  { key: 'useAnswerOver', name: '9,999 letters: a one-letter answer does not fit' },
  { key: 'useAnswerFits', name: '9,998 letters: a one-letter answer fits' },
  { key: 'useAnswerFitsBreak', name: '9,998 letters and a line break: the break is used' },
  { key: 'useAnswerChanged', name: 'One edited and one removed before the next opening' },
  { key: 'useAnswerGone', name: 'The last answer removed: said on the next opening' },
  { key: 'useAnswerSlow', name: 'A slow load: switch to another guest before it ends' },
  { key: 'useAnswerSending', name: 'Sending: the box locked, no action' },
] as const;

export type UseAnswerState = (typeof USE_ANSWER_STATES)[number]['key'];

export function isUseAnswerState(state: string | null): state is UseAnswerState {
  return USE_ANSWER_STATES.some((one) => one.key === state);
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

export const OTHER_EVENT: readonly PublishedPair[] = [
  {
    question: 'Where do we check in?',
    answer: 'At the desk inside the main doors. Your name is on the list.',
  },
  { question: 'Is lunch included?', answer: 'Yes. Lunch is served at 13:00 for everyone.' },
];

export type PublishedRead = readonly PublishedPair[] | 'failed' | 'never';

/** `opening` is 0 for the read that only settles whether the action shows; `attempt` counts Try again. */
export function readPublished(
  state: string | null,
  own: boolean,
  opening: number,
  attempt: number,
): PublishedRead {
  if (!own) return OTHER_EVENT;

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
