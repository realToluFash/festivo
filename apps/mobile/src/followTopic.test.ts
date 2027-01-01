import { realtimeTopic } from '@soirely/api-client';
import { NO_ANSWER_MS } from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = () => void;

const sources = vi.hoisted(() => [] as { url: string; listeners: Map<string, Listener> }[]);
const settings = vi.hoisted(() => ({ mercureUrl: 'http://hub.test/.well-known/mercure' }));

vi.mock('./config.ts', () => ({ config: settings }));
vi.mock('react-native-sse', () => ({
  default: class {
    listeners = new Map<string, Listener>();
    constructor(public url: string) {
      sources.push(this);
    }
    addEventListener(type: string, listener: Listener): void {
      this.listeners.set(type, listener);
    }
    close(): void {}
  },
}));

const { followReadingAgain, followTopic, readAgainAfterFailing } = await import('./followTopic.ts');

const EVERY_MS = 10_000;
const subscribe = async () => ({
  token: 't',
  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
});

describe('reading again while the hub is down', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sources.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads every so often until a line opens, and again from when it drops', async () => {
    const read = vi.fn();
    const stop = followReadingAgain('topic', subscribe, read, EVERY_MS);
    await vi.advanceTimersByTimeAsync(0);
    const line = sources[0]!;

    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(read).toHaveBeenCalledTimes(1);

    line.listeners.get('open')!();
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(read).toHaveBeenCalledTimes(2);

    line.listeners.get('error')!();
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(read).toHaveBeenCalledTimes(3);

    stop();
    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('reads every so often with a line open too, when asked to (sc-3918)', async () => {
    const read = vi.fn();
    const stop = followReadingAgain('topic', subscribe, read, EVERY_MS, EVERY_MS * 3);
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('open')!();
    expect(read).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(read).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(EVERY_MS * 6);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('follows several topics on one line (sc-3786)', async () => {
    const stop = followReadingAgain(
      [realtimeTopic('EventHeadcount', 'e1'), realtimeTopic('EventHeadcount', 'e2')],
      subscribe,
      vi.fn(),
      EVERY_MS,
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(sources).toHaveLength(1);
    expect(sources[0]!.url).toBe(
      'http://hub.test/.well-known/mercure?topic=events%2Fe1%2Fheadcount&topic=events%2Fe2%2Fheadcount',
    );
    stop();
  });
});

describe('opening a line again (sc-106642)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sources.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('drops the line it holds, says so, and opens a fresh one at once', async () => {
    const onDrop = vi.fn();
    const line = followTopic('topic', { subscribe, onData: vi.fn(), onGap: vi.fn(), onDrop });
    await vi.advanceTimersByTimeAsync(0);
    expect(sources).toHaveLength(1);

    line.reconnect();
    await vi.advanceTimersByTimeAsync(0);

    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(2);

    line.stop();
    line.reconnect();
    await vi.advanceTimersByTimeAsync(0);
    expect(sources).toHaveLength(2);
  });
  it('gives up on a subscription unanswered for 20 seconds, aborts it, and asks again (sc-106642)', async () => {
    let hung: AbortSignal | undefined;
    const asked = vi.fn(subscribe).mockImplementationOnce((signal?: AbortSignal) => {
      hung = signal;

      return new Promise<never>(() => {});
    });
    const line = followTopic('topic', { subscribe: asked, onData: vi.fn(), onGap: vi.fn() });

    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 1);
    expect(hung?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(hung?.aborted).toBe(true);
    expect(sources).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(sources).toHaveLength(1);

    line.stop();
  });
});

describe('asking again soon after a failure (sc-133063)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sources.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks again after half a second, then a second and a half, then every 5 seconds', async () => {
    const asked = vi.fn(() => Promise.reject(new Error('Network request failed')));
    const line = followTopic('topic', { subscribe: asked, onData: vi.fn(), onGap: vi.fn() });
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(500);
    expect(asked).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1_499);
    expect(asked).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(4_999);
    expect(asked).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveBeenCalledTimes(4);

    line.stop();
  });

  it('opens a fresh line half a second after a line that stayed open drops', async () => {
    const line = followTopic('topic', { subscribe, onData: vi.fn(), onGap: vi.fn() });
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('error')!();
    await vi.advanceTimersByTimeAsync(500);
    expect(sources).toHaveLength(2);

    sources[1]!.listeners.get('open')!();
    await vi.advanceTimersByTimeAsync(5_000);
    sources[1]!.listeners.get('error')!();
    await vi.advanceTimersByTimeAsync(500);
    expect(sources).toHaveLength(3);

    line.stop();
  });

  it('backs off to every 5 seconds from a line that opens and drops at once', async () => {
    const line = followTopic('topic', { subscribe, onData: vi.fn(), onGap: vi.fn() });
    await vi.advanceTimersByTimeAsync(0);
    for (const wait of [500, 1_500, 5_000, 5_000]) {
      const before = sources.length;
      sources[before - 1]!.listeners.get('open')!();
      sources[before - 1]!.listeners.get('error')!();
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(sources).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(sources).toHaveLength(before + 1);
    }

    line.stop();
  });
});

const SERVICE = realtimeTopic('EventService', 'e1');

describe('one line for views following the same topics (sc-106642)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sources.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens one line, tells every view each message, and closes it with the last view', async () => {
    const floor = { subscribe, onData: vi.fn(), onGap: vi.fn(), onDrop: vi.fn() };
    const station = { subscribe, onData: vi.fn(), onGap: vi.fn(), onDrop: vi.fn() };
    const close = vi.fn();
    const first = followTopic(SERVICE, floor);
    const second = followTopic(SERVICE, station);
    await vi.advanceTimersByTimeAsync(0);
    expect(sources).toHaveLength(1);
    (sources[0] as unknown as { close: () => void }).close = close;

    sources[0]!.listeners.get('open')!();
    (sources[0]!.listeners.get('message') as unknown as (m: { data: string }) => void)({
      data: '{"type":"heartbeat"}',
    });
    expect(floor.onGap).toHaveBeenCalledTimes(1);
    expect(station.onData).toHaveBeenCalledWith('{"type":"heartbeat"}');

    const room = { subscribe, onData: vi.fn(), onGap: vi.fn() };
    const third = followTopic(SERVICE, room);
    expect(room.onGap).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(1);

    first.stop();
    second.stop();
    expect(close).not.toHaveBeenCalled();
    third.stop();
    expect(close).toHaveBeenCalledTimes(1);

    followTopic(SERVICE, floor).stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(sources).toHaveLength(1);
  });

  it('opens the shared line again for every view when one of them finds it silent', async () => {
    const floor = { subscribe, onData: vi.fn(), onGap: vi.fn(), onDrop: vi.fn() };
    const station = { subscribe, onData: vi.fn(), onGap: vi.fn(), onDrop: vi.fn() };
    const first = followTopic(SERVICE, floor);
    const second = followTopic(SERVICE, station);
    await vi.advanceTimersByTimeAsync(0);

    second.reconnect();
    await vi.advanceTimersByTimeAsync(0);
    expect(floor.onDrop).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(2);

    sources[1]!.listeners.get('open')!();
    expect(floor.onGap).toHaveBeenCalledTimes(1);
    expect(station.onGap).toHaveBeenCalledTimes(1);

    first.stop();
    second.stop();
  });
});

describe('the token of a shared line (sc-212279)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sources.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function counted() {
    let asked = 0;

    return async () => ({
      token: `t${(asked += 1)}`,
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
  }

  function view(asks: () => ReturnType<typeof subscribe>) {
    const read: string[] = [];
    let token = '';

    return {
      read,
      subscribe: vi.fn(asks),
      onToken: (current: string) => {
        token = current;
      },
      onGap: () => {
        read.push(token);
      },
      onData: vi.fn(),
      onDrop: vi.fn(),
    };
  }

  it('reaches every view as the line opens, one joining later, and each again once renewed', async () => {
    const asks = counted();
    const [first, second] = [view(asks), view(asks)];
    const under = followTopic('topic', first);
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('open')!();
    const over = followTopic('topic', second);
    expect([first.read, second.read]).toEqual([['t1'], ['t1']]);

    await vi.advanceTimersByTimeAsync(9 * 60_000);
    sources[1]!.listeners.get('open')!();
    expect([first.read, second.read]).toEqual([
      ['t1', 't2'],
      ['t1', 't2'],
    ]);
    expect(second.subscribe).not.toHaveBeenCalled();

    under.stop();
    over.stop();
  });

  it('is replaced 5 seconds after the last refusal, with the line still heard meanwhile', async () => {
    const asks = counted();
    const [first, second] = [view(asks), view(asks)];
    const under = followTopic('topic', first);
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('open')!();

    under.refused();
    await vi.advanceTimersByTimeAsync(2_000);
    under.refused();
    const over = followTopic('topic', second);
    expect(second.read).toEqual([]);
    (sources[0]!.listeners.get('message') as unknown as (m: { data: string }) => void)({
      data: 'published',
    });
    expect(first.onData).toHaveBeenCalledWith('published');
    expect(first.onDrop).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(sources).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    sources[1]!.listeners.get('open')!();
    expect([first.read, second.read]).toEqual([['t1', 't2'], ['t2']]);

    under.stop();
    over.stop();
  });

  it('tells no view of a replacement already connecting when it is refused, until the rest ends', async () => {
    const only = view(counted());
    const line = followTopic('topic', only);
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('open')!();
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    expect(sources).toHaveLength(2);

    line.refused();
    sources[1]!.listeners.get('open')!();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(only.read).toEqual(['t1']);
    expect(sources).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(1);
    sources[2]!.listeners.get('open')!();
    expect(only.read).toEqual(['t1', 't3']);

    line.stop();
  });

  it('opens nothing on a subscription answered after a refusal, until the rest ends', async () => {
    const asks = counted();
    const only = view(asks);
    const line = followTopic('topic', only);
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('open')!();

    let answer = () => {};
    only.subscribe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(asks());
        }),
    );
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    expect(only.subscribe).toHaveBeenCalledTimes(2);

    line.refused();
    answer();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(sources).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    sources[1]!.listeners.get('open')!();
    expect(only.read).toEqual(['t1', 't3']);

    line.stop();
  });

  it('is not replaced sooner when the line drops or is opened again after a refusal', async () => {
    const only = view(counted());
    const line = followTopic('topic', only);
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('open')!();

    line.refused();
    sources[0]!.listeners.get('error')!();
    await vi.advanceTimersByTimeAsync(2_000);
    line.reconnect();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(sources).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sources).toHaveLength(2);

    line.refused();
    line.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sources).toHaveLength(2);
  });
});

describe('reading again after a read failed, with the line open (sc-138230)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sources.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads every so often while any read last failed, and stops once none does', async () => {
    const read = vi.fn();
    const stop = followReadingAgain('/events/e1/messages', subscribe, read, EVERY_MS);
    await vi.advanceTimersByTimeAsync(0);
    sources[0]!.listeners.get('open')!();
    read.mockClear();

    const reading = readAgainAfterFailing<'list' | 'open'>(read, EVERY_MS);
    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(read).not.toHaveBeenCalled();

    reading.failed('list');
    reading.failed('open');
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(read).toHaveBeenCalledTimes(1);

    reading.answered('list');
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(read).toHaveBeenCalledTimes(2);

    reading.failed('open');
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(read).toHaveBeenCalledTimes(3);

    reading.answered('open');
    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(read).toHaveBeenCalledTimes(3);

    reading.failed('list');
    reading.stop();
    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(read).toHaveBeenCalledTimes(3);
    stop();
  });
});
