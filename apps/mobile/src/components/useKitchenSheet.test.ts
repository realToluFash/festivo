// @vitest-environment jsdom
import { ApiError, type FinalNumbers } from '@soirely/api-client';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { KitchenSheet } from './useKitchenSheet.ts';

const held = vi.hoisted(() => ({
  stored: new Map<string, string>(),
  keys: 0,
  screenReader: false,
  said: [] as (() => void)[],
  hand: vi.fn(async () => undefined),
  api: {
    kitchenSheet: vi.fn(),
    giveFinalNumbers: vi.fn(),
    kitchenCopyAttempt: vi.fn(),
  },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => held.stored.get(key) ?? null,
    setItem: async (key: string, value: string) => void held.stored.set(key, value),
    removeItem: async (key: string) => void held.stored.delete(key),
  },
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => `key-${++held.keys}` }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AccessibilityInfo: { isScreenReaderEnabled: async () => held.screenReader },
}));
vi.mock('react-i18next', () => {
  const t = (key: string) => key;

  return { useTranslation: () => ({ t }) };
});
vi.mock('../api.ts', () => ({ api: held.api }));
vi.mock('../kit/sharedFile.ts', () => ({
  writeToShare: async () => ({ hand: held.hand, discard: () => undefined }),
}));
vi.mock('./ReadOut.tsx', () => ({ onceSendingSaid: async () => undefined }));
vi.mock('./Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('./Sheet.tsx', () => ({ sheetsGone: async () => undefined }));
vi.mock('./voiceOverSaying.ts', () => ({
  onceVoiceOverSaid: (done: () => void) => void held.said.push(done),
}));

const { useKitchenSheet } = await import('./useKitchenSheet.ts');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEPT = 'kitchenPress.u1.e1';
const final = (...ids: string[]) =>
  ({
    due: null,
    copies: ids.map((id) => ({ id, recordedAt: '2026-12-24T16:05:00Z', by: 'Ada Obi' })),
  }) as unknown as FinalNumbers;
const refused = (status: number, code: string) =>
  new ApiError({ type: `https://soirely.com/errors/${code}`, title: code, status });
const PDF = { name: 'sheet.pdf', bytes: new Uint8Array() };

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 5)));
const sentKeys = () => held.api.giveFinalNumbers.mock.calls.map((call) => call[1] as string);
const checkedKeys = () => held.api.kitchenCopyAttempt.mock.calls.map((call) => call[1] as string);

let end = () => {};

async function openSheet() {
  const root = createRoot(document.createElement('div'));
  let sheet: KitchenSheet | null = null;
  const Page = ({ refresh }: { refresh: number }) => {
    sheet = useKitchenSheet({
      eventId: 'e1',
      accountId: 'u1',
      open: true,
      manages: true,
      refresh,
    });

    return null;
  };
  const show = async (refresh: number) => {
    act(() => root.render(createElement(Page, { refresh })));
    await settle();
  };
  const now = (): KitchenSheet => sheet ?? expect.fail('not drawn');
  end = () => act(() => root.unmount());
  await show(0);

  return {
    now,
    show,
    ask: () => act(() => now().onAsk()),
    press: async () => {
      act(() => now().onPress(async () => undefined));
      await settle();
    },
    checkAgain: async () => {
      act(() => now().onCheck());
      await settle();
    },
  };
}

describe('a press of Give final numbers… and what becomes of it (sc-209019)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    held.stored.clear();
    held.said.length = 0;
    held.keys = 0;
    held.screenReader = false;
    held.hand.mockResolvedValue(undefined);
    held.api.kitchenSheet.mockResolvedValue({ finalNumbers: final() });
    held.api.giveFinalNumbers.mockResolvedValue(PDF);
  });

  afterEach(() => {
    end();
    end = () => {};
  });

  it('asks about a lost press by the key it was sent with until a check finds its copy', async () => {
    held.api.giveFinalNumbers.mockRejectedValue(refused(502, 'bad_gateway'));
    held.api.kitchenCopyAttempt.mockRejectedValueOnce(new Error('offline'));
    const page = await openSheet();
    page.ask();
    await page.press();

    expect(page.now().s.attempt).toBe('unknown');
    expect(JSON.parse(held.stored.get(KEPT) ?? 'null')).toEqual({ key: 'key-1', after: null });

    await page.show(1);
    expect(held.api.kitchenSheet).toHaveBeenCalledTimes(2);
    expect(page.now().s.attempt).toBe('unknown');
    expect(sentKeys()).toEqual(['key-1']);
    expect(checkedKeys()).toEqual(['key-1']);

    held.api.kitchenCopyAttempt.mockResolvedValueOnce({
      state: 'saved',
      copyId: 'c1',
      finalNumbers: final('c1'),
    });
    await page.checkAgain();

    expect(checkedKeys()).toEqual(['key-1', 'key-1']);
    expect(page.now().s).toMatchObject({ attempt: 'given', asking: false, final: final('c1') });
    expect(sentKeys()).toEqual(['key-1']);
    expect(held.hand).not.toHaveBeenCalled();
    expect(held.stored.has(KEPT)).toBe(false);
  });

  it('checks a press kept from before the app closed, and retries with another key', async () => {
    held.stored.set(KEPT, JSON.stringify({ key: 'key-kept', after: null }));
    let answer: (found: unknown) => void = () => expect.fail('never checked');
    held.api.kitchenCopyAttempt.mockReturnValueOnce(new Promise((done) => (answer = done)));
    const page = await openSheet();

    expect(page.now().s.attempt).toBe('checking');
    expect(checkedKeys()).toEqual(['key-kept']);
    page.ask();
    expect(page.now().s.asking).toBe(false);

    answer({ state: 'notSaved', finalNumbers: final() });
    await settle();
    expect(page.now().s.attempt).toBe('nothing');
    expect(held.stored.has(KEPT)).toBe(false);
    expect(sentKeys()).toEqual([]);

    page.ask();
    await page.press();
    expect(sentKeys()).toEqual(['key-1']);
    expect(page.now().s.attempt).toBe('given');
  });

  it("keeps the question open on the API's own 503, with nothing to check or keep", async () => {
    held.api.giveFinalNumbers.mockRejectedValue(refused(503, 'service_unavailable'));
    const page = await openSheet();
    page.ask();
    await page.press();

    expect(page.now().s).toMatchObject({ attempt: 'failed', asking: true });
    expect(checkedKeys()).toEqual([]);
    expect(held.stored.has(KEPT)).toBe(false);
  });

  it('sends two presses in one turn once', async () => {
    const page = await openSheet();
    page.ask();
    act(() => {
      page.now().onPress(async () => undefined);
      page.now().onPress(async () => undefined);
    });
    await settle();

    expect(sentKeys()).toEqual(['key-1']);
    expect(held.hand).toHaveBeenCalledTimes(1);
  });

  it('takes the next press while VoiceOver is still saying the last was given, and holds that one to one request', async () => {
    held.screenReader = true;
    const page = await openSheet();
    page.ask();
    await page.press();
    expect(page.now().s.attempt).toBe('given');
    expect(held.said).toHaveLength(1);
    expect(held.hand).not.toHaveBeenCalled();

    held.api.giveFinalNumbers.mockReturnValue(new Promise(() => {}));
    page.ask();
    await page.press();
    expect(sentKeys()).toEqual(['key-1', 'key-2']);
    expect(page.now().s.attempt).toBe('making');

    held.said[0]?.();
    await page.press();
    expect(sentKeys()).toEqual(['key-1', 'key-2']);
  });
});
