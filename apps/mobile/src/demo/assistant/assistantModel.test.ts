import { describe, expect, it } from 'vitest';

import { AREAS } from '../events/EventsSample.ts';
import { WW } from '../messages/MessagesWords.ts';

import {
  AA,
  ANSWERED,
  ASSISTANT_STATES,
  CUT_WORDS,
  GUESTS,
  ISSUED,
  LONG_WORD_EVENT,
  MAX_MESSAGES,
  NOTHING,
  OUTCOMES,
  type Outcome,
  PLAIN,
  type Part,
  STOPPED_WORDS,
  WRITTEN_WORDS,
  againOffered,
  areaActions,
  askable,
  assistantStateOf,
  canAsk,
  durationWords,
  endedAt,
  formOf,
  guestWords,
  isFull,
  lookedAt,
  nextOutcome,
  noticeLine,
  offersTryAgain,
  partOf,
  partWords,
  retryLeft,
  showsStartAgain,
  spokenAtEnd,
  spokenOf,
  startOf,
  untilWords,
  wordsIn,
  workingLine,
} from './assistantModel.ts';

const ready = { typed: 'Who is coming?', offline: false, pending: null, notice: null, full: false };

describe('asking', () => {
  it('sends nothing empty or only spaces and line breaks', () => {
    expect(canAsk('')).toBe(false);
    expect(canAsk('  \n\t ')).toBe(false);
    expect(canAsk(' Who? ')).toBe(true);
  });

  it('holds Ask while offline, waiting, full, or holding the question for Try again', () => {
    expect(askable(ready)).toBe(true);
    expect(askable({ ...ready, offline: true })).toBe(false);
    expect(askable({ ...ready, pending: 'Who?' })).toBe(false);
    expect(askable({ ...ready, full: true })).toBe(false);
    expect(askable({ ...ready, notice: 'busy' })).toBe(false);
    expect(askable({ ...ready, notice: 'failed' })).toBe(false);
    expect(askable({ ...ready, notice: 'unavailable' })).toBe(false);
  });

  it('lets a refused question be reworded and asked', () => {
    expect(askable({ ...ready, notice: 'refused' })).toBe(true);
  });
});

describe('the notices', () => {
  it('says each in the AC’s words', () => {
    expect(noticeLine('busy', false)).toBe(AA.busy);
    expect(noticeLine('busy429', false)).toBe(AA.busy);
    expect(noticeLine('refused', false)).toBe(AA.refused);
    expect(noticeLine('failed', false)).toBe(AA.failed);
    expect(noticeLine('unavailable', false)).toBe(AA.unavailable);
    expect(noticeLine(null, true)).toBe(AA.offline);
    expect(noticeLine(null, false)).toBeNull();
  });

  it('offers Try again on Busy and Could not answer, never on Refused or offline', () => {
    expect(offersTryAgain('busy', false)).toBe(true);
    expect(offersTryAgain('busy429', false)).toBe(true);
    expect(offersTryAgain('failed', false)).toBe(true);
    expect(offersTryAgain('refused', false)).toBe(false);
    expect(offersTryAgain('busy', true)).toBe(false);
  });

  it('holds Try again until Retry-After has passed', () => {
    expect(retryLeft(6, 0)).toBe(6);
    expect(retryLeft(6, 5.2)).toBe(1);
    expect(retryLeft(6, 6)).toBe(0);
    expect(retryLeft(6, 9)).toBe(0);
  });

  it('is full at the API’s 200 messages', () => {
    expect(isFull(MAX_MESSAGES - 1)).toBe(false);
    expect(isFull(MAX_MESSAGES)).toBe(true);
  });
});

describe('Working', () => {
  it('shows from the third second, in the locale’s own unit', () => {
    expect(workingLine(2, 'en-GB')).toBeNull();
    expect(workingLine(3, 'en-GB')).toBe(`Working… ${durationWords(3, 'en-GB')}`);
    expect(durationWords(4, 'en-GB')).not.toMatch(/\ds$/u);
    expect(durationWords(4, 'fr-FR')).not.toBe(durationWords(4, 'en-GB'));
  });
});

describe('answers', () => {
  it('shows Looked at as the server sent it, and says so when it is empty', () => {
    expect(lookedAt(ANSWERED.lookedAt)).toEqual(['14 guests with no reply', 'invitation dates']);
    expect(lookedAt(NOTHING.lookedAt)).toEqual([AA.lookedAtNothing]);
  });

  it('names an issued guest and hides one never issued', () => {
    expect(guestWords('g7', ISSUED)).toBe('Dr Kofi Asante');
    expect(guestWords('g12', ISSUED)).toBe(AA.unseen);
    expect(spokenOf(GUESTS, ISSUED)).toContain(AA.unseen);
  });

  it('opens only an area of this event; a link elsewhere and an image are their words', () => {
    const parts = PLAIN.blocks.flatMap((block) => (block.kind === 'para' ? block.parts : []));
    const outside = parts.find((part) => part.kind === 'outside');
    const image = parts.find((part) => part.kind === 'image');
    if (outside == null || image == null) throw new Error('PLAIN holds a link and an image');

    expect(areaActions([outside, image], AREAS)).toEqual([]);
    expect(partWords(outside, ISSUED)).not.toContain('https://');
    expect(partWords(image, ISSUED)).toBe('Map of the car park');
  });

  it('gives two links to one area one action, labelled as the navigation names it', () => {
    const parts: Part[] = [
      { kind: 'text', text: 'Remind them from ' },
      { kind: 'area', area: 'messages', text: 'the messages area' },
      { kind: 'text', text: ', or schedule it in ' },
      { kind: 'area', area: 'messages', text: 'Messages' },
    ];

    expect(areaActions(parts, AREAS)).toEqual([{ area: 'messages', label: 'Messages' }]);
  });

  it('keeps the order areas are first named in', () => {
    const parts: Part[] = [
      { kind: 'area', area: 'menu', text: 'Menu' },
      { kind: 'area', area: 'guests', text: 'Guests' },
      { kind: 'area', area: 'menu', text: 'Menu' },
    ];

    expect(areaActions(parts, AREAS).map((one) => one.area)).toEqual(['menu', 'guests']);
  });

  it('leaves an area the person cannot see as plain words, with no action', () => {
    const parts: Part[] = [
      { kind: 'text', text: 'The totals are in ' },
      { kind: 'area', area: 'budget', text: 'Budget' },
    ];
    const shown = AREAS.filter((area) => area !== 'budget');

    expect(areaActions(parts, shown)).toEqual([]);
    expect(
      spokenOf({ question: 'Q', blocks: [{ kind: 'para', parts }], lookedAt: [] }, ISSUED),
    ).toContain('Budget');
  });

  it('shows HTML as the characters written', () => {
    expect(spokenOf(PLAIN, ISSUED)).toContain('<b>Arrive by 17:30</b>');
  });
});

describe('the conversation', () => {
  it('shows Start again once it holds a question, not while empty', () => {
    expect(showsStartAgain([], null)).toBe(false);
    expect(showsStartAgain([], 'Who?')).toBe(true);
    expect(showsStartAgain([ANSWERED], null)).toBe(true);
  });

  it('is a sheet on a phone and upright, a panel on its side', () => {
    expect(formOf('phone')).toBe('sheet');
    expect(formOf('portrait')).toBe('sheet');
    expect(formOf('landscape')).toBe('panel');
  });

  it('walks every outcome in the demo', () => {
    let at: Outcome = OUTCOMES[0];
    const seen = new Set<string>();
    for (let n = 0; n < OUTCOMES.length; n += 1) {
      seen.add(at);
      at = nextOutcome(at);
    }
    expect(seen.size).toBe(OUTCOMES.length);
    expect(at).toBe(OUTCOMES[0]);
  });
});

describe('the demo’s states', () => {
  it('opens every state but Closed, Unavailable, Off and the title rows', () => {
    const closed = ASSISTANT_STATES.filter((state) => !startOf(state).open);
    expect(closed).toEqual([
      'closed',
      'unavailable',
      'off',
      'titleGuests',
      'titleGuestsPt',
      'titleMessages',
      'titleMessagesPt',
      'titleMessagesLinked',
      'closedFr',
      'closedOverview',
      'closedOverviewFr',
    ]);
  });

  it('opens Seating and Budget with the assistant open, for their title rows (Decided 13 Dec)', () => {
    expect(startOf('titleSeating')).toMatchObject({ open: true, area: 'seating' });
    expect(startOf('titleBudget')).toMatchObject({ open: true, area: 'budget' });
  });

  it('opens the title rows over Guests and Messages, in English and Portuguese (Decided 13 Dec)', () => {
    expect(startOf('titleGuests')).toMatchObject({ area: 'guests', titleIn: 'en' });
    expect(startOf('titleGuestsPt')).toMatchObject({ area: 'guests', titleIn: 'pt' });
    expect(startOf('titleMessages')).toMatchObject({ area: 'messages', titleIn: 'en' });
    expect(startOf('titleMessagesPt')).toMatchObject({ area: 'messages', titleIn: 'pt' });
    expect(startOf('titleMessagesLinked')).toMatchObject({ area: 'messages', titleIn: 'en' });
    expect(startOf('closedFr')).toMatchObject({ open: false, area: 'guests', titleIn: 'fr' });
  });

  it('draws the phone tab root’s ‹ Overview as the product has it, in English and French (Clarified 18 Dec)', () => {
    expect(startOf('closed')).toMatchObject({ tabBack: 'opener' });
    expect(startOf('closedOverview')).toMatchObject({
      open: false,
      titleIn: 'en',
      tabBack: 'overview',
    });
    expect(startOf('closedOverviewFr')).toMatchObject({
      open: false,
      titleIn: 'fr',
      tabBack: 'overview',
    });
  });

  it('opens answered over Overview with an event name holding one word wider than the header (#178945)', () => {
    expect(startOf('knowsLongWord')).toMatchObject({
      open: true,
      area: 'overview',
      eventName: LONG_WORD_EVENT,
    });
    expect(startOf('knowsLongWord').turns).toHaveLength(1);
    expect(Math.max(...LONG_WORD_EVENT.split(' ').map((word) => word.length))).toBeGreaterThan(30);
  });

  it('opens empty with the French prompt, the longest of the four, for the input at the largest text (#176827)', () => {
    expect(startOf('promptFr')).toMatchObject({
      open: true,
      area: 'guests',
      promptIn: 'fr',
      typed: '',
    });
    expect(startOf('empty')).toMatchObject({ promptIn: 'en' });
  });

  it('falls back to Closed for an unknown state', () => {
    expect(assistantStateOf('nope')).toBe('closed');
    expect(assistantStateOf(undefined)).toBe('closed');
  });

  it('keeps the question in the input on Busy, Refused, Could not answer and offline', () => {
    for (const state of ['busy', 'busy429', 'refused', 'failed', 'offline'] as const)
      expect(canAsk(startOf(state).typed)).toBe(true);
  });

  it('draws Questions only for both readers, and Ask an owner once asked', () => {
    expect(startOf('questionsOnly').questionsOnly).toEqual({ canBuy: true, asked: false });
    expect(startOf('questionsOnlyAsk').questionsOnly).toEqual({ canBuy: false, asked: false });
    expect(startOf('questionsOnlyAsked').questionsOnly).toEqual({ canBuy: false, asked: true });
  });

  it('names no place to buy in Questions only', () => {
    const words = [AA.draftingOff('1 December'), AA.noCreditsHere, WW.askOwner].join(' ');
    expect(words).not.toMatch(/web|buy|add credits|store/iu);
  });

  it('dates Questions only by day and month in this year', () => {
    expect(
      untilWords(new Date(Date.UTC(2026, 11, 1)), new Date(Date.UTC(2026, 10, 3)), 'en-GB'),
    ).toBe('1 December');
  });
});

describe('an answer written as it arrives (sc-3988)', () => {
  const said = (turn: ReturnType<typeof partOf>) => spokenOf(turn, ISSUED);

  it('counts the no-reply answer in words, its area link as one', () => {
    expect(wordsIn(ANSWERED)).toBe(28);
  });

  it('shows only the words written so far, and nothing not reached yet', () => {
    const part = partOf(ANSWERED, WRITTEN_WORDS);
    expect(part.blocks).toHaveLength(2);
    expect(said(part)).toContain('9 were invited more');
    expect(said(part)).not.toContain('than two weeks');
    expect(part.lookedAt).toEqual([]);
  });

  it('keeps the text already shown when stopped or cut off, with no Looked at or cost', () => {
    const stopped = endedAt({ ...ANSWERED, cost: null }, STOPPED_WORDS, 'stopped');
    expect(stopped.end).toBe('stopped');
    expect(said(stopped)).toContain('two weeks ago');
    expect(said(stopped)).not.toContain('this week');
    expect(stopped.cost).toBeUndefined();

    const cut = endedAt(ANSWERED, CUT_WORDS, 'cutOff');
    expect(said(cut)).toContain('5 were invited');
    expect(said(cut)).not.toContain('this week');
  });

  it('keeps only the question when stopped before any text', () => {
    expect(endedAt(ANSWERED, 0, 'stopped').blocks).toEqual([]);
  });

  it('reads out the whole answer once, or how it ended, never a fragment', () => {
    expect(spokenAtEnd(ANSWERED, ISSUED)).toBe(spokenOf(ANSWERED, ISSUED));
    expect(spokenAtEnd(endedAt(ANSWERED, 5, 'stopped'), ISSUED)).toBe(AA.stopped);
    expect(spokenAtEnd(endedAt(ANSWERED, 5, 'cutOff'), ISSUED)).toBe(AA.cutOff);
  });

  it('offers Try again on the latest cut-off turn only, not while asking or once full', () => {
    const cut = endedAt(ANSWERED, CUT_WORDS, 'cutOff');
    expect(againOffered([cut], 0, null, false)).toBe(true);
    expect(againOffered([cut, ANSWERED], 0, null, false)).toBe(false);
    expect(againOffered([cut], 0, 'Who?', false)).toBe(false);
    expect(againOffered([cut], 0, null, true)).toBe(false);
    expect(againOffered([ANSWERED], 0, null, false)).toBe(false);
  });

  it('opens each stream state as drawn', () => {
    expect(startOf('writing')).toMatchObject({
      pending: ANSWERED.question,
      writing: WRITTEN_WORDS,
    });
    expect(startOf('stopped').turns[0]?.end).toBe('stopped');
    expect(startOf('stoppedEarly')).toMatchObject({ messages: 1 });
    expect(startOf('cutOff').turns[0]?.end).toBe('cutOff');
    expect(startOf('cutOffOffline')).toMatchObject({ offline: true });
  });
});
