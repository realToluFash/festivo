import { type KeptServiceTap, keptServiceTap, memoryServiceTapStore } from '@soirely/api-client';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({
  store: null as unknown,
  sent: [] as string[],
  answers: false,
  onMessage: null as ((data: unknown) => void) | null,
  onGap: null as (() => void) | null,
}));

vi.mock('../../api.ts', () => ({
  api: {
    serviceFloor: () => Promise.reject(new TypeError('Network failed')),
    serviceSubscription: () => Promise.resolve({}),
    sendServiceTap: (tap: KeptServiceTap) => {
      held.sent.push(tap.key);

      return held.answers ? Promise.resolve({}) : Promise.reject(new TypeError('Network failed'));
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

async function settled(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  });
}

describe('useFloor', () => {
  afterEach(() => {
    held.sent = [];
    held.answers = false;
  });

  it('reads No connection with its tap waiting while the API gives no answer, heartbeats or not, until a send is answered', async () => {
    held.store = memoryServiceTapStore([tap('a')]);
    const { result, unmount } = renderHook(() => useFloor('e1'));
    await settled();

    act(() => held.onGap?.());
    await settled();
    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    expect(held.sent).toEqual(['a']);
    expect(result.current.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    act(() => held.onMessage?.({ type: 'heartbeat' }));
    await settled();
    expect(result.current.freshness).toMatchObject({ state: 'noConnection', waiting: 1 });

    held.answers = true;
    act(() => held.onGap?.());
    await settled();

    expect(held.sent.at(-1)).toBe('a');
    expect(result.current.freshness.state).toBe('connected');
    unmount();
  });
});
