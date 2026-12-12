import { READER_ZONE, sampleEvent } from '../events/EventsSample.ts';
import { todayIn } from '../events/ReplyBy.ts';
import { WEDDING } from '../guests/GuestsSample.ts';
import {
  type Action,
  MESSAGE_MOST,
  type Messages,
  SUBJECT_MOST,
  lengthOf,
  onItsWay,
  writing,
} from '../messages/MessagesModel.ts';
import type { Token } from '../messages/MessagesSample.ts';
import { ADDABLE, type Audience, chipWords, countOf } from '../messages/ToAudience.ts';
import { BOOK, type Book, type Condition } from '../messages/ToSample.ts';
import { tokenText } from '../messages/TokenText.ts';

export const DM = {
  reminder: 'Draft a reminder to those who haven’t replied',
  thanks: 'Draft a thank-you after the event',
  summarise: 'Summarise where we stand',
  late: 'What’s late?',
  draftFor: 'Draft for',
  subject: 'Subject',
  message: 'Message',
  useIt: 'Use it in Messages',
  discard: 'Discard',
  discarded: 'Discarded. Nothing was sent.',
  useThis: 'Use this draft',
  keepMine: 'Keep mine',
  undo: 'Undo',
  beside: 'New message already has your words. Use this draft in their place, or keep yours.',
  replaced: 'Used in New message: To, Subject and Message replaced.',
  putBack: 'Your To, Subject and Message are back.',
  kept: 'Kept yours. The draft is gone, and nothing was sent.',
  opened: 'In New message. Nothing is sent until you send it.',
  leftOut: 'Left out:',
  reasons: {
    incomplete: 'it was incomplete',
    out_of_reach: 'it names something you can’t see here',
  },
  lookedAt: 'the event’s details',
  includedLeft: (n: string, total: string, one: boolean) =>
    `${n} of ${total} included ${one ? 'draft' : 'drafts'} left this month`,
  costs: (credits: number, left: string, one: boolean) =>
    `A draft costs ${credits} ${credits === 1 ? 'credit' : 'credits'} · ${left} ${one ? 'credit' : 'credits'} left`,
  ownChip: 'sc-3992 answers this chip; it has its own design.',
  asked: 'A question answers as in sc-3983; a draft asked in words is this card.',
  demoNext: 'Demo only: the next draft',
  next: {
    usable: 'Usable',
    incomplete: 'Left out: a placeholder Insert does not offer',
    outOfReach: 'Left out: a group that is not this event’s',
  },
} as const;

export type Chip = 'reminder' | 'thanks' | 'summarise' | 'late';
export type LeftOut = keyof typeof DM.reasons;
export type Next = keyof typeof DM.next;
export const NEXTS: readonly Next[] = ['usable', 'incomplete', 'outOfReach'];

export interface ChipsIn {
  manage: boolean;
  draftingOn: boolean;
  closed: boolean;
  today: string;
  firstDay: string | null;
  lastDay: string | null;
  notReplied: number;
}

/** This story's chips: at most one, the reminder until the first day begins, the thank-you from the last day on. */
export function draftChips(said: ChipsIn): Chip[] {
  if (!said.manage || !said.draftingOn || said.closed) return [];
  const before = said.firstDay == null || said.today < said.firstDay;
  if (before && said.notReplied >= 1) return ['reminder'];
  if (said.lastDay != null && said.today >= said.lastDay) return ['thanks'];

  return [];
}

export function overviewChips(said: ChipsIn): Chip[] {
  return ['summarise', 'late', ...draftChips(said)];
}

export interface Allowance {
  total: number | null;
  included: number;
  credits: number;
}

export const DRAFT_CREDITS = 13;

export const ALLOWANCE = {
  included: { total: 100, included: 12, credits: 240 },
  credits: { total: 100, included: 0, credits: 240 },
} as const satisfies Record<string, Allowance>;

export function costLine(allowance: Allowance, locale: string): string | null {
  if (allowance.total == null) return null;
  const count = (n: number) => n.toLocaleString(locale);
  if (allowance.included > 0)
    return DM.includedLeft(
      count(allowance.included),
      count(allowance.total),
      allowance.included === 1,
    );

  return DM.costs(DRAFT_CREDITS, count(allowance.credits), allowance.credits === 1);
}

export type Proposed = {
  audience: Audience | { kind: 'other'; condition: string };
  subject: string;
  message: string;
};

export interface Fields {
  audience: Audience;
  subject: string;
  body: string;
}

const BRACES = /\{([^{}]*)\}/g;
const GUEST_REF = /\bg\d+\b/;
const TOKEN_OF: Record<string, Token> = {
  greeting: 'Greeting',
  event: 'Event',
  date: 'Date',
  hosts: 'Hosts',
};

/** The message as the composer holds it: Insert's four tokens as its marked runs, never typed braces. Any other placeholder gives null. */
export function bodyOf(message: string): string | null {
  let unknown = false;
  const body = message.replace(BRACES, (_, name: string) => {
    const token = TOKEN_OF[name];
    if (token == null) {
      unknown = true;
      return '';
    }
    return tokenText(token);
  });

  return unknown ? null : body;
}

function offered(condition: Condition): boolean {
  return condition.startsWith('group:') || (ADDABLE as readonly string[]).includes(condition);
}

function reachable(condition: Condition, book: Book): boolean {
  if (!condition.startsWith('group:')) return true;
  const id = condition.slice('group:'.length);

  return book.groups.some((group) => group.id === id && group.deleted !== true);
}

/** Why a draft is left out whole, or null when it can be used: the composer's own To, Insert's tokens, the composer's limits. */
export function leftOutOf(proposed: Proposed, book: Book = BOOK): LeftOut | null {
  const { audience } = proposed;

  if (audience.kind === 'other') return 'incomplete';
  if (audience.kind === 'who') {
    if (audience.pick === 'chosen') return 'incomplete';
    if (audience.conditions.some((one) => !offered(one))) return 'incomplete';
  }
  const body = bodyOf(proposed.message);
  const refs = GUEST_REF.test(proposed.subject) || GUEST_REF.test(proposed.message);

  if (body == null || refs || proposed.subject.match(BRACES) != null) return 'incomplete';
  if (lengthOf(proposed.subject) > SUBJECT_MOST || lengthOf(body) > MESSAGE_MOST)
    return 'incomplete';
  if (audience.kind === 'who' && audience.conditions.some((one) => !reachable(one, book)))
    return 'out_of_reach';

  return null;
}

/** The card's audience: To's chip words for it, its count Soirely's (the sample's here), never the model's. */
export function audienceLine(audience: Audience, book: Book = BOOK): string {
  return chipWords(audience, book);
}

export function fieldsOf(proposed: Proposed): Fields | null {
  const body = bodyOf(proposed.message);
  if (body == null || proposed.audience.kind === 'other' || leftOutOf(proposed) != null)
    return null;

  return { audience: proposed.audience, subject: proposed.subject, body };
}

/** New message holds the person's words: To other than All guests, or a Subject, or a Message. */
export function typedIn(fields: Fields | null): boolean {
  if (fields == null) return false;

  return (
    fields.audience.kind !== 'all' || fields.subject.trim() !== '' || fields.body.trim() !== ''
  );
}

export function sameFields(one: Fields, other: Fields): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** New message's words at every step of writing it (write, Preview, Check), or null: no new message, or one already on its way. */
export function composerFields(m: Pick<Messages, 'draft' | 'thread'>): Fields | null {
  const draft = m.draft;
  if (draft == null || m.thread?.base != null || draft.at != null) return null;
  if (!writing(draft) || onItsWay(draft)) return null;

  return {
    audience: audienceOfTo(draft.to, draft.audience),
    subject: draft.subject,
    body: draft.body,
  };
}

/** What puts a draft in New message: the message being written takes it, and a message on its way is left to go while a new one takes it. */
export function fillActions(fields: Fields): Action[] {
  return [
    { type: 'newMessage', leaveOnItsWay: true },
    { type: 'audience', audience: fields.audience },
    { type: 'subject', text: fields.subject },
    { type: 'body', text: fields.body },
  ];
}

export interface UndoIn {
  card: CardAt;
  used: Fields | null;
  holding: Fields | null;
  shown: boolean;
}

/** Undo is offered while New message is on screen holding exactly what the draft put there. */
export function undoableOf(said: UndoIn): boolean {
  return (
    said.card === 'replaced' &&
    said.used != null &&
    said.holding != null &&
    said.shown &&
    sameFields(said.holding, said.used)
  );
}

/** Undo arms once New message holds the draft, and lapses for good at the next change, even one typed back. */
export function latchUndo(
  card: CardAt,
  armed: boolean,
  undoable: boolean,
): { card: CardAt; armed: boolean } {
  if (undoable) return { card, armed: true };
  if (!armed) return { card, armed };

  return { card: card === 'replaced' ? 'opened' : card, armed: false };
}

/** The chips belong to the empty conversation: gone once a draft or a question has been asked. */
export function draftChipsShown(said: { asked: boolean; chips: number; talked: boolean }): boolean {
  return !said.asked && !said.talked && said.chips > 0;
}

export const NOT_REPLIED: Audience = {
  kind: 'who',
  conditions: ['notReplied'],
  pick: 'notReplied',
};
export const COMING: Audience = { kind: 'who', conditions: ['coming'], pick: 'coming' };

export const REMINDER: Proposed = {
  audience: NOT_REPLIED,
  subject: 'Can you still make it?',
  message:
    '{greeting}, we’re looking forward to {event} on {date} and would love to know if you can come. Could you let us know by Friday?\n\nWith love, {hosts}',
};

export const THANKS: Proposed = {
  audience: COMING,
  subject: 'Thank you for coming',
  message:
    '{greeting}, thank you for celebrating {event} with us. It meant so much to have you there.\n\nWith love, {hosts}',
};

export const INCOMPLETE: Proposed = {
  ...REMINDER,
  message: 'Hi {first name}, can you still make it to {event}?',
};

export const OUT_OF_REACH: Proposed = {
  ...REMINDER,
  audience: { kind: 'who', conditions: ['group:bookClub', 'notReplied'], pick: 'who' },
};

export function proposedFor(chip: 'reminder' | 'thanks', next: Next): Proposed {
  if (next === 'incomplete') return INCOMPLETE;
  if (next === 'outOfReach') return OUT_OF_REACH;

  return chip === 'thanks' ? THANKS : REMINDER;
}

export const TYPED: Fields = {
  audience: COMING,
  subject: 'Parking on the day',
  body: `${tokenText('Greeting')}, parking is on Marylebone Road. Doors open at 18:00.`,
};

export function notRepliedCount(book: Book = BOOK): number {
  return countOf(NOT_REPLIED, book.groups) ?? 0;
}

export const DRAFT_STATES = [
  'chipsReminder',
  'chipsReminderCredits',
  'chipsThanks',
  'chipsThanksCredits',
  'questionsOnly',
  'explainsOnly',
  'working',
  'card',
  'leftOutIncomplete',
  'leftOutOutOfReach',
  'discarded',
  'used',
  'beside',
  'undo',
  'kept',
  'overview',
] as const;

export type DraftState = (typeof DRAFT_STATES)[number];

export function draftStateOf(value: string | undefined | null): DraftState | null {
  return DRAFT_STATES.find((one) => one === value) ?? null;
}

export type CardAt = 'none' | 'card' | 'discarded' | 'opened' | 'replaced' | 'kept';

export interface DraftStart {
  area: 'messages' | 'overview';
  chip: 'reminder' | 'thanks';
  allowance: Allowance;
  manage: boolean;
  draftingOn: boolean;
  asked: boolean;
  working: boolean;
  proposed: Proposed;
  card: CardAt;
  composer: Fields | null;
  before: Fields | null;
}

export function draftStartOf(state: DraftState): DraftStart {
  const base: DraftStart = {
    area: 'messages',
    chip: 'reminder',
    allowance: ALLOWANCE.included,
    manage: true,
    draftingOn: true,
    asked: false,
    working: false,
    proposed: REMINDER,
    card: 'none',
    composer: null,
    before: null,
  };
  const asked = { ...base, asked: true, card: 'card' as const };
  const used = fieldsOf(REMINDER);

  switch (state) {
    case 'chipsReminder':
      return base;
    case 'chipsReminderCredits':
      return { ...base, allowance: ALLOWANCE.credits };
    case 'chipsThanks':
      return { ...base, chip: 'thanks', proposed: THANKS };
    case 'chipsThanksCredits':
      return { ...base, chip: 'thanks', proposed: THANKS, allowance: ALLOWANCE.credits };
    case 'questionsOnly':
      return { ...base, draftingOn: false };
    case 'explainsOnly':
      return { ...base, manage: false };
    case 'working':
      return { ...base, asked: true, working: true };
    case 'card':
      return asked;
    case 'leftOutIncomplete':
      return { ...asked, proposed: INCOMPLETE };
    case 'leftOutOutOfReach':
      return { ...asked, proposed: OUT_OF_REACH };
    case 'discarded':
      return { ...asked, card: 'discarded' };
    case 'used':
      return { ...asked, card: 'opened', composer: used };
    case 'beside':
      return { ...asked, composer: TYPED };
    case 'undo':
      return { ...asked, card: 'replaced', composer: used, before: TYPED };
    case 'kept':
      return { ...asked, card: 'kept', composer: TYPED };
    case 'overview':
      return { ...base, area: 'overview' };
  }
}

/** The demo's fixed clocks: before the sample wedding's first day, and on its last. */
export const DRAFT_CLOCK = {
  reminder: new Date('2026-11-02T10:00:00Z'),
  thanks: new Date('2026-11-07T18:00:00Z'),
} as const;

/** The sample wedding's days from its own start and end, each turned over at the event's midnight. */
export function chipsIn(
  start: DraftStart,
  now: Date = DRAFT_CLOCK[start.chip],
  timeZone: string = sampleEvent(WEDDING)?.timeZone ?? READER_ZONE,
): ChipsIn {
  const wedding = sampleEvent(WEDDING);

  return {
    manage: start.manage,
    draftingOn: start.draftingOn,
    closed: false,
    today: todayIn(now, timeZone),
    firstDay: wedding == null ? null : todayIn(new Date(wedding.startsAt), timeZone),
    lastDay: wedding == null ? null : todayIn(new Date(wedding.endsAt), timeZone),
    notReplied: notRepliedCount(),
  };
}

export function arrivalWords(proposed: Proposed): string {
  const left = leftOutOf(proposed);
  if (left != null || proposed.audience.kind === 'other')
    return `${DM.leftOut} ${DM.reasons[left ?? 'incomplete']}`;

  return `${DM.draftFor} ${audienceLine(proposed.audience)}`;
}

export function audienceOfTo(to: 'all' | 'coming' | 'notReplied', audience?: Audience): Audience {
  if (audience != null) return audience;

  return to === 'all' ? { kind: 'all' } : { kind: 'who', conditions: [to], pick: to };
}
