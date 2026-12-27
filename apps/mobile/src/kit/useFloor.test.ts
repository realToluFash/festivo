import {
  ApiError,
  type KeptServiceTap,
  keptServiceTap,
  memoryServiceTapStore,
  sendServiceTaps,
} from '@soirely/api-client';
import {
  type ConnectionChange,
  type FloorRead,
  type Freshness,
  NO_ANSWER_MS,
  SERVICE_SILENCE_MS,
  withAnsweredTaps,
  withKeptTaps,
} from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TopicFollower } from '../followTopic.ts';

const trayGiven = {
  type: 'https://soirely.com/errors/tray_given',
  title: 'Tray given',
  status: 409,
  waiter: { name: 'Bisi Adebayo' },
};

const held = vi.hoisted(() => ({
  appState: null as ((next: string) => void) | null,
  network: null as ((change: ConnectionChange) => void) | null,
  follower: null as TopicFollower | null,
  reconnects: 0,
  cleanups: [] as (() => void)[],
  store: null as unknown,
  floor: (() => new Promise(() => undefined)) as (signal?: AbortSignal) => Promise<unknown>,
  subscribed: [] as (AbortSignal | undefined)[],
  sent: [] as string[],
  nextKey: 0,
  send: null as ((tap: KeptServiceTap) => Promise<unknown>) | null,
  answers: true as boolean | 'refused' | 'given' | string[],
  freshness: null as Freshness | null,
  states: [] as unknown[],
}));

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (cleanup != null) held.cleanups.push(cleanup);
  },
  useMemo: <T>(make: () => T) => make(),
  useState: <T>(initial: T) => {
    const slot = held.states.push(initial) - 1;

    return [
      initial,
      (next: T | ((was: T) => T)) => {
        const now =
          typeof next === 'function' ? (next as (was: T) => T)(held.states[slot] as T) : next;
        held.states[slot] = now;
        if (now != null && typeof now === 'object' && 'state' in now)
          held.freshness = now as Freshness;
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
vi.mock('expo-crypto', () => ({
  randomUUID: () => (held.nextKey === 0 ? 'uuid' : `uuid-${held.nextKey++}`),
}));
vi.mock('../api.ts', () => ({
  api: {
    serviceFloor: (_id: string, init?: { signal?: AbortSignal }) => held.floor(init?.signal),
    serviceSubscription: (_id: string, init?: { signal?: AbortSignal }) => {
      held.subscribed.push(init?.signal);

      return Promise.resolve({});
    },
    sendServiceTap: (tap: KeptServiceTap) => {
      held.sent.push(tap.key);
      if (held.send != null) return held.send(tap);

      if (held.answers === 'given') return Promise.reject(new ApiError(trayGiven));

      if (
        held.answers === 'refused' ||
        (Array.isArray(held.answers) && held.answers.includes(tap.key))
      )
        return Promise.reject(
          new ApiError({
            type: 'https://soirely.com/errors/undo_expired',
            title: 'undo_expired',
            status: 409,
          }),
        );

      return held.answers ? Promise.resolve({}) : Promise.reject(new TypeError('Network failed'));
    },
  },
}));
vi.mock('../followTopic.ts', () => ({
  followTopic: (_topic: string, follower: TopicFollower) => {
    held.follower = follower;

    return {
      stop: () => (held.follower = null),
      reconnect: () => (held.reconnects += 1),
    };
  },
}));
vi.mock('./serviceTaps.ts', async (actual) => ({
  ...(await actual<typeof import('./serviceTaps.ts')>()),
  storedServiceTaps: () => held.store,
}));

const { useFloor } = await import('./useFloor.ts');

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

describe('useFloor', () => {
  beforeEach(async () => {
    held.sent = [];
    held.nextKey = 0;
    held.send = null;
    held.answers = true;
    held.freshness = null;
    held.cleanups = [];
    held.floor = () => new Promise(() => undefined);
    held.store = memoryServiceTapStore([tap('a')]);
    useFloor('e1');
    await settled();
    held.sent = [];
  });

  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
  });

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

  it('applies a queue change from the service topic without reading Floor again (sc-36033)', async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.states = [];
    let reads = 0;
    held.floor = () => {
      reads += 1;

      return Promise.resolve({ courses: [], requests: [], queues: [] });
    };
    useFloor('e1');
    await settled();
    const before = reads;
    const queue = {
      section: { id: 'D', name: 'Section D' },
      places: ['Table 2', 'Table 1'],
      version: 2,
      changed: null,
    };

    held.follower?.onData(JSON.stringify({ type: 'queue', queue }));
    await settled();

    expect(reads).toBe(before);
    expect(held.states[0]).toEqual({
      kind: 'shown',
      floor: expect.objectContaining({ queues: [queue] }) as FloorRead,
    });
  });

  it('sends the kept tap when the service line opens after a gap', async () => {
    held.follower?.onGap();
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it(`lets go of Floor's read once it goes unanswered for ${NO_ANSWER_MS / 1000} s (sc-106642)`, async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    vi.useFakeTimers();
    let hung: AbortSignal | undefined;
    held.floor = (signal) => {
      hung = signal;

      return new Promise(() => undefined);
    };
    useFloor('e1');

    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 1);
    expect(hung?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(hung?.aborted).toBe(true);
    vi.useRealTimers();
  });

  it("hands its line's signal to the service topic's subscription (sc-106642)", async () => {
    const line = new AbortController();
    held.subscribed = [];
    await held.follower?.subscribe(line.signal);

    expect(held.subscribed).toEqual([line.signal]);
  });

  it("sends the kept tap when Floor's read answers", async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.floor = () => Promise.resolve({ courses: [], requests: [] });
    useFloor('e1');
    await settled();

    expect(held.sent).toEqual(['a']);
  });

  it("shows a refused tap's line on every Floor on the event, not only the one whose send ran", async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.states = [];
    useFloor('e1');
    useFloor('e1');
    await settled();
    held.answers = 'refused';

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    await settled();

    const shown = held.states.filter(
      (state) => Array.isArray(state) && state.some((line) => line?.kind === 'undoExpired'),
    );
    expect(held.sent).toEqual(['a']);
    expect(shown).toEqual([[{ kind: 'undoExpired' }], [{ kind: 'undoExpired' }]]);
  });

  it('names the kept taps refused, and those dropped with them, so their steps offer no Undo (sc-126043)', async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.states = [];
    const onPlate = (key: string, plate: string) =>
      keptServiceTap(
        'e1',
        { kind: 'sendBack', plateId: plate, reason: 'dropped' },
        { plates: { [plate]: 'served' } },
        key,
      );
    held.store = memoryServiceTapStore([
      onPlate('refused', 'p1'),
      onPlate('dropped', 'p1'),
      onPlate('elsewhere', 'p9'),
    ]);
    useFloor('e1');
    await settled();
    held.answers = ['refused'];

    held.follower?.onGap();
    await settled();
    await settled();

    const gone = held.states.filter((state) => state instanceof Set);
    expect(held.sent).toEqual(['refused', 'elsewhere']);
    expect(gone).toEqual([new Set(['refused', 'dropped'])]);
  });

  it("hands back a step's kept tap, so its Undo can go with it (sc-126043)", async () => {
    held.answers = false;

    const tap = await useFloor('e1').tap(
      { kind: 'sendBack', plateId: 'p1', reason: 'dropped' },
      { plates: { p1: 'served' } },
    );

    expect(tap).toEqual({ key: 'uuid', replacedNotOn: false });
  });

  it('returns a connected tray refusal to Next and refetches without an offline replay alert', async () => {
    held.store = memoryServiceTapStore();
    const read = { courses: [], requests: [] };
    held.floor = vi.fn().mockResolvedValue(read);
    useFloor('e1');
    const floor = useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');
    held.answers = 'given';
    const onTrayRefused = vi.fn();

    const result = await floor.tap({ kind: 'carryOn', trayId: 't1' }, {}, { onTrayRefused });

    expect(result).toBeNull();
    expect(onTrayRefused).toHaveBeenCalledExactlyOnceWith('Bisi Adebayo', true);
    expect(held.sent).toEqual(['uuid']);
    expect(held.floor).toHaveBeenCalledTimes(4);
    expect(held.states).not.toContainEqual([{ kind: 'trayNotYours', name: 'Bisi Adebayo' }]);
    expect(held.states).toContainEqual(new Set(['uuid']));
  });

  it('shows Not sent for a tray refusal queued during an active send (sc-34107)', async () => {
    held.states = [];
    held.nextKey = 1;
    const store = memoryServiceTapStore();
    held.store = store;
    held.floor = () => Promise.resolve({ courses: [], requests: [] });
    const floor = useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness?.state).toBe('connected');

    const started = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    held.send = async (tap) => {
      if (tap.key === 'uuid-1') {
        started.resolve();
        return resume.promise;
      }
      if (tap.kind === 'carryOn') throw new ApiError(trayGiven);
    };
    const onTrayRefused = vi.fn();
    const options = { onTrayRefused };
    const first = floor.tap({ kind: 'carryOn', trayId: 't1' }, {}, options);
    await started.promise;
    const pauseCompleted = vi.fn();
    const pause = floor.tap({ kind: 'pauseTray', trayId: 't1' }, {}, options).then((result) => {
      pauseCompleted();
      return result;
    });
    await settled();
    const queued = floor.tap({ kind: 'carryOn', trayId: 't1' }, {}, options);
    await settled();
    resume.resolve();

    expect(await Promise.all([first, pause, queued])).toEqual([
      { key: 'uuid-1', replacedNotOn: false },
      { key: 'uuid-2', replacedNotOn: false },
      null,
    ]);
    expect(held.sent).toEqual(['uuid-1', 'uuid-2', 'uuid-3']);
    expect(onTrayRefused).toHaveBeenCalledExactlyOnceWith('Bisi Adebayo', false);
    expect(onTrayRefused).toHaveBeenCalledBefore(pauseCompleted);
    expect(held.states).toContainEqual([{ kind: 'trayNotYours', name: 'Bisi Adebayo' }]);
  });

  it('keeps the replay alert when a tray tap sent while connected has to wait for a connection', async () => {
    held.store = memoryServiceTapStore();
    held.floor = () => Promise.resolve({ courses: [], requests: [] });
    const floor = useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');
    held.answers = false;
    const onTrayRefused = vi.fn();

    await floor.tap({ kind: 'carryOn', trayId: 't1' }, {}, { onTrayRefused });
    held.answers = 'given';
    held.follower?.onGap();
    await settled();

    expect(held.sent).toEqual(['uuid', 'uuid']);
    expect(onTrayRefused).not.toHaveBeenCalled();
    expect(held.states).toContainEqual([{ kind: 'trayNotYours', name: 'Bisi Adebayo' }]);
  });

  it('shows the replay refusal when a concurrent send finishes without answering the connected tap', async () => {
    held.states = [];
    const store = memoryServiceTapStore();
    held.store = store;
    held.floor = () => Promise.resolve({ courses: [], requests: [] });
    const floor = useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness?.state).toBe('connected');

    const finalRead = Promise.withResolvers<KeptServiceTap[]>();
    const readStarted = Promise.withResolvers<void>();
    vi.spyOn(store, 'load')
      .mockResolvedValueOnce([])
      .mockImplementationOnce(() => {
        readStarted.resolve();

        return finalRead.promise;
      });
    const concurrentSend = sendServiceTaps(store, vi.fn());
    await readStarted.promise;

    const onTrayRefused = vi.fn();
    const result = floor.tap({ kind: 'carryOn', trayId: 't1' }, {}, { onTrayRefused });
    await settled();
    expect(await store.load()).toMatchObject([{ key: 'uuid' }]);
    finalRead.resolve([]);
    await concurrentSend;
    await result;
    expect(held.sent).toEqual([]);

    held.answers = 'given';
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.sent).toEqual(['uuid']);
    expect(onTrayRefused).not.toHaveBeenCalled();
    expect(held.states).toContainEqual([{ kind: 'trayNotYours', name: 'Bisi Adebayo' }]);
    expect(held.states).toContainEqual(new Set(['uuid']));
  });

  it('stops sending at those moments once Floor is left', async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];

    expect([held.appState, held.network, held.follower]).toEqual([null, null, null]);
  });
});

describe("Floor's strip", () => {
  const on = () => Promise.resolve({ courses: [], requests: [] });

  beforeEach(() => {
    held.sent = [];
    held.cleanups = [];
    held.answers = true;
    held.freshness = null;
    held.floor = on;
  });

  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
  });

  it('turns back to Connected on the first message after the stream reopens', async () => {
    held.store = memoryServiceTapStore();
    useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');

    held.follower?.onDrop?.();
    expect(held.freshness?.state).toBe('noConnection');

    held.follower?.onGap();
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));

    expect(held.freshness?.state).toBe('connected');
  });

  it('opens its line again when service is on and nothing comes on it for 20 seconds (sc-106642)', async () => {
    vi.useFakeTimers();
    held.reconnects = 0;
    held.store = memoryServiceTapStore();
    useFloor('e1');
    await settled();
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');

    await vi.advanceTimersByTimeAsync(SERVICE_SILENCE_MS - 1);
    expect(held.reconnects).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(held.reconnects).toBe(1);
    expect(held.freshness?.state).toBe('noConnection');
    vi.useRealTimers();
  });

  it('reads No connection with its tap waiting while the API gives no answer, heartbeats or not, until a send is answered', async () => {
    held.store = memoryServiceTapStore([tap('a')]);
    held.answers = false;
    held.floor = () => Promise.reject(new TypeError('Network failed'));
    useFloor('e1');
    await settled();

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();
    expect(held.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.answers = true;
    held.floor = () => Promise.resolve({ courses: [{ phase: 'on', tables: [] }], requests: [] });
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.sent.at(-1)).toBe('a');
    expect(held.freshness?.state).toBe('connected');
  });

  it("turns to No connection when only the API stops and Floor's rereads fail, heartbeats or not (sc-34107)", async () => {
    vi.useFakeTimers();
    held.store = memoryServiceTapStore();
    held.floor = () => Promise.resolve({ courses: [{ phase: 'on', tables: [] }], requests: [] });
    const floor = useFloor('e1');
    await vi.advanceTimersByTimeAsync(0);
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    expect(held.freshness?.state).toBe('connected');

    held.floor = () => Promise.reject(new TypeError('Network failed'));
    for (let second = 0; second < 90; second += 10) {
      held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
      if (second % 30 === 0) floor.retry();
      await vi.advanceTimersByTimeAsync(10_000);
    }

    expect(held.freshness?.state).toBe('noConnection');
    vi.useRealTimers();
  });
});

describe('a tap the server accepted, with a read held open (sc-123009)', () => {
  const back = keptServiceTap(
    'e1',
    { kind: 'sendBack', plateId: 'p1', reason: 'dropped' },
    { plates: { p1: 'served' } },
    'back',
    new Date('2027-03-06T19:00:00Z'),
  );
  const read = (stage: string) => ({
    courses: [
      {
        course: { id: 'c1' },
        phase: 'on',
        tables: [
          {
            guests: [
              {
                id: 'g1',
                order: {
                  id: 'p1',
                  stage,
                  owedReason: null,
                  sentBack: [],
                  choice: null,
                  owed: [],
                },
              },
            ],
          },
        ],
      },
    ],
    requests: [],
  });
  let open: { land: (floor: unknown) => void; fail: () => void }[] = [];
  const SEEN = 0;
  const KEPT = 2;
  const ANSWERED = 3;
  const UNSAVED = 5;
  const shown = () => {
    const seen = held.states[SEEN] as { floor: FloorRead };
    const floor = withKeptTaps(
      withAnsweredTaps(seen.floor, held.states[ANSWERED] as KeptServiceTap[]),
      held.states[KEPT] as KeptServiceTap[],
    );

    return floor.courses[0]!.tables[0]!.guests[0]!.order!;
  };

  beforeEach(async () => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
    held.states = [];
    held.sent = [];
    held.answers = false;
    open = [];
    held.floor = () =>
      new Promise((land, fail) => open.push({ land, fail: () => fail(new TypeError('down')) }));
    held.store = memoryServiceTapStore([back]);
    useFloor('e1');
    await settled();
    open.shift()!.land(read('served'));
    await settled();
  });

  afterEach(() => {
    for (const cleanup of held.cleanups) cleanup();
    held.cleanups = [];
  });

  async function readThenAnswer() {
    held.follower?.onGap();
    await settled();
    const before = open.shift()!;
    held.answers = true;
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    return before;
  }

  it('shows a kept Send back as made with Waiting to send until it is answered', () => {
    expect(held.states[KEPT]).toEqual([back]);
    expect(shown()).toMatchObject({ stage: 'toServe' });
  });

  it('shows it as made without Waiting to send once accepted, and drops the count at the answer', async () => {
    await readThenAnswer();

    expect(held.states[KEPT]).toEqual([]);
    expect(held.states[ANSWERED]).toEqual([back]);
    expect(held.freshness).not.toMatchObject({ waiting: 1 });
    expect(shown()).toMatchObject({ stage: 'toServe', sentBack: [{ reason: 'dropped' }] });
  });

  it('keeps it through a read started before the answer, and through a failed read after it', async () => {
    const before = await readThenAnswer();
    before.land(read('served'));
    await settled();
    expect(shown()).toMatchObject({ stage: 'toServe' });

    open.shift()!.fail();
    await settled();
    expect(shown()).toMatchObject({ stage: 'toServe' });
  });

  it('shows what the read after the answer says, even where it differs from the step', async () => {
    await readThenAnswer();
    open.shift()!.land(read('served'));
    await settled();

    expect(held.states[ANSWERED]).toEqual([]);
    expect(shown()).toMatchObject({ stage: 'served' });
  });

  it('drops a refused tap at once with its Not sent line, and holds nothing for it', async () => {
    held.follower?.onGap();
    await settled();
    held.answers = 'refused';
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.states[KEPT]).toEqual([]);
    expect(held.states[ANSWERED]).toEqual([]);
    expect(held.states).toContainEqual([{ kind: 'undoExpired' }]);
    expect(shown()).toMatchObject({ stage: 'served' });
  });

  it('names a refused tap as never made, so the Undo offered for it goes', async () => {
    held.follower?.onGap();
    await settled();
    held.answers = 'refused';
    held.follower?.onData(JSON.stringify({ type: 'heartbeat' }));
    await settled();

    expect(held.states[UNSAVED]).toEqual(new Set(['back']));
  });
});
