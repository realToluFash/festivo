import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Access = 'allowed' | 'refused' | 'unknown';

const held = vi.hoisted(() => ({
  stored: null as string | null,
  saved: [] as { auto: boolean; printer: { url: string } | null }[],
  asks: [] as { url: string; answer: (access: 'allowed' | 'refused' | 'unknown') => void }[],
  picked: null as { url: string; name: string } | null,
  printed: [] as string[][],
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
    print: (pages: string[]) => {
      held.printed.push(pages);

      return Promise.resolve(true);
    },
    printTo: () => Promise.resolve(true),
  },
}));
vi.mock('../ReadOut.tsx', () => ({ readOut: () => undefined }));

const { usePassPrinting } = await import('./usePassPrinting.ts');

const KITCHEN = { url: 'ipp://kitchen.local/ipp/print', name: 'Kitchen' };
const BAR = { url: 'ipp://bar.local/ipp/print', name: 'Bar' };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const last = () => held.saved.at(-1);

function usePrinting(view: Parameters<typeof usePassPrinting>[0]['view'] = null) {
  return usePassPrinting({
    eventId: 'event',
    event: 'Ada & Tunde',
    view,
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

const atPass = (...tables: string[]) =>
  ({
    pass: true,
    fired: true,
    latest: 'Mains',
    here: tables.map((table, n) => ({
      tray: {
        id: `tray-${table}`,
        table,
        waiter: 'Bisi',
        plates: 1,
        flagged: 0,
        needs: [],
        startedAt: `2026-12-11T19:0${n}:00Z`,
        hereSince: null,
        paused: false,
      },
      plates: [],
    })),
  }) as unknown as Parameters<typeof usePassPrinting>[0]['view'];

const labels = (pages: string[] | undefined) =>
  (pages ?? []).map((page) => {
    expect(page.match(/<section class="ticket">/g)).toHaveLength(1);

    return /<p class="label">([^<]*)<\/p>/.exec(page)?.[1];
  });

describe('Print by hand', () => {
  beforeEach(() => {
    held.stored = null;
    held.saved = [];
    held.printed = [];
  });

  it('hands the dialogue one document per tray, in the order As you face it lists them', async () => {
    usePrinting(atPass('Table 9', 'Table 2', 'Table 14', 'Table 5')).printChosen();
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(held.printed).toHaveLength(1);
    expect(labels(held.printed[0])).toEqual(['Table 9', 'Table 2', 'Table 14', 'Table 5']);
  });

  it("prints one tray's Print as a single document of that tray", async () => {
    usePrinting(atPass('Table 9', 'Table 2')).printTray('tray-Table 2');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(held.printed).toHaveLength(1);
    expect(labels(held.printed[0])).toEqual(['Table 2']);
  });
});
