import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { askNews } from '../kit/askWords.ts';

interface EffectSlot {
  deps: readonly unknown[] | undefined;
}

const held = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  queued: [] as (() => void)[],
  dirty: false,
  said: [] as string[],
  platform: { OS: 'android' },
}));

vi.mock('react', async (actual) => {
  const slotOf = <T>(first: () => T): T => {
    const at = held.at++;
    if (!(at in held.slots)) held.slots[at] = first();

    return held.slots[at] as T;
  };

  return {
    ...(await actual<typeof import('react')>()),
    useState: <T>(initial: T) => {
      const slot = slotOf(() => ({ value: initial }));

      return [
        slot.value,
        (next: T) => {
          if (Object.is(slot.value, next)) return;
          slot.value = next;
          held.dirty = true;
        },
      ];
    },
    useRef: <T>(initial: T) => slotOf(() => ({ current: initial })),
    useCallback: <T>(callback: T) => slotOf(() => ({ callback })).callback,
    useContext: () => true,
    useEffect: (effect: () => void, deps?: readonly unknown[]) => {
      const slot = slotOf((): EffectSlot => ({ deps: undefined }));
      const was = slot.deps;
      if (was != null && deps != null && was.every((one, i) => Object.is(one, deps[i]))) return;
      slot.deps = deps;
      held.queued.push(effect);
    },
  };
});
vi.mock('react-native', () => ({
  Platform: held.platform,
  Keyboard: { isVisible: () => false, addListener: () => ({ remove: () => undefined }) },
  AccessibilityInfo: {
    addEventListener: () => ({ remove: () => undefined }),
    announceForAccessibility: (words: string) => held.said.push(words),
    announceForAccessibilityWithOptions: (words: string) => held.said.push(words),
  },
  StyleSheet: { create: (styles: unknown) => styles },
  Pressable: () => null,
  View: () => null,
  codegenNativeCommands: () => ({}),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, words: { name?: string; choice?: string } = {}) =>
      `${key} ${words.name ?? ''} ${words.choice ?? ''}`.trim(),
  }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'key' }));
vi.mock('../api.ts', () => ({ api: { answerRunOut: () => Promise.resolve() } }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./Text.tsx', () => ({ Text: () => null }));

const { useAnnounce: announceHook, useReadOut } = await import('./ReadOut.tsx');
const { useAnswer: answerHook } = await import('./AskAtTable.tsx');

/** Runs the hook as React would: again only after a state change, with each effect whose dependencies changed. */
function settle<T>(hook: () => T): T {
  for (let pass = 0; pass < 20; pass += 1) {
    held.at = 0;
    held.dirty = false;
    const shown = hook();
    held.queued.splice(0).forEach((run) => run());
    if (!held.dirty) return shown;
  }
  throw new Error('the hook never settled');
}

// Each test starts long after the last, so what TalkBack was saying then is said in full.
let clock = Date.now();

describe('the same words are read out again when they are news again (sc-59426)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clock += 3_600_000;
    vi.setSystemTime(clock);
    Object.assign(held, { slots: [], at: 0, queued: [], dirty: false, said: [] });
  });

  afterEach(() => {
    held.platform.OS = 'android';
    vi.useRealTimers();
  });

  it('says an ask that leaves Next and comes back in the same words', () => {
    const ask = { key: 'main|14|chicken', line: 'Table 14 · Chicken has run out · ask 1 guest' };
    const announce = settle(() => announceHook());
    let said: ReadonlySet<string> | null = null;
    const read = (asks: (typeof ask)[]) => {
      const news = askNews(said, asks);
      said = news.said;
      if (news.line != null) announce(news.line);
      if (held.dirty) settle(() => announceHook());
      vi.advanceTimersByTime(60_000);
    };

    read([]);
    read([ask]);
    expect(held.said).toEqual([ask.line]);
    read([ask]);
    read([]);
    expect(held.said).toEqual([ask.line]);
    read([ask]);
    expect(held.said).toEqual([ask.line, ask.line]);
  });

  it('says a guest’s answer again when they wait again and answer the same', async () => {
    const hook = () => answerHook('e1', { state: 'connected', asOf: new Date() }, () => undefined);
    const record = async () => {
      settle(hook).answer({
        courseId: 'main',
        item: 'chicken',
        itemName: 'Chicken',
        guestId: 'g1',
        who: 'Adaeze Obi',
        with: 'beef',
        said: 'Now Beef',
      });
      await vi.advanceTimersByTimeAsync(0);
      if (held.dirty) settle(hook);
      await vi.advanceTimersByTimeAsync(60_000);
    };
    const line = 'service.ask.said Adaeze Obi Now Beef';

    await record();
    expect(held.said).toEqual([line]);
    await record();
    expect(held.said).toEqual([line, line]);
  });

  it('is how Next says its asks', () => {
    const next = readFileSync(new URL('./NextScreen.tsx', import.meta.url), 'utf8');

    expect(next).toContain('const announce = useAnnounce();');
    expect(next).toContain('if (news.line != null) announce(news.line);');
  });
});

describe('a rejected field submit (sc-175197)', () => {
  it.each(['android', 'ios'])('speaks each result once on %s', (os) => {
    vi.useFakeTimers();
    held.platform.OS = os;
    clock += 3_600_000;
    vi.setSystemTime(clock);
    Object.assign(held, { slots: [], at: 0, queued: [], dirty: false, said: [] });

    try {
      const wrong = 'Wrong password';
      const blank = 'Enter your password';
      const attempt = {};
      const show = (words: string, answer = {}) => {
        settle(() => useReadOut(words, { answer }));
        vi.advanceTimersByTime(10_000);
      };

      show(wrong, attempt);
      show(wrong, attempt);
      show(wrong);
      show(wrong);
      show(blank);
      show(blank);

      expect(held.said).toEqual([wrong, wrong, wrong, blank, blank]);
    } finally {
      held.platform.OS = 'android';
      vi.useRealTimers();
    }
  });
});
