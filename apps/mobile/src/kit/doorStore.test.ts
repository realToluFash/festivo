import type { CheckIn } from '@soirely/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  forgetDoor,
  forgetUnsynced,
  keepList,
  keepWaiting,
  keptList,
  keptWaiting,
  retireDoor,
  settleWaiting,
} from './doorStore.ts';
import { showUnsynced } from './doorUnsynced.ts';

const kept = vi.hoisted(() => new Map<string, string>());

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void kept.set(key, value),
    removeItem: async (key: string) => void kept.delete(key),
    getAllKeys: async () => [...kept.keys()],
    multiSet: async (pairs: [string, string][]) =>
      pairs.forEach(([key, value]) => kept.set(key, value)),
    multiRemove: async (keys: string[]) => keys.forEach((key) => kept.delete(key)),
  },
}));
vi.mock('./doorUnsynced.ts', () => ({ showUnsynced: vi.fn() }));

const INES = { guestId: 'ines', at: '2026-12-23T18:31:00+01:00', by: 'Ama' };
const RUI = { guestId: 'rui', at: '2026-12-23T18:32:00+01:00', by: 'Ama' };
const LIST: CheckIn = {
  state: 'open',
  opensAt: '2026-12-23T18:00:00+01:00',
  timeZone: 'Africa/Lagos',
  count: { attended: 0, expected: 2 },
  seated: false,
  guests: [],
};

async function refusedCount(account: string, event: string): Promise<number | undefined> {
  await retireDoor(account, event);

  return vi.mocked(showUnsynced).mock.lastCall?.[2];
}

beforeEach(() => {
  kept.clear();
  vi.clearAllMocks();
});

describe('the door’s arrivals once the event is refused (sc-203584)', () => {
  it('keeps the count alone, and never the list or who arrived', async () => {
    await keepList('party', { checkIn: LIST, savedAt: INES.at });
    await keepWaiting('ama', 'party', [INES, RUI]);

    expect(await refusedCount('ama', 'party')).toBe(2);
    expect(await keptList('party')).toBeNull();
    expect(await keptWaiting('ama', 'party')).toEqual([]);
    expect([...kept.values()]).toEqual(['2']);
  });

  it('counts once when both door screens are refused together', async () => {
    await keepWaiting('ama', 'party', [INES, RUI]);
    await Promise.all([retireDoor('ama', 'party'), retireDoor('ama', 'party')]);

    expect(vi.mocked(showUnsynced).mock.calls).toEqual([
      ['ama', 'party', 2],
      ['ama', 'party', 2],
    ]);
  });

  it('leaves out an arrival the API answered for', async () => {
    void keepWaiting('ama', 'party', [INES, RUI]);
    void settleWaiting('ama', 'party', INES);

    expect(await refusedCount('ama', 'party')).toBe(1);
  });

  it('still warns at the next refusal, until the way on is taken', async () => {
    await keepWaiting('ama', 'party', [INES]);
    await retireDoor('ama', 'party');

    expect(await refusedCount('ama', 'party')).toBe(1);
    await forgetUnsynced('ama', 'party');
    expect(await refusedCount('ama', 'party')).toBe(0);
    expect(kept.size).toBe(0);
  });

  it('holds the count to its own account and event, through a sign-out', async () => {
    await keepWaiting('ama', 'party', [INES]);
    await retireDoor('ama', 'party');
    await forgetDoor();

    expect(await refusedCount('ben', 'party')).toBe(0);
    expect(await refusedCount('ama', 'congress')).toBe(0);
    expect(await refusedCount('ama', 'party')).toBe(1);
  });

  it('leaves another account’s waiting arrivals out of the count', async () => {
    await keepWaiting('ben', 'party', [INES, RUI]);

    expect(await refusedCount('ama', 'party')).toBe(0);
  });

  it('clears waiting arrivals at sign-out', async () => {
    await keepWaiting('ama', 'party', [INES]);
    await forgetDoor();

    expect(await keptWaiting('ama', 'party')).toEqual([]);
  });
});
