import { describe, expect, it } from 'vitest';

import {
  type AssistantRefusalInput,
  type AssistantTurn,
  MAX_MESSAGES,
  againAt,
  askable,
  canAsk,
  draftingBackWords,
  isFull,
  messagesOf,
  noticeAfterTyping,
  noticeOffersTryAgain,
  offersTryAgain,
  overviewResources,
  readConversation,
  refusalOf,
  retryAfterMs,
  retryable,
  showsWorking,
  turnOf,
  workingWords,
} from './assistantTalk.ts';

function refused(
  status: number,
  code?: string,
  headers: Record<string, string> = {},
): AssistantRefusalInput {
  return { status, is: (asked) => asked === code, response: { headers: new Headers(headers) } };
}

const turn = (question: string): AssistantTurn => ({
  question,
  answer: 'An answer.',
  lookedAt: [],
  names: {},
});

describe('asking (sc-3982, sc-3983)', () => {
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
      references: { g7: { name: 'Dr Kofi Asante' } },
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
    expect(refusalOf(refused(503, 'assistant_busy'))).toEqual({
      kind: 'notice',
      notice: 'busy',
      holdMs: 0,
    });
    expect(offersTryAgain('busy')).toBe(true);
  });

  it('reads a 429 as Busy, holding Try again until the Retry-After it sent has passed', () => {
    expect(refusalOf(refused(429, undefined, { 'Retry-After': '6' }))).toEqual({
      kind: 'notice',
      notice: 'busy429',
      holdMs: 6000,
    });
    const at = Date.parse('2026-12-12T10:00:00Z');
    expect(
      refusalOf(refused(429, undefined, { 'Retry-After': 'Sat, 12 Dec 2026 10:00:09 GMT' }), at),
    ).toEqual({ kind: 'notice', notice: 'busy429', holdMs: 9000 });

    const held = { typed: 'Who?', online: true, pending: null };
    expect(retryable({ ...held, heldMs: 6000 })).toBe(false);
    expect(retryable({ ...held, heldMs: 0 })).toBe(true);
  });

  it('reads Retry-After as whole seconds or a date, and none or an unreadable one as no wait', () => {
    expect(retryAfterMs(refused(429, undefined, { 'Retry-After': '6' }))).toBe(6000);
    expect(
      retryAfterMs(
        refused(429, undefined, { 'Retry-After': new Date(10_000).toUTCString() }),
        4000,
      ),
    ).toBe(6000);
    expect(retryAfterMs(refused(429))).toBe(0);
    expect(retryAfterMs(refused(429, undefined, { 'Retry-After': 'soon' }))).toBe(0);
    expect(retryAfterMs(new TypeError('Failed to fetch'))).toBe(0);
  });

  it('reads assistant_refused as Refused, with no Try again', () => {
    expect(refusalOf(refused(422, 'assistant_refused'))).toEqual({
      kind: 'notice',
      notice: 'refused',
      holdMs: 0,
    });
    expect(offersTryAgain('refused')).toBe(false);
  });

  it('reads a 500, or any error it does not name, as Could not answer, with Try again at once', () => {
    expect(refusalOf(refused(500))).toEqual({ kind: 'notice', notice: 'failed', holdMs: 0 });
    expect(refusalOf(refused(422, 'validation_failed'))).toEqual({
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

  it('gives a notice raised by a cut-off turn’s Try again no Try again of its own, and lets Ask through it (sc-165763)', () => {
    for (const notice of ['busy', 'busy429', 'failed'] as const) {
      expect(noticeOffersTryAgain(notice, false)).toBe(true);
      expect(noticeOffersTryAgain(notice, true)).toBe(false);
    }
    const typed = { typed: 'And the tables?', online: true, pending: null, full: false };
    expect(askable({ ...typed, notice: 'busy' })).toBe(false);
    expect(askable({ ...typed, notice: 'busy', again: true })).toBe(true);
  });

  it('reads assistant_off and assistant_not_offered (sc-159250) as Off and assistant_unavailable as Unavailable', () => {
    expect(refusalOf(refused(403, 'assistant_off'))).toEqual({ kind: 'off' });
    expect(refusalOf(refused(403, 'assistant_not_offered'))).toEqual({ kind: 'off' });
    expect(refusalOf(refused(503, 'assistant_unavailable'))).toEqual({ kind: 'unavailable' });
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

describe('waiting', () => {
  it('says Working from 3 seconds on, in whole seconds in the locale’s own short unit', () => {
    expect(showsWorking(2)).toBe(false);
    expect(showsWorking(3)).toBe(true);
    expect(workingWords(4.7, 'en-GB')).toBe(workingWords(4, 'en-GB'));
    expect(workingWords(4, 'en-GB')).toBe('4 secs');
    expect(workingWords(4, 'en-GB')).not.toBe('4s');
    expect(workingWords(4.9, 'fr')).toMatch(/^4\s?s$/u);
  });
});

describe('Questions only', () => {
  it('dates drafting’s return by day and month, with the year only when it is not this one', () => {
    const today = new Date('2026-12-12T00:00:00Z');
    expect(draftingBackWords(new Date('2026-12-20T00:00:00Z'), today, 'en-GB')).toBe('20 December');
    expect(draftingBackWords(new Date('2027-01-03T00:00:00Z'), today, 'en-GB')).toBe(
      '3 January 2027',
    );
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

describe('what Overview reads (sc-3992, sc-147479)', () => {
  const at = 'soirely://events/e1';

  it('reads the six resources for an Owner', () => {
    const owner = ['events.read', 'guests.read', 'seating.read', 'messages.read', 'budget.read'];

    expect(overviewResources('e1', owner)).toEqual([
      at,
      `${at}/guests/counts`,
      `${at}/seating-numbers`,
      `${at}/timeline`,
      `${at}/messages/counts`,
      `${at}/budget/totals`,
    ]);
  });

  it('reads each resource only with its permission', () => {
    expect(
      overviewResources('e1', ['events.read', 'guests.read', 'seating.read', 'messages.read']),
    ).not.toContain(`${at}/budget/totals`);
    expect(overviewResources('e1', ['events.read', 'guests.read'])).toEqual([
      at,
      `${at}/guests/counts`,
      `${at}/timeline`,
    ]);
  });

  it('reads the event, counts, seating and timeline, and no message counts, at Can view or Can check guests in, held from outside (sc-169463)', () => {
    const canView = [
      'events.read',
      'guests.read',
      'seating.read',
      'run_of_show.read',
      'people.read',
    ];
    const canCheckIn = [...canView, 'guests.check_in'];
    const read = [at, `${at}/guests/counts`, `${at}/seating-numbers`, `${at}/timeline`];

    expect(overviewResources('e1', canView)).toEqual(read);
    expect(overviewResources('e1', canCheckIn)).toEqual(read);
  });

  it('reads the event and its timeline alone at a service level (sc-169463)', () => {
    expect(overviewResources('e1', ['events.read', 'service.work'])).toEqual([
      at,
      `${at}/timeline`,
    ]);
  });

  it('never reads the guest list', () => {
    const everything = ['events.read', 'guests.read', 'guests.manage', 'budget.read'];

    expect(overviewResources('e1', everything)).not.toContain(`${at}/guests`);
  });
});
