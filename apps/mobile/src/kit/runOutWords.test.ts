import type { HeldChoice, NextHeld } from '@soirely/domain';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import { heldRunOutResult, runOutChoices, runOutNow, runOutRest } from './runOutWords.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const list = (names: readonly (string | null)[]) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(names.map((one) => one ?? ''));

function femi(
  keys: readonly string[],
  choice: HeldChoice | null,
  anyReady = true,
  preparing: readonly string[] = [],
): NextHeld {
  const names: Record<string, string> = { beef: 'Beef', rice: 'Jollof rice', plantain: 'Plantain' };

  return {
    order: {
      items: keys.map((key) => ({
        key,
        name: names[key] ?? null,
        state: preparing.includes(key) ? 'preparing' : 'ready',
      })),
      holding: ['beef', ...preparing],
      waitingForChoice: ['beef'],
      choice,
    },
    runOut: ['Beef'],
    anyReady,
  } as unknown as NextHeld;
}

describe('a guest waiting for a choice on Next', () => {
  it('has the rest of the plate to choose about, leaving the run-out item out', () => {
    expect(runOutRest(femi(['beef', 'rice', 'plantain'], null))).toEqual([
      'Jollof rice',
      'Plantain',
    ]);
  });

  it('says nothing until the waiter chooses', () => {
    expect(heldRunOutResult(t, femi(['beef', 'rice'], null), list)).toBeNull();
  });

  it('sends the rest now and leaves the run-out item to follow', () => {
    expect(heldRunOutResult(t, femi(['beef', 'rice', 'plantain'], 'whatsReadyNow'), list)).toBe(
      'First on your next tray here: Jollof rice and Plantain. What replaces Beef follows once the floor lead chooses.',
    );
  });

  it('names only the Ready rest of the plate for What’s ready, now, leaving a Preparing item to follow', () => {
    const held = femi(['beef', 'rice', 'plantain'], 'whatsReadyNow', true, ['rice']);

    expect(runOutNow(held)).toEqual(['Plantain']);
    expect(heldRunOutResult(t, held, list)).toBe(
      'First on your next tray here: Plantain. What replaces Beef follows once the floor lead chooses.',
    );
  });

  it('keeps the whole plate for Wait for all', () => {
    expect(heldRunOutResult(t, femi(['beef', 'rice'], 'waitForAll'), list)).toBe(
      'The whole plate goes first on a tray here once the floor lead chooses and it’s ready.',
    );
  });

  it('offers no choice when the run-out item is all that is on the plate', () => {
    const held = femi(['beef'], null);

    expect(runOutRest(held)).toEqual([]);
    expect(heldRunOutResult(t, held, list)).toBe(
      'Beef is all that’s on the plate. It goes first on a tray here once the floor lead chooses and it’s ready.',
    );
  });

  it('offers both choices while something else on the plate is Ready', () => {
    expect(runOutChoices(femi(['beef', 'rice'], null))).toEqual(['whatsReadyNow', 'waitForAll']);
  });

  it('offers only Wait for all while the rest of the plate is all Preparing', () => {
    const held = femi(['beef', 'rice'], 'whatsReadyNow', false);

    expect(runOutChoices(held)).toEqual(['waitForAll']);
    expect(heldRunOutResult(t, held, list)).toBeNull();
  });

  it('offers no choice when the run-out item is all that is on the plate', () => {
    expect(runOutChoices(femi(['beef'], null))).toEqual([]);
  });
});
