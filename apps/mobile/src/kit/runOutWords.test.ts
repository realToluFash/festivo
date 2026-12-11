import type { HeldChoice, NextHeld } from '@soirely/domain';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import { heldRunOutResult, runOutRest } from './runOutWords.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const list = (names: readonly (string | null)[]) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(names.map((one) => one ?? ''));

function femi(keys: readonly string[], choice: HeldChoice | null): NextHeld {
  const names: Record<string, string> = { beef: 'Beef', rice: 'Jollof rice', plantain: 'Plantain' };

  return {
    order: {
      items: keys.map((key) => ({ key, name: names[key] ?? null, state: 'ready' })),
      waitingForChoice: ['beef'],
      choice,
    },
    runOut: ['Beef'],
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
      'Jollof rice and Plantain goes first on your next tray here. Beef follows once the floor lead chooses.',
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
});
