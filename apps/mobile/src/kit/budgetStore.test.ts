import { beforeEach, describe, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void kept.set(key, value),
    removeItem: async (key: string) => void kept.delete(key),
    getAllKeys: async () => [...kept.keys()],
    multiRemove: async (keys: readonly string[]) => {
      for (const key of keys) kept.delete(key);
    },
  },
}));

const { forgetAllFigures, forgetFigures, keepFigures, keptFigures } =
  await import('./budgetStore.ts');

const figures = {
  budget: {
    currency: 'GBP',
    confirmed: '100',
    potential: '200',
    perHead: { confirmed: { amount: null, heads: 0 }, potential: { amount: null, heads: 0 } },
    notPriced: 1,
    quantities: {},
    lines: [],
    staff: {},
  },
  plan: { entitled: false },
  quotes: { currency: 'GBP', timeZone: 'Europe/London', entitled: true, quotes: [], due: [] },
  at: '2026-12-07T09:32:00.000Z',
} as never;

describe('the figures kept on this device (sc-93)', () => {
  beforeEach(() => kept.clear());

  it('survive closing and reopening the app, with the time they were received', async () => {
    await keepFigures('evt-1', figures);
    const again = await keptFigures('evt-1');

    expect(again?.at).toBe('2026-12-07T09:32:00.000Z');
    expect(again?.budget.confirmed).toBe('100');
    expect(again?.budget.notPriced).toBe(1);
  });

  it('are deleted for an event its reader can no longer read', async () => {
    await keepFigures('evt-1', figures);
    await keepFigures('evt-2', figures);
    await forgetFigures('evt-1');

    expect(await keptFigures('evt-1')).toBeNull();
    expect(await keptFigures('evt-2')).not.toBeNull();
  });

  it('are all deleted on sign-out, and nothing else with them', async () => {
    kept.set('door.list.evt-1', '{}');
    await keepFigures('evt-1', figures);
    await keepFigures('evt-2', figures);
    await forgetAllFigures();

    expect([...kept.keys()]).toEqual(['door.list.evt-1']);
  });

  it('read as none when what is kept has no age', async () => {
    kept.set('budget.figures.evt-1', JSON.stringify({ budget: {} }));

    expect(await keptFigures('evt-1')).toBeNull();
  });
});
