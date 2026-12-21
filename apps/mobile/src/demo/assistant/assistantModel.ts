import { LINES, type Line } from '../budget/BudgetSample.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import {
  BA,
  type BudgetReply,
  type CostCard,
  NOT_KNOWN_LINES,
  NO_DAY_LINES,
  Q_HUGE,
  Q_REMOVE,
  budgetReplyOf,
  spokenCard,
} from './budgetAsk.ts';
import type { Overview } from './overviewAsk.ts';

export const AA = {
  assistant: 'Assistant',
  knows: (event: string, area: string) => `Knows: ${event} › ${area}`,
  close: 'Close the assistant',
  scrim: 'Close the assistant',
  aiLine: 'This is AI and can be wrong. It suggests changes; you decide.',
  explainsOnly: 'I can answer questions here, but I do not draft or change anything.',
  input: 'Ask about this event',
  ask: 'Ask',
  stop: 'Stop',
  stopped: 'Stopped',
  cutOff: 'The answer was cut off.',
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
  noCreditsHere: 'Credits cannot be added in the app.',
  demoTitle: 'Demo only: the next answer',
  demoOffline: 'Offline',
  demoOnline: 'Back online',
} as const;

/** The API's limit on one conversation, its turns and tool turns counted (AssistantController MAX_MESSAGES). */
export const MAX_MESSAGES = 200;

export const WORKING_FROM_S = 3;

export const PANEL_WIDTH = 372;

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
  return seconds < WORKING_FROM_S ? null : AA.working(durationWords(seconds, locale));
}

/** Exactly the list the server returned for the turn (sc-3984), never the model's words; an empty list still says so. */
export function lookedAt(labels: readonly string[]): readonly string[] {
  return labels.length === 0 ? [AA.lookedAtNothing] : labels;
}

export function untilWords(back: Date, today: Date, locale: string): string {
  const otherYear = back.getUTCFullYear() !== today.getUTCFullYear();

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(otherYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(back);
}

/** Plain text only (OWASP LLM05): a link elsewhere shows its words, an image its alt text. */
export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'guest'; ref: string }
  | { kind: 'area'; area: AreaKey; text: string }
  | { kind: 'dates'; text: string }
  | { kind: 'outside'; text: string; href: string }
  | { kind: 'image'; alt: string; src: string };

export type Block =
  { kind: 'para'; parts: readonly Part[] } | { kind: 'list'; items: readonly (readonly Part[])[] };

/** sc-3988: how a turn ended. A turn stopped or cut off keeps the text already shown, and no Looked at, since that event comes after the text. */
export type TurnEnd = 'stopped' | 'cutOff';

export type FrameIn = 'en' | 'es' | 'pt' | 'fr';

export interface Turn {
  question: string;
  blocks: readonly Block[];
  lookedAt: readonly string[];
  cost?: CostCard | null;
  end?: TurnEnd;
}

/** A guest reference (sc-3984's g7) reads as the guest's name, or as "a guest you can't see" when it does not resolve for this person or this conversation never issued it. */
export function guestWords(ref: string, issued: Readonly<Record<string, string>>): string {
  return issued[ref] ?? AA.unseen;
}

export function partWords(part: Part, issued: Readonly<Record<string, string>>): string {
  switch (part.kind) {
    case 'text':
    case 'area':
    case 'dates':
    case 'outside':
      return part.text;
    case 'guest':
      return guestWords(part.ref, issued);
    case 'image':
      return part.alt;
  }
}

/** Where an action goes: an area of the event, or its All dates page, which counts as a place for the link rule though it is not an area (sc-147479, as sc-3992 on the web). */
export type Place = AreaKey | 'dates';

export const ALL_DATES = 'All dates';

export interface AreaAction {
  area: Place;
  label: string;
}

/** One action per place in a paragraph or list item, in the order first named, labelled as the navigation names it (never the model's words, OWASP LLM05); an area the person's navigation does not show stays plain words. */
export function areaActions(parts: readonly Part[], shown: readonly AreaKey[]): AreaAction[] {
  const places = parts.flatMap((part): Place[] =>
    part.kind === 'area' ? [part.area] : part.kind === 'dates' ? ['dates'] : [],
  );

  return [...new Set(places)]
    .filter((place) => place === 'dates' || shown.includes(place))
    .map((place) => ({ area: place, label: place === 'dates' ? ALL_DATES : AREA_WORDS[place] }));
}

export function spokenOf(turn: Turn, issued: Readonly<Record<string, string>>): string {
  const line = (parts: readonly Part[]) => parts.map((part) => partWords(part, issued)).join('');
  const lines = turn.blocks.flatMap((block) =>
    block.kind === 'para' ? [line(block.parts)] : block.items.map(line),
  );

  const card = turn.cost == null ? [] : [spokenCard(turn.cost)];

  return [...lines, ...card, `${AA.lookedAt} ${lookedAt(turn.lookedAt).join(', ')}`].join(' ');
}

function wordsOf(part: Part): readonly string[] {
  return part.kind === 'text' ? (part.text.match(/\S+\s*/gu) ?? []) : [''];
}

/** sc-3988: the answer's length in words, a guest, an area or a link counting as one, since it arrives whole. */
export function wordsIn(turn: Turn): number {
  const count = (parts: readonly Part[]) => parts.reduce((n, part) => n + wordsOf(part).length, 0);

  return turn.blocks.reduce(
    (sum, block) =>
      sum +
      (block.kind === 'para'
        ? count(block.parts)
        : block.items.reduce((n, item) => n + count(item), 0)),
    0,
  );
}

/** The first `words` words of an answer as they were written: blocks and list items not reached yet are not there at all, and Looked at and the cost card wait for their own events. */
export function partOf(turn: Turn, words: number): Turn {
  let left = Math.max(0, Math.floor(words));
  const cut = (parts: readonly Part[]): Part[] => {
    const kept: Part[] = [];
    for (const part of parts) {
      if (left <= 0) break;
      const all = wordsOf(part);
      if (part.kind !== 'text' || all.length <= left) {
        kept.push(part);
        left -= all.length;
      } else {
        kept.push({ kind: 'text', text: all.slice(0, left).join('').trimEnd() });
        left = 0;
      }
    }
    return kept;
  };
  const blocks: Block[] = [];
  for (const block of turn.blocks) {
    if (left <= 0) break;
    if (block.kind === 'para') {
      blocks.push({ kind: 'para', parts: cut(block.parts) });
      continue;
    }
    const items: Part[][] = [];
    for (const item of block.items) {
      if (left <= 0) break;
      items.push(cut(item));
    }
    blocks.push({ kind: 'list', items });
  }

  return { question: turn.question, blocks, lookedAt: [] };
}

/** Stop, or a stream that drops: the words already shown stay, marked with how it ended, and nothing more is added. */
export function endedAt(turn: Turn, words: number, end: TurnEnd): Turn {
  return { ...partOf(turn, words), end };
}

/** What is read out once a turn ends: the finished answer once (WCAG 2.2 §4.1.3), never its fragments, or how it ended. */
export function spokenAtEnd(turn: Turn, issued: Readonly<Record<string, string>>): string {
  if (turn.end === 'stopped') return AA.stopped;
  if (turn.end === 'cutOff') return AA.cutOff;
  return spokenOf(turn, issued);
}

/** Only the latest turn, cut off, offers Try again, and not while another is in progress or once the conversation is full; offline it is held, not hidden. */
export function againOffered(
  turns: readonly Turn[],
  at: number,
  pending: string | null,
  full: boolean,
): boolean {
  return at === turns.length - 1 && turns[at]?.end === 'cutOff' && pending == null && !full;
}

export function messagesIn(turns: readonly Turn[], toolTurns = 0): number {
  return turns.length * 2 + toolTurns;
}

export function isFull(messages: number): boolean {
  return messages >= MAX_MESSAGES;
}

/** Retry-After in seconds (RFC 9110 §10.2.3): Try again stays disabled until it has passed, with no countdown shown. */
export function retryLeft(retryAfterS: number, sinceS: number): number {
  return Math.max(0, Math.ceil(retryAfterS - sinceS));
}

export const ISSUED: Readonly<Record<string, string>> = {
  g3: 'Bimpe Adeyemi',
  g7: 'Dr Kofi Asante',
};

const Q_NO_REPLY = 'Who hasn’t replied yet?';
const Q_DRESS = 'What should guests wear?';
const Q_ALLERGY = 'Who has a nut allergy?';
const Q_PARKING = 'Where can guests park?';

export const ANSWERED: Turn = {
  question: Q_NO_REPLY,
  blocks: [
    {
      kind: 'para',
      parts: [{ kind: 'text', text: '14 guests have not replied yet. By invitation:' }],
    },
    {
      kind: 'list',
      items: [
        [{ kind: 'text', text: '9 were invited more than two weeks ago' }],
        [{ kind: 'text', text: '5 were invited this week' }],
      ],
    },
    {
      kind: 'para',
      parts: [
        { kind: 'text', text: 'You can remind them from ' },
        { kind: 'area', area: 'messages', text: 'Messages' },
        { kind: 'text', text: '.' },
      ],
    },
  ],
  lookedAt: ['14 guests with no reply', 'invitation dates'],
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

export const PLAIN: Turn = {
  question: Q_PARKING,
  blocks: [
    {
      kind: 'para',
      parts: [
        { kind: 'text', text: 'The venue’s arrival note says parking is on Harewood Avenue. See ' },
        { kind: 'outside', text: 'the venue’s parking page', href: 'https://example.com/parking' },
        { kind: 'text', text: '.' },
      ],
    },
    {
      kind: 'para',
      parts: [{ kind: 'image', alt: 'Map of the car park', src: 'https://example.com/map.png' }],
    },
    {
      kind: 'para',
      parts: [{ kind: 'text', text: '<b>Arrive by 17:30</b> to find a space.' }],
    },
  ],
  lookedAt: ['the arrival note'],
};

export const OUTCOMES = [
  'answered',
  'nothing',
  'guests',
  'plain',
  'cutOff',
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
  plain: 'An outside link, an image, HTML',
  cutOff: 'The stream drops part way (sc-3988)',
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
  plain: PLAIN,
  cutOff: ANSWERED,
};

/** sc-3988's samples, in words of the no-reply answer: Writing is frozen inside its first list item, Stopped after it, Cut off inside the second. */
export const WRITTEN_WORDS = 12;
export const STOPPED_WORDS = 16;
export const CUT_WORDS = 19;

/** The demo writes a fragment of a few words at a time, the first at ANSWER_AFTER_S, so Working shows before it. */
export const FRAGMENT_WORDS = 3;
export const FRAGMENT_MS = 120;

export function nextOutcome(now: Outcome): Outcome {
  const at = OUTCOMES.indexOf(now);
  return OUTCOMES[(at + 1) % OUTCOMES.length] ?? 'answered';
}

export const RETRY_AFTER_S = 6;
export const ANSWER_AFTER_S = 5;

export const SAMPLE_OWNERS = 1;

export const SAMPLE_TODAY = new Date(Date.UTC(2026, 10, 3));
export const DRAFTS_BACK = new Date(Date.UTC(2026, 11, 1));

export const ASSISTANT_STATES = [
  'closed',
  'empty',
  'answered',
  'nothing',
  'guests',
  'plain',
  'working',
  'writing',
  'stopped',
  'stoppedEarly',
  'cutOff',
  'cutOffOffline',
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
  'titleGuests',
  'titleGuestsPt',
  'titleMessages',
  'titleMessagesPt',
  'titleMessagesLinked',
  'titleSeating',
  'titleBudget',
  'closedFr',
  'closedOverview',
  'closedOverviewFr',
  'promptFr',
  'knowsLongWord',
  'budget',
  'onComputer',
  'costAnswered',
  'costDays',
  'costNoChange',
  'costNotKnown',
  'costUnmatched',
  'costRefused',
  'costWorking',
  'costNoRead',
] as const;
export type AssistantState = (typeof ASSISTANT_STATES)[number];

export function assistantStateOf(value: string | undefined | null): AssistantState {
  return ASSISTANT_STATES.find((one) => one === value) ?? 'closed';
}

export const KEPT_QUESTION = Q_NO_REPLY;
/** sc-178918, #178945: an event name with one word wider than the header's stacked column on a 360dp phone, as a wedding hashtag can be. */
export const LONG_WORD_EVENT = 'Wedding of #AdaezeAndOluwatobiForeverAndAlways2027';
export const KEPT_QUESTION_2 = 'Which of them are bringing a guest?';

export type Notice = 'busy' | 'busy429' | 'refused' | 'failed' | 'unavailable';

export interface Start {
  open: boolean;
  turns: readonly Turn[];
  typed: string;
  pending: string | null;
  working: number | null;
  writing: number | null;
  notice: Notice | null;
  offline: boolean;
  messages: number;
  questionsOnly: null | { canBuy: boolean; asked: boolean };
  off: boolean;
  unavailable: boolean;
  area: AreaKey;
  budget: null | { seesBudget: boolean; lines: readonly Line[] };
  /** sc-147479: what Overview's questions read, for the person's access; null where the demo has no Overview answers. */
  overview: null | Overview;
  /** sc-3983, Decided 13 Dec: the language of the title row the demo compares, Assistant's word with it. */
  /** The frame's words (Back, the title, the tab bar and Assistant) in this locale. */
  titleIn: FrameIn;
  /** sc-3983, #176827: the input's prompt in French, the longest of the four, for the empty field at the largest text. */
  promptIn: 'en' | 'fr';
  /** sc-178918, #178945: the event's name in the knows line, where the demo shows one longer than the event's own. */
  eventName: string | null;
  /** sc-3983, Clarified 18 Dec: a phone tab root's ‹ as the product has it today, Overview opening the same event's Overview; else the opener's (sc-190507). */
  tabBack: 'opener' | 'overview';
}

const CLOSED: Start = {
  open: false,
  turns: [],
  typed: '',
  pending: null,
  working: null,
  writing: null,
  notice: null,
  offline: false,
  messages: 0,
  questionsOnly: null,
  off: false,
  unavailable: false,
  area: 'guests',
  budget: null,
  overview: null,
  titleIn: 'en',
  promptIn: 'en',
  eventName: null,
  tabBack: 'opener',
};

export function turnOf(question: string, reply: BudgetReply): Turn {
  return {
    question,
    blocks: reply.words.map((text) => ({ kind: 'para', parts: [{ kind: 'text', text }] })),
    lookedAt: reply.lookedAt,
    cost: reply.cost,
  };
}

export function budgetTurnOf(question: string, start: Start): Turn | null {
  if (start.budget == null) return null;
  const reply = budgetReplyOf(question, start.budget.seesBudget, start.budget.lines);

  return reply == null ? null : turnOf(question, reply);
}

function inBudget(lines: readonly Line[], question: string | null, seesBudget = true): Start {
  const open: Start = {
    ...CLOSED,
    open: true,
    area: seesBudget ? 'budget' : 'guests',
    budget: { seesBudget, lines },
  };
  const turn = question == null ? null : budgetTurnOf(question, open);

  return turn == null ? open : { ...open, turns: [turn], messages: messagesIn([turn]) };
}

export function startOf(state: AssistantState): Start {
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
    case 'plain':
      return one(PLAIN);
    case 'working':
      return { ...open, pending: KEPT_QUESTION, working: 4, messages: 1 };
    case 'writing':
      return { ...open, pending: KEPT_QUESTION, working: 6, writing: WRITTEN_WORDS, messages: 1 };
    case 'stopped':
      return one(endedAt(ANSWERED, STOPPED_WORDS, 'stopped'));
    case 'stoppedEarly':
      return { ...one(endedAt(ANSWERED, 0, 'stopped')), messages: 1 };
    case 'cutOff':
      return one(endedAt(ANSWERED, CUT_WORDS, 'cutOff'));
    case 'cutOffOffline':
      return { ...one(endedAt(ANSWERED, CUT_WORDS, 'cutOff')), offline: true };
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
    case 'titleGuests':
      return CLOSED;
    case 'titleGuestsPt':
      return { ...CLOSED, titleIn: 'pt' };
    case 'titleMessages':
      return { ...CLOSED, area: 'messages' };
    case 'titleMessagesPt':
      return { ...CLOSED, area: 'messages', titleIn: 'pt' };
    case 'titleMessagesLinked':
      return { ...CLOSED, area: 'messages' };
    case 'titleSeating':
      return { ...open, area: 'seating' };
    case 'titleBudget':
      return inBudget(LINES, null);
    case 'closedFr':
      return { ...CLOSED, titleIn: 'fr' };
    case 'closedOverview':
      return { ...CLOSED, tabBack: 'overview' };
    case 'closedOverviewFr':
      return { ...CLOSED, titleIn: 'fr', tabBack: 'overview' };
    case 'promptFr':
      return { ...open, promptIn: 'fr' };
    case 'knowsLongWord':
      return { ...one(ANSWERED), area: 'overview', eventName: LONG_WORD_EVENT };
    case 'budget':
      return inBudget(LINES, null);
    case 'onComputer':
      return inBudget(LINES, BA.draftAsked);
    case 'costAnswered':
      return inBudget(LINES, BA.costChips[0]);
    case 'costDays':
      return inBudget(LINES, BA.costChips[1]);
    case 'costNoChange':
      return inBudget(NO_DAY_LINES, BA.costChips[1]);
    case 'costNotKnown':
      return inBudget(NOT_KNOWN_LINES, BA.costChips[0]);
    case 'costUnmatched':
      return inBudget(LINES, Q_REMOVE);
    case 'costRefused':
      return inBudget(LINES, Q_HUGE);
    case 'costWorking':
      return { ...inBudget(LINES, null), pending: BA.costChips[0], working: 4, messages: 1 };
    case 'costNoRead':
      return inBudget(LINES, BA.costChips[0], false);
  }
}

export function noticeLine(notice: Notice | null, offline: boolean): string | null {
  if (notice === 'unavailable') return AA.unavailable;
  if (offline) return AA.offline;
  if (notice === 'busy' || notice === 'busy429') return AA.busy;
  if (notice === 'refused') return AA.refused;
  if (notice === 'failed') return AA.failed;
  return null;
}

export function offersTryAgain(notice: Notice | null, offline: boolean): boolean {
  return !offline && (notice === 'busy' || notice === 'busy429' || notice === 'failed');
}

/** Ask sends only a question with words in it, with nothing pending, online, and no notice that holds the question for Try again. */
export function askable({
  typed,
  offline,
  pending,
  notice,
  full,
}: {
  typed: string;
  offline: boolean;
  pending: string | null;
  notice: Notice | null;
  full: boolean;
}): boolean {
  return (
    canAsk(typed) &&
    !offline &&
    !full &&
    pending == null &&
    !offersTryAgain(notice, offline) &&
    notice !== 'unavailable'
  );
}

export function showsStartAgain(turns: readonly Turn[], pending: string | null): boolean {
  return turns.length > 0 || pending != null;
}

export type AssistantForm = 'sheet' | 'panel';

export function formOf(layout: 'phone' | 'portrait' | 'landscape'): AssistantForm {
  return layout === 'landscape' ? 'panel' : 'sheet';
}
