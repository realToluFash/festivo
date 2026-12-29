import { describe, expect, it } from 'vitest';

import { acceptedPart, asFloorPlanUpload, asProposedRoom } from './floorPlan.ts';

const TABLE = {
  eventId: 'e1',
  key: 'p1',
  item: 'table',
  kind: 'round',
  shape: 'round',
  name: 'Table 4',
  planLabel: 'Table 1',
  seats: 10,
  widthCm: 180,
  lengthCm: 180,
  rotation: 0,
  xCm: 500,
  yCm: 600,
};
const EXIT = { ...TABLE, key: 'p2', item: 'feature', kind: 'exit', shape: 'rectangle', name: '' };
const CHARGED = { credits: 13, creditsLeft: 200, includedDraft: false };
const answer = (parts: unknown[], leftOut: unknown[] = []) => ({
  data: { result: { parts, leftOut }, charged: CHARGED },
});

describe('the room a floor plan proposes', () => {
  it('reads tables, features and what was charged', () => {
    const room = asProposedRoom(answer([TABLE, EXIT]));

    expect(room?.parts.map((part) => [part.item, part.kind])).toEqual([
      ['table', 'round'],
      ['feature', 'exit'],
    ]);
    expect(room?.charged).toEqual(CHARGED);
  });

  it('is not read at all with a part of a kind this client does not know', () => {
    expect(asProposedRoom(answer([TABLE, { ...EXIT, kind: 'wall' }]))).toBeNull();
    expect(asProposedRoom({ data: { result: { parts: [], leftOut: [] } } })).toBeNull();
    expect(
      asProposedRoom({
        data: { result: { parts: [], leftOut: [] }, charged: { credits: 0, creditsLeft: 9 } },
      }),
    ).toBeNull();
  });

  it('reads a thing left out with an unknown shape, and one that was incomplete', () => {
    const room = asProposedRoom(
      answer(
        [],
        [
          { part: { item: 'table', kind: '', label: 'Lounge', seats: 8 }, reason: 'its shape' },
          { part: 'nonsense', reason: 'it was incomplete' },
        ],
      ),
    );

    expect(room?.leftOut).toEqual([
      {
        item: 'table',
        kind: null,
        label: 'Lounge',
        seats: 8,
        widthCm: 0,
        lengthCm: 0,
        reason: 'its shape',
      },
      {
        item: 'table',
        kind: null,
        label: '',
        seats: 0,
        widthCm: 0,
        lengthCm: 0,
        reason: 'it was incomplete',
      },
    ]);
  });

  it('sends an item back without what the plan called it', () => {
    const [table, exit] = asProposedRoom(answer([TABLE, EXIT]))?.parts ?? [];

    expect(acceptedPart(table!)).toEqual({
      key: 'p1',
      item: 'table',
      kind: 'round',
      shape: 'round',
      name: 'Table 4',
      seats: 10,
      widthCm: 180,
      lengthCm: 180,
      rotation: 0,
      xCm: 500,
      yCm: 600,
    });
    expect(acceptedPart(exit!)).toMatchObject({ shape: 'rectangle', seats: 0, name: '' });
  });
});

describe('a signed upload', () => {
  it('names the file and where it goes', () => {
    expect(
      asFloorPlanUpload({ id: 'f1', upload: { url: 'https://s/x', content_type: 'image/png' } }),
    ).toEqual({ id: 'f1', url: 'https://s/x', contentType: 'image/png' });
    expect(asFloorPlanUpload({ id: 'f1', upload: {} })).toBeNull();
  });
});
