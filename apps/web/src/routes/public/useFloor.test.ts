import {
  ApiError,
  type KeptServiceTap,
  keptServiceTap,
  memoryServiceTapStore,
} from '@soirely/api-client';
import { type Freshness } from '@soirely/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({
  store: null as unknown,
  sent: [] as string[],
  answers: false,
  reads: false,
  readsMade: 0,
  open: null as { land: (floor: unknown) => void; fail: () => void }[] | null,
  refuses: [] as string[],
  takeRefusal: '',
  onMessage: null as ((data: unknown) => void) | null,
  onGap: null as (() => void) | null,
}));

vi.mock('../../api.ts', () => ({
  api: {
    serviceFloor: () => {
      held.readsMade += 1;
      const open = held.open;
      if (open != null)
        return new Promise((land, fail) =>
          open.push({ land, fail: () => fail(new TypeError('Network failed')) }),
        );

      return held.reads
        ? Promise.resolve({ courses: [], requests: [] })
        : Promise.reject(new TypeError('Network failed'));
    },
    serviceSubscription: () => Promise.resolve({}),
    takeServiceRequest: () =>
      Promise.reject(
        new ApiError(
          { type: held.takeRefusal, title: held.takeRefusal, status: 409 } as never,
          new Response(null, { status: 409 }),
        ),
      ),
    sendServiceTap: async (tap: KeptServiceTap) => {
      held.sent.push(tap.key);
      await Promise.resolve();
      if (!held.answers) throw new TypeError('Network failed');
      if (held.refuses.includes(tap.key)) throw changedUnder();

      return {};
    },
  },
}));
vi.mock('../../session.ts', () => ({ restoreSession: () => Promise.resolve() }));
vi.mock('../app/events/serviceTaps.ts', () => ({ storedServiceTaps: () => held.store }));
vi.mock('../app/events/useHubTopics.ts', () => ({
  useHubTopics: (
    _topics: readonly string[],
    _subscribe: unknown,
    onMessage: (data: unknown) => void,
    onGap: () => void,
  ) => {
    held.onMessage = onMessage;
    held.onGap = onGap;
  },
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

function changedUnder(): ApiError {
  const changed = [
    { plateId: 'p1', guestId: 'g1', table: '4', stage: 'served', onTray: true, by: 'Ifeoma Nduka' },
  ];

  return new ApiError(
    {
      type: 'https://soirely.com/errors/service_changed',
      title: 'service_changed',
      status: 409,
      changed,
    } as never,
    new Response(null, { status: 409 }),
  );
}

function waiting(freshness: Freshness): number {
  return freshness.state === 'noConnection' ? freshness.waiting : 0;
}

async function settled(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  });
}

describe('useFloor', () => {
  afterEach(() => {
    held.sent = [];
    held.answers = false;
    held.reads = false;
    held.readsMade = 0;
    held.refuses = [];
    held.open = null;
    vi.useRealTimers();
  });

  async function keptWhileDown(...keys: string[]) {
    held.store = memoryServiceTapStore(keys.map(tap));
    const hook = renderHook(() => useFloor('e1'));
    await settled();
    held.sent = [];

    return hook;
  }

  it.each([
    ['request_not_taken', 'notTaken'],
    ['request_already_closed', 'takeClosed'],
  ])('reads a take refused as %s as %s, and re-reads the floor (sc-215491)', async (code, line) => {
    held.store = memoryServiceTapStore([]);
    held.reads = true;
    held.takeRefusal = `https://soirely.com/errors/${code}`;
    const { result, unmount } = renderHook(() => useFloor('e1'));
    await settled();
    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    const before = held.readsMade;

    await act(async () => expect(await result.current.takeRequest('r1')).toBe(line));
    await settled();
    expect(held.readsMade).toBeGreaterThan(before);
    unmount();
  });

  it('reads No connection with its tap waiting while the API gives no answer, heartbeats or not, until a send is answered', async () => {
    held.store = memoryServiceTapStore([tap('a')]);
    const { result, unmount } = renderHook(() => useFloor('e1'));
    await settled();

    act(() => held.onGap?.());
    await settled();
    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    expect(held.sent).toEqual(['a', 'a']);
    expect(result.current.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    expect(result.current.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.answers = true;
    held.reads = true;
    act(() => held.onGap?.());
    await settled();

    expect(held.sent.at(-1)).toBe('a');
    expect(result.current.freshness.state).toBe('connected');
    unmount();
  });

  it('sends a kept tap at a heartbeat while the API gives no answer, and at the next one once it answers', async () => {
    const { result, unmount } = await keptWhileDown('a');

    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    expect(held.sent).toEqual(['a']);
    expect(result.current.kept).toHaveLength(1);

    held.answers = true;
    held.reads = true;
    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    expect(held.sent).toEqual(['a', 'a']);
    expect(result.current.kept).toEqual([]);
    expect(result.current.freshness.state).toBe('connected');
    unmount();
  });

  it('sends a kept tap at a data message', async () => {
    const { result, unmount } = await keptWhileDown('a');
    held.answers = true;

    act(() => held.onMessage?.({ type: 'plate' }));
    await settled();
    expect(held.sent).toEqual(['a']);
    expect(result.current.kept).toEqual([]);
    unmount();
  });

  it('sends a kept tap when the stream opens again after a gap', async () => {
    const { result, unmount } = await keptWhileDown('a');
    held.answers = true;

    act(() => held.onGap?.());
    await settled();
    expect(held.sent).toEqual(['a']);
    expect(result.current.kept).toEqual([]);
    unmount();
  });

  it("sends a kept tap on the browser's online event", async () => {
    const { result, unmount } = await keptWhileDown('a');
    held.answers = true;

    act(() => void window.dispatchEvent(new Event('online')));
    await settled();
    expect(held.sent).toEqual(['a']);
    expect(result.current.kept).toEqual([]);
    unmount();
  });

  it('sends a kept tap when a read of the service answers, and not while it gives no answer', async () => {
    const { result, unmount } = await keptWhileDown('a');
    held.answers = true;

    act(() => result.current.retry());
    await settled();
    expect(held.sent).toEqual([]);

    held.reads = true;
    act(() => result.current.retry());
    await settled();
    expect(held.sent).toEqual(['a']);
    expect(result.current.kept).toEqual([]);
    unmount();
  });

  it('sends each of three kept taps once and in order when two moments come together', async () => {
    const { result, unmount } = await keptWhileDown('a', 'b', 'c');
    held.answers = true;
    held.reads = true;

    act(() => {
      held.onGap?.();
      held.onMessage?.({ type: 'heartbeat' });
    });
    await settled();
    expect(held.sent).toEqual(['a', 'b', 'c']);
    expect(result.current.kept).toEqual([]);
    expect(waiting(result.current.freshness)).toBe(0);
    unmount();
  });

  it('gives a refused kept tap one Not sent line, however many moments send', async () => {
    const { result, unmount } = await keptWhileDown('a');
    held.answers = true;
    held.refuses = ['a'];

    act(() => {
      held.onGap?.();
      held.onMessage?.({ type: 'heartbeat' });
      held.onMessage?.({ type: 'heartbeat' });
    });
    await settled();
    expect(held.sent).toEqual(['a']);
    expect(result.current.notSent).toHaveLength(1);
    expect(waiting(result.current.freshness)).toBe(0);
    unmount();
  });

  it('makes no send while the API gives no answer and nothing arrives, and one at each message', async () => {
    vi.useFakeTimers();
    held.store = memoryServiceTapStore([tap('a')]);
    const { unmount } = renderHook(() => useFloor('e1'));
    await act(() => vi.advanceTimersByTimeAsync(0));
    const before = held.sent.length;

    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(held.sent).toHaveLength(before);
    expect(held.readsMade).toBeGreaterThan(1);

    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(held.sent).toHaveLength(before + 1);
    unmount();
  });

  it('sends nothing and reads nothing at a heartbeat with no tap kept', async () => {
    held.store = memoryServiceTapStore([]);
    held.answers = true;
    held.reads = true;
    const { unmount } = renderHook(() => useFloor('e1'));
    await settled();
    const reads = held.readsMade;

    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    expect(held.sent).toEqual([]);
    expect(held.readsMade).toBe(reads);
    unmount();
  });

  describe('with a read held open (sc-123009)', () => {
    const sendBack = keptServiceTap(
      'e1',
      { kind: 'sendBack', plateId: 'p1', reason: 'dropped' },
      { plates: { p1: 'served' } },
      'back',
      new Date('2027-03-06T19:00:00Z'),
    );
    const plate = (stage: string, sentBack: unknown[] = []) => ({
      id: 'p1',
      guestId: 'g1',
      courseId: 'c1',
      isOrder: true,
      stage,
      items: [],
      trayId: null,
      owedReason: stage === 'served' ? null : 'sentBack',
      sentBack,
      held: false,
      holding: [],
      choice: null,
      owed: [],
    });
    const read = (stage: string, sentBack: unknown[] = []) => ({
      courses: [
        {
          course: { id: 'c1' },
          phase: 'on',
          tables: [{ guests: [{ id: 'g1', order: plate(stage, sentBack) }] }],
        },
      ],
      requests: [],
    });
    const served = read('served');
    const sentBackElsewhere = read('toServe', [{ reason: 'notRight', at: 'x', by: 'Ade' }]);
    const shownPlate = (result: { current: ReturnType<typeof useFloor> }) => {
      const seen = result.current.seen;

      return seen.kind === 'shown' ? seen.floor.courses[0]!.tables[0]!.guests[0]!.order! : null;
    };

    async function servedThenSentBack() {
      held.store = memoryServiceTapStore([]);
      held.answers = true;
      held.open = [];
      const hook = renderHook(() => useFloor('e1'));
      await settled();
      act(() => held.open!.shift()!.land(served));
      await settled();
      held.open = [];

      return hook;
    }

    it('shows an accepted Send back as made without Waiting to send, and drops the count at the answer', async () => {
      const { result, unmount } = await servedThenSentBack();

      await act(async () => {
        await result.current.tap(
          { kind: 'sendBack', plateId: 'p1', reason: 'dropped' },
          { plates: { p1: 'served' } },
        );
      });
      await settled();

      expect(held.sent).toHaveLength(1);
      expect(result.current.kept).toEqual([]);
      expect(waiting(result.current.freshness)).toBe(0);
      expect(held.open).toHaveLength(1);
      expect(shownPlate(result)).toMatchObject({
        stage: 'toServe',
        sentBack: [{ reason: 'dropped' }],
      });
      unmount();
    });

    it('keeps the step through a read started before the answer, and through a failed read after it', async () => {
      held.store = memoryServiceTapStore([sendBack]);
      held.open = [];
      const { result, unmount } = renderHook(() => useFloor('e1'));
      await settled();
      act(() => held.open!.shift()!.land(served));
      await settled();
      expect(result.current.kept).toHaveLength(1);
      expect(shownPlate(result)).toMatchObject({ stage: 'toServe' });

      act(() => held.onGap?.());
      await settled();
      const before = held.open.shift()!;
      held.answers = true;
      act(() => held.onMessage?.({ type: 'heartbeat' }));
      await settled();

      expect(result.current.kept).toEqual([]);
      act(() => before.land(served));
      await settled();
      expect(shownPlate(result)).toMatchObject({ stage: 'toServe' });

      act(() => held.open!.shift()!.fail());
      await settled();
      expect(shownPlate(result)).toMatchObject({
        stage: 'toServe',
        sentBack: [{ reason: 'dropped' }],
      });
      unmount();
    });

    it('shows what the read after the answer says, even where it differs from the step', async () => {
      const { result, unmount } = await servedThenSentBack();
      await act(async () => {
        await result.current.tap(
          { kind: 'sendBack', plateId: 'p1', reason: 'dropped' },
          { plates: { p1: 'served' } },
        );
      });
      await settled();

      act(() => held.open!.shift()!.land(sentBackElsewhere));
      await settled();

      expect(shownPlate(result)).toMatchObject({ sentBack: [{ reason: 'notRight', by: 'Ade' }] });
      unmount();
    });

    it('drops a refused tap at once with its Not sent line, and shows what the server holds', async () => {
      const { result, unmount } = await servedThenSentBack();
      held.refuses = ['uuid-refused'];
      vi.spyOn(crypto, 'randomUUID').mockReturnValue('uuid-refused' as never);

      await act(async () => {
        await result.current.tap(
          { kind: 'sendBack', plateId: 'p1', reason: 'dropped' },
          { plates: { p1: 'served' } },
        );
      });
      await settled();

      expect(result.current.kept).toEqual([]);
      expect(result.current.notSent).toHaveLength(1);
      expect(result.current.unsaved).toEqual(new Set(['uuid-refused']));
      expect(shownPlate(result)).toMatchObject({ stage: 'served' });
      vi.restoreAllMocks();
      unmount();
    });
  });
});
