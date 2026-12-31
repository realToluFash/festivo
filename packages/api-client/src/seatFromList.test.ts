import { describe, expect, it, vi } from 'vitest';

import { ApiClient } from './client.ts';
import { asAssignUndone, seatListChangesOf } from './seating.ts';

const SEATING = { measurementSystem: 'metric', plan: null };

describe('seating guests from a list (sc-214481)', () => {
  it('sends only the matched people and tables, under its key', async () => {
    const move = { guestId: 'g1', from: null, to: { kind: 'table', id: 't4', seat: 1 } };
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ seating: SEATING, moves: [move], apart: false }),
    );
    const client = new ApiClient({ baseUrl: () => 'http://api.test', fetch });
    const tables = [{ tableId: 't4', name: 'Table 4', people: [{ guestId: 'g1', at: null }] }];

    await expect(client.seatFromList('e1', tables, 'key-1')).resolves.toMatchObject({
      moves: [move],
    });
    const [url, options] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('http://api.test/api/events/e1/seating-plan/guests/seat-list');
    expect(new Headers(options?.headers).get('Idempotency-Key')).toBe('key-1');
    expect(options?.body).toBe(JSON.stringify({ tables }));
  });

  it('reads each change a refusal names, and drops one it does not know', () => {
    const changes = [
      { kind: 'gone', tableId: 't1' },
      { kind: 'renamed', tableId: 't2', to: 'Oak' },
      { kind: 'filled', tableId: 't3', over: 2 },
      { kind: 'removed', guestId: 'g1' },
      { kind: 'notComing', guestId: 'g2' },
      { kind: 'unseated', guestId: 'g3' },
      { kind: 'moved', guestId: 'g4', to: 'Table 9' },
    ];

    expect(seatListChangesOf({ changes: [...changes, { kind: 'moved', guestId: 'g5' }] })).toEqual(
      changes,
    );
    expect(seatListChangesOf(null)).toEqual([]);
  });

  it('reads who an Undo left because their seat changed, and nobody from an answer without it', () => {
    const answer = { seating: SEATING, moves: [], apart: false, stayed: ['g1'] };

    expect(asAssignUndone({ ...answer, changed: ['g2'] })).toMatchObject({
      stayed: ['g1'],
      changed: ['g2'],
    });
    expect(asAssignUndone(answer)?.changed).toEqual([]);
  });
});
