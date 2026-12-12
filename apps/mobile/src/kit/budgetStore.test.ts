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

const { forgetAllFigures, forgetFigures, keepFigures, keptFigures, pruneFigures } =
  await import('./budgetStore.ts');
const { ApiError } = await import('@soirely/api-client');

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
  payers: { currency: 'GBP', payers: [], lines: [] },
  at: '2026-12-07T09:32:00.000Z',
} as never;

describe('the figures kept on this device (sc-93)', () => {
  beforeEach(() => kept.clear());

  it('survive closing and reopening the app, with the time they were received', async () => {
    await keepFigures('evt-1', 'org-1', figures);
    const again = await keptFigures('evt-1');

    expect(again?.at).toBe('2026-12-07T09:32:00.000Z');
    expect(again?.budget.confirmed).toBe('100');
    expect(again?.budget.notPriced).toBe(1);
  });

  it('keep who is paying from the same moment as the rest (sc-30200)', async () => {
    await keepFigures('evt-1', 'org-1', {
      ...(figures as object),
      payers: { currency: 'GBP', payers: [{ id: 'p-1', name: 'Mum', note: null }], lines: [] },
    } as never);
    const again = await keptFigures('evt-1');

    expect(again?.payers.payers.map((one) => one.name)).toEqual(['Mum']);
  });

  it('kept before who is paying was, are not shown as an event with no payers', async () => {
    const { payers: _, ...before } = figures as unknown as Record<string, unknown>;
    kept.set('budget.figures.evt-1', JSON.stringify({ ...before, organisationId: 'org-1' }));

    expect(await keptFigures('evt-1')).toBeNull();
  });

  it('are deleted for an event its reader can no longer read', async () => {
    await keepFigures('evt-1', 'org-1', figures);
    await keepFigures('evt-2', 'org-1', figures);
    await forgetFigures('evt-1');

    expect(await keptFigures('evt-1')).toBeNull();
    expect(await keptFigures('evt-2')).not.toBeNull();
  });

  it('are all deleted on sign-out, and nothing else with them', async () => {
    kept.set('door.list.evt-1', '{}');
    await keepFigures('evt-1', 'org-1', figures);
    await keepFigures('evt-2', 'org-1', figures);
    await forgetAllFigures();

    expect([...kept.keys()]).toEqual(['door.list.evt-1']);
  });

  it('read as none when what is kept has no age', async () => {
    kept.set('budget.figures.evt-1', JSON.stringify({ budget: {} }));

    expect(await keptFigures('evt-1')).toBeNull();
  });
});

describe('the figures of an event its reader can no longer read go at the next organisations read (sc-93)', () => {
  beforeEach(() => kept.clear());

  const refused = (status: number) => new ApiError({ type: 'about:blank', title: 'No.', status });
  const lead = { permissions: ['budget.read'] };
  const member = (id: string) => ({ id, permissions: ['events.read'] });
  const admin = (id: string) => ({ id, permissions: ['budget.read', 'events.read'] });

  it('keeps every event’s figures while the organisation role reads budgets, asking for no event', async () => {
    await keepFigures('evt-1', 'org-1', figures);
    let asked = 0;
    await pruneFigures([admin('org-1')], async () => {
      asked += 1;
      return lead;
    });

    expect(await keptFigures('evt-1')).not.toBeNull();
    expect(asked).toBe(0);
  });

  it('deletes the figures of an organisation the person is no longer in', async () => {
    await keepFigures('evt-1', 'org-1', figures);
    await keepFigures('evt-2', 'org-2', figures);
    await pruneFigures([admin('org-2')], async () => lead);

    expect(await keptFigures('evt-1')).toBeNull();
    expect(await keptFigures('evt-2')).not.toBeNull();
  });

  it('deletes the figures of an Admin made a Member with no Lead, whose events no longer list, without the page being opened', async () => {
    await keepFigures('evt-1', 'org-1', figures);
    await keepFigures('evt-2', 'org-1', figures);
    await pruneFigures([member('org-1')], async (eventId) => {
      if (eventId === 'evt-1') throw refused(404);
      return { permissions: ['events.read'] };
    });

    expect(await keptFigures('evt-1')).toBeNull();
    expect(await keptFigures('evt-2')).toBeNull();
  });

  it('keeps a Lead’s figures, and keeps them when the event cannot be asked for want of a connection', async () => {
    await keepFigures('evt-1', 'org-1', figures);
    await keepFigures('evt-2', 'org-1', figures);
    await pruneFigures([member('org-1')], async (eventId) => {
      if (eventId === 'evt-2') throw new TypeError('Network request failed');
      return lead;
    });

    expect(await keptFigures('evt-1')).not.toBeNull();
    expect(await keptFigures('evt-2')).not.toBeNull();
  });

  it('deletes figures kept with no organisation, and leaves what is not a budget alone', async () => {
    kept.set('door.list.evt-1', '{}');
    kept.set('budget.figures.evt-1', JSON.stringify(figures));
    await pruneFigures([admin('org-1')], async () => lead);

    expect([...kept.keys()]).toEqual(['door.list.evt-1']);
  });
});
