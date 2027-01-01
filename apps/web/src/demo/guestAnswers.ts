/** sc-224230: the questions a host answers once, and every invited guest reads on their page. No endpoint yet: the AC is the feed. */
export interface Pair {
  id: string;
  question: string;
  answer: string;
}

export const MOST_PAIRS = 5;
export const MOST_QUESTION = 120;
export const MOST_ANSWER = 500;

export const SHUTTLE: Pair = {
  id: 'qa-shuttle',
  question: 'When does the shuttle leave?',
  answer: 'The shuttle leaves at six.',
};

/** One word apart from SHUTTLE, for the dialog that must say which of the two goes. */
export const SHUTTLE_BACK: Pair = {
  id: 'qa-shuttle-back',
  question: 'When does the shuttle leave the party?',
  answer: 'The last shuttle leaves the party at 01:15.',
};

const DRESS: Pair = {
  id: 'qa-dress',
  question: 'What should I wear?',
  answer: 'Formal dress, or traditional dress if you prefer.',
};

const CHILDREN: Pair = {
  id: 'qa-children',
  question: 'Can I bring my children?',
  answer:
    'Children named on your invitation are welcome. There is a quiet room next to the hall, with books and a sofa.',
};

const GIFTS: Pair = {
  id: 'qa-gifts',
  question: 'Is there a gift list?',
  answer:
    'No. Having you with us is enough.\nIf you would like to bring something, a card is perfect.',
};

const ENDS: Pair = {
  id: 'qa-ends',
  question: 'What time does the evening end?',
  answer: 'The music stops at 01:00 and the last shuttle leaves at 01:15.',
};

export const TWO_PAIRS: readonly Pair[] = [SHUTTLE, DRESS];
export const FIVE_PAIRS: readonly Pair[] = [SHUTTLE, DRESS, CHILDREN, GIFTS, ENDS];

/** What the guest who asked was sent, its placeholder filled in with their own name. */
export const PRIVATE_REPLY = 'Ada, the shuttle leaves at six.';

/** As the Arrival note counts: code points of the trimmed, composed text. */
export const counted = (words: string) => [...words.normalize('NFC').trim()].length;

export type Wrong = 'blank' | 'long';

export function wrongOf(words: string, most: number): Wrong | null {
  const length = counted(words);

  return length === 0 ? 'blank' : length > most ? 'long' : null;
}

/** `lost` is a save or a removal nobody could confirm, so it is never told as refused. */
export type Failure = 'refused' | 'lost' | 'full' | 'role';

export interface Draft {
  id: string | null;
  from: 'list' | 'reply';
  question: string;
  answer: string;
  tried: boolean;
  busy: boolean;
  failed: Failure | null;
  /** How this save ends, when it is not saved. */
  next?: 'role';
}

export interface Removal {
  id: string;
  busy: boolean;
  failed: Exclude<Failure, 'full'> | null;
  /** How the next try ends, when it is not a removal. */
  next?: Exclude<Failure, 'full'>;
}

/** Why the list is open over something else: a refused sixth save keeps its draft, a full event keeps the reply. */
export type Waiting = { kind: 'draft' } | { kind: 'reply'; answer: string };

export interface Answers {
  pairs: readonly Pair[];
  load: 'ready' | 'loading' | 'failed';
  canChange: boolean;
  /** Whether the count is known here: a conversation may not have read the list. */
  counted: boolean;
  open: boolean;
  waiting: Waiting | null;
  draft: Draft | null;
  removal: Removal | null;
  said: 'saved' | 'removed' | null;
}

export const draftOf = (over: Partial<Draft> = {}): Draft => ({
  id: null,
  from: 'list',
  question: '',
  answer: '',
  tried: false,
  busy: false,
  failed: null,
  ...over,
});

const START: Answers = {
  pairs: TWO_PAIRS,
  load: 'ready',
  canChange: true,
  counted: true,
  open: false,
  waiting: null,
  draft: null,
  removal: null,
  said: null,
};

const LIST: Answers = { ...START, open: true };
const WRITTEN = { question: SHUTTLE.question, answer: SHUTTLE.answer };
const NEW_PAIR = {
  question: 'Where do we leave our bags?',
  answer: 'The front desk keeps bags from 08:00 until 18:00 on Friday.',
};
const LONG_Q =
  'Can guests who stay at the hotel leave their cases somewhere safe on the morning after the wedding, and until what time??';
const LONG_A =
  'Yes. Leave your cases at the front desk from 08:00 on Friday and collect them any time before 18:00. Please put your name and your room number on each bag. The desk has labels if you need. Keep passports, medicine and anything valuable with you, because the store room is shared with other hotel guests. If your flight leaves later than that, tell the front desk when you drop the bags off and they will move them to the night office, where someone is always on duty. There is nothing to pay for this.';
const LONG_REPLY = `Ada, here is everything about the bags. ${LONG_A} The night office is behind the lifts on the ground floor, and its bell is answered until 06:00. If you cannot find it, write to us here and one of us will walk down with you.`;

const write = (over: Partial<Draft>, rest: Partial<Answers> = {}): Answers => ({
  ...LIST,
  ...rest,
  draft: draftOf(over),
});
const ALIKE: readonly Pair[] = [SHUTTLE, SHUTTLE_BACK, DRESS];
const ask = (over: Partial<Removal> = {}): Answers => ({
  ...LIST,
  pairs: ALIKE,
  removal: { id: SHUTTLE_BACK.id, busy: false, failed: null, ...over },
});
const reply = (over: Partial<Draft> = {}): Answers => ({
  ...START,
  pairs: [DRESS],
  draft: draftOf({ from: 'reply', answer: PRIVATE_REPLY, ...over }),
});
const SIXTH = draftOf({ ...NEW_PAIR, failed: 'full' });
const FOUR_PAIRS = FIVE_PAIRS.filter((one) => one.id !== GIFTS.id);
const LONG_PAIR: Pair = { id: 'qa-cases', question: LONG_Q.slice(0, 120), answer: LONG_A };
const askLong = (over: Partial<Removal> = {}): Answers => ({
  ...LIST,
  pairs: [SHUTTLE, LONG_PAIR],
  removal: { id: LONG_PAIR.id, busy: false, failed: null, ...over },
});

const SHUTTLE_GOES: Removal = { id: SHUTTLE.id, busy: false, failed: null };
const FROM_REPLY: Answers = {
  ...START,
  pairs: FIVE_PAIRS,
  open: true,
  waiting: { kind: 'reply', answer: PRIVATE_REPLY },
};
const OVER_DRAFT: Answers = {
  ...LIST,
  pairs: FIVE_PAIRS,
  draft: SIXTH,
  waiting: { kind: 'draft' },
};

/** Each state by its `?answers=`; the ones from a reply open over its conversation. */
export const ANSWER_STATES = {
  none: { ...START, pairs: [] },
  two: START,
  five: { ...START, pairs: FIVE_PAIRS },
  rowLoading: { ...START, load: 'loading', pairs: [] },
  rowFailed: { ...START, load: 'failed', pairs: [] },
  rowView: { ...START, canChange: false },
  listNone: { ...LIST, pairs: [] },
  list: LIST,
  listFive: { ...LIST, pairs: FIVE_PAIRS },
  listLoading: { ...LIST, load: 'loading', pairs: [] },
  listFailed: { ...LIST, load: 'failed', pairs: [] },
  listView: { ...LIST, canChange: false },
  remove: ask(),
  removing: ask({ busy: true }),
  removeRefused: ask({ failed: 'refused' }),
  removeLost: ask({ failed: 'lost' }),
  removeRole: { ...ask({ failed: 'role' }), canChange: false },
  removed: { ...LIST, pairs: [SHUTTLE, DRESS], said: 'removed' },
  listAlike: { ...LIST, pairs: ALIKE },
  listAlikeView: { ...LIST, pairs: ALIKE, canChange: false },
  removeLosesRole: ask({ next: 'role' }),
  removeLong: askLong(),
  removingLong: askLong({ busy: true }),
  removeLongRefused: askLong({ failed: 'refused' }),
  removeLongLost: askLong({ failed: 'lost' }),
  removeLongRole: { ...askLong({ failed: 'role' }), canChange: false },
  add: write({}),
  edit: write({ id: SHUTTLE.id, ...WRITTEN }),
  editLosesRole: write({ id: SHUTTLE.id, ...WRITTEN, next: 'role' }, { pairs: ALIKE }),
  saving: write({ ...NEW_PAIR, busy: true }),
  blankQuestion: write({ answer: NEW_PAIR.answer, tried: true }),
  blankAnswer: write({ question: NEW_PAIR.question, tried: true }),
  longQuestion: write({ question: LONG_Q, answer: NEW_PAIR.answer, tried: true }),
  longAnswer: write({ question: NEW_PAIR.question, answer: LONG_A, tried: true }),
  same: write(WRITTEN, { pairs: [DRESS] }),
  sixth: { ...LIST, pairs: FIVE_PAIRS, draft: SIXTH },
  sixthList: OVER_DRAFT,
  sixthRemoved: {
    ...LIST,
    pairs: FOUR_PAIRS,
    draft: SIXTH,
    waiting: { kind: 'draft' },
    said: 'removed',
  },
  sixthBack: { ...LIST, pairs: FOUR_PAIRS, draft: { ...SIXTH, failed: null } },
  refused: write({ ...NEW_PAIR, failed: 'refused' }),
  lost: write({ ...NEW_PAIR, failed: 'lost' }),
  role: { ...write({ ...NEW_PAIR, failed: 'role' }), canChange: false },
  saved: {
    ...LIST,
    pairs: [...TWO_PAIRS, { id: 'qa-bags', ...NEW_PAIR }],
    said: 'saved',
  },
  reply: reply(),
  replyCut: reply(WRITTEN),
  replySaving: reply({ ...WRITTEN, busy: true }),
  replyLost: reply({ ...WRITTEN, failed: 'lost' }),
  replyLong: reply({ answer: LONG_REPLY }),
  replyLongTried: reply({
    question: 'Where do we leave our bags?',
    answer: LONG_REPLY,
    tried: true,
  }),
  replyRole: { ...reply({ ...WRITTEN, failed: 'role' }), canChange: false },
  replySaved: { ...START, pairs: [DRESS, SHUTTLE], said: 'saved' },
  show: { ...START, pairs: [DRESS] },
  showUnknown: { ...START, pairs: FIVE_PAIRS, counted: false },
  showFull: { ...START, pairs: FIVE_PAIRS },
  showFullList: FROM_REPLY,
  showFullRemoved: {
    ...START,
    pairs: FOUR_PAIRS,
    open: true,
    waiting: { kind: 'reply', answer: PRIVATE_REPLY },
    said: 'removed',
  },
  showFullAsk: { ...FROM_REPLY, removal: SHUTTLE_GOES },
  showFullLost: { ...FROM_REPLY, removal: { ...SHUTTLE_GOES, failed: 'lost' } },
  showFullLoses: { ...FROM_REPLY, removal: { ...SHUTTLE_GOES, next: 'lost' } },
  sixthAsk: { ...OVER_DRAFT, removal: SHUTTLE_GOES },
  sixthLost: { ...OVER_DRAFT, removal: { ...SHUTTLE_GOES, failed: 'lost' } },
  twoAsk: { ...LIST, removal: SHUTTLE_GOES },
  twoLost: { ...LIST, removal: { ...SHUTTLE_GOES, failed: 'lost' } },
  showView: { ...START, pairs: [DRESS], canChange: false },
} satisfies Record<string, Answers>;

export type AnswerState = keyof typeof ANSWER_STATES;

export const isAnswerState = (state: string | null | undefined): state is AnswerState =>
  state != null && Object.hasOwn(ANSWER_STATES, state);

export const answersStart = (state: string | null | undefined): Answers =>
  isAnswerState(state) ? ANSWER_STATES[state] : START;

/** A save or a removal was refused because the reader's role no longer allows it. */
export const roleLost = ({ draft, removal }: Answers) =>
  draft?.failed === 'role' || removal?.failed === 'role';

export const isFull = (now: Answers) => now.pairs.length >= MOST_PAIRS;

export const mayAdd = (now: Answers) => now.canChange && !isFull(now);

/** Show this to every guest…: a full event is explained before anything is written, when the count is known. */
export const shownToAll = (now: Answers, answer: string): Answers =>
  now.counted && isFull(now)
    ? { ...now, open: true, said: null, waiting: { kind: 'reply', answer } }
    : { ...now, open: false, said: null, waiting: null, draft: draftOf({ from: 'reply', answer }) };

/** Choose one to remove: the list comes over the draft, which stays as it was. */
export const chooseOne = (now: Answers): Answers => ({
  ...now,
  counted: true,
  said: null,
  waiting: { kind: 'draft' },
});

/** Both fields as they were; the refusal goes once there is room. */
export const backToDraft = (now: Answers): Answers => ({
  ...now,
  said: null,
  waiting: null,
  draft: now.draft?.failed === 'full' && !isFull(now) ? { ...now.draft, failed: null } : now.draft,
});

export const draftClosed = (now: Answers): Answers => ({ ...now, draft: null, waiting: null });

export const listClosed = (now: Answers): Answers => ({
  ...now,
  open: false,
  said: null,
  waiting: null,
});

/** A save that answers: an edited pair keeps its place, a new one goes last. */
export function saved(now: Answers): Answers {
  const { draft } = now;
  if (draft == null) return now;
  if (draft.next != null)
    return { ...now, canChange: false, draft: { ...draft, busy: false, failed: draft.next } };
  if (draft.id == null && isFull(now))
    return { ...now, draft: { ...draft, busy: false, failed: 'full' } };
  const pair = {
    id: draft.id ?? `qa-${now.pairs.length + 1}-${counted(draft.question)}`,
    question: draft.question.trim(),
    answer: draft.answer.trim(),
  };
  const pairs =
    draft.id == null
      ? [...now.pairs, pair]
      : now.pairs.map((one) => (one.id === draft.id ? pair : one));

  return { ...now, pairs, draft: null, waiting: null, said: 'saved' };
}

export function removed(now: Answers): Answers {
  const { removal } = now;
  if (removal?.next != null)
    return {
      ...now,
      canChange: now.canChange && removal.next !== 'role',
      removal: { id: removal.id, busy: false, failed: removal.next },
    };

  return {
    ...now,
    pairs: now.pairs.filter((one) => one.id !== removal?.id),
    removal: null,
    said: 'removed',
  };
}
