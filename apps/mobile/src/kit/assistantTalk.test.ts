import { ApiError } from '@soirely/api-client';
import { answerBlocks } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  type AssistantTurn,
  MAX_MESSAGES,
  areaActions,
  askable,
  canAsk,
  conversationKey,
  durationWords,
  formOf,
  isConversationKey,
  isFull,
  lookedAtLabels,
  messagesOf,
  noticeAfterTyping,
  noticeKey,
  offersTryAgain,
  partsWords,
  readConversation,
  refusalOf,
  retryable,
  showsStartAgain,
  showsWorking,
  spokenAnswer,
  turnOf,
} from './assistantTalk.ts';
import type { EventPlace } from './eventNav.ts';

function problem(status: number, code?: string, headers: Record<string, string> = {}): ApiError {
  const body = {
    type: code == null ? 'about:blank' : `https://soirely.com/errors/${code}`,
    title: 'No.',
    status,
  };

  return new ApiError(body, new Response(JSON.stringify(body), { status, headers }));
}

const SCOPE = {
  eventId: 'e1',
  areas: ['overview', 'guests', 'messages'] as EventPlace[],
  origin: 'https://soirely.app',
};

const turn = (question: string): AssistantTurn => ({
  question,
  answer: 'An answer.',
  lookedAt: [],
  names: {},
});

describe('asking', () => {
  it('sends nothing for an empty question or one of only spaces and line breaks', () => {
    expect(canAsk('')).toBe(false);
    expect(canAsk('  \n \n ')).toBe(false);
    expect(canAsk(' Who has not replied? ')).toBe(true);
  });

  it('keeps Ask disabled offline, while a question is pending, once full, and while a notice holds the question for Try again', () => {
    const ready = { typed: 'Who?', online: true, pending: null, notice: null, full: false };
    expect(askable(ready)).toBe(true);
    expect(askable({ ...ready, typed: '  ' })).toBe(false);
    expect(askable({ ...ready, online: false })).toBe(false);
    expect(askable({ ...ready, pending: 'Who?' })).toBe(false);
    expect(askable({ ...ready, full: true })).toBe(false);
    expect(askable({ ...ready, notice: 'busy' })).toBe(false);
    expect(askable({ ...ready, notice: 'failed' })).toBe(false);
    expect(askable({ ...ready, notice: 'refused' })).toBe(true);
  });

  it('sends the conversation so far and the new question, the answers as the model wrote them', () => {
    expect(messagesOf([{ ...turn('Who?'), answer: 'g7 has.' }], 'And then?')).toEqual([
      { role: 'user', content: 'Who?' },
      { role: 'assistant', content: 'g7 has.' },
      { role: 'user', content: 'And then?' },
    ]);
  });

  it('keeps the names of the guests the answer referred to', () => {
    const answered = turnOf('Who?', {
      text: 'g7 has.',
      lookedAt: ['guests'],
      references: { g7: { guestId: 'x', name: 'Dr Kofi Asante' } },
      interactionId: 'i1',
    });

    expect(answered).toEqual({
      question: 'Who?',
      answer: 'g7 has.',
      lookedAt: ['guests'],
      names: { g7: 'Dr Kofi Asante' },
    });
  });
});

describe('what the assistant cannot do', () => {
  it('reads assistant_busy as Busy, with Try again at once', () => {
    expect(refusalOf(problem(503, 'assistant_busy'))).toEqual({
      kind: 'notice',
      notice: 'busy',
      holdMs: 0,
    });
    expect(offersTryAgain('busy')).toBe(true);
  });

  it('reads a 429 as Busy, holding Try again until the Retry-After it sent has passed', () => {
    expect(refusalOf(problem(429, undefined, { 'Retry-After': '6' }))).toEqual({
      kind: 'notice',
      notice: 'busy429',
      holdMs: 6000,
    });
    const at = Date.parse('2026-12-12T10:00:00Z');
    expect(
      refusalOf(problem(429, undefined, { 'Retry-After': 'Sat, 12 Dec 2026 10:00:09 GMT' }), at),
    ).toEqual({ kind: 'notice', notice: 'busy429', holdMs: 9000 });

    const held = { typed: 'Who?', online: true, pending: null };
    expect(retryable({ ...held, heldMs: 6000 })).toBe(false);
    expect(retryable({ ...held, heldMs: 0 })).toBe(true);
  });

  it('reads assistant_refused as Refused, with no Try again', () => {
    expect(refusalOf(problem(422, 'assistant_refused'))).toEqual({
      kind: 'notice',
      notice: 'refused',
      holdMs: 0,
    });
    expect(offersTryAgain('refused')).toBe(false);
  });

  it('reads a 500, or any error it does not name, as Could not answer, with Try again at once', () => {
    expect(refusalOf(problem(500))).toEqual({ kind: 'notice', notice: 'failed', holdMs: 0 });
    expect(refusalOf(problem(422, 'validation_failed'))).toEqual({
      kind: 'notice',
      notice: 'failed',
      holdMs: 0,
    });
    expect(refusalOf(new TypeError('Network request failed'))).toEqual({
      kind: 'notice',
      notice: 'failed',
      holdMs: 0,
    });
    expect(offersTryAgain('failed')).toBe(true);
  });

  it('reads assistant_off as Off and assistant_unavailable as Unavailable', () => {
    expect(refusalOf(problem(403, 'assistant_off'))).toEqual({ kind: 'off' });
    expect(refusalOf(problem(503, 'assistant_unavailable'))).toEqual({ kind: 'unavailable' });
  });

  it('says offline before any other notice, and each notice in its words', () => {
    expect(noticeKey('busy', false)).toBe('assistant.offline');
    expect(noticeKey(null, false)).toBe('assistant.offline');
    expect(noticeKey('busy', true)).toBe('assistant.busy');
    expect(noticeKey('busy429', true)).toBe('assistant.busy');
    expect(noticeKey('refused', true)).toBe('assistant.refused');
    expect(noticeKey('failed', true)).toBe('assistant.failed');
    expect(noticeKey(null, true)).toBeNull();
  });

  it('clears a notice once the person types, except a 429 still waiting on Retry-After', () => {
    expect(noticeAfterTyping('refused')).toBeNull();
    expect(noticeAfterTyping('failed')).toBeNull();
    expect(noticeAfterTyping('busy429')).toBe('busy429');
  });
});

describe('the conversation', () => {
  it('is full at the API’s 200 messages, never dropping earlier turns', () => {
    const turns = Array.from({ length: MAX_MESSAGES / 2 }, (_, at) => turn(`Q${at}`));
    expect(isFull(turns.slice(1))).toBe(false);
    expect(isFull(turns)).toBe(true);
  });

  it('offers Start again only once it holds a question', () => {
    expect(showsStartAgain([], null)).toBe(false);
    expect(showsStartAgain([], 'Who?')).toBe(true);
    expect(showsStartAgain([turn('Who?')], null)).toBe(true);
  });

  it('is kept per person, per event, and every one of them is found at sign-out', () => {
    expect(conversationKey('u1', 'e1')).not.toBe(conversationKey('u2', 'e1'));
    expect(conversationKey('u1', 'e1')).not.toBe(conversationKey('u1', 'e2'));
    expect(isConversationKey(conversationKey('u1', 'e1'))).toBe(true);
    expect(isConversationKey('budget.figures.e1')).toBe(false);
  });

  it('reads back as it was kept, as after a relaunch, and starts afresh from anything else', () => {
    const kept = { sessionId: 's1', turns: [{ ...turn('Who?'), lookedAt: ['guests'] }] };
    expect(readConversation(JSON.stringify(kept))).toEqual(kept);
    expect(readConversation(null)).toBeNull();
    expect(readConversation('{not json')).toBeNull();
    expect(readConversation(JSON.stringify({ turns: [] }))).toBeNull();
    expect(
      readConversation(
        JSON.stringify({ sessionId: 's1', turns: [{ question: 1 }, kept.turns[0]] }),
      ),
    ).toEqual(kept);
  });
});

describe('an answer', () => {
  it('shows Looked at exactly as the server sent it, and says so when it is empty', () => {
    expect(lookedAtLabels(['14 guests with no reply'], 'nothing from this event')).toEqual([
      '14 guests with no reply',
    ]);
    expect(lookedAtLabels([], 'nothing from this event')).toEqual(['nothing from this event']);
  });

  it('reads a guest reference as their name, or as a guest you can’t see', () => {
    const [para] = answerBlocks('g7 and g12 have a nut allergy.', SCOPE);
    expect(para?.kind).toBe('para');
    if (para?.kind !== 'para') return;
    expect(partsWords(para.parts, { g7: 'Dr Kofi Asante' }, 'a guest you can’t see')).toBe(
      'Dr Kofi Asante and a guest you can’t see have a nut allergy.',
    );
  });

  it('gives a link to an area one action under its paragraph, its words kept as plain text', () => {
    const [para] = answerBlocks('Remind them from [Messages](/app/events/e1/messages).', SCOPE);
    if (para?.kind !== 'para') throw new Error('a paragraph');
    expect(partsWords(para.parts, {}, '')).toBe('Remind them from Messages.');
    expect(areaActions(para.parts)).toEqual(['messages']);
  });

  it('gives two links to one area one action, in the order first named', () => {
    const [para] = answerBlocks(
      '[Guests](/app/events/e1/guests), then [send](/app/events/e1/messages), then [them](/app/events/e1/guests).',
      SCOPE,
    );
    if (para?.kind !== 'para') throw new Error('a paragraph');
    expect(areaActions(para.parts)).toEqual(['guests', 'messages']);
  });

  it('leaves an outside link, and a link to an area the navigation does not show, as words with no action', () => {
    const [para] = answerBlocks(
      'See [the venue](https://example.com/parking) and [Budget](/app/events/e1/budget).',
      SCOPE,
    );
    if (para?.kind !== 'para') throw new Error('a paragraph');
    expect(partsWords(para.parts, {}, '')).toBe('See the venue and Budget.');
    expect(areaActions(para.parts)).toEqual([]);
  });

  it('shows an image as its alt text and HTML as written', () => {
    const blocks = answerBlocks(
      '![Map of the car park](https://example.com/map.png)\n\n<b>Arrive by 17:30</b>',
      SCOPE,
    );
    const words = blocks.map((block) =>
      block.kind === 'para' ? partsWords(block.parts, {}, '') : '',
    );
    expect(words).toEqual(['Map of the car park', '<b>Arrive by 17:30</b>']);
  });

  it('is read out once, whole, with Looked at', () => {
    expect(
      spokenAnswer(
        { question: 'Who?', answer: 'g7 has.', lookedAt: [], names: { g7: 'Bimpe Adeyemi' } },
        SCOPE,
        { unseen: 'x', lookedAt: 'Looked at:', nothing: 'nothing from this event' },
      ),
    ).toBe('Bimpe Adeyemi has. Looked at: nothing from this event');
  });
});

describe('waiting', () => {
  it('says Working from 3 seconds on, in whole seconds in the locale’s own short unit', () => {
    expect(showsWorking(2)).toBe(false);
    expect(showsWorking(3)).toBe(true);
    expect(durationWords(4.7, 'en-GB')).toBe(durationWords(4, 'en-GB'));
    expect(durationWords(4, 'en-GB')).toMatch(/^4 sec/u);
    expect(durationWords(4, 'fr')).toMatch(/^4\s/u);
  });
});

describe('the layout', () => {
  it('is a sheet on a phone and upright, and the panel beside the area on its side', () => {
    expect(formOf('phone')).toBe('sheet');
    expect(formOf('tabletPortrait')).toBe('sheet');
    expect(formOf('tabletLandscape')).toBe('panel');
  });
});
