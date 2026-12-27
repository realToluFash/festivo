import {
  ApiError,
  type KeptServiceTap,
  keptServiceTap,
  memoryServiceTapStore,
  sendServiceTaps,
} from '@soirely/api-client';
import {
  type ConnectionChange,
  type Freshness,
  NO_ANSWER_MS,
  SERVICE_SILENCE_MS,
} from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../../followTopic.ts';

const held = vi.hoisted(() => ({
  appState: null as ((next: string) => void) | null,
  network: null as ((change: ConnectionChange) => void) | null,
  follower: null as TopicFollower | null,
  cleanups: [] as (() => void)[],
  store: null as unknown,
  stations: (() => new Promise(() => undefined)) as (signal?: AbortSignal) => Promise<unknown>,
  courseReads: [] as (AbortSignal | undefined)[],
  subscribed: [] as (AbortSignal | undefined)[],
  sent: [] as string[],
  answers: true,
  freshness: null as Freshness | null,
  states: [] as unknown[],
  marked: null as string | null,
  reconnects: 0,
}));

const FRESHNESS_STATES: readonly unknown[] = ['connected', 'noConnection', 'notStarted'];

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (cleanup != null) held.cleanups.push(cleanup);
  },
  useMemo: <T>(make: () => T) => make(),
  useRef: <T>(initial: T) => ({ current: initial }),
  useState: <T>(initial: T | (() => T)) => {
    let first = typeof initial === 'function' ? (initial as () => T)() : initial;
    if (first instanceof Map && held.marked != null)
      first = new Map([['m', { tapKey: held.marked }]]) as T;
    const slot = held.states.push(first) - 1;

    return [
      first,
      (next: T | ((was: T) => T)) => {
        const now =
          typeof next === 'function' ? (next as (was: T) => T)(held.states[slot] as T) : next;
        held.states[slot] = now;
        if (
          now != null &&
          typeof now === 'object' &&
          FRESHNESS_STATES.includes(Reflect.get(now, 'state'))
        )
          held.freshness = now as unknown as Freshness;
      },
    ];
  },
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_type: 'change', listener: (next: string) => void) => {
      held.appState = listener;

      return { remove: () => (held.appState = null) };
    },
  },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  View: 'View',
  StyleSheet: { create: <T>(styles: T) => styles },
}));
vi.mock('@soirely/domain', async (actual) => ({
  ...(await actual<typeof import('@soirely/domain')>()),
  connection: {
    subscribe: (listener: (change: ConnectionChange) => void) => {
      held.network = listener;

      return () => (held.network = null);
    },
  },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
vi.mock('../../api.ts', () => ({
  api: {
    kitchenStations: (_id: string, init?: { signal?: AbortSignal }) => held.stations(init?.signal),
    serviceRead: (_id: string, _course: string, init?: { signal?: AbortSignal }) => {
      held.courseReads.push(init?.signal);

      return new Promise(() => undefined);
    },
    serviceSubscription: (_id: string, init?: { signal?: AbortSignal }) => {
      held.subscribed.push(init?.signal);

      return Promise.resolve({});
    },
    sendServiceTap: (tap: KeptServiceTap) => {
      held.sent.push(tap.key);

      return held.answers ? Promise.resolve({}) : Promise.reject(new TypeError('Network failed'));
    },
  },
}));
vi.mock('../../followTopic.ts', () => ({
  followTopic: (_topic: string, follower: TopicFollower) => {
    held.follower = follower;

    return {
      stop: () => (held.follower = null),
      reconnect: () => (held.reconnects += 1),
    };
  },
}));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../../kit/serverNow.ts', () => ({
  useServerNow: () => new Date('2027-03-06T19:00:00Z'),
  useServerNowAt: () => new Date('2027-03-06T19:00:00Z'),
}));
vi.mock('../../kit/serviceTaps.ts', async (actual) => ({
  ...(await actual<typeof import('../../kit/serviceTaps.ts')>()),
  storedServiceTaps: () => held.store,
}));
vi.mock('../../signedIn.ts', () => ({ useSignedIn: () => ({ account: null }) }));
vi.mock('../NightCards.tsx', () => ({ Glyph: 'Glyph' }));
vi.mock('../ReadOut.tsx', () => ({ readOut: () => undefined }));
vi.mock('../Sheet.tsx', () => ({ Sheet: 'Sheet', SheetActions: 'SheetActions' }));
vi.mock('../Buttons.tsx', () => new Proxy({}, { get: (_parts, name) => name }));
vi.mock('../Text.tsx', () => ({ Text: 'Text' }));
vi.mock('../useShownTitle.ts', () => ({ useShownTitle: () => undefined }));
vi.mock('./StationParts.tsx', () => new Proxy({}, { get: (_parts, name) => name }));
vi.mock('./PrintParts.tsx', () => new Proxy({}, { get: (_parts, name) => name }));
vi.mock('./usePassPrinting.ts', () => ({ usePassPrinting: () => ({}) }));

const { KitchenStationView, trayReading } = await import('./KitchenStationView.tsx');

function tap(key: string): KeptServiceTap {
  return keptServiceTap(
    'e1',
    { kind: 'check', trayId: `t-${key}` },
    { plates: { p1: 'dishing' } },
    key,
    new Date('2027-03-06T19:00:00Z'),
  );
}

async function settled(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
}

function leave(): void {
  for (const cleanup of held.cleanups) cleanup();
  held.cleanups = [];
}

async function open(): Promise<void> {
  held.states = [];
  KitchenStationView({ eventId: 'e1', kind: 'phone', onBack: () => undefined });
  await settled();
  held.sent = [];
}

describe('trayReading', () => {
  it('reads Paused with its tray, right after its table (sc-34107)', () => {
    const reading = (paused: boolean) =>
      trayReading(
        ((key: string) => key) as never,
        {
          id: 'x',
          table: 'Table 12',
          waiter: 'Yinka Hassan',
          plates: 2,
          flagged: 0,
          needs: [],
          startedAt: '2027-03-06T19:01:00Z',
          hereSince: '2027-03-06T19:01:00Z',
          paused,
        },
        [],
        () => '19:01',
      );

    expect(reading(true)).toMatch(/^Table 12, station\.saidPaused, station\.hereLine\. /u);
    expect(reading(false)).toMatch(/^Table 12, station\.hereLine\. /u);
  });
});

describe('KitchenStationView', () => {
  beforeEach(async () => {
    held.answers = true;
    held.freshness = null;
    held.marked = null;
    held.stations = () => new Promise(() => undefined);
    held.store = memoryServiceTapStore([tap('a')]);
    await open();
  });

  afterEach(leave);

  it('sends the kept tap when the app comes back to the front', async () => {
    held.appState?.('background');
    held.appState?.('active');
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it("sends the kept tap when the device's network returns", async () => {
    held.network?.('deviceBack');
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it('sends the kept tap at a heartbeat on the service topic', async () => {
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it('sends the kept tap when the service line opens after a gap', async () => {
    held.follower?.onGap();
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it("sends the kept tap when the station's read answers", async () => {
    leave();
    held.stations = () => Promise.resolve({ fired: [], stations: [], yours: null });
    KitchenStationView({ eventId: 'e1', kind: 'phone', onBack: () => undefined });
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it('stops sending at those moments once the station is left', () => {
    leave();

    expect([held.appState, held.network, held.follower]).toEqual([null, null, null]);
  });

  it('reads No connection with its tap waiting while the API gives no answer, heartbeats or not, until a send is answered', async () => {
    leave();
    held.answers = false;
    held.stations = () => Promise.reject(new TypeError('Network failed'));
    await open();

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.answers = true;
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.sent.at(-1)).toBe('a');
    expect(held.freshness?.state).toBe('connected');
  });

  it('opens its service line again when service is on and nothing comes on it for 20 seconds (sc-106642)', async () => {
    leave();
    vi.useFakeTimers();
    held.reconnects = 0;
    held.stations = () => Promise.resolve({ fired: [], stations: [], yours: null });
    await open();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');

    await vi.advanceTimersByTimeAsync(SERVICE_SILENCE_MS - 1);
    expect(held.reconnects).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(held.reconnects).toBe(1);
    vi.useRealTimers();
  });

  it(`lets go of the station's list and course reads once they go unanswered for ${NO_ANSWER_MS / 1000} s (sc-106642)`, async () => {
    leave();
    vi.useFakeTimers();
    let listed: AbortSignal | undefined;
    held.courseReads = [];
    held.stations = (signal) => {
      listed = signal;

      return Promise.resolve({ fired: [{ id: 'c1' }], stations: [], yours: null });
    };
    await open();

    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 1);
    expect(held.courseReads).toEqual([listed]);
    expect(listed?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(listed?.aborted).toBe(true);
    vi.useRealTimers();
  });

  it("hands its line's signal to the service topic's subscription (sc-106642)", async () => {
    const line = new AbortController();
    held.subscribed = [];
    await held.follower?.subscribe(line.signal);

    expect(held.subscribed).toEqual([line.signal]);
  });

  it("shows a tap Floor's send was refused on the station's Not sent card, and drops its Undo line", async () => {
    leave();
    held.marked = 'a';
    await open();
    const floorSend = sendServiceTaps(held.store as never, () =>
      Promise.reject(
        new ApiError(
          {
            type: 'https://soirely.com/errors/service_changed',
            title: 'service_changed',
            status: 409,
            changed: [
              {
                plateId: 'p1',
                guestId: 'g1',
                table: '4',
                stage: 'served',
                onTray: true,
                by: 'Ifeoma Nduka',
              },
            ],
          } as never,
          new Response(null, { status: 409 }),
        ),
      ),
    );

    await floorSend;
    await settled();

    expect(held.states).toContainEqual([expect.objectContaining({ kind: 'stageNow' })]);
    const marks = held.states.filter(
      (state): state is Map<string, unknown> => state instanceof Map,
    );
    expect(marks.some((one) => one.size === 0)).toBe(true);
  });

  describe('a mark the server accepted, with a read held open (sc-123009)', () => {
    let reads: { land: () => void; fail: () => void }[] = [];
    const mine = () => held.states.find((state) => state instanceof Map) as Map<string, unknown>;

    beforeEach(async () => {
      leave();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      reads = [];
      held.stations = () =>
        new Promise((land, fail) =>
          reads.push({
            land: () => land({ fired: [], stations: [], yours: null }),
            fail: () => fail(new TypeError('Network failed')),
          }),
        );
      held.answers = false;
      held.marked = 'a';
      await open();
      reads.shift()!.land();
      await settled();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    async function readAgain() {
      held.follower?.onGap();
      vi.runOnlyPendingTimers();
      await settled();
    }

    async function readThenAnswer() {
      await readAgain();
      const before = reads.shift()!;
      held.answers = true;
      held.network?.('deviceBack');
      await settled();

      return before;
    }

    it('keeps a kept mark shown as made through a read that lands before it is sent', () => {
      expect(held.sent).toEqual(['a']);
      expect(mine().size).toBe(1);
    });

    it('keeps it shown once accepted through a read started before the answer and a failed one after it, until a read after it lands', async () => {
      const before = await readThenAnswer();
      expect(held.freshness).toMatchObject({ waiting: 0 });
      expect(reads).toHaveLength(1);

      before.land();
      await settled();
      expect(mine().size).toBe(1);

      reads.shift()!.fail();
      await settled();
      expect(mine().size).toBe(1);

      await readAgain();
      reads.shift()!.land();
      await settled();
      expect(mine().size).toBe(0);
    });

    it('drops a refused mark at once, before any read lands', async () => {
      await sendServiceTaps(held.store as never, () =>
        Promise.reject(
          new ApiError(
            {
              type: 'https://soirely.com/errors/undo_expired',
              title: 'undo_expired',
              status: 409,
            } as never,
            new Response(null, { status: 409 }),
          ),
        ),
      );
      await settled();

      expect(mine().size).toBe(0);
    });
  });
});
