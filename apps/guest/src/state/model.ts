export type InvitationId = 'ireti' | 'wedding' | 'bisi' | 'dinner' | 'lunch' | 'kemi';
export type EventId = 'ireti' | 'wedding' | 'dinner' | 'lunch' | 'kemi';
export type Reply = 'none' | 'coming' | 'maybe' | 'no';
export type Moment = 'before' | 'closed' | 'day';
export type PhoneAlerts = 'on' | 'off' | 'blocked';
export type Link = 'online' | 'loading' | 'dropped' | 'cold';

export interface EventDetails {
  id: EventId;
  name: string;
  when: string;
  shortWhen: string;
  venue: string;
  shortVenue: string;
  /** Named on the list in place of the venue. */
  town?: string;
  address: string;
  host: string;
  hostFirst: string;
  answerBy: string;
  past?: 'off' | 'over';
}

export interface Invitation {
  id: InvitationId;
  event: EventId;
  party: string;
  lead: string;
  first: string;
  guest: { name: string; short: string } | null;
}

export interface Answer {
  reply: Reply;
  guest: boolean;
  note: string;
  on: 'before' | 'today';
}

export interface Draft {
  id: InvitationId;
  reply: Reply | null;
  guest: boolean;
  note: string;
  failed: boolean;
}

export interface Contact {
  id: string;
  kind: 'mail' | 'phone';
  value: string;
  verified: boolean;
  holds: readonly InvitationId[];
}

export interface Message {
  day: string;
  from: string | null;
  text: string;
  at: string;
}

export interface GuestState {
  moment: Moment;
  link: Link;
  saved: readonly InvitationId[];
  /** Ireti's invitation was opened from its link and is not saved yet. */
  waiting: boolean;
  withdrawing: InvitationId | null;
  answers: Readonly<Record<InvitationId, Answer>>;
  draft: Draft | null;
  alerts: PhoneAlerts;
  muted: readonly EventId[];
  contacts: readonly Contact[];
  devices: number;
  messages: Readonly<Record<InvitationId, readonly Message[]>>;
  writing: Readonly<Partial<Record<InvitationId, string>>>;
  notSent: InvitationId | null;
  paused: boolean;
  quiet: boolean;
  offerClosed: boolean;
  recovery: string;
  failNext: 'answer' | 'message' | 'passkey' | null;
}

export const EVENTS: Readonly<Record<EventId, EventDetails>> = {
  ireti: {
    id: 'ireti',
    name: 'Ireti at 40',
    when: 'Friday 30 October, 18:00',
    shortWhen: 'Fri 30 Oct, 18:00',
    venue: 'Calloway House, London',
    shortVenue: 'Calloway House',
    address: '14 Calloway Street, London SE1 4QX',
    host: 'Ireti Balogun',
    hostFirst: 'Ireti',
    answerBy: '26 October',
  },
  wedding: {
    id: 'wedding',
    name: 'Adaeze & Tunde’s wedding',
    when: 'Thursday 5 to Saturday 7 November',
    shortWhen: 'Thu 5 to Sat 7 Nov',
    venue: 'The Ashcombe Rooms, London',
    shortVenue: 'The Ashcombe Rooms',
    town: 'London',
    address: '22 Ashcombe Road, London N1 7QT',
    host: 'Adaeze Obi',
    hostFirst: 'Adaeze',
    answerBy: '28 October',
  },
  dinner: {
    id: 'dinner',
    name: 'The Harcourt Foundation dinner',
    when: 'Thursday 19 November, 19:00',
    shortWhen: 'Thu 19 Nov, 19:00',
    venue: 'Marlow Hall, London',
    shortVenue: 'Marlow Hall',
    address: '6 Marlow Place, London W1 3DR',
    host: 'The Harcourt Foundation',
    hostFirst: 'the host',
    answerBy: '15 November',
  },
  lunch: {
    id: 'lunch',
    name: 'The Osei garden lunch',
    when: 'Sunday 15 November, 13:00',
    shortWhen: 'Sun 15 Nov, 13:00',
    venue: 'Fern House, Richmond',
    shortVenue: 'Fern House',
    address: '',
    host: 'Ama Osei',
    hostFirst: 'Ama and Kojo',
    answerBy: '',
    past: 'off',
  },
  kemi: {
    id: 'kemi',
    name: 'Kemi & Seun’s wedding',
    when: 'Saturday 12 September',
    shortWhen: 'Sat 12 Sep',
    venue: 'Lekki Hall, Lagos',
    shortVenue: 'Lekki Hall, Lagos',
    address: '',
    host: 'Kemi Ade',
    hostFirst: 'Kemi',
    answerBy: '',
    past: 'over',
  },
};

const DAPO = { name: 'Dapo Adeyemi', short: 'Dapo' };

export const INVITATIONS: Readonly<Record<InvitationId, Invitation>> = {
  ireti: {
    id: 'ireti',
    event: 'ireti',
    party: 'Folake & Dapo Adeyemi',
    lead: 'Folake Adeyemi',
    first: 'Folake',
    guest: DAPO,
  },
  wedding: {
    id: 'wedding',
    event: 'wedding',
    party: 'Folake & Dapo Adeyemi',
    lead: 'Folake Adeyemi',
    first: 'Folake',
    guest: DAPO,
  },
  bisi: {
    id: 'bisi',
    event: 'wedding',
    party: 'Bisi Adeyemi',
    lead: 'Bisi Adeyemi',
    first: 'Bisi',
    guest: null,
  },
  dinner: {
    id: 'dinner',
    event: 'dinner',
    party: 'Folake Adeyemi and guest',
    lead: 'Folake Adeyemi',
    first: 'Folake',
    guest: { name: 'Your guest', short: 'your guest' },
  },
  lunch: {
    id: 'lunch',
    event: 'lunch',
    party: 'Folake Adeyemi',
    lead: 'Folake Adeyemi',
    first: 'Folake',
    guest: null,
  },
  kemi: {
    id: 'kemi',
    event: 'kemi',
    party: 'Folake & Dapo Adeyemi',
    lead: 'Folake Adeyemi',
    first: 'Folake',
    guest: DAPO,
  },
};

export const UPCOMING: readonly InvitationId[] = ['ireti', 'wedding', 'bisi', 'dinner'];
export const PAST: readonly InvitationId[] = ['lunch', 'kemi'];
export const IRETI_SENT_TO = 'folake@example.com';
export const NEW_ADDRESS = 'bisi.family@example.com';
export const WAITING_NUMBER = '+44 7700 900 175';
export const FIRST_CODE = '7KQM 2XRD P9TF W4HN';
export const SECOND_CODE = 'N3VB 8LTC Q6YA J2ME';
export const DRAFT_MESSAGE = 'Could you save us a spot near the band? Dapo is already practising.';

const answer = (reply: Reply, guest = false, note = ''): Answer => ({
  reply,
  guest,
  note,
  on: 'before',
});

const IRETI_TALK: readonly Message[] = [
  {
    day: 'Mon 12 October',
    from: 'Ireti Balogun',
    text: 'So glad you can both make it! Garden gate, not the front door.',
    at: '16:20',
  },
  {
    day: 'Mon 12 October',
    from: null,
    text: 'Wouldn’t miss it. Is there parking nearby?',
    at: '16:41',
  },
  {
    day: 'Yesterday',
    from: 'Ireti Balogun',
    text: 'Yes, the car park on Mill Lane is free after 17:00.',
    at: '10:05',
  },
];

export const TIME_CHANGE =
  'The hall needs another hour. Same gate, same dress code. See you at seven.';

export const START: GuestState = {
  moment: 'before',
  link: 'online',
  saved: [...UPCOMING, ...PAST],
  waiting: false,
  withdrawing: null,
  answers: {
    ireti: answer('coming', true, 'No nuts (allergy)'),
    wedding: answer('coming', true),
    bisi: answer('none'),
    dinner: answer('maybe', true),
    lunch: answer('coming'),
    kemi: answer('coming', true),
  },
  draft: null,
  alerts: 'on',
  muted: ['dinner'],
  contacts: [
    { id: 'home', kind: 'mail', value: IRETI_SENT_TO, verified: true, holds: ['ireti', 'wedding'] },
    {
      id: 'work',
      kind: 'mail',
      value: 'f.adeyemi@work.example',
      verified: true,
      holds: ['dinner'],
    },
    { id: 'uk', kind: 'phone', value: '+44 7700 900 142', verified: true, holds: ['bisi'] },
    { id: 'ng', kind: 'phone', value: '+234 700 555 0142', verified: true, holds: [] },
    { id: 'new', kind: 'phone', value: WAITING_NUMBER, verified: false, holds: [] },
  ],
  devices: 2,
  messages: {
    ireti: IRETI_TALK,
    wedding: [
      {
        day: 'Sun 18 October',
        from: 'Adaeze Obi',
        text: 'Folake, your room is held for all three nights.',
        at: '18:20',
      },
      { day: 'Sun 18 October', from: null, text: 'Perfect. Thank you!', at: '18:31' },
    ],
    bisi: [],
    dinner: [],
    lunch: [
      {
        day: 'Wed 21 October',
        from: 'Ama Osei',
        text: 'We’re sorry to let you down. Dad is recovering well and we’ll find a new date in spring.',
        at: '11:02',
      },
    ],
    kemi: [],
  },
  writing: {},
  notSent: null,
  paused: false,
  quiet: false,
  offerClosed: true,
  recovery: FIRST_CODE,
  failNext: null,
};

export const ON_THE_DAY: GuestState = {
  ...START,
  moment: 'day',
  answers: { ...START.answers, dinner: answer('coming', false) },
  messages: {
    ...START.messages,
    ireti: [
      ...IRETI_TALK,
      {
        day: 'Today',
        from: 'Ireti Balogun',
        text: `We now start at 19:00. ${TIME_CHANGE}`,
        at: '09:14',
      },
    ],
  },
};

export const NOTHING_SAVED: GuestState = {
  ...START,
  saved: [],
  alerts: 'off',
  muted: [],
  contacts: [],
  devices: 1,
};

export const eventOf = (id: InvitationId): EventDetails => EVENTS[INVITATIONS[id].event];

export function whenOf(state: GuestState, id: InvitationId): string {
  return id === 'ireti' && state.moment === 'day' ? 'Today, 19:00' : eventOf(id).when;
}

export function awayOf(state: GuestState, id: InvitationId): string {
  const days = {
    ireti: { before: 6, closed: 3, day: 0 },
    wedding: { before: 12, closed: 9, day: 6 },
    dinner: { before: 26, closed: 23, day: 20 },
  };
  const event = INVITATIONS[id].event;
  if (event !== 'ireti' && event !== 'wedding' && event !== 'dinner') return '';
  const left = days[event][state.moment];

  return left === 0 ? 'Today' : `In ${left} days`;
}

export function answersClosed(state: GuestState, id: InvitationId): boolean {
  if (eventOf(id).past != null) return true;
  if (id === 'ireti') return state.moment !== 'before';

  return INVITATIONS[id].event === 'wedding' && state.moment === 'day';
}

export function upcoming(state: GuestState): readonly InvitationId[] {
  return UPCOMING.filter((id) => state.saved.includes(id));
}

export function past(state: GuestState): readonly InvitationId[] {
  return PAST.filter((id) => state.saved.includes(id));
}

export function hasCode(state: GuestState, id: InvitationId): boolean {
  return (
    eventOf(id).past == null &&
    state.answers[id].reply === 'coming' &&
    !(state.paused && id === 'ireti')
  );
}

export function peopleOf(id: InvitationId, guest: boolean): string {
  const { first, guest: other } = INVITATIONS[id];
  if (first === 'Bisi') return 'Bisi · 1 person';

  return guest && other != null ? `You and ${other.short} · 2 people` : 'You · 1 person';
}

/** Only the people coming, once the answer is Coming. */
export function namesNow(state: GuestState, id: InvitationId): string {
  const { party, lead, guest } = INVITATIONS[id];
  const { reply, guest: brings } = state.answers[id];

  return reply !== 'coming' || guest == null || brings ? party : lead;
}

export function partyNow(state: GuestState, id: InvitationId): string {
  const { party, guest } = INVITATIONS[id];
  const names = namesNow(state, id);

  return names !== party && guest === DAPO ? `${names}. ${guest.short} can’t come.` : names;
}

export function codeName(state: GuestState, id: InvitationId): string {
  const { lead, guest } = INVITATIONS[id];

  return guest != null && state.answers[id].guest ? `${lead} and 1 guest` : lead;
}

export function codeLetsIn(state: GuestState, id: InvitationId): string {
  const { first, guest } = INVITATIONS[id];
  if (first === 'Bisi') return 'It lets Bisi in.';

  return guest != null && state.answers[id].guest
    ? `It lets you and ${guest.short} in.`
    : 'It lets in one person: you.';
}

/** A saved code lasts 24 hours from its last check, or until its event ends. */
export function savedCode(
  state: GuestState,
  id: InvitationId,
): { checked: string; until: string } | 'expired' | null {
  if (!state.saved.includes(id) || !hasCode(state, id)) return null;
  if (id === 'ireti') {
    return { checked: 'last checked today at 17:52', until: 'Saved until 01:00 tomorrow' };
  }
  if (id === 'dinner') {
    return { checked: 'last checked yesterday at 21:40', until: 'Saved until 21:40 today' };
  }

  return 'expired';
}

export function savedCodes(state: GuestState): readonly InvitationId[] {
  return upcoming(state).filter((id) => {
    const code = savedCode(state, id);

    return code != null && code !== 'expired';
  });
}

export function reconnect(state: GuestState): GuestState {
  const gone = state.withdrawing;

  return {
    ...state,
    link: 'online',
    withdrawing: null,
    saved: gone == null ? state.saved : state.saved.filter((id) => id !== gone),
  };
}

export function startAnswer(state: GuestState, id: InvitationId): GuestState {
  const { reply, guest, note } = state.answers[id];
  const other = INVITATIONS[id].guest != null;

  return {
    ...state,
    draft: {
      id,
      reply: reply === 'none' ? null : reply,
      guest: other && (guest || reply === 'none'),
      note,
      failed: false,
    },
  };
}

export function changeDraft(
  state: GuestState,
  change: Partial<Pick<Draft, 'reply' | 'guest' | 'note'>>,
): GuestState {
  return state.draft == null
    ? state
    : { ...state, draft: { ...state.draft, ...change, failed: false } };
}

/** Sorry or Not sure yet, answered the same again, has nothing new to send. */
export function draftReady({ draft, answers }: GuestState): boolean {
  if (draft?.reply == null) return false;

  return draft.reply === 'coming' || draft.reply !== answers[draft.id].reply;
}

export const draftUnchanged = (state: GuestState): boolean =>
  state.draft?.reply != null && !draftReady(state);

export const replyIsNew = ({ answers }: GuestState, id: InvitationId): boolean =>
  answers[id].reply !== 'none' && answers[id].on === 'today';

export function sendAnswer(state: GuestState): GuestState {
  const { draft } = state;
  if (draft?.reply == null) return state;
  if (state.failNext === 'answer') {
    return { ...state, failNext: null, draft: { ...draft, failed: true } };
  }

  return {
    ...state,
    draft: null,
    answers: {
      ...state.answers,
      [draft.id]: { reply: draft.reply, guest: draft.guest, note: draft.note, on: 'today' },
    },
  };
}

export function write(state: GuestState, id: InvitationId, text: string): GuestState {
  if ((state.writing[id] ?? '') === text) return state;

  return {
    ...state,
    writing: { ...state.writing, [id]: text },
    notSent: state.notSent === id ? null : state.notSent,
  };
}

export function sendMessage(state: GuestState, id: InvitationId): GuestState {
  const text = (state.writing[id] ?? '').trim();
  if (text === '') return state;
  if (state.failNext === 'message') return { ...state, failNext: null, notSent: id };

  return {
    ...state,
    notSent: null,
    writing: { ...state.writing, [id]: '' },
    messages: {
      ...state.messages,
      [id]: [...state.messages[id], { day: 'Today', from: null, text, at: 'Sent just now' }],
    },
  };
}

export function removeInvitation(state: GuestState, id: InvitationId): GuestState {
  return { ...state, saved: state.saved.filter((held) => held !== id) };
}

export function saveIreti(state: GuestState): GuestState {
  const saved = [...UPCOMING, ...PAST].filter((id) => id === 'ireti' || state.saved.includes(id));

  const { contacts } = verifyContact(state, IRETI_SENT_TO);

  return {
    ...state,
    saved,
    waiting: false,
    contacts: contacts.map((contact) =>
      sameContact(contact.value, IRETI_SENT_TO) && !contact.holds.includes('ireti')
        ? { ...contact, holds: [...contact.holds, 'ireti'] }
        : contact,
    ),
  };
}

/** A phone that holds nothing gets what the profile already keeps, and the waiting invitation stays unsaved. */
export function openProfile(state: GuestState): GuestState {
  if (!state.waiting || state.saved.length > 0) return state;

  return {
    ...state,
    saved: START.saved.filter((id) => id !== 'ireti'),
    contacts: START.contacts,
    muted: START.muted,
    devices: START.devices,
  };
}

export function toggleEvent(state: GuestState, event: EventId): GuestState {
  return {
    ...state,
    muted: state.muted.includes(event)
      ? state.muted.filter((held) => held !== event)
      : [...state.muted, event],
  };
}

export const eventsListed = (state: GuestState): readonly EventId[] => [
  ...new Set(upcoming(state).map((id) => INVITATIONS[id].event)),
];

export function bothInvitations(state: GuestState, event: EventId): boolean {
  return upcoming(state).filter((id) => INVITATIONS[id].event === event).length > 1;
}

/** Whose invitation is left, at an event that sent the guest more than one. */
export function partyLeft(state: GuestState, event: EventId): string | null {
  const isHere = (id: InvitationId) => INVITATIONS[id].event === event;
  const [only, another] = upcoming(state).filter(isHere);

  return only != null && another == null && UPCOMING.filter(isHere).length > 1
    ? INVITATIONS[only].party
    : null;
}

export function eventLine(state: GuestState, event: EventId): string {
  const { name } = EVENTS[event];
  if (bothInvitations(state, event)) return `${name}, 2 invitations`;
  const party = partyLeft(state, event);

  return party == null ? name : `${name}, ${party}`;
}

export const alertsLine: Readonly<Record<PhoneAlerts, string>> = {
  on: 'On for this phone',
  off: 'Off on this phone',
  blocked: 'Blocked in your phone’s settings',
};

export const sameContact = (one: string, other: string): boolean =>
  one.replaceAll(/\s/gu, '').toLowerCase() === other.replaceAll(/\s/gu, '').toLowerCase();

export const verifiedCount = (state: GuestState): number =>
  state.contacts.filter(({ verified }) => verified).length;

export function contactProblem(value: string): string | null {
  const text = value.trim();
  if (text === '') return 'Enter an email or phone number.';
  const mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(text);
  const phone = /^\+\d[\d ]{6,}$/u.test(text);

  return mail || phone ? null : 'Enter a full email, or a number with its country code.';
}

export function verifyContact(state: GuestState, value: string): GuestState {
  const text = value.trim();
  const held = state.contacts.some((contact) => sameContact(contact.value, text));

  return {
    ...state,
    contacts: held
      ? state.contacts.map((contact) =>
          sameContact(contact.value, text) ? { ...contact, verified: true } : contact,
        )
      : [
          ...state.contacts,
          {
            id: text,
            kind: text.includes('@') ? 'mail' : 'phone',
            value: text,
            verified: true,
            holds: [],
          },
        ],
  };
}

export function heldBy(state: GuestState, contact: Contact): readonly InvitationId[] {
  return contact.holds.filter((id) => state.saved.includes(id));
}

export function removeContact(state: GuestState, id: string): GuestState {
  const contact = state.contacts.find((held) => held.id === id);
  if (contact == null) return state;

  return {
    ...state,
    contacts: state.contacts.filter((held) => held.id !== id),
    saved: state.saved.filter((held) => !contact.holds.includes(held)),
  };
}

/** How long a country's calling code is, from its first digits. */
const CALLING_CODE = /^\+(?:[17]|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|\d{3})/u;

export function hiddenContact(value: string): string {
  if (value.includes('@')) return value.replace(/^(.)[^@]*/u, '$1•••••');
  const digits = value.replaceAll(/\s/gu, '');

  return `${CALLING_CODE.exec(digits)?.[0] ?? '+'} •••• ••• ${digits.slice(-3)}`;
}

export const codeLetters = (value: string): string =>
  value.replaceAll(/[^a-z\d]/giu, '').toUpperCase();

export const recoveryMatches = (state: GuestState, value: string): boolean =>
  codeLetters(value) === codeLetters(state.recovery);
