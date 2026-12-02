import {
  ApiError,
  type KeptServiceTap,
  keptServiceTap,
  memoryServiceTapStore,
  sendServiceTaps,
} from '@soirely/api-client';
import {
  SERVICE_SILENCE_MS,
  type ServicePhase,
  type TapRefusal,
  createConnection,
  createServiceFreshness,
  refetchDelay,
} from '@soirely/domain';
import type { AppStateStatus } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createKeptSender,
  hearKeptTaps,
  sendKeptOnReturn,
  sendKeptTaps,
  sendingKeptOnTopic,
  sentAfterRead,
} from './keptSender.ts';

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

describe('createKeptSender', () => {
  it('sends once for moments that arrive together, then once more for the one that came during the send', async () => {
    let release = (): void => undefined;
    const send = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const kept = createKeptSender();
    kept.use(send);
    const sendKept = kept.send;
    const first = sendKept();
    void sendKept();
    void sendKept();
    expect(send).toHaveBeenCalledTimes(1);
    release();
    await Promise.resolve();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(2);
    release();
    await first;
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('survives a send that throws and sends again at the next moment', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
    const kept = createKeptSender();
    kept.use(send);
    await kept.send();
    await kept.send();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('sends nothing until it is given its send, then sends with the latest one', async () => {
    const before = vi.fn().mockResolvedValue(undefined);
    const after = vi.fn().mockResolvedValue(undefined);
    const kept = createKeptSender();
    await kept.send();
    kept.use(before);
    kept.use(after);
    await kept.send();
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });
});

describe('sendKeptOnReturn', () => {
  it('sends when the app comes to the front and when the network is back, not on other changes', () => {
    let listener: (next: AppStateStatus) => void = () => undefined;
    const remove = vi.fn();
    const appState = {
      currentState: 'active' as AppStateStatus,
      addEventListener: (_: 'change', fn: (next: AppStateStatus) => void) => {
        listener = fn;

        return { remove };
      },
    };
    const connection = createConnection();
    const sendKept = vi.fn().mockResolvedValue(undefined);
    const stop = sendKeptOnReturn(sendKept, appState, connection);

    listener('background');
    expect(sendKept).not.toHaveBeenCalled();
    listener('active');
    expect(sendKept).toHaveBeenCalledTimes(1);
    listener('active');
    expect(sendKept).toHaveBeenCalledTimes(1);
    listener('inactive');
    listener('active');
    expect(sendKept).toHaveBeenCalledTimes(1);

    connection.deviceOffline();
    expect(sendKept).toHaveBeenCalledTimes(1);
    connection.deviceOnline();
    expect(sendKept).toHaveBeenCalledTimes(2);

    stop();
    expect(remove).toHaveBeenCalled();
    connection.deviceOffline();
    connection.deviceOnline();
    expect(sendKept).toHaveBeenCalledTimes(2);
  });
});

describe('sendingKeptOnTopic', () => {
  it('sends at each message, heartbeat or data, and at each line after a gap, and still does what the screen does', () => {
    const sendKept = vi.fn().mockResolvedValue(undefined);
    const screen = {
      subscribe: vi.fn(),
      onData: vi.fn(),
      onGap: vi.fn(),
      onDrop: vi.fn(),
    };
    const follower = sendingKeptOnTopic(screen, sendKept);

    follower.onData('{"type":"heartbeat"}');
    expect(sendKept).toHaveBeenCalledTimes(1);
    expect(screen.onData).toHaveBeenCalledWith('{"type":"heartbeat"}');
    follower.onData('{"type":"patch"}');
    expect(sendKept).toHaveBeenCalledTimes(2);
    follower.onGap();
    expect(sendKept).toHaveBeenCalledTimes(3);
    expect(screen.onGap).toHaveBeenCalledTimes(1);

    follower.onDrop?.();
    expect(screen.onDrop).toHaveBeenCalledTimes(1);
    expect(follower.subscribe).toBe(screen.subscribe);
    expect(sendKept).toHaveBeenCalledTimes(3);
  });
});

describe('sendKeptTaps', () => {
  it("tells every view on the event's store a refused tap's line, whichever view sent it, beside the lines already shown", async () => {
    const store = memoryServiceTapStore([tap('k1')]);
    const floor: TapRefusal[] = [{ kind: 'undoExpired' }];
    const station: TapRefusal[] = [];
    hearKeptTaps(store, (sent) => floor.push(...sent.refused.flatMap((one) => one.lines)));
    hearKeptTaps(store, (sent) => station.push(...sent.refused.flatMap((one) => one.lines)));

    await sendKeptTaps(store, async () => {
      throw changedUnder();
    });

    expect(floor).toEqual([{ kind: 'undoExpired' }, expect.objectContaining({ kind: 'stageNow' })]);
    expect(station).toEqual([expect.objectContaining({ kind: 'stageNow' })]);
  });

  it('sends each tap once and tells each view once when two views send together', async () => {
    const store = memoryServiceTapStore([tap('k1'), tap('k2')]);
    const reached: string[] = [];
    const told = { floor: 0, station: 0 };
    hearKeptTaps(store, () => (told.floor += 1));
    hearKeptTaps(store, () => (told.station += 1));
    const send = async (one: KeptServiceTap) => {
      await Promise.resolve();
      reached.push(one.key);
    };

    await Promise.all([sendKeptTaps(store, send), sendKeptTaps(store, send)]);

    expect(reached).toEqual(['k1', 'k2']);
    expect(told).toEqual({ floor: 1, station: 1 });
  });

  it('tells a view nothing once it has left', async () => {
    const store = memoryServiceTapStore([tap('k1')]);
    const told = vi.fn();
    const leave = hearKeptTaps(store, told);
    leave();

    await sendKeptTaps(store, async () => ({}));

    expect(told).not.toHaveBeenCalled();
  });
});

describe('kept taps sent when the server answers again', () => {
  it('reach the server once each and in order when two moments come together', async () => {
    const store = memoryServiceTapStore([tap('k1'), tap('k2'), tap('k3')]);
    const reached: string[] = [];
    const kept = createKeptSender();
    kept.use(async () => {
      await sendServiceTaps(store, async (one) => {
        await Promise.resolve();
        reached.push(one.key);
      });
    });
    const connection = createConnection();
    const appState = {
      currentState: 'active' as AppStateStatus,
      addEventListener: () => ({ remove: () => undefined }),
    };
    sendKeptOnReturn(kept.send, appState, connection);

    connection.deviceOffline();
    connection.deviceOnline();
    const message = sendingKeptOnTopic(
      { subscribe: vi.fn(), onData: () => undefined, onGap: () => undefined },
      kept.send,
    );
    message.onData('{"type":"heartbeat"}');
    await kept.send();

    expect(reached).toEqual(['k1', 'k2', 'k3']);
    expect(await store.load()).toEqual([]);
  });

  it('give a refused tap its lines once, however many moments send again', async () => {
    const store = memoryServiceTapStore([tap('k1'), tap('k2')]);
    const notSent: TapRefusal[] = [];
    const kept = createKeptSender();
    kept.use(async () => {
      const sent = await sendServiceTaps(store, async (one) => {
        if (one.key === 'k1') throw changedUnder();
      });
      notSent.push(...sent.refused.flatMap((one) => one.lines));
    });

    void kept.send();
    void kept.send();
    await kept.send();
    await kept.send();

    expect(notSent).toHaveLength(1);
    expect(await store.load()).toEqual([]);
  });
});

describe('kept taps sent when the read answers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function keptOne() {
    const store = memoryServiceTapStore([tap('k1')]);
    const reached: string[] = [];
    const kept = createKeptSender();
    kept.use(async () => {
      await sendServiceTaps(store, async (one) => {
        reached.push(one.key);
      });
    });

    return { store, reached, kept };
  }

  it("go once when sc-4028's backoff read answers after two that failed, with nothing touched", async () => {
    const { store, reached, kept } = keptOne();
    const answers = vi
      .fn<() => Promise<ServicePhase>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue('on');
    const fresh = createServiceFreshness({ read: sentAfterRead(answers, kept.send) });
    fresh.start('on');

    await vi.advanceTimersByTimeAsync(SERVICE_SILENCE_MS + refetchDelay(0) + refetchDelay(1));
    expect(answers).toHaveBeenCalledTimes(2);
    expect(reached).toEqual([]);

    await vi.advanceTimersByTimeAsync(refetchDelay(2));
    expect(answers).toHaveBeenCalledTimes(3);
    expect(reached).toEqual(['k1']);
    expect(await store.load()).toEqual([]);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(reached).toEqual(['k1']);
    fresh.stop();
  });

  it('make no attempt while the server gives no answer and the stream is silent, beyond the backoff reads', async () => {
    const { store, reached, kept } = keptOne();
    let answering = false;
    const answers = vi.fn(async (): Promise<ServicePhase> => {
      if (!answering) throw new TypeError('Failed to fetch');

      return 'on';
    });
    const fresh = createServiceFreshness({ read: sentAfterRead(answers, kept.send) });
    fresh.start('on');

    let readAt = SERVICE_SILENCE_MS;
    let backoffReads = 0;
    while (readAt + refetchDelay(backoffReads) <= 60_000) {
      readAt += refetchDelay(backoffReads);
      backoffReads += 1;
    }
    await vi.advanceTimersByTimeAsync(60_000);
    expect(answers).toHaveBeenCalledTimes(backoffReads);
    expect(reached).toEqual([]);
    expect(await store.load()).toEqual([tap('k1')]);

    answering = true;
    await vi.advanceTimersByTimeAsync(readAt + refetchDelay(backoffReads) - 60_000);
    expect(answers).toHaveBeenCalledTimes(backoffReads + 1);
    expect(reached).toEqual(['k1']);
    fresh.stop();
  });
});
