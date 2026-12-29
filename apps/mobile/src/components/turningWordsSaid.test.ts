import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { spokenMs, TALKBACK_SETTLE_MS } from '../kit/readOut.ts';

const native = vi.hoisted(() => ({ said: [] as string[] }));

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AccessibilityInfo: {
    announceForAccessibility: (words: string) => native.said.push(words),
    announceForAccessibilityWithOptions: (words: string) => native.said.push(words),
    addEventListener: () => ({ remove: () => {} }),
  },
  View: () => null,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'pending.oneMoment' ? 'One moment…' : key),
  }),
}));
vi.mock('./keyboardWatch.ts', () => ({ onceKeysDownThen: () => () => {} }));

// Just enough of React for these hooks, one button at a time: refs keep their slot, and an effect runs when its inputs change.
const hook = vi.hoisted(() => ({ slots: [] as unknown[], at: 0 }));
vi.mock('react', () => {
  const slot = <T>(first: () => T): T => (hook.slots[hook.at++] ??= first()) as T;
  return {
    createContext: (value: unknown) => ({ value }),
    useContext: (context: { value: unknown }) => context.value,
    useCallback: <T>(callback: T) => callback,
    useState: (first: unknown) => [first, () => {}],
    useRef: (value: unknown) => slot(() => ({ current: value })),
    useEffect: (effect: () => void, inputs: unknown[]) => {
      const last = slot(() => ({ inputs: null as unknown[] | null }));
      if (last.inputs?.every((input, at) => Object.is(input, inputs[at])) === true) return;
      last.inputs = inputs;
      effect();
    },
  };
});

const { useSendingWords: sendingWords, useTurningWords: turningWords } =
  await import('./ReadOut.tsx');

type Button = unknown[];

// A pill as Settings draws it: its sending words, or only the turning mark.
function pill(button: Button, busy: boolean, sending?: string, heard?: string) {
  hook.slots = button;
  hook.at = 0;
  sendingWords(busy ? sending : undefined);
  turningWords(busy, sending, heard);
}

async function commit(...buttons: (() => void)[]) {
  for (const button of buttons) button();
  await Promise.resolve();
  vi.advanceTimersByTime(TALKBACK_SETTLE_MS + spokenMs('Making it primary…') * 2);
}

let clock = Date.now();

describe('a button showing only the turning mark is heard as it turns, once (sc-170868)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clock += 3_600_000;
    vi.setSystemTime(clock);
    native.said.length = 0;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('says its words once as it goes busy with no sending words', async () => {
    const save: Button = [];
    await commit(() => pill(save, false));
    await commit(() => pill(save, true));
    await commit(() => pill(save, true));

    expect(native.said).toEqual(['One moment…']);
  });

  it('says the words it was given in place of One moment…', async () => {
    const proceed: Button = [];
    await commit(() => pill(proceed, false, undefined, 'Checking…'));
    await commit(() => pill(proceed, true, undefined, 'Checking…'));

    expect(native.said).toEqual(['Checking…']);
  });

  it('says nothing more while it stays busy as its sending words go', async () => {
    const create: Button = [];
    await commit(() => pill(create, false, 'Creating…'));
    await commit(() => pill(create, true, 'Creating…'));
    await commit(() => pill(create, true));

    expect(native.said).toEqual(['Creating…']);
  });

  it('says it again on the next press', async () => {
    const save: Button = [];
    await commit(() => pill(save, true));
    await commit(() => pill(save, false));
    await commit(() => pill(save, true));

    expect(native.said).toEqual(['One moment…', 'One moment…']);
  });

  it('says only the sending words of a button turning beside it in the same commit', async () => {
    const add: Button = [];
    const header: Button = [];
    await commit(
      () => pill(add, false, 'Adding…'),
      () => pill(header, false),
    );
    await commit(
      () => pill(add, true, 'Adding…'),
      () => pill(header, true),
    );

    expect(native.said).toEqual(['Adding…']);
  });

  it('says its words once however many buttons turn together', async () => {
    const one: Button = [];
    const two: Button = [];
    await commit(
      () => pill(one, true),
      () => pill(two, true),
    );

    expect(native.said).toEqual(['One moment…']);
  });
});
