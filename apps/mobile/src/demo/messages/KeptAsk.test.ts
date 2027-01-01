import { describe, expect, it } from 'vitest';

import { ASK_MS } from './CheckWaits.ts';
import { answerAsk, answerIn, openAsk } from './KeptAsk.ts';

const OPENED = Date.UTC(2026, 11, 19, 10, 0, 0);

describe('an ask kept across the keys coming up or going down (sc-190829)', () => {
  it('waits out only what is left of a press a remount cut off', () => {
    const pressed = { ...openAsk('ready', OPENED), ask: 'asking' as const, pressedAt: OPENED };

    expect(answerIn(pressed, OPENED + 300)).toBe(ASK_MS - 300);
    expect(answerIn(pressed, OPENED + ASK_MS + 50)).toBe(0);
    expect(answerAsk(pressed, OPENED + ASK_MS).ask).toBe('sent');
  });

  it('waits for nothing once the ask has an answer', () => {
    expect(answerIn(openAsk('ready', OPENED), OPENED)).toBeNull();
    expect(answerIn({ ...openAsk('sent', OPENED), pressedAt: OPENED }, OPENED)).toBeNull();
  });

  it('keeps the limit from when it first opened, so a remount does not restart the Retry-After', () => {
    const limited = openAsk('limited', OPENED);
    const later = OPENED + 5 * 60_000;
    const pressedLater = { ...limited, ask: 'asking' as const, pressedAt: later };
    const answered = answerAsk(pressedLater, later + ASK_MS);

    expect(limited.ask).toBe('failed');
    expect(answered.ask).toBe('failed');
    expect(answered.liftsAt).toBe(limited.liftsAt);
    expect(answerAsk(pressedLater, (limited.limit ?? 0) + 1).ask).toBe('sent');
  });
});
