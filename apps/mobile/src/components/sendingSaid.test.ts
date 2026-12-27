import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { spokenMs, TALKBACK_BUSY_AHEAD_MS, TALKBACK_SETTLE_MS } from '../kit/readOut.ts';

const native = vi.hoisted(() => ({ os: 'android', reader: true, said: [] as string[] }));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return native.os;
    },
  },
  AccessibilityInfo: {
    announceForAccessibility: (words: string) => native.said.push(words),
    announceForAccessibilityWithOptions: (words: string) => native.said.push(words),
    isScreenReaderEnabled: () => Promise.resolve(native.reader),
    addEventListener: () => ({ remove: () => {} }),
  },
  View: () => null,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./keyboardWatch.ts', () => ({ onceKeysDownThen: () => () => {} }));
vi.mock('./voiceOverSaying.ts', () => ({
  handedToVoiceOver: () => {},
  onceVoiceOverSaid: () => {},
}));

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

const { readOut, useSendingWords: sendingWords } = await import('./ReadOut.tsx');

const words = 'Sending…';
const saidAfterPressMs = TALKBACK_SETTLE_MS + TALKBACK_BUSY_AHEAD_MS + spokenMs(words);

function press(sending: string): () => Promise<void> {
  hook.slots = [];
  hook.at = 0;

  return sendingWords(sending);
}

async function goneAfter(wait: () => Promise<void>, from: number): Promise<number> {
  let goneAt = Number.NaN;
  void wait().then(() => (goneAt = Date.now()));
  await vi.advanceTimersByTimeAsync(120_000);

  return goneAt - from;
}

/** How long after the press the screen goes, for an answer `answerMs` after it. */
async function screenGoesAfter(answerMs: number): Promise<number> {
  const sendingSaid = press(words);
  const pressed = Date.now();
  await vi.advanceTimersByTimeAsync(answerMs);

  return goneAfter(sendingSaid, pressed);
}

let clock = Date.now();

describe("a button's sending words are said before its answer replaces the screen (sc-166076)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clock += 3_600_000;
    vi.setSystemTime(clock);
    native.os = 'android';
    native.reader = true;
    native.said.length = 0;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('holds a fast answer until the words are said, behind what TalkBack says of the button', async () => {
    expect(await screenGoesAfter(300)).toBe(saidAfterPressMs);
    expect(native.said).toEqual([words]);
  });

  it('does not hold an answer that comes after the words are said', async () => {
    expect(await screenGoesAfter(saidAfterPressMs + 400)).toBe(saidAfterPressMs + 400);
  });

  it('lets the screen go at once with no screen reader', async () => {
    native.reader = false;

    expect(await screenGoesAfter(300)).toBe(300);
  });

  it('lets the screen go at once on iOS', async () => {
    native.os = 'ios';

    expect(await screenGoesAfter(300)).toBe(300);
  });

  it.each([300, 800, 2000, 2400, 2700])(
    'says New event’s created line when the event comes %i ms after the press, before the event opens',
    async (answerMs) => {
      const sendingSaid = press('Creating…');
      await vi.advanceTimersByTimeAsync(answerMs);
      // As NewEvent: once the wait is over the created line shows, and the event opens OPENING_MS later, taking back what is unsaid.
      void sendingSaid().then(() => {
        const takeBack = readOut('Created. Opening the event.');
        setTimeout(takeBack, 1600);
      });
      await vi.advanceTimersByTimeAsync(60_000);

      expect(native.said).toEqual(['Creating…', 'Created. Opening the event.']);
    },
  );

  it('gives up at its cap while TalkBack stays busy', async () => {
    const sendingSaid = press(words);
    // Words that keep TalkBack talking far past the cap.
    press('x'.repeat(1000));
    await vi.advanceTimersByTimeAsync(TALKBACK_SETTLE_MS);

    expect(await goneAfter(sendingSaid, Date.now())).toBe(saidAfterPressMs + 5000);
  });
});
