import { type AssistantTurn, answerBlocks } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  againAt,
  areaActions,
  conversationKey,
  formOf,
  isConversationKey,
  lookedAtLabels,
  noticeKey,
  partsWords,
  showsStartAgain,
  spokenAnswer,
} from './assistantTalk.ts';
import type { EventPlace } from './eventNav.ts';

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

describe('what the assistant cannot do', () => {
  it('says offline before any other notice, and each notice in its words', () => {
    expect(noticeKey('busy', false)).toBe('assistant.offline');
    expect(noticeKey(null, false)).toBe('assistant.offline');
    expect(noticeKey('busy', true)).toBe('assistant.busy');
    expect(noticeKey('busy429', true)).toBe('assistant.busy');
    expect(noticeKey('refused', true)).toBe('assistant.refused');
    expect(noticeKey('failed', true)).toBe('assistant.failed');
    expect(noticeKey(null, true)).toBeNull();
  });
});

describe('the conversation', () => {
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

describe('the layout', () => {
  it('is a sheet on a phone and upright, and the panel beside the area on its side', () => {
    expect(formOf('phone')).toBe('sheet');
    expect(formOf('tabletPortrait')).toBe('sheet');
    expect(formOf('tabletLandscape')).toBe('panel');
  });
});

describe('Try again on a cut-off turn (sc-160678)', () => {
  const cut = (question: string): AssistantTurn => ({ ...turn(question), end: 'cutOff' });

  it('shows only on the latest turn, when it is cut off', () => {
    const turns = [cut('One?'), cut('Two?')];
    expect(againAt(turns, 1, null, false)).toBe(true);
    expect(againAt(turns, 0, null, false)).toBe(false);
    expect(againAt([turn('One?')], 0, null, false)).toBe(false);
  });

  it('is not shown while another turn is in progress, nor once the conversation is full', () => {
    expect(againAt([cut('One?')], 0, 'Two?', false)).toBe(false);
    expect(againAt([cut('One?')], 0, null, true)).toBe(false);
  });
});
