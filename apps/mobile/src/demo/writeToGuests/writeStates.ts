import type { Finds, ScheduleAttempt } from './scheduleAttempt.ts';
import { type SendAttempt, type SendFinds, closedUnread, slow } from './sendAttempt.ts';
import { MORE_TALKS, TALKS } from './talkSample.ts';
import {
  type Act,
  type Draft,
  type Flow,
  type Message,
  type Written,
  FRESH,
  reduce,
  sent,
  startFlow,
} from './writeFlow.ts';
import { type Condition, type To, EVERYONE } from './writeRules.ts';
import {
  type EventFacts,
  ADDED,
  ASKS,
  ASKS_MORE,
  ASKS_MOST,
  BALANCE,
  BEGUN,
  CHOSEN,
  EVENT,
  SAVED,
  TITLE,
  WALK_IN,
  WIRE,
  byName,
} from './writeSample.ts';

/** Each state's name in the link, with the number of its board. */
export const BOARD_OF = {
  messages: '01',
  new: '02',
  to: '03',
  filter: '04',
  choose: '05',
  written: '06',
  'no-channel': '07',
  insert: '08',
  preview: '09',
  'preview-no-email': '10',
  check: '11',
  later: '12',
  scheduled: '13',
  counting: '14',
  sms: '15',
  'check-few-credits': '16',
  'check-no-credits': '17',
  'check-three': '18',
  'check-no-channel': '19',
  'not-sent': '20',
  unfinished: '21',
  'draft-event': '22',
  'no-conversations': '23',
  'cannot-send': '24',
  scrolled: '25',
  'same-guests': '26',
  'check-three-small': '27',
  'check-ask-owner': '28',
  'check-texts-alone': '29',
  'sent-waiting': '30',
  'waiting-in-list': '31',
  waiting: '32',
  'check-chosen': '33',
  'check-filter': '34',
  cancelled: '35',
  'choose-search': '36',
  'new-with-draft': '37',
  'first-opened-again': '38',
  'check-whatsapp-alone': '39',
  'both-paid': '40',
  whatsapp: '41',
  'check-one': '42',
  'later-paid': '43',
  'scheduled-paid': '44',
  edit: '45',
  'edit-leaving': '46',
  'edit-not-saved': '47',
  'edit-saved': '48',
  typing: '49',
  'typing-filter': '50',
  'send-now': '53',
  'cancel-asked': '54',
  'edit-moved': '55',
  'edit-moved-leaving': '56',
  'edit-moved-discarded': '57',
  'check-long-name': '59',
  'check-long-name-end': '60',
  'check-long-name-small': '61',
  'check-long-name-small-top': '63',
  'later-long-name': '62',
  'edit-offline': null,
  'walk-in': null,
  'one-guest': null,
  'one-guest-check': null,
  'one-guest-long-name': null,
  'two-guests': null,
  'typing-one': null,
  'typing-one-long-name': null,
  'typing-one-long-message': null,
  'typing-chosen': null,
  'typing-matching': null,
  'typing-offline': null,
  'typing-still-offline': null,
  unsent: null,
  'unsent-titled': null,
  'unsent-long-name': null,
  'unsent-chosen': null,
  'unsent-empty': null,
  'unsent-greeting': null,
  'unsent-greeting-alone': null,
  'unsent-link': null,
  'unsent-address': null,
  'unsent-long-word': null,
  'schedule-lost': null,
  'schedule-waiting': null,
  'schedule-waiting-check': null,
  'schedule-unsure': null,
  'schedule-unsure-slow': null,
  'schedule-unsure-paid': null,
  'schedule-unsure-sent': null,
  'schedule-unsure-cancelled': null,
  'schedule-unsure-nobody': null,
  'schedule-unsure-too-late': null,
  'schedule-unsure-finished': null,
  'schedule-unsure-refused': null,
  'schedule-unsure-refused-past': null,
  'schedule-offline': null,
  'schedule-no-access': null,
  'schedule-reopened': null,
  'schedule-reopened-waiting': null,
  'schedule-reopened-still': null,
  'schedule-reopened-two': null,
  'schedule-reopened-no-access': null,
  'slow-send': null,
  'slow-send-sending': null,
  'slow-send-sent': null,
  'slow-send-unread': null,
  'slow-check': null,
  'slow-check-sending': null,
  'slow-check-sent': null,
  'slow-check-unread': null,
  'slow-unread-reopened': null,
} as const;
/** Drawn with a guest’s page, by its numbers (sc-190519). */
export const DRAWN_THERE = {
  'one-guest': '47, 48, 50 and 51',
  'one-guest-check': '49',
  'two-guests': '56',
  'typing-one': '169 and 170',
  'typing-one-long-name': '171',
  'typing-one-long-message': '172',
  'typing-chosen': '173 and 174',
  'typing-matching': '173 and 174',
  'typing-offline': '173 and 174',
  unsent: '189',
  'unsent-titled': '190',
  'unsent-long-name': '191',
  'unsent-chosen': '192',
  'unsent-empty': '193',
  'unsent-greeting': '198',
  'unsent-greeting-alone': '199',
} as const;
/** Drawn again since: once the event was named on them, and once the credits said what they cover. */
export const DRAWN_AGAIN = {
  check: '51',
  later: '52',
  'check-filter': '58',
  'check-few-credits': '64',
} as const;
export type StateKey = keyof typeof BOARD_OF;
export const STATE_KEYS = Object.keys(BOARD_OF) as readonly StateKey[];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'messages';
}

export function stateHref(state: StateKey): string {
  return `/demo/write-to-guests?state=${state}`;
}

export interface Start {
  flow: Flow;
  stage: 'planning' | 'draft';
  /** Set up as the team does before anyone has written: Monday 14 September. */
  conversations: boolean;
  sends: boolean;
  billing: boolean;
  area: 'messages' | 'guests';
  /** The Messages list opens part-way down. */
  scrolled: boolean;
  /** The box's words have the caret, with the keyboard up: on a phone, or wherever it is. */
  typing: boolean | 'anywhere';
  /** To opens at the guests to tick, with these words in its search. */
  choosing: string | null;
  goesAt: string;
  /** In place of the sample's event. */
  event?: EventFacts;
  /** The check opens where it ends. */
  atEnd?: boolean;
  /** When its guests were last counted: it opens with no connection. */
  offlineAsOf?: string;
  /** The reply to Schedule never comes, nor does the wait for it end. */
  replyHeld?: boolean;
  /** Its list while it is first read: for good, for a few seconds, or not at all. */
  load?: 'held' | 'slow' | 'failed';
  /** What keeps a draft from being made live. */
  blocked?: readonly ('dates' | 'hosts')[] | undefined;
  /** In place of the sample's own draft. */
  told?: 'setupEnded';
  /** Assistant is open beside the page or over it. */
  assistant?: boolean;
  /** How long Check status takes to find a schedule, where it is not the usual two seconds. */
  checkMs?: number;
  /** How many times Try again finds none before it does. */
  fails?: number;
}

export const COMING: To = { kind: 'preset', preset: 'coming' };
const CONDITIONS: readonly Condition[] = [
  { type: 'inGroup', groupId: 'bride' },
  { type: 'hasMobile' },
];
/** Saturday 31 October, 10:00 in London. */
export const GOES_AT = '2026-10-31T10:00:00Z';
const SENT_AT = '2026-10-24T08:40:00Z';

const SHUTTLES: Written = { to: COMING, title: TITLE, wire: WIRE, channels: ['email'] };
const EMPTY = startFlow({
  people: byName(ADDED),
  added: ADDED,
  saved: SAVED,
  balance: BALANCE,
  talks: TALKS,
});
const UNWRITTEN: Flow = { ...EMPTY, talks: [] };
const BASE: Start = {
  flow: EMPTY,
  stage: 'planning',
  conversations: true,
  sends: true,
  billing: true,
  area: 'messages',
  scrolled: false,
  typing: false,
  choosing: null,
  goesAt: GOES_AT,
};

const composing = (part: Partial<Written> = {}, more: Partial<Flow> = {}): Flow => ({
  ...EMPTY,
  page: { kind: 'compose' },
  written: { ...SHUTTLES, ...part },
  ...more,
});
const checking = (part: Partial<Written> = {}, more: Partial<Flow> = {}): Flow =>
  composing(part, { sheet: 'check', ...more });

const BLANK: Message = {
  id: 'shuttles',
  state: 'counting',
  written: SHUTTLES,
  left: 10,
  goesAt: null,
  sentAt: SENT_AT,
  people: 64,
  reached: 0,
  onItsWay: false,
  told: [],
  waits: [],
  outcome: null,
  turn: 0,
  cameFrom: { written: SHUTTLES, draft: null, scheduled: null },
};
const opened = (message: Message, more: Partial<Flow> = {}): Flow => ({
  ...EMPTY,
  page: { kind: 'message', id: message.id },
  messages: [message],
  ...more,
});
const scheduled = (channels: Written['channels']): Message => ({
  ...BLANK,
  state: 'scheduled',
  left: 0,
  goesAt: GOES_AT,
  sentAt: null,
  written: { ...SHUTTLES, channels },
});
const GOES_LATER: Flow = { ...EMPTY, messages: [scheduled(['email'])] };
const CHANGED: Written = {
  ...SHUTTLES,
  wire: WIRE.replace('17:15', '17:30').replace('17:40', '17:55'),
};
const MOVED: Message = { ...scheduled(['email']), goesAt: '2026-10-31T11:00:00Z' };
const editing = (message: Message, written: Written, more: Partial<Flow> = {}): Flow => ({
  ...EMPTY,
  page: { kind: 'compose' },
  written,
  scheduled: message,
  messages: [message],
  ...more,
});
export const LONG_NAME: EventFacts = {
  ...EVENT,
  name: 'Adaeze & Tunde’s traditional wedding and thanksgiving',
};
const TEXTED: Written = { ...SHUTTLES, channels: ['sms'] };
const NO_CREDITS: Flow = { ...EMPTY, balance: 0 };
const HELD = sent(NO_CREDITS, { ...BLANK, written: TEXTED }).message;
const UNFINISHED: Draft = {
  id: 'draft-1',
  written: { ...FRESH, wire: WIRE },
};
const FIRST: Draft = { id: 'draft-1', written: SHUTTLES };
const begun = (wire: string, title = '', ids: readonly string[] = ['abimbola-lawal']): Start => ({
  ...BASE,
  flow: {
    ...GOES_LATER,
    made: 1,
    drafts: [{ id: 'draft-1', written: { ...FRESH, to: { kind: 'chosen', ids }, title, wire } }],
  },
});
const TICKED: To = { kind: 'chosen', ids: CHOSEN };
const asking = (...ids: readonly string[]): Written => ({
  ...FRESH,
  to: { kind: 'chosen', ids },
  wire: ASKS,
});

const keysUp = (part: Partial<Written>, more: Partial<Flow> = {}): Start => ({
  ...BASE,
  flow: composing({ ...FRESH, wire: ASKS_MORE, ...part }, more),
  typing: 'anywhere',
});

/** A Send whose answer comes late, from before its press (sc-224837). */
const slowSend = (finds: SendFinds): Start => ({
  ...BASE,
  flow: checking({}, { sendAnswers: slow(finds) }),
});
const UNCONFIRMED: Omit<SendAttempt, 'finds' | 'seconds'> = {
  state: 'unsure',
  goesAt: null,
  sentAt: SENT_AT,
  sends: SHUTTLES,
  tries: 0,
};
/** One whose answer was lost, where Check status is as slow. */
const slowCheck = (finds: SendFinds): Start => ({
  ...BASE,
  flow: checking({}, { attempt: { ...UNCONFIRMED, ...slow(finds) } }),
});

/** Time to leave the check, and open it again while it looks. */
export const SLOW_CHECK_MS = 12_000;
/** A schedule whose reply was lost, in its check (sc-219202). */
const unsure = (
  finds: Finds,
  attempt: Partial<ScheduleAttempt> = {},
  channels: Written['channels'] = ['email'],
): Start => ({
  ...BASE,
  flow: checking(
    { channels },
    { attempt: { state: 'unsure', goesAt: GOES_AT, tries: 0, finds, ...attempt } },
  ),
});
/** The same, after the app was closed and opened again: Messages, with its row. */
const reopened = (finds: Finds, attempt: Partial<ScheduleAttempt> = {}): Start => ({
  ...BASE,
  flow: reduce(unsure(finds, attempt).flow, { do: 'list' }),
});
/** Saturday 24 October, 9:00 in London. */
const DUE_TODAY = '2026-10-24T08:00:00Z';
const DUE_BEFORE = '2026-10-21T08:00:00Z';
/** Four minutes from now, and Later needs longer. */
const TOO_SOON = '2026-10-24T08:45:00Z';
const SCHEDULING = (answers: Flow['answers']): Start => ({
  ...BASE,
  flow: checking({}, { sheet: 'when', answers }),
});

const LONGEST: Start = {
  ...BASE,
  flow: checking({ channels: ['email', 'sms', 'whatsapp'] }),
  event: LONG_NAME,
};

/** Built when it is opened, as each holds the whole event. */
export const STARTS: Readonly<Record<StateKey, () => Start>> = {
  messages: () => BASE,
  new: () => ({ ...BASE, flow: composing(FRESH), typing: true }),
  to: () => ({ ...BASE, flow: composing(FRESH, { sheet: 'to' }) }),
  filter: () => ({
    ...BASE,
    flow: composing({ ...FRESH, to: { kind: 'filter', conditions: CONDITIONS } }, { sheet: 'to' }),
  }),
  choose: () => ({
    ...BASE,
    flow: composing({ ...FRESH, to: TICKED }, { sheet: 'to' }),
    choosing: '',
  }),
  written: () => ({ ...BASE, flow: composing() }),
  'no-channel': () => ({ ...BASE, flow: composing({ channels: [] }) }),
  insert: () => ({ ...BASE, flow: composing({}, { sheet: 'insert' }) }),
  preview: () => ({ ...BASE, flow: composing({}, { previewing: true }) }),
  'preview-no-email': () => ({
    ...BASE,
    flow: composing({}, { previewing: true, previewAs: 'jide-akintola' }),
  }),
  check: () => ({ ...BASE, flow: checking() }),
  later: () => ({ ...BASE, flow: checking({}, { sheet: 'when' }) }),
  scheduled: () => ({ ...BASE, flow: opened(scheduled(['email'])) }),
  counting: () => ({ ...BASE, flow: opened(BLANK) }),
  sms: () => ({ ...BASE, flow: composing({ channels: ['email', 'sms'] }) }),
  'check-few-credits': () => ({ ...BASE, flow: checking({ channels: ['email', 'sms'] }) }),
  'check-no-credits': () => ({
    ...BASE,
    flow: checking({ channels: ['email', 'sms'] }, { balance: 0 }),
  }),
  'check-three': () => ({
    ...BASE,
    flow: checking({ channels: ['email', 'sms', 'whatsapp'] }),
  }),
  'check-no-channel': () => ({ ...BASE, flow: checking({ channels: [] }) }),
  'not-sent': () => ({ ...BASE, flow: checking({}, { refused: true }) }),
  unfinished: () => ({ ...BASE, flow: { ...GOES_LATER, made: 1, drafts: [UNFINISHED] } }),
  'draft-event': () => ({ ...BASE, flow: UNWRITTEN, stage: 'draft', conversations: false }),
  'no-conversations': () => ({ ...BASE, flow: UNWRITTEN, conversations: false }),
  'cannot-send': () => ({ ...BASE, flow: GOES_LATER, sends: false }),
  scrolled: () => ({ ...BASE, flow: { ...GOES_LATER, talks: MORE_TALKS }, scrolled: true }),
  'same-guests': () => ({ ...BASE, area: 'guests' }),
  'check-three-small': () => ({
    ...BASE,
    flow: checking({ channels: ['email', 'sms', 'whatsapp'] }),
  }),
  'check-ask-owner': () => ({
    ...BASE,
    billing: false,
    flow: checking({ channels: ['email', 'sms'] }),
  }),
  'check-texts-alone': () => ({ ...BASE, flow: checking({ channels: ['sms'] }, { balance: 0 }) }),
  'sent-waiting': () => ({ ...BASE, flow: opened(HELD, { balance: 0 }) }),
  'waiting-in-list': () => ({
    ...BASE,
    flow: opened(HELD, { balance: 0, page: { kind: 'list' } }),
  }),
  waiting: () => ({ ...BASE, flow: opened(HELD, { balance: 0, page: { kind: 'waiting' } }) }),
  'check-chosen': () => ({
    ...BASE,
    flow: checking({ to: TICKED, channels: ['email', 'sms'] }),
  }),
  'check-filter': () => ({
    ...BASE,
    flow: checking({ to: { kind: 'filter', conditions: CONDITIONS }, title: '' }),
  }),
  cancelled: () => ({ ...BASE, flow: composing({}, { cancelled: 1 }), typing: true }),
  'choose-search': () => ({
    ...BASE,
    flow: composing({ ...FRESH, to: TICKED }, { sheet: 'to' }),
    choosing: 'Bello',
  }),
  'new-with-draft': () => ({
    ...BASE,
    flow: composing(FRESH, { made: 1, drafts: [FIRST] }),
    typing: true,
  }),
  'first-opened-again': () => ({
    ...BASE,
    flow: composing({}, { made: 1, drafts: [FIRST], draft: FIRST.id }),
  }),
  'check-whatsapp-alone': () => ({ ...BASE, flow: checking({ channels: ['whatsapp'] }) }),
  'both-paid': () => ({
    ...BASE,
    flow: composing({ channels: ['email', 'sms', 'whatsapp'] }),
  }),
  whatsapp: () => ({ ...BASE, flow: composing({ channels: ['whatsapp'] }) }),
  'check-one': () => ({
    ...BASE,
    flow: checking({ to: { kind: 'chosen', ids: CHOSEN.slice(0, 1) } }),
  }),
  'later-paid': () => ({
    ...BASE,
    flow: checking({ channels: ['email', 'sms'] }, { sheet: 'when' }),
  }),
  'scheduled-paid': () => ({ ...BASE, flow: opened(scheduled(['email', 'sms'])) }),
  edit: () => ({ ...BASE, flow: editing(scheduled(['email']), SHUTTLES) }),
  'edit-leaving': () => ({
    ...BASE,
    flow: editing(scheduled(['email']), CHANGED, { sheet: 'leaving' }),
  }),
  'edit-not-saved': () => ({
    ...BASE,
    flow: editing(scheduled(['email']), CHANGED, { refused: true }),
  }),
  'edit-saved': () => ({
    ...BASE,
    flow: opened({ ...scheduled(['email']), written: CHANGED }),
  }),
  'edit-moved': () => ({ ...BASE, flow: editing(MOVED, CHANGED) }),
  'edit-moved-leaving': () => ({
    ...BASE,
    flow: editing(MOVED, CHANGED, { sheet: 'leaving' }),
  }),
  'edit-moved-discarded': () => ({ ...BASE, flow: opened(MOVED) }),
  'edit-offline': () => ({
    ...BASE,
    flow: editing(scheduled(['email']), CHANGED, { refusals: 1 }),
  }),
  typing: () => ({ ...BASE, flow: composing({ to: EVERYONE }), typing: true }),
  'typing-filter': () => ({
    ...BASE,
    flow: composing({
      to: { kind: 'filter', conditions: CONDITIONS },
      channels: ['email', 'sms'],
    }),
    typing: true,
  }),
  'send-now': () => {
    const message = scheduled(['email']);

    return {
      ...BASE,
      flow: opened(message, { sheet: 'check', written: message.written, scheduled: message }),
    };
  },
  'cancel-asked': () => ({
    ...BASE,
    flow: opened(scheduled(['email']), { sheet: 'cancelling' }),
  }),
  'check-long-name': () => LONGEST,
  'check-long-name-end': () => ({ ...LONGEST, atEnd: true }),
  'check-long-name-small': () => ({ ...LONGEST, atEnd: true }),
  'check-long-name-small-top': () => LONGEST,
  'later-long-name': () => ({
    ...BASE,
    flow: checking({ channels: ['email', 'sms'] }, { sheet: 'when' }),
    event: LONG_NAME,
  }),
  'one-guest': () => ({ ...BASE, flow: composing(asking('abimbola-lawal')), typing: true }),
  'one-guest-check': () => ({ ...BASE, flow: checking(asking('abimbola-lawal')) }),
  'one-guest-long-name': () => ({
    ...BASE,
    flow: composing(asking('chief-mrs-folasade-okonkwo-williams')),
    typing: true,
  }),
  'two-guests': () => ({
    ...BASE,
    flow: composing(asking('abimbola-lawal', 'abena-owusu')),
    typing: true,
  }),
  'typing-one': () => keysUp({ to: asking('abimbola-lawal').to }),
  'typing-one-long-name': () => keysUp({ to: asking('chief-mrs-folasade-okonkwo-williams').to }),
  'typing-one-long-message': () => keysUp({ to: asking('abimbola-lawal').to, wire: ASKS_MOST }),
  'typing-chosen': () => keysUp({ to: TICKED }),
  'typing-matching': () => keysUp({ to: { kind: 'filter', conditions: CONDITIONS } }),
  'typing-offline': () => ({
    ...keysUp({ to: { kind: 'preset', preset: 'noReply' } }, { refusals: Number.MAX_SAFE_INTEGER }),
    offlineAsOf: '2026-10-23T23:58',
  }),
  'typing-still-offline': () => ({ ...STARTS['typing-offline'](), fails: 2 }),
  'walk-in': () => ({
    ...BASE,
    flow: composing(FRESH, {
      people: byName(WALK_IN),
      added: WALK_IN,
      saved: [],
      sheet: 'to',
    }),
  }),
  unsent: () => begun(BEGUN.asks),
  'unsent-titled': () => begun(BEGUN.kitchen, 'Your reply by Thursday'),
  'unsent-long-name': () => begun(BEGUN.kitchen, '', ['chief-mrs-folasade-okonkwo-williams']),
  'unsent-chosen': () => begun(BEGUN.shuttle, '', CHOSEN),
  'unsent-empty': () => begun(''),
  'unsent-greeting': () => begun(BEGUN.greets),
  'unsent-greeting-alone': () => begun(BEGUN.greetingAlone),
  'unsent-link': () => begun(BEGUN.link),
  'unsent-address': () => begun(BEGUN.address),
  'unsent-long-word': () => begun(BEGUN.longWord),
  'schedule-lost': () => SCHEDULING('scheduled'),
  'schedule-waiting': () => ({
    ...BASE,
    flow: reduce(SCHEDULING('scheduled').flow, { do: 'schedule', goesAt: GOES_AT }),
    replyHeld: true,
  }),
  'schedule-waiting-check': () => ({
    ...unsure('scheduled', { state: 'waiting' }),
    replyHeld: true,
  }),
  'schedule-unsure': () => unsure('nothing'),
  'schedule-unsure-slow': () => ({ ...unsure('nothing'), checkMs: SLOW_CHECK_MS }),
  'schedule-unsure-paid': () => unsure('nothing', {}, ['email', 'sms', 'whatsapp']),
  'schedule-unsure-sent': () => unsure('sent', { goesAt: DUE_TODAY }),
  'schedule-unsure-cancelled': () => unsure('cancelled'),
  'schedule-unsure-nobody': () => unsure('nobody', { goesAt: DUE_TODAY }),
  'schedule-unsure-too-late': () => unsure('tooLate', { goesAt: DUE_BEFORE }),
  'schedule-unsure-finished': () => unsure('finished'),
  'schedule-unsure-refused': () => unsure('refused'),
  'schedule-unsure-refused-past': () => unsure('refused', { goesAt: TOO_SOON }),
  'schedule-offline': () => SCHEDULING('offline'),
  'schedule-no-access': () => unsure('noAccess'),
  'schedule-reopened': () => reopened('nothing'),
  'schedule-reopened-waiting': () => reopened('scheduled'),
  'schedule-reopened-still': () => reopened('scheduled', { tries: 1 }),
  'schedule-reopened-two': () => {
    const { flow, ...start } = reopened('scheduled');
    const wire = 'Parking opens at 16:00, beside the south gate.';
    const second: Act[] = [{ do: 'new' }, { do: 'write', part: { wire } }, { do: 'list' }];

    return { ...start, flow: second.reduce(reduce, flow) };
  },
  'schedule-reopened-no-access': () => ({ ...BASE, flow: { ...EMPTY, denied: true } }),
  'slow-send': () => slowSend('open'),
  'slow-send-sending': () => slowSend('sending'),
  'slow-send-sent': () => slowSend('sent'),
  'slow-send-unread': () => slowSend('unread'),
  'slow-check': () => slowCheck('open'),
  'slow-check-sending': () => slowCheck('sending'),
  'slow-check-sent': () => slowCheck('sent'),
  'slow-check-unread': () => slowCheck('unread'),
  'slow-unread-reopened': () => ({
    ...BASE,
    flow: reduce(checking({}, { attempt: closedUnread({ ...UNCONFIRMED, ...slow('unread') }) }), {
      do: 'list',
    }),
  }),
};
