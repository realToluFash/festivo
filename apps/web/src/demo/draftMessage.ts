import { type Allowance, ALLOWANCE, costLine } from './assistantDraft.ts';
import { type Draft, type Segment, type Token, TOKENS, draftOf, plainOf } from './messages.ts';
import { TODAY_IDS, sampleEvent, wallOf } from './events.ts';
import { MESSAGE_MOST, SUBJECT_MOST, lengthOf } from './messagesRefusals.ts';
import {
  type Audience,
  type Book,
  type Condition,
  type World,
  BOOK,
  CONDITIONS,
  NOT_REPLIED,
  chipWords,
  countOf,
} from './messagesTo.ts';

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
  tokenName: (token: string) => `${token}, filled in for each guest`,
} as const;

export type Chip = 'reminder' | 'thanks' | 'summarise' | 'late';
export type LeftOut = keyof typeof DM.reasons;

export interface ChipsIn {
  manage: boolean;
  draftingOn: boolean;
  closed: boolean;
  today: string;
  firstDay: string | null;
  lastDay: string | null;
  notReplied: number;
}

/** The day in a time zone, as YYYY-MM-DD, so the chips turn over at the event's midnight, not the viewer's. */
export function dayIn(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** This story's chips: at most one, the reminder until the first day begins, the thank-you from the last day on. */
export function draftChips(said: ChipsIn): Chip[] {
  if (!said.manage || !said.draftingOn || said.closed) return [];
  const before = said.firstDay == null || said.today < said.firstDay;
  if (before && said.notReplied >= 1) return ['reminder'];
  if (said.lastDay != null && said.today >= said.lastDay) return ['thanks'];

  return [];
}

/** The demo's fixed clocks: before the sample wedding's first day, and on its last. */
export const DRAFT_CLOCK = {
  reminder: new Date('2026-11-02T10:00:00Z'),
  thanks: new Date('2026-11-07T18:00:00Z'),
} as const;

/** The sample wedding's days from its own start and end, each turned over at the event's midnight. */
export function chipsIn(
  start: Pick<DraftStart, 'manage' | 'draftingOn' | 'chip'>,
  now: Date = DRAFT_CLOCK[start.chip],
  timeZone: string = sampleEvent(TODAY_IDS.wed)?.timeZone ?? 'Europe/London',
): ChipsIn {
  const wedding = sampleEvent(TODAY_IDS.wed);

  return {
    manage: start.manage,
    draftingOn: start.draftingOn,
    closed: false,
    today: dayIn(now, timeZone),
    firstDay: wedding == null ? null : wallOf(wedding.startsAt, timeZone).date,
    lastDay: wedding == null ? null : wallOf(wedding.endsAt, timeZone).date,
    notReplied: countOf(NOT_REPLIED, BOOK.groups) ?? 0,
  };
}

export function overviewChips(said: ChipsIn): Chip[] {
  return ['summarise', 'late', ...draftChips(said)];
}

export interface Proposed {
  audience: Audience | { kind: 'other'; condition: string };
  subject: string;
  message: string;
}

const BRACES = /\{([^{}]*)\}/g;
const GUEST_REF = /\bg\d+\b/;

/** The message as the composer holds it: Insert's four tokens as chips, never typed braces. Any other placeholder gives null. */
export function segmentsOf(text: string): Segment[] | null {
  const parts: Segment[] = [];
  let at = 0;

  for (const found of text.matchAll(BRACES)) {
    const name = found[1] as Token;
    if (!TOKENS.includes(name)) return null;
    if (found.index > at) parts.push({ kind: 'text', text: text.slice(at, found.index) });
    parts.push({ kind: 'token', token: name });
    at = found.index + found[0].length;
  }
  if (at < text.length) parts.push({ kind: 'text', text: text.slice(at) });

  return parts;
}

function offered(condition: Condition): boolean {
  return condition.startsWith('group:') || CONDITIONS.includes(condition);
}

function reachable(condition: Condition, book: Book): boolean {
  if (!condition.startsWith('group:')) return true;
  const id = condition.slice('group:'.length);

  return book.groups.some((group) => group.id === id && group.deleted !== true);
}

/** Why a draft is left out whole, or null when it can be used: the composer's own To, Insert's tokens, the composer's limits. */
export function leftOutOf(proposed: Proposed, book: Book): LeftOut | null {
  const { audience } = proposed;

  if (audience.kind === 'other' || audience.kind === 'guest') return 'incomplete';
  if (audience.kind === 'who') {
    if (audience.pick === 'chosen') return 'incomplete';
    if (audience.conditions.some((one) => !offered(one))) return 'incomplete';
  }
  const body = segmentsOf(proposed.message);
  const refs = GUEST_REF.test(proposed.subject) || GUEST_REF.test(proposed.message);

  if (body == null || refs || proposed.subject.match(BRACES) != null) return 'incomplete';
  if (lengthOf(proposed.subject) > SUBJECT_MOST || lengthOf(plainOf(body)) > MESSAGE_MOST)
    return 'incomplete';
  if (audience.kind === 'who' && audience.conditions.some((one) => !reachable(one, book)))
    return 'out_of_reach';

  return null;
}

/** The card's audience: the composer's To chip for it, its count the server's (Messages' own sample here), never the model's. */
export function audienceLine(audience: Audience, book: Book = BOOK, world?: World): string {
  return chipWords(audience, book, world);
}

export function composerDraft(
  proposed: Proposed,
  thread: Draft['thread'] = 'new',
  seed = 0,
): Draft | null {
  const body = segmentsOf(proposed.message);
  if (body == null || proposed.audience.kind === 'other') return null;

  return {
    ...draftOf(proposed.audience, 'write', false, thread),
    subject: proposed.subject,
    body,
    seed,
  };
}

/** Anything the person has put in New message: a To other than its All guests, a Subject or a Message. */
export function typedIn(draft: Draft | null): boolean {
  if (draft == null) return false;
  const words = draft.body.some((part) => part.kind === 'token' || part.text.trim() !== '');

  return draft.to.kind !== 'all' || draft.subject.trim() !== '' || words;
}

export function replaced(current: Draft, used: Draft): Draft {
  return {
    ...current,
    to: used.to,
    subject: used.subject,
    body: used.body,
    seed: current.seed + 1,
  };
}

export function putBack(current: Draft, before: Draft): Draft {
  return {
    ...current,
    to: before.to,
    subject: before.subject,
    body: before.body,
    seed: current.seed + 1,
  };
}

/** Undo holds until the message is next changed: any of the three differing from what Use this draft put there. */
export function changedSince(current: Draft, used: Draft): boolean {
  return (
    JSON.stringify([current.to, current.subject, current.body]) !==
    JSON.stringify([used.to, used.subject, used.body])
  );
}

export function draftCostLine(allowance: Allowance, locale: string): string | null {
  return costLine(allowance, locale);
}

export const REMINDER: Proposed = {
  audience: NOT_REPLIED,
  subject: 'Can you still make it?',
  message:
    '{greeting}, we’re looking forward to {event} on {date} and would love to know if you can come. Could you let us know by Friday?\n\nWith love, {hosts}',
};

export const THANKS: Proposed = {
  audience: { kind: 'who', conditions: ['coming'], pick: 'coming' },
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

export const TYPED: Draft = {
  ...draftOf({ kind: 'who', conditions: ['coming'], pick: 'coming' }, 'write', false),
  subject: 'Parking on the day',
  body: [
    { kind: 'token', token: 'greeting' },
    { kind: 'text', text: ', parking is on Marylebone Road. Doors open at 18:00.' },
  ],
};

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
] as const;

export type DraftState = (typeof DRAFT_STATES)[number];

export const DRAFT_STATE_NAMES: Record<DraftState, string> = {
  chipsReminder:
    'chipsReminder: before the first day, the reminder chip, 12 of 100 included drafts',
  chipsReminderCredits: 'chipsReminderCredits: the reminder chip, a draft costs 13 credits',
  chipsThanks: 'chipsThanks: from the last day on, the thank-you chip',
  chipsThanksCredits: 'chipsThanksCredits: the thank-you chip, a draft costs 13 credits',
  questionsOnly: 'questionsOnly: drafting off, Questions only, no chips',
  explainsOnly: 'explainsOnly: without messages.manage, Explains only, no chips',
  working: 'working: the reminder asked, Working…',
  card: 'card: the draft, Hasn’t replied with its count, token chips',
  leftOutIncomplete: 'leftOutIncomplete: Left out, it was incomplete',
  leftOutOutOfReach: 'leftOutOutOfReach: Left out, it names something you can’t see here',
  discarded: 'discarded: Discarded. Nothing was sent.',
  used: 'used: New message filled by Use it in Messages, nothing sent',
  beside: 'beside: New message with typed words, the draft beside it',
  undo: 'undo: after Use this draft, Undo offered',
  kept: 'kept: after Keep mine, the typed message as it was',
};

export function draftStateOf(value: string | null): DraftState | null {
  return DRAFT_STATES.find((one) => one === value) ?? null;
}

export type CardAt = 'none' | 'card' | 'discarded' | 'opened' | 'replaced' | 'kept';

export interface DraftStart {
  chip: 'reminder' | 'thanks';
  allowance: Allowance;
  manage: boolean;
  draftingOn: boolean;
  asked: boolean;
  working: boolean;
  proposed: Proposed;
  card: CardAt;
  composer: Draft | null;
  before: Draft | null;
}

const ASKED = { asked: true, working: false } as const;

export function usedChipOf(value: string | null): DraftStart['chip'] {
  return value === 'thanks' ? 'thanks' : 'reminder';
}

export function draftStartOf(
  state: DraftState | null,
  chip: DraftStart['chip'] = 'reminder',
): DraftStart {
  const base: DraftStart = {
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
  const drafted = chip === 'thanks' ? THANKS : REMINDER;
  const used = composerDraft(drafted, 'new', 1);

  switch (state) {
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
      return { ...base, ...ASKED, card: 'card' };
    case 'leftOutIncomplete':
      return { ...base, ...ASKED, card: 'card', proposed: INCOMPLETE };
    case 'leftOutOutOfReach':
      return { ...base, ...ASKED, card: 'card', proposed: OUT_OF_REACH };
    case 'discarded':
      return { ...base, ...ASKED, card: 'discarded' };
    case 'used':
      return { ...base, ...ASKED, chip, proposed: drafted, card: 'opened', composer: used };
    case 'beside':
      return { ...base, ...ASKED, card: 'card', composer: TYPED };
    case 'undo':
      return { ...base, ...ASKED, card: 'replaced', composer: used, before: TYPED };
    case 'kept':
      return { ...base, ...ASKED, card: 'kept', composer: TYPED };
    default:
      return base;
  }
}
