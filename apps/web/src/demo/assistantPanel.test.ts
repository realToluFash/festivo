import { describe, expect, it } from 'vitest';

import {
  ANSWERED,
  AW,
  GUESTS,
  ISSUED,
  MAX_MESSAGES,
  canAsk,
  durationWords,
  endedAt,
  guestWords,
  isFull,
  lookedAt,
  messagesIn,
  panelStateOf,
  partOf,
  retryLeft,
  spokenAtEnd,
  spokenOf,
  startOf,
  untilWords,
  wordsIn,
  workingLine,
} from './assistantPanel.ts';

describe('the assistant panel’s rules (sc-3982)', () => {
  it('sends nothing for an empty question or one of only spaces and line breaks', () => {
    expect(canAsk('')).toBe(false);
    expect(canAsk('   \n\t \n')).toBe(false);
    expect(canAsk(' Who is coming? ')).toBe(true);
  });

  it('shows Working from the third second, in the locale’s own short unit', () => {
    expect(workingLine(2, 'en-GB')).toBeNull();
    expect(workingLine(3, 'en-GB')).toBe(`Working… ${durationWords(3, 'en-GB')}`);
    expect(durationWords(4.8, 'fr')).toBe(
      new Intl.NumberFormat('fr', { style: 'unit', unit: 'second', unitDisplay: 'short' }).format(
        4,
      ),
    );
    expect(durationWords(4, 'en-GB')).not.toMatch(/^4s$/);
  });

  it('shows the server’s Looked at list as it came, and says so when it is empty', () => {
    expect(lookedAt(['28 unseated guests', '3 tables with space'])).toEqual([
      '28 unseated guests',
      '3 tables with space',
    ]);
    expect(lookedAt([])).toEqual(['nothing from this event']);
  });

  it('reads a guest ref as the name, or as a guest you can’t see', () => {
    expect(guestWords('g7', ISSUED)).toBe('Lucas Moreau');
    expect(guestWords('g12', ISSUED)).toBe(AW.unseen);
    expect(spokenOf(GUESTS, ISSUED)).toContain('Lucas Moreau, tree nuts');
    expect(spokenOf(GUESTS, ISSUED)).toContain('a guest you can’t see, peanuts');
    expect(spokenOf(GUESTS, ISSUED)).toMatch(
      /Looked at: 2 guests with allergies · the kitchen sheet$/,
    );
  });

  it('writes the day drafts are back as day and month, the year only in another year', () => {
    const today = new Date(Date.UTC(2026, 10, 3));

    expect(untilWords(new Date(Date.UTC(2026, 11, 1)), today, 'en-GB')).toBe('1 December');
    expect(untilWords(new Date(Date.UTC(2027, 0, 1)), today, 'en-GB')).toBe('1 January 2027');
    expect(untilWords(new Date(Date.UTC(2026, 10, 1)), today, 'es')).toBe('1 de noviembre');
    expect(untilWords(new Date(Date.UTC(2026, 10, 1)), today, 'fr')).toBe('1 novembre');
    expect(untilWords(new Date(Date.UTC(2026, 10, 1)), today, 'pt')).toBe('1 de novembro');
  });

  it('is full at the API’s 200 messages, tool turns counted', () => {
    expect(MAX_MESSAGES).toBe(200);
    expect(
      isFull(
        messagesIn(
          Array.from({ length: 99 }, () => GUESTS),
          1,
        ),
      ),
    ).toBe(false);
    expect(
      isFull(
        messagesIn(
          Array.from({ length: 99 }, () => GUESTS),
          2,
        ),
      ),
    ).toBe(true);
  });

  it('holds Try again until Retry-After has passed', () => {
    expect(retryLeft(20, 0)).toBe(20);
    expect(retryLeft(20, 19.5)).toBe(1);
    expect(retryLeft(20, 21)).toBe(0);
  });

  it('writes an answer word by word, a guest or a link arriving whole, and Looked at only at the end (sc-3988)', () => {
    expect(wordsIn(ANSWERED)).toBe(43);
    expect(partOf(ANSWERED, 0).blocks).toEqual([]);
    expect(partOf(ANSWERED, 2).blocks).toEqual([
      { kind: 'para', parts: [{ kind: 'text', text: '28 guests' }] },
    ]);
    expect(partOf(ANSWERED, 22).blocks[1]).toEqual({
      kind: 'list',
      items: [
        [{ kind: 'text', text: 'Table 4, 3 chairs free' }],
        [{ kind: 'text', text: 'Table 7,' }],
      ],
    });
    expect(partOf(ANSWERED, 42).blocks[2]).toMatchObject({
      parts: [{ kind: 'text' }, { kind: 'area', text: 'Seating' }],
    });
    expect(partOf(ANSWERED, 43).blocks).toEqual(ANSWERED.blocks);
    expect(partOf(ANSWERED, 43).lookedAt).toEqual([]);
    expect(partOf(GUESTS, 10).blocks[1]).toEqual({
      kind: 'list',
      items: [[{ kind: 'guest', ref: 'g7' }]],
    });
  });

  it('marks a stopped or cut-off turn and announces how it ended, not its fragments (sc-3988)', () => {
    const stopped = endedAt(ANSWERED, 25, 'stopped');

    expect(stopped.end).toBe('stopped');
    expect(stopped.lookedAt).toEqual([]);
    expect(spokenAtEnd(stopped, ISSUED)).toBe(AW.stopped);
    expect(spokenAtEnd(endedAt(ANSWERED, 0, 'cutOff'), ISSUED)).toBe(AW.cutOff);
    expect(spokenAtEnd(GUESTS, ISSUED)).toBe(spokenOf(GUESTS, ISSUED));
    expect(endedAt(ANSWERED, 0, 'stopped').blocks).toEqual([]);
  });

  it('opens each state as drawn, and an unknown one closed', () => {
    expect(panelStateOf('nonsense')).toBe('closed');
    expect(startOf('busy').typed).not.toBe('');
    expect(startOf('offline').offline).toBe(true);
    expect(startOf('full').messages).toBe(MAX_MESSAGES);
    expect(startOf('off').off).toBe(true);
    expect(startOf('unavailable')).toMatchObject({ open: false, unavailable: true });
    expect(startOf('writing')).toMatchObject({ pending: expect.any(String), writing: 18 });
    expect(startOf('stopped').turns[0]?.end).toBe('stopped');
    expect(startOf('stoppedEarly').turns[0]?.blocks).toEqual([]);
    expect(startOf('cutOff').turns[0]?.end).toBe('cutOff');
  });
});
