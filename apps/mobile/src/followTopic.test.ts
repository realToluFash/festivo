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

const { followReadingAgain, followTopic } = await import('./followTopic.ts');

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
