import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Access = 'allowed' | 'refused' | 'unknown';

const held = vi.hoisted(() => ({
  stored: null as string | null,
  saved: [] as { auto: boolean; printer: { url: string } | null }[],
  asks: [] as { url: string; answer: (access: 'allowed' | 'refused' | 'unknown') => void }[],
  picked: null as { url: string; name: string } | null,
}));

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => void) => {
    effect();
  },
  useMemo: <T>(make: () => T) => make(),
  useRef: <T>(initial: T) => ({ current: initial }),
  useState: <T>(initial: T) => [initial, () => undefined],
}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: (key: string) => Promise.resolve(key === 'soirely.passPrinting' ? held.stored : null),
    setItem: (key: string, value: string) => {
      if (key === 'soirely.passPrinting') held.saved.push(JSON.parse(value) as never);

      return Promise.resolve();
    },
  },
}));
vi.mock('../../../modules/ticket-print/index.ts', () => ({
  ticketPrint: {
    askNetwork: (url: string) =>
      new Promise<Access>((answer) => {
        held.asks.push({ url, answer });
      }),
    pickPrinter: () => Promise.resolve(held.picked),
    print: () => Promise.resolve(true),
    printTo: () => Promise.resolve(true),
  },
}));
vi.mock('../ReadOut.tsx', () => ({ readOut: () => undefined }));

const { usePassPrinting } = await import('./usePassPrinting.ts');

const KITCHEN = { url: 'ipp://kitchen.local/ipp/print', name: 'Kitchen' };
const BAR = { url: 'ipp://bar.local/ipp/print', name: 'Bar' };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const last = () => held.saved.at(-1);

function usePrinting() {
  return usePassPrinting({
    eventId: 'event',
    event: 'Ada & Tunde',
    view: null,
    freshness: null,
    t: ((key: string) => key) as unknown as TFunction,
    time: () => '19:00',
  });
}

describe('Print new trays while iOS is asked for local network access', () => {
  beforeEach(() => {
    held.stored = JSON.stringify({ roll: '80', auto: false, autoSince: null, printer: KITCHEN });
    held.saved = [];
    held.asks = [];
    held.picked = BAR;
  });

  it('ignores the switch until the question is answered', async () => {
    const hook = usePrinting();
    await settle();

    hook.pressSwitch();
    hook.pressSwitch();

    expect(held.asks).toHaveLength(1);
    held.asks[0]?.answer('unknown');
    await settle();
    expect(last()?.auto).toBe(true);

    hook.pressSwitch();
    expect(last()?.auto).toBe(false);
    expect(held.asks).toHaveLength(1);
  });

  it('drops an answer that comes after the printer was changed', async () => {
    const hook = usePrinting();
    await settle();

    hook.pressSwitch();
    hook.changePrinter();
    await settle();
    expect(last()).toMatchObject({ auto: false, printer: BAR });

    held.asks[0]?.answer('allowed');
    await settle();
    expect(last()).toMatchObject({ auto: false, printer: BAR });
  });
});
