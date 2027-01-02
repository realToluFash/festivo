import type { Show } from '@soirely/domain';

import type { Opens, Saving } from '../replyBy/ReplyBySheet.tsx';
import type { Channel } from '../writeToGuests/writeRules.ts';
import { type EventFacts, WRITER } from '../writeToGuests/writeSample.ts';
import { LONG_NAME } from '../writeToGuests/writeStates.ts';
import type { Live, Trouble } from './automaticPaid.ts';
import type { Receipt } from './automaticReceipt.ts';
import type {
  Guest,
  Message,
  Outcome,
  Paid,
  Setup,
  Switch,
  Went,
  Written,
} from './automaticRules.ts';
import {
  BASE,
  type Changes,
  FOLLOW_UP_DAY,
  GUESTS,
  PICKS_CLOSE,
  REPLY_BY,
  SEEN,
  SHUTTLE,
  withChanges,
} from './automaticSample.ts';

/** Each state with the number of the board it is drawn on, or null where a state stands beside the boards. 04 and 05 are retired. */
export const BOARD_OF = {
  messages: '01',
  timeline: '02',
  preview: '03',
  'preview-failed': '06',
  channels: '07',
  'before-by-sms': '08',
  'before-by-email': '09',
  'channels-before': '10',
  'turning-off': '11',
  'turned-off': '12',
  'needs-a-date': '13',
  'no-date-far-off': '14',
  draft: '15',
  'view-only': '16',
  rules: '17',
  'few-credits': '18',
  'before-sent': '19',
  meals: '20',
  requested: '21',
  'requested-off': '22',
  'no-date-meals': '23',
  'needs-a-date-text': '24',
  loading: '25',
  'preview-loading': '26',
  'example-no-send': '27',
  'example-nobody': '28',
  'whatsapp-no-reply': '29',
  'whatsapp-follow-up': '30',
  'whatsapp-names': '31',
  'whatsapp-page': '32',
  'before-by-whatsapp': '33',
  'before-text-alone': '34',
  'channels-loading': '35',
  'channels-unavailable': '36',
  'channels-zero': '37',
  'channels-before-loading': '38',
  'channels-few-credits': '39',
  'turning-off-before': '40',
  'turning-off-alone': '41',
  'turning-off-requested': '42',
  'off-at-once': '43',
  'meals-with-replies': '44',
  'preview-sms': '45',
  'preview-rules': '46',
  'channels-not-saved': '47',
  'switch-not-saved': '48',
  'paid-not-saved': '49',
  'paid-not-saved-channels': '50',
  'paid-not-saved-in-sight': '53',
  'paid-not-saved-scrolled-away': '54',
  'paid-not-saved-on-messages': '55',
  'three-not-saved': '56',
  'three-not-saved-channels': '57',
  'one-tried-again': '58',
  'two-still-not-saved': '59',
  'text-alone-texts-on': '62',
  'text-alone-texts-off': '63',
  'whatsapp-tried-first': '64',
  'retry-on-its-way': '65',
  'retry-not-saved': null,
  'paid-saves-slowly': null,
  'not-saved-again': null,
  'channels-not-allowed': null,
  'not-allowed-and-not-saved': null,
  'switch-event-state': null,
  'preview-in-french': null,
  'reply-by': '194',
  'reply-by-chosen': null,
  'reply-by-refused': '195',
  'reply-by-now': null,
  'reply-by-not-saved': null,
  'reply-by-discard': null,
  'reply-by-saves-slowly': '196',
  'reply-by-saved': '197',
  'reply-by-long-name': null,
  'closed-at-once': null,
  'closed-view-only': null,
  'reply-by-reopens': null,
  'closed-at-once-off': null,
  'reply-by-reopens-off': null,
  'before-sent-to-all': null,
  who: '239',
  'who-rule': '240',
  'who-all': '241',
  'who-filter': '242',
  'who-address-added': '243',
  'who-written': '248',
  'who-not-now': '255',
  'who-sent-again': '256',
  'who-not-sent': '257',
  'who-from-card': '260',
  'who-several': '261',
  'who-told': '269',
  'who-view-only': '270',
  'who-long-name': '272',
  resend: '262',
  'resend-by-email': '271',
  'resend-long-name': '278',
  'resend-long-name-by-email': '279',
  'resend-people-changed': '280',
  'resend-cost-changed': '281',
  'resend-both-changed': '290',
  'resend-nobody': '297',
  'resend-two-each': '298',
  'resend-counted': '299',
  'resend-lists': '300',
  'resend-five': '303',
  'resend-one-guest': '365',
  'resend-email-alone': '366',
  'resend-sms-alone': '375',
  'resend-email-two': '377',
  'resend-no-credits': '378',
  'resend-1250': '353',
  'resend-12500': '374',
  'who-refuses': null,
  'resend-people-change': null,
  'resend-cost-changes': null,
  'resend-both-change': null,
  'resend-nobody-left': null,
  'resend-two-change': null,
  'resend-other-channel': null,
  'resend-same-count': null,
  'resend-unbroken-name': null,
} as const;

/** Boards drawn again since, for the two upright layouts or, in a draft, for an iPad. */
export const REDRAWN: Readonly<Partial<Record<keyof typeof BOARD_OF, string>>> = {
  'turning-off': '51',
  draft: '52',
  'turning-off-before': '60',
  'turning-off-requested': '61',
  'before-sent': '210',
  'off-at-once': '211',
};

export const ALSO_ON: Readonly<Partial<Record<keyof typeof BOARD_OF, readonly string[]>>> = {
  who: ['244', '246', '277'],
  'who-all': ['245', '247'],
  'who-address-added': ['258', '259', '277'],
  'who-written': ['249', '250'],
  'who-several': ['327', '350', '351'],
  resend: ['325', '326', '354', '359', '361', '367', '370'],
  'resend-people-changed': ['320'],
  'resend-cost-changed': ['321'],
  'resend-both-changed': [
    '322',
    '323',
    '355',
    '356',
    '358',
    '360',
    '362',
    '363',
    '368',
    '371',
    '373',
  ],
  'resend-nobody': ['328', '329', '352', '357', '369', '372'],
  'resend-counted': ['304'],
  'resend-lists': ['330'],
  'resend-one-guest': ['376'],
  'resend-1250': ['364'],
  'resend-email-alone': ['379', '380', '381', '382'],
  'resend-email-two': ['383', '384', '394', '395', '396'],
};

/** What is drawn on Event forms' boards (sc-190515), not on these. */
export const EVENT_FORMS_BOARD_OF: Readonly<Partial<Record<keyof typeof BOARD_OF, string>>> = {
  'reply-by-chosen': '21',
  'reply-by-now': '46',
  'reply-by-not-saved': '26',
  'reply-by-discard': '32',
};

export type StateKey = keyof typeof BOARD_OF;

export const STATE_KEYS = Object.keys(BOARD_OF) as StateKey[];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'messages';
}

export const stateHref = (key: StateKey): string => `/demo/automatic-timeline?state=${key}`;

export type Sheet =
  | {
      kind: 'preview';
      message: Message;
      channel?: Channel;
      read?: 'loading' | 'failed';
      rules?: true;
    }
  | { kind: 'channels'; message: Message; kept?: Readonly<Partial<Record<Paid, Trouble>>> }
  | { kind: 'replyBy'; opens?: Opens; saving?: Saving }
  | { kind: 'rules' };

export interface OpensAt {
  receipt: Receipt;
  from: 'messages' | 'timeline';
  show?: Show;
  filter?: true;
  /** The guest whose send again waits to be pressed, and whether it was, and did not go. */
  offers?: string;
  refused?: true;
  resend?: { by?: readonly Channel[]; checked?: true; lists?: true };
}

/** What others do to the guest list while a resend is being looked over. */
export interface Meanwhile {
  changes?: Changes;
  /** Whose first delivery is confirmed after all. */
  confirms?: readonly string[];
}

export interface Start {
  setup: Setup;
  screen: 'messages' | 'timeline';
  who?: OpensAt;
  meanwhile?: Meanwhile;
  /** The first send to one guest again does not go. */
  losesSend?: true;
  loading: boolean;
  sheet: Sheet | null;
  asking: Message | null;
  troubles: Readonly<Partial<Record<Switch, Trouble>>>;
  /** Pressed just before, and still on its way. */
  saving?: Live['saving'];
  loses?: Live['loses'];
  saveMs?: number;
  /** A reply-by date was saved just before. */
  dated?: true;
  /** An event with another name than the sample's. */
  event?: EventFacts;
  /** The first save of a reply-by date does not come through. */
  losesDate?: true;
  /** Where Channels was closed from: a phone's timeline at its end, or no further than Before you come's own row. */
  place?: 'end' | 'row' | 'guest';
}

type With = Omit<Partial<Setup>, 'switches' | 'guests'> & {
  switches?: Partial<Record<Switch, boolean>>;
  changes?: Changes;
};

function setupWith({ switches, changes = {}, ...rest }: With): Setup {
  return {
    ...BASE,
    ...rest,
    switches: { ...BASE.switches, ...switches },
    guests: withChanges(GUESTS, changes),
  };
}

const at = (setup: With = {}, open: Partial<Omit<Start, 'setup'>> = {}): Start => ({
  setup: setupWith(setup),
  screen: 'timeline',
  loading: false,
  sheet: null,
  asking: null,
  troubles: {},
  ...open,
});

const preview = (message: Message, more: Partial<Extract<Sheet, { kind: 'preview' }>> = {}) => ({
  sheet: { kind: 'preview' as const, message, ...more },
});
const channels = (message: Message) => ({ sheet: { kind: 'channels' as const, message } });

/** Reply by opened from a schedule with no date: with a day chosen in it, as each state has it. */
const replyBy = (opens?: Opens, open: Partial<Omit<Start, 'setup'>> = {}): Start =>
  at({ replyBy: null }, { sheet: { kind: 'replyBy', ...(opens && { opens }) }, ...open });

const idsWhere = (keep: (guest: Guest) => boolean): string[] =>
  GUESTS.filter(keep).map((guest) => guest.id);
const each = (ids: readonly string[], change: Partial<Guest>): Changes =>
  Object.fromEntries(ids.map((id) => [id, change]));

const OWED_A_REPLY = idsWhere((guest) => guest.standing === 'noReply');
const NOT_SURE = idsWhere((guest) => guest.standing === 'maybe');
const OWED_NAMES = idsWhere((guest) => guest.owesNames);

const FIRST: Went = {
  message: 'reminders',
  day: '2026-10-28',
  to: [...OWED_A_REPLY, ...OWED_NAMES],
  switches: BASE.switches,
};
const FOLLOW_UP: Went = {
  message: 'reminders',
  day: FOLLOW_UP_DAY,
  to: NOT_SURE,
  switches: BASE.switches,
};

const SAID_COMING = ['folarin-bankole', 'helena-costa'];
const SAID_NO = [
  'bolanle-okeke',
  'dr-emeka-nwosu',
  'farid-mansour',
  'gabriel-santos',
  'giulia-conti',
  'joaquin-ruiz',
  'nadia-haddad',
];

const TOLD_BEFORE = [...idsWhere((guest) => guest.standing === 'coming'), ...SAID_COMING];

/** The event's morning: replies have closed, and Before you come went the day before. */
const EVENT_MORNING: With = {
  now: SEEN.thu5Nov,
  changes: {
    ...each(OWED_NAMES, { owesNames: false }),
    ...each(SAID_COMING, { standing: 'coming' }),
    ...each(SAID_NO, { standing: 'notComing' }),
  },
  went: [
    {
      message: 'reminders',
      day: '2026-11-03',
      to: OWED_A_REPLY.filter((id) => ![...SAID_COMING, ...SAID_NO].includes(id)),
      switches: BASE.switches,
    },
    {
      message: 'before',
      day: '2026-11-04',
      to: TOLD_BEFORE,
      switches: BASE.switches,
    },
  ],
};

const UNREACHED = idsWhere(({ email, mobile }) => email == null && !mobile);
const EVERYBODY_REACHED: With = {
  ...EVENT_MORNING,
  changes: { ...EVENT_MORNING.changes, ...each(UNREACHED, { email: 'guest@example.com' }) },
  written: { ...SHUTTLE, had: each(UNREACHED, { email: null }) },
};

const ABIODUN = 'abiodun-salako';
const ADAORA = 'adaora-nnamdi';
const ALHAJI = 'alhaji-musa-bello';
const AMAKA = 'amaka-eze';
const ANDRE = 'andre-moreau';
const CHIEF = 'chief-mrs-folasade-okonkwo-williams';
const NEITHER = { email: null, mobile: false };
/** Who it reached's own guests: none takes WhatsApp, and a few have one way alone. */
const CONTACTS: Changes = {
  ...each(
    idsWhere(({ whatsApp }) => whatsApp),
    { whatsApp: false },
  ),
  ...each(UNREACHED, { email: 'guest@example.com' }),
  ...each([ADAORA, AMAKA, ANDRE], { mobile: false }),
  [ALHAJI]: { email: null },
};

interface Told {
  now?: string;
  who?: Changes;
  before?: Partial<Outcome>;
  written?: Partial<Written>;
}

const whoIs = ({ now = '2026-11-05T09:44:00Z', who, before, written }: Told): With => ({
  ...EVENT_MORNING,
  now,
  changes: { ...EVENT_MORNING.changes, ...CONTACTS, ...who },
  went: (EVENT_MORNING.went ?? []).map((went) =>
    went.message === 'before' ? { ...went, ...before } : went,
  ),
  written: { ...SHUTTLE, ...written },
});

const ONE_LEFT: Told = { who: { [ABIODUN]: NEITHER } };
const ADDED_SINCE: Told = {
  who: { [ABIODUN]: { mobile: false } },
  before: { had: { [ABIODUN]: NEITHER } },
  written: { had: { [ABIODUN]: NEITHER } },
};
const REACHED_ALL: Told = { ...ADDED_SINCE, before: {} };
const AGAIN_AT = '2026-11-05T09:44:00Z';

/** Whoever is told by SMS alone would take WhatsApp by now, so that each way tells somebody. `also` is another of them. */
const severalLeft = (texted: string, also?: string): Told => ({
  now: '2026-11-05T10:04:00Z',
  who: {
    ...each([ABIODUN, ANDRE], NEITHER),
    ...each(also == null ? [texted] : [texted, also], {
      standing: 'coming',
      email: null,
      mobile: true,
      whatsApp: true,
    }),
  },
  before: {
    ...(texted === ALHAJI ? {} : { to: TOLD_BEFORE.map((id) => (id === ALHAJI ? texted : id)) }),
    had: {
      ...each([ABIODUN, ANDRE], NEITHER),
      [ADAORA]: { mobile: false },
      ...each(also == null ? [texted] : [texted, also], { whatsApp: false }),
    },
    missed: {
      [ADAORA]: { email: { state: 'sent' } },
      [texted]: { sms: { state: 'sent' } },
      ...(also != null && { [also]: { sms: { state: 'sent' } } }),
    },
  },
  written: { had: { [ABIODUN]: NEITHER, [ANDRE]: { email: 'andre.moreau@example.com' } } },
});
const SEVERAL_LEFT = severalLeft(ALHAJI);
const FIVE_LEFT = severalLeft(ALHAJI, AMAKA);

/** One guest missed by email and one by SMS, and two with neither, where nobody takes WhatsApp: `reached` got it after all, and `added` has an email address since. */
const oneEach = ({
  reached,
  added,
  name,
}: { reached?: string; added?: string; name?: string } = {}): Told => {
  const several = severalLeft(ALHAJI);
  const { [reached ?? '']: _, ...missed } = several.before?.missed ?? {};

  return {
    ...several,
    who: {
      ...several.who,
      [ALHAJI]: {
        standing: 'coming',
        email: null,
        mobile: true,
        ...(name != null && { name }),
      },
      ...(added != null && { [added]: { email: 'guest@example.com', mobile: false } }),
    },
    before: { ...several.before, missed },
  };
};
/** As long a name as a guest list takes with nowhere to break it. */
const UNBROKEN_NAME = 'Oluwadamilolaoluwakemioluwatobilobaoluwaseyifun';
const PEOPLE_CHANGE: Meanwhile = {
  changes: { [ABIODUN]: { email: 'abiodun.salako@example.com' } },
  confirms: [ADAORA],
};

const COST_CHANGES: Meanwhile = { changes: { [ADAORA]: { mobile: true } } };
const BOTH_CHANGE: Meanwhile = {
  changes: { [ABIODUN]: { email: 'abiodun.salako@example.com', mobile: true } },
  confirms: [ADAORA],
};
const BOTH_CONFIRMED: Meanwhile = { confirms: [ADAORA, ALHAJI] };
const TWO_EACH: Meanwhile = {
  changes: each([ABIODUN, ANDRE], { mobile: true }),
  confirms: [ADAORA, ALHAJI],
};
const THREE_CONFIRMED: Meanwhile = {
  changes: { [ABIODUN]: { mobile: true } },
  confirms: [ADAORA, ALHAJI, AMAKA],
};

const who = (told: Told, opens: Partial<OpensAt> = {}, open: Partial<Start> = {}): Start =>
  at(whoIs(told), {
    screen: 'messages',
    ...open,
    who: { receipt: 'before', from: 'messages', ...opens },
  });
/** That many told by SMS, all but one of them beyond the sample's guests. */
const texts = (count: number): Start => {
  const start = resend(oneEach({ reached: ADAORA }));
  const went = start.setup.went.map((one) =>
    one.message === 'before'
      ? { ...one, more: { count: count - 1, group: 'notConfirmed' as const } }
      : one,
  );

  return { ...start, setup: { ...start.setup, went, credits: 15_000 } };
};
const resend = (
  told: Told,
  opens: NonNullable<OpensAt['resend']> = {},
  open: Partial<Start> = {},
): Start => who(told, { resend: opens }, open);

const FIRST_DAY = '2026-11-05';
const YESTERDAY = '2026-10-23';
const CLOSED_AT_ONCE: With = { replyBy: YESTERDAY, closedAtOnce: '2026-10-24' };
const CLOSED_AND_OFF: With = { ...CLOSED_AT_ONCE, switches: { reminders: false } };

const PAID: readonly Paid[] = ['remindersSms', 'remindersWhatsApp', 'beforeTexts'];
const BEFORE_LOST: Partial<Start> = { troubles: { beforeTexts: 'notSaved' }, place: 'end' };
/** Long enough to see where the page stands before the save fails. */
const TURNING_OFF: Partial<Start> = {
  saving: { beforeTexts: false },
  loses: ['beforeTexts'],
  saveMs: 2500,
};
const ALL_LOST: Partial<Start> = {
  troubles: { remindersSms: 'notSaved', remindersWhatsApp: 'notSaved', beforeTexts: 'notSaved' },
};
const TWO_LOST: Partial<Start> = {
  troubles: { remindersWhatsApp: 'notSaved', beforeTexts: 'notSaved' },
};
const RETRYING: Partial<Start> = {
  ...ALL_LOST,
  ...channels('reminders'),
  saving: { remindersSms: false },
  saveMs: 6000,
};
/** One guest whom only a text can reach. */
const TEXT_ALONE: With = { changes: { 'abena-owusu': { email: null } } };
const SMS_OFF: With = { switches: { remindersSms: false } };

const REQUESTED: With = { changes: { 'tariq-aziz': { askAgain: FOLLOW_UP_DAY } } };
const FEW_CREDITS: With = { now: SEEN.tue27Oct };
const BY_WHATSAPP = { remindersWhatsApp: true };
const reads = (read: 'loading' | 'unavailable', ...of: Paid[]) => ({
  estimates: { ...BASE.estimates, ...Object.fromEntries(of.map((paid) => [paid, read])) },
});

export const STARTS: Readonly<Record<StateKey, () => Start>> = {
  messages: () => at({}, { screen: 'messages' }),
  timeline: () => at(),
  preview: () => at({}, preview('reminders')),
  'preview-failed': () => at({}, preview('reminders', { read: 'failed' })),
  channels: () => at({}, channels('reminders')),
  'before-by-sms': () => at({}, preview('before', { channel: 'sms' })),
  'before-by-email': () => at({}, preview('before')),
  'channels-before': () => at({}, channels('before')),
  'turning-off': () => at({}, { asking: 'reminders' }),
  'turned-off': () => at({ switches: { reminders: false } }),
  'needs-a-date': () => at({ replyBy: null }),
  'no-date-far-off': () => at({ replyBy: null, now: SEEN.thu8Oct }),
  draft: () => at({ live: false, now: SEEN.sat12Sep }),
  'view-only': () =>
    at({ switches: { reminders: false }, may: { manage: false, editReplyBy: false } }),
  rules: () => at({}, { sheet: { kind: 'rules' } }),
  'few-credits': () => at(FEW_CREDITS),
  'before-sent': () => at(EVENT_MORNING),
  meals: () => at({ courses: [PICKS_CLOSE] }),
  requested: () => at(REQUESTED),
  'requested-off': () => at({ ...REQUESTED, switches: { reminders: false } }),
  'no-date-meals': () => at({ replyBy: null, courses: [PICKS_CLOSE] }),
  'needs-a-date-text': () => at({ replyBy: null, may: { manage: true, editReplyBy: false } }),
  loading: () => at({}, { loading: true }),
  'preview-loading': () => at({}, preview('reminders', { read: 'loading' })),
  'example-no-send': () => at({ live: false, now: SEEN.sat12Sep }, preview('reminders')),
  'example-nobody': () =>
    at(
      {
        now: SEEN.mon2Nov,
        went: [FIRST, FOLLOW_UP],
        changes: {
          ...each([...OWED_A_REPLY, ...NOT_SURE], { standing: 'notComing' }),
          ...each(OWED_NAMES, { owesNames: false }),
        },
      },
      preview('reminders'),
    ),
  'whatsapp-no-reply': () =>
    at({ switches: BY_WHATSAPP }, preview('reminders', { channel: 'whatsapp' })),
  'whatsapp-follow-up': () =>
    at(
      { switches: BY_WHATSAPP, now: SEEN.thu29Oct, went: [FIRST] },
      preview('reminders', { channel: 'whatsapp' }),
    ),
  'whatsapp-names': () =>
    at(
      {
        switches: BY_WHATSAPP,
        changes: {
          'abimbola-lawal': { standing: 'coming', companions: 1, owesNames: true },
          'abiodun-salako': { standing: 'notComing' },
        },
      },
      preview('reminders', { channel: 'whatsapp' }),
    ),
  'whatsapp-page': () =>
    at(
      { switches: BY_WHATSAPP, templates: { ...BASE.templates, answers: false } },
      preview('reminders', { channel: 'whatsapp' }),
    ),
  'before-by-whatsapp': () =>
    at(
      { changes: { 'abena-owusu': { whatsApp: true } } },
      preview('before', { channel: 'whatsapp' }),
    ),
  'before-text-alone': () => at(TEXT_ALONE, preview('before')),
  'channels-loading': () =>
    at(reads('loading', 'remindersSms', 'remindersWhatsApp'), channels('reminders')),
  'channels-unavailable': () =>
    at(reads('unavailable', 'remindersSms', 'remindersWhatsApp'), channels('reminders')),
  'channels-zero': () =>
    at(
      {
        changes: each(
          idsWhere((guest) => guest.invitedBy.includes('whatsapp')),
          { whatsApp: false },
        ),
      },
      channels('reminders'),
    ),
  'channels-before-loading': () =>
    at(
      { ...reads('loading', 'beforeTexts'), switches: { beforeTexts: false } },
      channels('before'),
    ),
  'channels-few-credits': () => at(FEW_CREDITS, channels('reminders')),
  'turning-off-before': () => at({}, { asking: 'before' }),
  'turning-off-alone': () => at({ switches: { before: false } }, { asking: 'reminders' }),
  'turning-off-requested': () => at(REQUESTED, { asking: 'reminders' }),
  'off-at-once': () => at({ ...EVENT_MORNING, switches: { reminders: false } }),
  'meals-with-replies': () => at({ courses: [null] }),
  'preview-sms': () => at({}, preview('reminders', { channel: 'sms' })),
  'preview-rules': () => at({}, preview('reminders', { channel: 'sms', rules: true })),
  'channels-not-saved': () =>
    at({}, { ...channels('reminders'), troubles: { remindersWhatsApp: 'notSaved' } }),
  'switch-not-saved': () => at({}, { troubles: { reminders: 'notSaved' } }),
  'paid-not-saved': () => at({}, BEFORE_LOST),
  'paid-not-saved-channels': () => at({}, { ...BEFORE_LOST, ...channels('before') }),
  'paid-not-saved-in-sight': () => at({}, { ...TURNING_OFF, place: 'row' }),
  'paid-not-saved-scrolled-away': () => at({}, TURNING_OFF),
  'paid-not-saved-on-messages': () => at({}, { ...TURNING_OFF, screen: 'messages' }),
  'three-not-saved': () => at({}, ALL_LOST),
  'three-not-saved-channels': () => at({}, { ...ALL_LOST, ...channels('reminders') }),
  'one-tried-again': () =>
    at(SMS_OFF, {
      ...TWO_LOST,
      sheet: { ...channels('reminders').sheet, kept: { remindersSms: 'notSaved' } },
    }),
  'text-alone-texts-on': () => at(TEXT_ALONE, { ...channels('before'), place: 'end' }),
  'text-alone-texts-off': () =>
    at(
      { ...TEXT_ALONE, switches: { beforeTexts: false } },
      { ...channels('before'), place: 'end' },
    ),
  'whatsapp-tried-first': () =>
    at(
      { switches: { remindersWhatsApp: true } },
      {
        troubles: { remindersSms: 'notSaved', beforeTexts: 'notSaved' },
        sheet: { ...channels('reminders').sheet, kept: { remindersWhatsApp: 'notSaved' } },
      },
    ),
  'retry-on-its-way': () => at({}, RETRYING),
  'retry-not-saved': () => at({}, { ...RETRYING, loses: ['remindersSms'] }),
  'two-still-not-saved': () => at(SMS_OFF, TWO_LOST),
  'paid-saves-slowly': () => at({}, { loses: PAID, saveMs: 6000 }),
  'not-saved-again': () => at({ connected: false }, { troubles: { reminders: 'notSaved' } }),
  'channels-not-allowed': () =>
    at(
      { refuses: { remindersWhatsApp: 'notAllowed' } },
      { ...channels('reminders'), troubles: { remindersWhatsApp: 'notAllowed' } },
    ),
  'not-allowed-and-not-saved': () =>
    at(
      { refuses: { remindersWhatsApp: 'notAllowed', beforeTexts: 'notAllowed' } },
      {
        troubles: {
          remindersSms: 'notSaved',
          remindersWhatsApp: 'notAllowed',
          beforeTexts: 'notAllowed',
        },
      },
    ),
  'switch-event-state': () =>
    at({ refuses: { before: 'eventState' } }, { troubles: { before: 'eventState' } }),
  'preview-in-french': () =>
    at({ changes: { 'abimbola-lawal': { language: 'fr' } } }, preview('reminders')),
  'reply-by': () => replyBy(),
  'reply-by-chosen': () => replyBy({ day: REPLY_BY }),
  'reply-by-refused': () => replyBy({ day: FIRST_DAY, shows: 'refused' }),
  'reply-by-now': () => replyBy({ day: YESTERDAY, shows: 'close' }),
  'reply-by-not-saved': () =>
    at(
      { replyBy: null },
      { sheet: { kind: 'replyBy', opens: { day: REPLY_BY }, saving: 'failed' } },
    ),
  'reply-by-discard': () => replyBy({ day: REPLY_BY, shows: 'discard' }),
  'reply-by-saves-slowly': () => replyBy({ day: REPLY_BY }, { losesDate: true, saveMs: 4000 }),
  'reply-by-saved': () => at({}, { dated: true }),
  'reply-by-long-name': () => replyBy({ day: REPLY_BY }, { event: LONG_NAME }),
  'closed-at-once': () => at(CLOSED_AT_ONCE),
  'closed-view-only': () => at({ ...EVENT_MORNING, may: { manage: false, editReplyBy: false } }),
  'reply-by-reopens': () =>
    at(CLOSED_AT_ONCE, { sheet: { kind: 'replyBy', opens: { day: REPLY_BY } } }),
  'closed-at-once-off': () => at(CLOSED_AND_OFF),
  'reply-by-reopens-off': () =>
    at(CLOSED_AND_OFF, { sheet: { kind: 'replyBy', opens: { day: REPLY_BY } } }),
  'before-sent-to-all': () => at(EVERYBODY_REACHED),
  who: () => who(ONE_LEFT),
  'who-rule': () => who(ONE_LEFT, { show: 'notReached' }, { place: 'end' }),
  'who-all': () => who(REACHED_ALL),
  'who-filter': () => who(ONE_LEFT, { filter: true }),
  'who-address-added': () => who(ADDED_SINCE, { offers: ABIODUN }, { place: 'guest' }),
  'who-written': () =>
    who(
      {
        written: { missed: { [AMAKA]: { email: { state: 'bounced', code: '5.1.1' } } } },
        before: { missed: { [AMAKA]: { email: { state: 'bounced', code: '5.1.1' } } } },
      },
      { receipt: 'written' },
    ),
  'who-not-now': () => who(ADDED_SINCE, {}, { place: 'guest' }),
  'who-sent-again': () =>
    who({
      ...ADDED_SINCE,
      before: {
        ...ADDED_SINCE.before,
        again: [{ guest: ABIODUN, channel: 'email', at: AGAIN_AT }],
      },
    }),
  'who-not-sent': () => who(ADDED_SINCE, { offers: ABIODUN, refused: true }, { place: 'guest' }),
  'who-from-card': () => who(ONE_LEFT, { from: 'timeline' }, { screen: 'timeline' }),
  'who-several': () => who(SEVERAL_LEFT),
  'who-told': () =>
    who({ ...ONE_LEFT, before: { told: { [ABIODUN]: { by: WRITER, at: AGAIN_AT } } } }),
  'who-view-only': () => {
    const start = who(ONE_LEFT);

    return { ...start, setup: { ...start.setup, may: { manage: false, editReplyBy: false } } };
  },
  'who-long-name': () =>
    who(
      {
        who: { [CHIEF]: { standing: 'coming', mobile: false } },
        before: {
          to: TOLD_BEFORE.map((id) => (id === ABIODUN ? CHIEF : id)),
          had: { [CHIEF]: NEITHER },
        },
      },
      { offers: CHIEF },
      { place: 'guest' },
    ),
  resend: () => resend(SEVERAL_LEFT),
  'resend-by-email': () => resend(SEVERAL_LEFT, { by: ['email'] }),
  'resend-long-name': () => resend(severalLeft(CHIEF)),
  'resend-long-name-by-email': () => resend(severalLeft(CHIEF), { by: ['email'] }),
  'resend-people-changed': () =>
    resend(SEVERAL_LEFT, { checked: true }, { meanwhile: PEOPLE_CHANGE }),
  'resend-cost-changed': () => resend(SEVERAL_LEFT, { checked: true }, { meanwhile: COST_CHANGES }),
  'resend-both-changed': () => resend(SEVERAL_LEFT, { checked: true }, { meanwhile: BOTH_CHANGE }),
  'resend-nobody': () => resend(SEVERAL_LEFT, { checked: true }, { meanwhile: BOTH_CONFIRMED }),
  'resend-two-each': () => resend(SEVERAL_LEFT, { checked: true }, { meanwhile: TWO_EACH }),
  'resend-counted': () => resend(FIVE_LEFT, { checked: true }, { meanwhile: THREE_CONFIRMED }),
  'resend-lists': () =>
    resend(FIVE_LEFT, { checked: true, lists: true }, { meanwhile: THREE_CONFIRMED }),
  'resend-five': () => resend(FIVE_LEFT, {}, { meanwhile: THREE_CONFIRMED }),
  'resend-one-guest': () => resend(oneEach({ reached: ADAORA })),
  'resend-email-alone': () => resend(oneEach(), { by: ['email'] }),
  'resend-sms-alone': () => resend(oneEach(), { by: ['sms'] }),
  'resend-email-two': () => resend(oneEach({ added: ABIODUN }), { by: ['email'] }),
  'resend-no-credits': () => resend(oneEach({ reached: ALHAJI, added: ABIODUN })),
  'resend-1250': () => texts(1250),
  'resend-12500': () => texts(12_500),
  'who-refuses': () => who(ADDED_SINCE, { offers: ABIODUN }, { place: 'guest', losesSend: true }),
  'resend-people-change': () => resend(SEVERAL_LEFT, {}, { meanwhile: PEOPLE_CHANGE }),
  'resend-cost-changes': () => resend(SEVERAL_LEFT, {}, { meanwhile: COST_CHANGES }),
  'resend-both-change': () => resend(SEVERAL_LEFT, {}, { meanwhile: BOTH_CHANGE }),
  'resend-nobody-left': () => resend(SEVERAL_LEFT, {}, { meanwhile: BOTH_CONFIRMED }),
  'resend-two-change': () => resend(SEVERAL_LEFT, {}, { meanwhile: TWO_EACH }),
  'resend-other-channel': () =>
    resend(SEVERAL_LEFT, { by: ['email'], checked: true }, { meanwhile: { confirms: [ADAORA] } }),
  'resend-same-count': () => resend(oneEach(), { by: ['email'] }, { meanwhile: PEOPLE_CHANGE }),
  'resend-unbroken-name': () => resend(oneEach({ reached: ADAORA, name: UNBROKEN_NAME })),
};
