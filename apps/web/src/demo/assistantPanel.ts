import type { NavArea } from '../components/eventSideAreas.ts';
import { type Area, CLOCKS } from './events.ts';

/** sc-3982: the assistant panel beside an event area on the web. The board's English; the developer keys it for es, fr and pt. */
export const AW = {
  assistant: 'Assistant',
  knows: (event: string, area: string) => `Knows: ${event} › ${area}`,
  close: 'Close the assistant',
  aiLine: 'This is AI and can be wrong. It suggests changes; you decide.',
  explainsOnly: 'I can answer questions here, but I do not draft or change anything.',
  input: 'Ask about this event',
  ask: 'Ask',
  you: 'You asked',
  answer: 'The assistant answered',
  lookedAt: 'Looked at:',
  lookedAtNothing: 'nothing from this event',
  unseen: 'a guest you can’t see',
  working: (duration: string) => `Working… ${duration}`,
  busy: 'The assistant is busy right now. Your question has been kept.',
  refused: 'The assistant cannot answer that.',
  failed: 'The assistant could not answer. Your question has been kept.',
  tryAgain: 'Try again',
  unavailable: 'The assistant is not available right now.',
  offline: 'You are offline. Your question has been kept.',
  full: 'This conversation is full. Start again to ask more.',
  startAgain: 'Start again',
  draftingOff: (date: string) => `Drafting is off until ${date}, or sooner if credits are added.`,
  addCredits: 'Add credits',
  askOwner: 'Ask an owner',
  ownerSent: (owners: number) =>
    owners === 1
      ? 'The owner has been sent the link to Plan and billing.'
      : 'The owners have been sent the link to Plan and billing.',
} as const;

export const AREA_NAMES: Record<NavArea, string> = {
  overview: 'Overview',
  guests: 'Guests',
  menu: 'Menu',
  service: 'Service',
  seating: 'Seating',
  messages: 'Messages',
  schedule: 'Schedule',
  staff: 'Staff',
  people: 'People',
  budget: 'Budget',
  reports: 'Reports',
};

/** The API's limit on one conversation, its turns and tool turns counted (AssistantController MAX_MESSAGES). */
export const MAX_MESSAGES = 200;

export const WORKING_FROM_S = 3;

export function canAsk(text: string): boolean {
  return text.trim() !== '';
}

/** Whole seconds in the locale's own short unit and spacing (CLDR via Intl), never a hard-coded "s". */
export function durationWords(seconds: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'short',
    maximumFractionDigits: 0,
  }).format(Math.floor(seconds));
}

export function workingLine(seconds: number, locale: string): string | null {
  return seconds < WORKING_FROM_S ? null : AW.working(durationWords(seconds, locale));
}

/** Exactly the list the server returned for the turn (sc-3984), never the model's words; an empty list still says so. */
export function lookedAt(labels: readonly string[]): readonly string[] {
  return labels.length === 0 ? [AW.lookedAtNothing] : labels;
}

/** The day drafts are back, day and month only, the year only when it falls in another year than today (CLDR day-month). */
export function untilWords(back: Date, today: Date, locale: string): string {
  const otherYear = back.getUTCFullYear() !== today.getUTCFullYear();

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(otherYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(back);
}

export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'guest'; ref: string }
  | { kind: 'area'; area: Area; text: string };

export type Block =
  { kind: 'para'; parts: readonly Part[] } | { kind: 'list'; items: readonly (readonly Part[])[] };

export interface Turn {
  question: string;
  blocks: readonly Block[];
  lookedAt: readonly string[];
}

/** A guest reference (sc-3984's g7) reads as the guest's name, or as "a guest you can't see" when it does not resolve for this person or this conversation never issued it. */
export function guestWords(ref: string, issued: Readonly<Record<string, string>>): string {
  return issued[ref] ?? AW.unseen;
}

export function spokenOf(turn: Turn, issued: Readonly<Record<string, string>>): string {
  const partWords = (part: Part) =>
    part.kind === 'guest' ? guestWords(part.ref, issued) : part.text;
  const lines = turn.blocks.flatMap((block) =>
    block.kind === 'para'
      ? [block.parts.map(partWords).join('')]
      : block.items.map((item) => item.map(partWords).join('')),
  );

  return [...lines, `${AW.lookedAt} ${lookedAt(turn.lookedAt).join(' · ')}`].join(' ');
}

export function messagesIn(turns: readonly Turn[], toolTurns = 0): number {
  return turns.length * 2 + toolTurns;
}

export function isFull(messages: number): boolean {
  return messages >= MAX_MESSAGES;
}

/** Retry-After in seconds (RFC 9110 §10.2.3): Try again stays disabled until it has passed. */
export function retryLeft(retryAfterS: number, sinceS: number): number {
  return Math.max(0, Math.ceil(retryAfterS - sinceS));
}

export const ISSUED: Readonly<Record<string, string>> = {
  g3: 'Hauwa Bello',
  g7: 'Lucas Moreau',
};

const Q_UNSEATED = 'Who still needs a seat, and where is there room?';
const Q_DRESS = 'What should guests wear?';
const Q_ALLERGY = 'Who has a nut allergy?';

export const ANSWERED: Turn = {
  question: Q_UNSEATED,
  blocks: [
    {
      kind: 'para',
      parts: [
        {
          kind: 'text',
          text: '28 guests who are coming have no seat yet. Three tables have room for them:',
        },
      ],
    },
    {
      kind: 'list',
      items: [
        [{ kind: 'text', text: 'Table 4, 3 chairs free' }],
        [{ kind: 'text', text: 'Table 7, 2 chairs free' }],
        [{ kind: 'text', text: 'Table 9, 4 chairs free' }],
      ],
    },
    {
      kind: 'para',
      parts: [
        { kind: 'text', text: 'That leaves 19 without a chair. You can add tables in ' },
        { kind: 'area', area: 'seating', text: 'Seating' },
        { kind: 'text', text: '.' },
      ],
    },
  ],
  lookedAt: ['28 unseated guests', '3 tables with space'],
};

export const NOTHING: Turn = {
  question: Q_DRESS,
  blocks: [
    {
      kind: 'para',
      parts: [
        {
          kind: 'text',
          text: 'This event has no dress code written down, so I cannot say. A dress code can go in the invitation’s details, in ',
        },
        { kind: 'area', area: 'overview', text: 'Overview' },
        { kind: 'text', text: '.' },
      ],
    },
  ],
  lookedAt: [],
};

export const GUESTS: Turn = {
  question: Q_ALLERGY,
  blocks: [
    {
      kind: 'para',
      parts: [{ kind: 'text', text: 'Two guests have a nut allergy on their answer:' }],
    },
    {
      kind: 'list',
      items: [
        [
          { kind: 'guest', ref: 'g7' },
          { kind: 'text', text: ', tree nuts' },
        ],
        [
          { kind: 'guest', ref: 'g12' },
          { kind: 'text', text: ', peanuts' },
        ],
      ],
    },
    {
      kind: 'para',
      parts: [
        { kind: 'text', text: 'Their dishes are marked on the kitchen sheet, in ' },
        { kind: 'area', area: 'menu', text: 'Menu' },
        { kind: 'text', text: '.' },
      ],
    },
  ],
  lookedAt: ['2 guests with allergies', 'the kitchen sheet'],
};

export const OUTCOMES = [
  'answered',
  'nothing',
  'guests',
  'busy',
  'busy429',
  'refused',
  'failed',
  'unavailable',
] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_NAMES: Record<Outcome, string> = {
  answered: 'An answer with Looked at',
  nothing: 'An answer that looked at nothing',
  guests: 'An answer naming two guests',
  busy: 'assistant_busy',
  busy429: '429, Retry-After 6 s',
  refused: 'assistant_refused (422)',
  failed: 'A 500, or an error the AC does not name',
  unavailable: 'assistant_unavailable',
};

export const TURN_OF: Partial<Record<Outcome, Turn>> = {
  answered: ANSWERED,
  nothing: NOTHING,
  guests: GUESTS,
};

export const RETRY_AFTER_S = 6;
export const ANSWER_AFTER_S = 5;

/** The sample's dates: Guests' clock (3 November), and the next period, when the included drafts come back, starting 1 December. */
export const SAMPLE_TODAY = CLOCKS.rest;
export const DRAFTS_BACK = new Date(Date.UTC(2026, 11, 1));

export const PANEL_STATES = [
  'closed',
  'empty',
  'answered',
  'nothing',
  'guests',
  'working',
  'busy',
  'busy429',
  'refused',
  'failed',
  'unavailable',
  'offline',
  'full',
  'questionsOnly',
  'questionsOnlyAsk',
  'questionsOnlyAsked',
  'off',
] as const;
export type PanelState = (typeof PANEL_STATES)[number];

export function panelStateOf(value: string | null): PanelState {
  return PANEL_STATES.find((one) => one === value) ?? 'closed';
}

export const STATE_NAMES: Record<PanelState, string> = {
  closed: 'Closed: the Assistant button in the header',
  empty: 'Empty: the AI line, Explains only, the input',
  answered: 'Answered, with Looked at: 28 unseated guests · 3 tables with space',
  nothing: 'Answered, with Looked at: nothing from this event',
  guests: 'An answer naming a guest, and a guest you can’t see',
  working: 'Working, from the third second, no Stop',
  busy: 'Busy, the question kept, Try again',
  busy429: 'Busy after a 429, Try again held for Retry-After',
  refused: 'Refused: the question back in the input, no Try again',
  failed: 'Could not answer: the question kept, Try again',
  unavailable: 'Unavailable: the button disabled',
  offline: 'Offline: Ask disabled, the question kept',
  full: 'Full: 200 messages, Start again',
  questionsOnly: 'Questions only, with Add credits (billing.manage)',
  questionsOnlyAsk: 'Questions only, with Ask an owner',
  questionsOnlyAsked: 'Questions only, the owner sent the link',
  off: 'Off: no Assistant button',
};

export const KEPT_QUESTION = Q_UNSEATED;
export const KEPT_QUESTION_2 = 'Which of them are vegetarian?';

export interface Start {
  open: boolean;
  turns: readonly Turn[];
  typed: string;
  pending: string | null;
  working: number | null;
  notice: 'busy' | 'busy429' | 'refused' | 'failed' | 'unavailable' | null;
  offline: boolean;
  messages: number;
  questionsOnly: null | { canBuy: boolean; asked: boolean };
  off: boolean;
  unavailable: boolean;
}

const CLOSED: Start = {
  open: false,
  turns: [],
  typed: '',
  pending: null,
  working: null,
  notice: null,
  offline: false,
  messages: 0,
  questionsOnly: null,
  off: false,
  unavailable: false,
};

export function startOf(state: PanelState): Start {
  const open = { ...CLOSED, open: true };
  const one = (turn: Turn): Start => ({ ...open, turns: [turn], messages: messagesIn([turn]) });

  switch (state) {
    case 'closed':
      return CLOSED;
    case 'empty':
      return open;
    case 'answered':
      return one(ANSWERED);
    case 'nothing':
      return one(NOTHING);
    case 'guests':
      return one(GUESTS);
    case 'working':
      return { ...open, pending: KEPT_QUESTION, working: 4, messages: 1 };
    case 'busy':
      return { ...open, typed: KEPT_QUESTION, notice: 'busy' };
    case 'busy429':
      return { ...open, typed: KEPT_QUESTION, notice: 'busy429' };
    case 'refused':
      return { ...one(ANSWERED), typed: KEPT_QUESTION_2, notice: 'refused' };
    case 'failed':
      return { ...one(ANSWERED), typed: KEPT_QUESTION_2, notice: 'failed' };
    case 'unavailable':
      return { ...CLOSED, unavailable: true };
    case 'offline':
      return { ...one(NOTHING), typed: KEPT_QUESTION, offline: true };
    case 'full':
      return { ...one(GUESTS), messages: MAX_MESSAGES };
    case 'questionsOnly':
      return { ...open, questionsOnly: { canBuy: true, asked: false } };
    case 'questionsOnlyAsk':
      return { ...open, questionsOnly: { canBuy: false, asked: false } };
    case 'questionsOnlyAsked':
      return { ...open, questionsOnly: { canBuy: false, asked: true } };
    case 'off':
      return { ...CLOSED, off: true };
  }
}
