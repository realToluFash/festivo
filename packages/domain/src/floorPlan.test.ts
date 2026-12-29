import type { ProposedRoom, RoomPart } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  type FloorCard,
  acceptedFloorRows,
  broughtBackFloorRow,
  discardedFloorRows,
  floorCardOf,
  floorCounts,
  isNothingSeen,
  openFloorRows,
  settledFloorOutcome,
  undoneFloorRows,
} from './floorPlan.ts';

const laid = { widthCm: 180, lengthCm: 180, rotation: 0, xCm: 500, yCm: 500 };
const table = (key: string, seats = 10): RoomPart => ({
  ...laid,
  key,
  item: 'table',
  kind: 'round',
  name: `Table ${key}`,
  seats,
  planLabel: '',
});
const bar: RoomPart = {
  ...laid,
  key: 'bar',
  item: 'feature',
  kind: 'bar',
  shape: 'rectangle',
  name: '',
};
const room = (parts: RoomPart[], leftOut: ProposedRoom['leftOut'] = []): FloorCard =>
  floorCardOf(
    { interactionId: 'i1', callId: 'c1', file: 'hall.jpg' },
    { parts, leftOut, charged: { credits: 13, creditsLeft: 200, includedDraft: false } },
  );
const added = (key: string) => ({ key, kind: 'table' as const, id: `id-${key}`, version: 1 });
const states = (card: FloorCard) => card.rows.map((row) => row.at);

describe('a floor plan’s proposal', () => {
  it('counts its tables, their seats and its features', () => {
    expect(floorCounts(room([table('1'), table('2', 6), bar]).rows)).toEqual({
      tables: 2,
      seats: 16,
      features: 1,
    });
  });

  it('shows nothing seen only where nothing was proposed and nothing left out', () => {
    expect(isNothingSeen(room([]))).toBe(true);
    expect(
      isNothingSeen(
        room(
          [],
          [
            {
              item: 'table',
              kind: null,
              label: 'Lounge',
              seats: 8,
              widthCm: 0,
              lengthCm: 0,
              reason: 'its shape',
            },
          ],
        ),
      ),
    ).toBe(false);
  });

  it('keeps an item refused alone open, with its reason, beside the ones added', () => {
    const card = acceptedFloorRows(room([table('1'), table('2'), bar]), {
      added: [added('1')],
      refused: [{ key: '2', reason: 'It would now fall outside the room.' }],
    });

    expect(states(card)).toEqual(['added', 'refused', 'pending']);
    expect(card.rows[1]?.why).toBe('It would now fall outside the room.');
    expect(openFloorRows(card).map((row) => row.part.key)).toEqual(['2', 'bar']);
  });

  it('proposes again exactly what an Undo took back', () => {
    const first = acceptedFloorRows(room([table('1'), table('2')]), {
      added: [added('1')],
      refused: [],
    });
    const both = acceptedFloorRows(first, { added: [added('2')], refused: [] });

    expect(states(undoneFloorRows(both, ['2']))).toEqual(['added', 'pending']);
  });

  it('discards one item or every open one, never one that was added, and brings one back', () => {
    const card = acceptedFloorRows(room([table('1'), table('2'), bar]), {
      added: [added('1')],
      refused: [{ key: '2', reason: 'no' }],
    });

    expect(states(discardedFloorRows(card, 'bar'))).toEqual(['added', 'refused', 'discarded']);
    const all = discardedFloorRows(card, null);
    expect(states(all)).toEqual(['added', 'discarded', 'discarded']);
    expect(states(broughtBackFloorRow(all, 'bar'))).toEqual(['added', 'discarded', 'pending']);
    expect(states(broughtBackFloorRow(all, '1'))).toEqual(states(all));
  });
});

describe('the outcome recorded', () => {
  const two = room([table('1'), table('2')]);
  const one = acceptedFloorRows(two, { added: [added('1')], refused: [] });
  const refused = { added: [], refused: [{ key: '2', reason: 'no' }] };

  it('waits while an item is undecided, or refused beside one that was added', () => {
    expect(settledFloorOutcome(two)).toBeNull();
    expect(settledFloorOutcome(one)).toBeNull();
    expect(settledFloorOutcome(acceptedFloorRows(one, refused))).toBeNull();
    expect(settledFloorOutcome(room([]))).toBeNull();
  });

  it('is accepted, partly accepted, discarded or stale-refused', () => {
    expect(settledFloorOutcome(acceptedFloorRows(one, { added: [added('2')], refused: [] }))).toBe(
      'accepted',
    );
    expect(settledFloorOutcome(discardedFloorRows(one, null))).toBe('partly_accepted');
    expect(settledFloorOutcome(discardedFloorRows(two, null))).toBe('discarded');
    expect(
      settledFloorOutcome(
        acceptedFloorRows(two, {
          added: [],
          refused: [
            { key: '1', reason: 'no' },
            { key: '2', reason: 'no' },
          ],
        }),
      ),
    ).toBe('stale_refused');
  });
});
