import { describe, expect, it } from 'vitest';

import {
  alertAnswered,
  bellOffers,
  cardStep,
  NOT_ASKED_KEYS,
  NOT_ASKED_WORDS,
  proposedWords,
  pushHereAt,
  switchesBlocked,
} from './NotAskedModel.ts';

describe('push on a device not yet asked (sc-113227)', () => {
  it('gives each device state its own step', () => {
    expect(cardStep('notAsked')).toBe('turnOnPush');
    expect(cardStep('allowed')).toBeNull();
    expect(cardStep('blocked')).toBe('openSettings');
  });

  it('takes the line and step away after Allow', () => {
    const after = alertAnswered('allow');

    expect(after.device).toBe('allowed');
    expect(cardStep(after.device)).toBeNull();
  });

  it('leaves the blocked card after Don’t Allow', () => {
    const after = alertAnswered('deny');

    expect(after.device).toBe('blocked');
    expect(cardStep(after.device)).toBe('openSettings');
  });

  it('answers the bell’s card whatever the alert says', () => {
    expect(bellOffers(pushHereAt('notAsked'))).toBe(true);
    expect(bellOffers(alertAnswered('allow'))).toBe(false);
    expect(bellOffers(alertAnswered('deny'))).toBe(false);
  });

  it('marks the push switches only on a blocked device', () => {
    expect(switchesBlocked('notAsked')).toBe(false);
    expect(switchesBlocked('allowed')).toBe(false);
    expect(switchesBlocked('blocked')).toBe(true);
  });

  it('lays the proposed words only over a key the language has not settled', () => {
    const settled: Record<string, string> = { [NOT_ASKED_KEYS.step]: 'Push on' };

    expect(proposedWords('en', (key) => settled[key])).toEqual([
      [NOT_ASKED_KEYS.line, NOT_ASKED_WORDS.en.line],
    ]);
    expect(proposedWords('fr', () => 'settled')).toEqual([]);
  });

  it('words the line and step in all four languages, none empty and none with an em dash', () => {
    for (const { line, step } of Object.values(NOT_ASKED_WORDS)) {
      expect(line.length).toBeGreaterThan(0);
      expect(step.length).toBeGreaterThan(0);
      expect(`${line}${step}`).not.toContain('—');
    }
  });
});
